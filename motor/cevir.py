"""
Çeviri motoru — kelime zamanlı dökümü başka dile çevirir (yerel, MADLAD-400 3B).

Altyazı parça parça çevrilmez: Türkçe'de fiil sonda, İngilizce'de başta; parça çevirisi
anlamsız olur. Metin cümlelere ayrılır, cümle bütün olarak çevrilir, çevirinin kelimeleri
cümlenin konuşulduğu süreye uzunluklarıyla orantılı yayılır. Reels vurgusu bu yüzden
çeviride yaklaşık kalır (hangi kelimenin ne zaman söylendiği bilinmez, tahmin edilir).

Kullanım:
    python cevir.py --girdi dokum.json --hedef en --cikti ceviri.json
"""

import argparse
import json
import re
import time
from pathlib import Path

from ortak import MODEL_KLASORU, bildir, calistir, cihaz_sec, cuda_kutuphanelerini_tanit

MODEL = MODEL_KLASORU / "madlad400-3b"
CUMLE_SONU = re.compile(r"[.?!…][\"'”»)]*$")


def cumlelere_ayir(kelimeler, duraklama=0.7, en_uzun=45):
    """Kelime sıralarını cümlelere böler: noktalama, uzun sessizlik ya da aşırı uzunluk."""
    cumleler, mevcut = [], []
    for i, k in enumerate(kelimeler):
        if mevcut:
            onceki = kelimeler[i - 1]
            if (CUMLE_SONU.search(onceki["m"]) or k["b"] - onceki["s"] >= duraklama
                    or len(mevcut) >= en_uzun):
                cumleler.append(mevcut)
                mevcut = []
        mevcut.append(i)
    if mevcut:
        cumleler.append(mevcut)
    return cumleler


def adlari_koru(metin, adlar):
    """Özel adları çeviriden önce yer tutucuya çevirir. Denendi: MADLAD kelime anlamı da olan
    marka adlarını çeviriyor ("Güneş" → "Sun" gibi), tırnak da işe yaramıyor; anlamsız bir
    işaret (XQZ1) ise olduğu gibi kalıyor ve Arapça cümlede bile doğru yere oturuyor."""
    harita = {}
    for i, ad in enumerate(sorted(adlar, key=len, reverse=True)):
        isaret = f"XQZ{i + 1}"
        # Büyük harfe duyarlı: "Güneş" marka, "güneş gibi parlak" sıradan kelime.
        yeni = re.sub(rf"(?<!\w){re.escape(ad)}", isaret, metin)
        if yeni != metin:
            harita[isaret] = ad
            metin = yeni
    return metin, harita


def adlari_geri_koy(metin, harita):
    for isaret, ad in harita.items():
        metin = metin.replace(isaret, ad)
    return metin


def tekrari_ayikla(metin):
    """MADLAD arada cümleyi iki kez yazıyor ("A. A."); ikinci yarı ilkinin kopyasıysa at."""
    # Boşluksuz bitişik tekrar da olur ("...trainings?What is..."): bölmede boşluk şart değil.
    parcalar = [p for p in re.split(r"(?<=[.!?؟。])\s*", metin.strip()) if p]
    temiz = []
    for p in parcalar:
        if not temiz or p.strip(" .") != temiz[-1].strip(" ."):
            temiz.append(p)
    yari = len(temiz) // 2
    if len(temiz) % 2 == 0 and yari and temiz[:yari] == temiz[yari:]:
        temiz = temiz[:yari]
    return " ".join(temiz)


def zamana_yay(metin, bas, son):
    """Çeviri metnini kelimelere böler, [bas, son] aralığına harf sayısıyla orantılı dağıtır."""
    sozler = metin.split()
    if not sozler:
        return []
    toplam = sum(len(s) + 1 for s in sozler)
    t, cikti = bas, []
    for s in sozler:
        d = (son - bas) * (len(s) + 1) / toplam
        cikti.append({"m": s, "b": round(t, 3), "s": round(t + d, 3), "g": 1})
        t += d
    return cikti


def cevir(ayar):
    veri = json.loads(Path(ayar.girdi).read_text(encoding="utf-8"))
    kelimeler = veri["kelimeler"]
    if not (MODEL / "model.bin").is_file():
        raise FileNotFoundError(f"Çeviri modeli yok: {MODEL}")

    cuda_kutuphanelerini_tanit()
    import ctranslate2
    import sentencepiece

    cihaz = cihaz_sec(ayar.cihaz)
    bildir("durum", mesaj=f"Çeviri modeli yükleniyor ({cihaz})")
    cevirmen = ctranslate2.Translator(str(MODEL), device=cihaz,
                                      compute_type="int8_float16" if cihaz == "cuda" else "int8")
    sp = sentencepiece.SentencePieceProcessor(model_file=str(MODEL / "spiece.model"))

    cumleler = cumlelere_ayir(kelimeler)
    metinler = [" ".join(kelimeler[i]["m"] for i in c) for c in cumleler]
    etiket = f"<2{ayar.hedef}>"
    adlar = [a.strip() for a in (ayar.koru or "").split(",") if a.strip()]
    korunan = [adlari_koru(m, adlar) for m in metinler]

    bildir("durum", mesaj="Çevriliyor")
    basla = time.time()
    ceviriler = []
    PARTI = 8
    for p in range(0, len(metinler), PARTI):
        dilim = korunan[p:p + PARTI]
        parti = [sp.encode(f"{etiket} {m}", out_type=str) for m, _ in dilim]
        # Çıktı kaynaktan çok uzun olamaz; sınır, tekrar döngüsünü de kısa keser.
        en_uzun = max(len(t) for t in parti) * 2 + 16
        sonuc = cevirmen.translate_batch(parti, beam_size=4, max_decoding_length=en_uzun,
                                         repetition_penalty=1.1)
        for (_, harita), s in zip(dilim, sonuc):
            ceviriler.append(adlari_geri_koy(tekrari_ayikla(sp.decode(s.hypotheses[0])), harita))
        bildir("ilerleme", yuzde=round(min(p + PARTI, len(metinler)) / len(metinler) * 100, 1))

    yeni = []
    for c, metin in zip(cumleler, ceviriler):
        yeni += zamana_yay(metin, kelimeler[c[0]]["b"], kelimeler[c[-1]]["s"])

    cikti = Path(ayar.cikti)
    cikti.write_text(json.dumps({
        "surum": 1, "dil": ayar.hedef, "kaynakDil": veri.get("dil"), "motor": "madlad400-3b",
        "islemSuresi": round(time.time() - basla, 1), "kelimeler": yeni,
        "cumleler": [{"kaynak": k, "ceviri": c} for k, c in zip(metinler, ceviriler)],
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    bildir("sonuc", dosya=str(cikti), kelimeSayisi=len(yeni))


def main():
    p = argparse.ArgumentParser(description="Kelime zamanlı dökümü çevirir.")
    p.add_argument("--girdi", required=True, help="{kelimeler: [...], dil} içeren JSON")
    p.add_argument("--hedef", required=True, help="en, ar, tr, de, fr ...")
    p.add_argument("--cikti", required=True)
    p.add_argument("--cihaz", default="otomatik", choices=["otomatik", "cuda", "cpu"])
    p.add_argument("--koru", default="", help="Çevrilmeyecek özel adlar, virgülle")
    ayar = p.parse_args()
    calistir(lambda: cevir(ayar))


if __name__ == "__main__":
    main()
