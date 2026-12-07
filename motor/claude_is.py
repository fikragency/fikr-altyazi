"""
Claude ile zenginleştirme ve çeviri — isteğe bağlı, API anahtarı olan kullanıcı için.

Yerel yol (emoji sözlüğü, MADLAD çevirisi) her zaman çalışır; bu betik kaliteyi artırır:
cümle bağlamını anlayarak vurgu kelimesi ve emoji seçer, özel adları koruyarak çevirir.
Sunucuya yalnızca metin gider; ses ve görüntü gitmez.

Anahtar ANTHROPIC_API_KEY ortam değişkeninden okunur (panel verir); dosyaya yazılmaz.

Kullanım:
    python claude_is.py --is zenginlestir --girdi istek.json --cikti yanit.json
    python claude_is.py --is cevir        --girdi istek.json --cikti yanit.json
"""

import argparse
import json
from pathlib import Path

import anthropic

from ortak import bildir, calistir

MODEL = "claude-opus-5"
DIL_ADI = {"tr": "Türkçe", "en": "İngilizce", "ar": "Arapça", "de": "Almanca", "fr": "Fransızca",
           "es": "İspanyolca", "ru": "Rusça", "az": "Azerbaycan Türkçesi"}


def istemci():
    # Varsayılan kurucu: ANTHROPIC_API_KEY ya da `ant auth login` profili.
    return anthropic.Anthropic(max_retries=3)


def hata_mesaji(e):
    if isinstance(e, anthropic.AuthenticationError):
        return "API anahtarı geçersiz. Efekt sekmesindeki Claude bölümünden kontrol et."
    if isinstance(e, anthropic.PermissionDeniedError):
        return "Bu API anahtarının yetkisi yok."
    if isinstance(e, anthropic.RateLimitError):
        return "Claude şu an yoğun (istek sınırı). Biraz sonra tekrar dene."
    if isinstance(e, anthropic.APIConnectionError):
        return "Claude'a bağlanılamadı. İnternet bağlantısını kontrol et."
    if isinstance(e, anthropic.APIStatusError):
        return f"Claude hatası ({e.status_code}): {e.message}"
    return f"Claude hatası: {e}"


def dogrula(veri):
    """Anahtar çalışıyor mu? Model listesini ister; ücretsizdir, kredi harcamaz."""
    try:
        istemci().models.list(limit=1)
    except anthropic.APIError as e:
        raise RuntimeError(hata_mesaji(e))
    return {"tamam": True}


def iste(sistem, kullanici, sema, effort):
    """Yapılandırılmış JSON yanıtı ister. Güvenlik sınıflandırıcısı reddederse sunucu,
    isteği otomatik olarak uygun yedek modelde yeniden çalıştırır (fallbacks: default)."""
    try:
        yanit = istemci().beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": effort, "format": {"type": "json_schema", "schema": sema}},
            system=sistem,
            messages=[{"role": "user", "content": kullanici}],
        )
    except anthropic.APIError as e:
        raise RuntimeError(hata_mesaji(e))

    if yanit.stop_reason == "refusal":
        raise RuntimeError("Claude bu metni işlemeyi reddetti.")
    if yanit.stop_reason == "max_tokens":
        raise RuntimeError("Metin tek seferde işlenemeyecek kadar uzun.")
    metin = "".join(b.text for b in yanit.content if b.type == "text")
    return json.loads(metin)


