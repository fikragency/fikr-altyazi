"""
Altyazı motoru — sesi yazıya döker, her kelimeye zaman damgası verir.

Panel bu betiği alt süreç olarak çalıştırır ve stdout'u satır satır okur.
Her satır tek bir JSON nesnesidir:
    {"tur": "durum",    "mesaj": "..."}
    {"tur": "ilerleme", "yuzde": 42.0}
    {"tur": "sonuc",    "dosya": "C:/.../x.json"}
    {"tur": "hata",     "mesaj": "..."}

Kullanım:
    python cozumle.py --girdi video.mp4 --cikti sonuc.json [--dil tr] [--model large-v3]
                      [--sozluk "ABC Yapı, Ayşe Yılmaz"] [--baslangic 0] [--bitis 30]
"""

import argparse
import json
import time
from pathlib import Path

from ortak import MODEL_KLASORU, bildir, calistir, cihaz_sec, cuda_kutuphanelerini_tanit


def kelimeleri_duzelt(kelimeler):
    """Whisper'ın zaman damgaları arada üst üste biner ya da sıfır uzunlukta gelir.
    Sırayı koruyup her kelimeye okunabilir en kısa süreyi veriyoruz."""
    EN_KISA = 0.06
    for i, k in enumerate(kelimeler):
        if i > 0 and k["b"] < kelimeler[i - 1]["s"]:
            k["b"] = kelimeler[i - 1]["s"]
        if k["s"] - k["b"] < EN_KISA:
            k["s"] = k["b"] + EN_KISA
    # Uzatma bir sonrakinin başını geçtiyse sonrakini it — son kelimeye kadar zincir.
    for i in range(1, len(kelimeler)):
        if kelimeler[i]["b"] < kelimeler[i - 1]["s"]:
            fark = kelimeler[i - 1]["s"] - kelimeler[i]["b"]
            kelimeler[i]["b"] += fark
            kelimeler[i]["s"] = max(kelimeler[i]["s"], kelimeler[i]["b"] + EN_KISA)
    for k in kelimeler:
        k["b"] = round(k["b"], 3)
        k["s"] = round(k["s"], 3)
    return kelimeler


def cozumle(ayar):
    girdi = Path(ayar.girdi)
    if not girdi.is_file():
        raise FileNotFoundError(f"Dosya bulunamadı: {girdi}")

    cuda_kutuphanelerini_tanit()
    from faster_whisper import WhisperModel, decode_audio

    cihaz = cihaz_sec(ayar.cihaz)
    hesap = "float16" if cihaz == "cuda" else "int8"

    bildir("durum", mesaj=f"Model yükleniyor ({ayar.model}, {cihaz})")
    MODEL_KLASORU.mkdir(parents=True, exist_ok=True)
    model = WhisperModel(ayar.model, device=cihaz, compute_type=hesap,
                         download_root=str(MODEL_KLASORU))

    bildir("durum", mesaj="Ses okunuyor")
    ses = decode_audio(str(girdi), sampling_rate=16000)
    ornek_hizi = 16000
    kaydirma = 0.0
    if ayar.baslangic or ayar.bitis:
        bas = int((ayar.baslangic or 0) * ornek_hizi)
        son = int(ayar.bitis * ornek_hizi) if ayar.bitis else len(ses)
        ses = ses[bas:son]
        kaydirma = ayar.baslangic or 0.0
    toplam_sure = len(ses) / ornek_hizi

    # Sözlük: marka ve özel adlar. hotwords kod çözmede o kelimeleri öne çıkarır;
    # initial_prompt da yazımı (büyük harf, kesme işareti) örnekle gösterir.
    sozluk = [s.strip() for s in (ayar.sozluk or "").split(",") if s.strip()]
    ipucu = ", ".join(sozluk) + "." if sozluk else None

    bildir("durum", mesaj="Yazıya dökülüyor")
    basla = time.time()
    bolumler, bilgi = model.transcribe(
        ses,
        language=None if ayar.dil == "otomatik" else ayar.dil,
        beam_size=5,
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 400, "speech_pad_ms": 200},
        # Önceki metne yaslanınca Whisper aynı cümleyi döngüye sokabiliyor; kapalı daha güvenli.
        condition_on_previous_text=False,
        initial_prompt=ipucu,
        hotwords=", ".join(sozluk) if sozluk else None,
    )

    kelimeler, cumleler = [], []
    for bolum in bolumler:
        # Sessizlikte uydurulan metni ele: model konuşma yok diyorsa ve kendinden emin değilse.
        if bolum.no_speech_prob > 0.6 and bolum.avg_logprob < -1.0:
            continue
        ilk = len(kelimeler)
        for w in bolum.words or []:
            metin = w.word.strip()
            if not metin:
                continue
            # Whisper yeni kelimeyi baştaki boşlukla işaretler. Boşluksuz gelen parça
            # önceki kelimenin devamıdır: Türkçe'de bu çoğunlukla kesmeli ek ('in, 'nu)
            # ya da nokta ile bölünmüş adres (www .site .com).
            if not w.word.startswith(" ") and len(kelimeler) > ilk:
                onceki = kelimeler[-1]
                onceki["m"] = (onceki["m"] + metin).replace(" ", "")
                onceki["s"] = w.end + kaydirma
                onceki["g"] = round(min(onceki["g"], w.probability), 3)
                continue
            kelimeler.append({
                "m": metin,
                "b": w.start + kaydirma,
                "s": w.end + kaydirma,
                "g": round(w.probability, 3),
            })
        if len(kelimeler) > ilk:
            cumleler.append({"ilk": ilk, "son": len(kelimeler) - 1})
        bildir("ilerleme", yuzde=round(min(bolum.end / toplam_sure, 1) * 100, 1))

    kelimeleri_duzelt(kelimeler)

    sonuc = {
        "surum": 1,
        "kaynak": str(girdi),
        "dil": bilgi.language,
        "dilOlasiligi": round(bilgi.language_probability, 3),
        "sure": round(toplam_sure, 3),
        "kaydirma": kaydirma,
        "model": ayar.model,
        "cihaz": cihaz,
        "islemSuresi": round(time.time() - basla, 1),
        "kelimeler": kelimeler,
        "cumleler": cumleler,
    }
    cikti = Path(ayar.cikti)
    cikti.parent.mkdir(parents=True, exist_ok=True)
    cikti.write_text(json.dumps(sonuc, ensure_ascii=False, indent=1), encoding="utf-8")
    bildir("ilerleme", yuzde=100)
    bildir("sonuc", dosya=str(cikti), kelimeSayisi=len(kelimeler), islemSuresi=sonuc["islemSuresi"])


def main():
    p = argparse.ArgumentParser(description="Sesi kelime zamanlı yazıya döker.")
    p.add_argument("--girdi", required=True)
    p.add_argument("--cikti", required=True)
    p.add_argument("--dil", default="tr", help="tr, en, ar ... ya da 'otomatik'")
    p.add_argument("--model", default="large-v3", help="large-v3 (en iyi) ya da large-v3-turbo (hızlı)")
    p.add_argument("--cihaz", default="otomatik", choices=["otomatik", "cuda", "cpu"])
    p.add_argument("--sozluk", default="", help="Virgülle ayrılmış özel adlar")
    p.add_argument("--baslangic", type=float, default=0.0)
    p.add_argument("--bitis", type=float, default=0.0)
    ayar = p.parse_args()
    calistir(lambda: cozumle(ayar))


if __name__ == "__main__":
    main()
