"""
ElevenLabs — seslendirme ve efekt sesi (isteğe bağlı; kullanıcının kendi hesabıyla).

Anahtar ELEVENLABS_API_KEY ortam değişkeninden okunur (panel verir); dosyaya yazılmaz.
Harcama kullanıcının ElevenLabs karakter kredisinden düşer.

Kullanım:
    python eleven.py hesap
    python eleven.py seslendir --girdi istek.json --cikti sonuc.json
    python eleven.py efekt --metin "soft pop" --sure 0.6 --cikti pop.mp3

Seslendirme "with-timestamps" ile yapılır: ses dosyasının yanında her harfin başlama ve bitiş
zamanı gelir. Buradan kelime zamanları çıkarılır; altyazı sese kusursuz oturur.
"""

import argparse
import base64
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from ortak import bildir, calistir

API = "https://api.elevenlabs.io"
HIZ_EN_AZ, HIZ_EN_COK = 0.7, 1.2


def istek(yol, veri=None, sorgu=None, ikili=False):
    anahtar = os.environ.get("ELEVENLABS_API_KEY", "")
    if not anahtar:
        raise RuntimeError("ElevenLabs anahtarı yok. Ses sekmesinden gir.")
    url = API + yol + ("?" + urllib.parse.urlencode(sorgu) if sorgu else "")
    govde = json.dumps(veri).encode("utf-8") if veri is not None else None
    r = urllib.request.Request(url, data=govde, method="POST" if veri is not None else "GET",
                               headers={"xi-api-key": anahtar, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=180) as y:
            icerik = y.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(hata_mesaji(e.code, e.read()))
    except urllib.error.URLError:
        raise RuntimeError("ElevenLabs'e bağlanılamadı. İnternet bağlantısını kontrol et.")
    return icerik if ikili else json.loads(icerik)


def hata_mesaji(kod, govde):
    try:
        detay = json.loads(govde).get("detail")
    except Exception:
        detay = None
    durum = detay.get("status") if isinstance(detay, dict) else ""
    metin = detay.get("message") if isinstance(detay, dict) else (detay if isinstance(detay, str) else "")
    if durum == "quota_exceeded":
        # İki ayrı durum: anahtara konan kredi sınırı doldu / hesabın kendi kredisi bitti.
        sinir = re.search(r"API key .*?quota of (\d+)", metin or "")
        kalan = re.search(r"(\d+) credits remaining", metin or "")
        gereken = re.search(r"(\d+) credits are required", metin or "")
        ek = f" Kalan {kalan.group(1)}, bu iş için gereken {gereken.group(1)} kredi." if kalan and gereken else ""
        if sinir:
            return (f"Bu anahtarın kredi sınırı doldu (sınır: {sinir.group(1)}).{ek} Hesabındaki kredi yerinde; "
                    "elevenlabs.io › API Keys'te anahtarı düzenleyip sınırı artır.")
        return "ElevenLabs hesabında yeterli kredi kalmadı." + ek
    if kod == 401:
        return "ElevenLabs anahtarı geçersiz ya da yetkisi yok. Ses sekmesinden kontrol et."
    if kod == 429:
        return "ElevenLabs şu an yoğun (istek sınırı). Biraz sonra tekrar dene."
    return f"ElevenLabs hatası ({kod}): {metin or durum or 'bilinmeyen hata'}"


# ------------------------------------------------------------------ hesap

def hesap():
    abonelik = istek("/v1/user/subscription")
    modeller = [
        {"id": m["model_id"], "ad": m.get("name") or m["model_id"],
         "diller": [d["language_id"] for d in m.get("languages") or []]}
        for m in istek("/v1/models") if m.get("can_do_text_to_speech")
    ]
    sesler, sayfa = [], None
    for _ in range(5):  # en fazla 500 ses
        sorgu = {"page_size": 100}
        if sayfa:
            sorgu["next_page_token"] = sayfa
        y = istek("/v2/voices", sorgu=sorgu)
        for v in y.get("voices", []):
            sesler.append({
                "id": v["voice_id"], "ad": v.get("name") or v["voice_id"],
                "tur": v.get("category") or "", "etiket": v.get("labels") or {},
                "onizleme": v.get("preview_url") or "",
                "diller": sorted({d.get("language") for d in v.get("verified_languages") or [] if d.get("language")}),
            })
        sayfa = y.get("next_page_token")
        if not y.get("has_more") or not sayfa:
            break
    bildir("sonuc", dosya="", hesap={
        "plan": abonelik.get("tier"), "kullanilan": abonelik.get("character_count"),
        "limit": abonelik.get("character_limit"), "yenileme": abonelik.get("next_character_count_reset_unix"),
    }, modeller=modeller, sesler=sesler)


# ------------------------------------------------------------------ seslendirme

def kelimelere_ayir(hizalama):
    """Harf zamanlarından kelime zamanları: boşlukla ayrılan her parça bir kelime."""
    kelimeler, mevcut, bas, son = [], "", None, None
    for h, b, s in zip(hizalama["characters"], hizalama["character_start_times_seconds"],
                       hizalama["character_end_times_seconds"]):
        if h.isspace():
            if mevcut:
                kelimeler.append({"m": mevcut, "b": round(bas, 3), "s": round(son, 3)})
            mevcut, bas = "", None
            continue
        if bas is None:
            bas = b
        mevcut += h
        son = s
    if mevcut:
        kelimeler.append({"m": mevcut, "b": round(bas, 3), "s": round(son, 3)})
    return kelimeler


def tek_parca(ses, model, dil, ayar, metin, onceki, sonraki, hiz):
    govde = {"text": metin, "model_id": model,
             "voice_settings": dict(ayar, speed=round(max(HIZ_EN_AZ, min(HIZ_EN_COK, hiz)), 3))}
    if dil:
        govde["language_code"] = dil
    # Komşu cümleler tonlamanın kopmaması için bağlam olarak verilir (seslendirilmez).
    # eleven_v3 bunu desteklemiyor (400 döner); orada bağlamsız okunur.
    if not model.startswith("eleven_v3"):
        if onceki:
            govde["previous_text"] = onceki
        if sonraki:
            govde["next_text"] = sonraki
    try:
        y = istek(f"/v1/text-to-speech/{ses}/with-timestamps", govde, sorgu={"output_format": "mp3_44100_128"})
    except RuntimeError as e:
        # İleride başka bir model de bağlamı reddederse: bağlamsız bir kez daha dene.
        if "previous_text" not in str(e) or ("previous_text" not in govde and "next_text" not in govde):
            raise
        govde.pop("previous_text", None)
        govde.pop("next_text", None)
        y = istek(f"/v1/text-to-speech/{ses}/with-timestamps", govde, sorgu={"output_format": "mp3_44100_128"})
    hiz_ = y.get("alignment") or y.get("normalized_alignment")
    sure = hiz_["character_end_times_seconds"][-1] if hiz_ and hiz_["character_end_times_seconds"] else 0
    return base64.b64decode(y["audio_base64"]), hiz_, sure


def seslendir(girdi, cikti):
    v = json.loads(Path(girdi).read_text(encoding="utf-8"))
    klasor = Path(v["klasor"])
    klasor.mkdir(parents=True, exist_ok=True)
    ayar = {k: v["ayar"][k] for k in ("stability", "similarity_boost", "style") if k in v.get("ayar", {})}
    temel_hiz = v.get("ayar", {}).get("speed", 1.0)
    parcalar, sonuc, harcanan = v["parcalar"], [], 0
    for n, p in enumerate(parcalar):
        bildir("durum", mesaj=f"Seslendiriliyor ({n + 1}/{len(parcalar)})")
        onceki = parcalar[n - 1]["metin"] if n else None
        sonraki = parcalar[n + 1]["metin"] if n + 1 < len(parcalar) else None
        ses, hizalama, sure = tek_parca(v["ses"], v["model"], v.get("dil"), ayar, p["metin"], onceki, sonraki, temel_hiz)
        harcanan += len(p["metin"])
        hiz = temel_hiz
        # Altyazı yuvasına sığmadıysa bir kez hızlandırarak yeniden okut (ek kredi yalnız bu cümleye).
        # eleven_v3 hız ayarını yok sayıyor (ölçüldü: 1,0 ve 1,2 aynı süre); orada denemek boşa kredi.
        sinir = p.get("sinir")
        if sinir and sure > sinir * 1.02 and hiz < HIZ_EN_COK and not v["model"].startswith("eleven_v3"):
            hiz = min(HIZ_EN_COK, hiz * sure / sinir * 1.03)
            ses, hizalama, sure = tek_parca(v["ses"], v["model"], v.get("dil"), ayar, p["metin"], onceki, sonraki, hiz)
            harcanan += len(p["metin"])
        dosya = klasor / f"{v.get('on', 'ses')}-{p['id']}.mp3"
        dosya.write_bytes(ses)
        sonuc.append({"id": p["id"], "dosya": str(dosya), "sure": round(sure, 3), "hiz": round(hiz, 3),
                      "tasma": bool(sinir and sure > sinir * 1.02),
                      "kelimeler": kelimelere_ayir(hizalama) if hizalama else []})
        bildir("ilerleme", yuzde=round((n + 1) / len(parcalar) * 100, 1))
    Path(cikti).write_text(json.dumps({"parcalar": sonuc, "karakter": harcanan}, ensure_ascii=False), encoding="utf-8")
    bildir("sonuc", dosya=str(cikti))


# ------------------------------------------------------------------ efekt sesi

def efekt(metin, sure, cikti):
    govde = {"text": metin, "prompt_influence": 0.5}
    if sure:
        govde["duration_seconds"] = max(0.5, min(30, sure))
    ses = istek("/v1/sound-generation", govde, sorgu={"output_format": "mp3_44100_128"}, ikili=True)
    Path(cikti).parent.mkdir(parents=True, exist_ok=True)
    Path(cikti).write_bytes(ses)
    bildir("sonuc", dosya="", efekt=str(cikti))


def main():
    p = argparse.ArgumentParser(description="ElevenLabs seslendirme ve efekt.")
    p.add_argument("is_", choices=["hesap", "seslendir", "efekt"])
    p.add_argument("--girdi")
    p.add_argument("--cikti")
    p.add_argument("--metin")
    p.add_argument("--sure", type=float, default=0)
    a = p.parse_args()
    if a.is_ == "hesap":
        calistir(hesap)
    elif a.is_ == "seslendir":
        calistir(lambda: seslendir(a.girdi, a.cikti))
    else:
        calistir(lambda: efekt(a.metin, a.sure, a.cikti))


if __name__ == "__main__":
    main()