def zenginlestir(veri):
    """veri: {altyazilar: [{id, kelimeler: [..]}], emojiler: [{e, ad}], siklik, dil}"""
    siklik = {"az": "yalnızca en çarpıcı birkaç altyazıya (yaklaşık dörtte biri)",
              "orta": "altyazıların yaklaşık yarısına",
              "cok": "anlamlı bir karşılığı olan hemen her altyazıya"}[veri.get("siklik", "orta")]
    emoji_listesi = ", ".join(f'{e["e"]} ({e["ad"]})' for e in veri["emojiler"])
    sistem = (
        "Sen sosyal medya videoları için altyazı düzenleyen deneyimli bir editörsün. "
        "Her altyazı için izleyicinin gözünün takılması gereken anahtar kelimeyi seçersin ve "
        "uygun düştüğünde anlamı güçlendiren bir emoji önerirsin. Abartmazsın: vurgu ve emoji "
        "seyrek olduğunda etkilidir."
    )
    satirlar = "\n".join(
        f'{a["id"]}: ' + " ".join(f"[{i}]{k}" for i, k in enumerate(a["kelimeler"]))
        for a in veri["altyazilar"]
    )
    kullanici = (
        f"Aşağıda {DIL_ADI.get(veri.get('dil'), veri.get('dil'))} bir videonun altyazıları var. "
        "Her satır `id: [sıra]kelime ...` biçiminde.\n\n"
        f"{satirlar}\n\n"
        "Her altyazı için:\n"
        "- vurgu: en fazla bir kelimenin sırası (bazen iki, ayrılmaz bir ikiliyse). Sayılar, "
        "özel adlar, fayda ve duygu taşıyan kelimeler iyi adaydır; bağlaç, zamir, ek fiil değildir. "
        "Anlamlı aday yoksa boş liste.\n"
        f"- emoji: {siklik} bir emoji. YALNIZCA şu listeden seç, listede uygun yoksa boş bırak: "
        f"{emoji_listesi}\n"
        "- emojiKelime: emojinin bağlı olduğu kelimenin sırası (emoji o kelime söylenince çıkar); "
        "emoji yoksa -1.\n"
        "Aynı emojiyi art arda altyazılarda tekrarlama. Her altyazı için bir kayıt döndür."
    )
    sema = {
        "type": "object",
        "properties": {
            "altyazilar": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "integer"},
                        "vurgu": {"type": "array", "items": {"type": "integer"}},
                        "emoji": {"type": "string"},
                        "emojiKelime": {"type": "integer"},
                    },
                    "required": ["id", "vurgu", "emoji", "emojiKelime"],
                    "additionalProperties": False,
                },
            }
        },
        "required": ["altyazilar"],
        "additionalProperties": False,
    }
    sonuc = iste(sistem, kullanici, sema, effort="medium")
    izinli = {e["e"] for e in veri["emojiler"]}
    for a in sonuc["altyazilar"]:
        if a["emoji"] not in izinli:  # listede olmayan emojinin resmi yok
            a["emoji"], a["emojiKelime"] = "", -1
    return sonuc


def cevir(veri):
    """veri: {cumleler: [{id, metin}], kaynak, hedef, koru: [ad, ...]}"""
    hedef = DIL_ADI.get(veri["hedef"], veri["hedef"])
    koru = ", ".join(veri.get("koru") or []) or "(yok)"
    sistem = (
        "Sen video altyazısı çeviren profesyonel bir çevirmensin. Çevirin ekranda okunacak: "
        "doğal, akıcı ve kısa olmalı; kelimesi kelimesine değil anlamca çevirirsin. "
        "Marka ve kurum adlarını çevirmezsin."
    )
    satirlar = "\n".join(f'{c["id"]}: {c["metin"]}' for c in veri["cumleler"])
    kullanici = (
        f"Aşağıdaki {DIL_ADI.get(veri.get('kaynak'), 'kaynak dildeki')} cümleleri {hedef} diline çevir. "
        "Cümleler art arda konuşulan bir videodan; bağlamı birlikte düşün ama her cümleyi kendi "
        "kaydında çevir, birleştirme ya da bölme.\n"
        f"Çevrilmeyecek özel adlar (olduğu gibi kalsın): {koru}\n"
        "Konuşma dilinden kalan tekrarları ve kekelemeleri temizleyebilirsin.\n\n"
        f"{satirlar}"
    )
    sema = {
        "type": "object",
        "properties": {
            "ceviriler": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {"id": {"type": "integer"}, "metin": {"type": "string"}},
                    "required": ["id", "metin"],
                    "additionalProperties": False,
                },
            }
        },
        "required": ["ceviriler"],
        "additionalProperties": False,
    }
    return iste(sistem, kullanici, sema, effort="high")


def duzelt(veri):
    """Ses tanımanın yanlış duyduğu kelimeleri bağlamdan bulur; yalnız öneri döndürür.

    veri: {dil, koru: [ad, ...], cumleler: [[[sıra, kelime], ...], ...]}  (sıra: kelime listesindeki yeri)
    Whisper bazen sesçe yakın ama anlamsız kelimeyi kendinden emin yazıyor (hızlı söylenen bir
    kelime, sesçe benzeyen başka bir kelimeye dönüşüyor);
    güven puanı düşmediği için panelin şüpheli işareti bunu yakalayamıyor. Burada anlam devreye girer."""
    dil = DIL_ADI.get(veri.get("dil"), veri.get("dil"))
    koru = ", ".join(veri.get("koru") or []) or "(yok)"
    sistem = (
        "Sen otomatik ses tanıma çıktısını düzelten titiz bir redaktörsün. Ses tanıma bazen sesçe "
        "yakın ama bağlama uymayan kelime yazar. Yalnız bu hataları bulursun; üslubu, dil bilgisini, "
        "noktalamayı ve konuşma dilini olduğu gibi bırakırsın. Emin olmadığın yere dokunmazsın."
    )
    satirlar = "\n".join(" ".join(f"[{s}]{k}" for s, k in c) for c in veri["cumleler"])
    kullanici = (
        f"Aşağıdaki {dil} metin bir videonun konuşmasından otomatik yazıya döküldü. Her kelimenin "
        "önünde köşeli parantez içinde sıra numarası var.\n\n"
        f"{satirlar}\n\n"
        "Bağlama göre açıkça yanlış duyulmuş kelimeleri bul. Örnek: bir restoran tanıtımında "
        "\"şefimizin özel tarifeleri\" büyük olasılıkla \"şefimizin özel tarifleri\"dir. Her düzeltme için değişen kelime aralığını (ilk ve son sıra numarası, ikisi de "
        "dahil), yerine gelecek metni ve kısa bir gerekçe ver. Yeni metin sesçe asıl söylenene yakın "
        "olmalı. Yazım tercihlerini, kısaltmaları, konuşma dilindeki eksik ekleri düzeltme; yalnız "
        f"anlamı bozan yanlış duyulmaları düzelt. Şu özel adlara dokunma: {koru}. "
        "Yanlış duyulmuş kelime yoksa boş liste döndür."
    )
    sema = {
        "type": "object",
        "properties": {
            "duzeltmeler": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "ilk": {"type": "integer"}, "son": {"type": "integer"},
                        "yeni": {"type": "string"}, "neden": {"type": "string"},
                    },
                    "required": ["ilk", "son", "yeni", "neden"],
                    "additionalProperties": False,
                },
            }
        },
        "required": ["duzeltmeler"],
        "additionalProperties": False,
    }
    return iste(sistem, kullanici, sema, effort="high")


def efekt_istemi(veri):
    """Efekt tarifini (herhangi bir dilde) ses efekti üreticisine uygun İngilizce tarife çevirir.
    Efekt modeli Türkçe tarifi anlamıyor ve yazıyı sesli okuyor; bu yüzden gerekli."""
    sistem = (
        "You turn a user's description of a sound effect, written in any language, into a short English prompt "
        "for a text-to-sound-effects model. Describe only the sound itself: its source, character, rhythm, "
        "texture and space (for example 'slow deep heartbeat, soft low thumps, steady rhythm'). "
        "Never ask for speech, voices, narration or words unless the user explicitly asks for a vocal sound. "
        "Keep it under 25 words. If the description is already a good English prompt, return it unchanged."
    )
    sema = {
        "type": "object",
        "properties": {"istem": {"type": "string", "description": "English sound-effect prompt"}},
        "required": ["istem"],
        "additionalProperties": False,
    }
    return iste(sistem, veri["metin"], sema, effort="low")


def main():
    p = argparse.ArgumentParser(description="Claude ile zenginleştirme, çeviri ve düzeltme önerisi.")
    p.add_argument("--is", dest="gorev", required=True, choices=["zenginlestir", "cevir", "duzelt", "dogrula", "efekt_istemi"])
    p.add_argument("--girdi", required=True)
    p.add_argument("--cikti", required=True)
    ayar = p.parse_args()

    def is_():
        veri = json.loads(Path(ayar.girdi).read_text(encoding="utf-8"))
        bildir("durum", mesaj="Claude'a soruluyor")
        sonuc = {"zenginlestir": zenginlestir, "cevir": cevir, "duzelt": duzelt, "dogrula": dogrula, "efekt_istemi": efekt_istemi}[ayar.gorev](veri)
        Path(ayar.cikti).write_text(json.dumps(sonuc, ensure_ascii=False, indent=1), encoding="utf-8")
        bildir("sonuc", dosya=ayar.cikti)

    calistir(is_)


if __name__ == "__main__":
    main()
