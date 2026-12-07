# Katkı ve geliştirme / Contributing and development

## Yapı / Layout

| Klasör | Ne |
|---|---|
| `panel/` | After Effects paneli (CEP): `index.html`, `js/`, `jsx/` (AE betikleri), `css/`, `emoji/`, `ses/` |
| `motor/` | Python motoru: `cozumle.py` (Whisper), `cevir.py` (MADLAD-400), `claude_is.py`, `eleven.py`, `kur.py` (model indirme) |
| `paketle/` | Windows kurulum dosyası (`paketle.js` + Inno Setup), Mac paketi (`mac/`) |

## Geliştirme ortamı / Dev setup (Windows)

1. Python 3.12 ile sanal ortam / virtual env:
   `py -3.12 -m venv motor\.venv` → `motor\.venv\Scripts\pip install -r motor\requirements.txt`
2. Modeller / models: `motor\.venv\Scripts\python motor\kur.py` (≈8 GB → `motor/modeller/`, `motor/gpu/`).
3. Paneli AE'de imzasız açmak için CEP hata ayıklama modu / enable CEP debug mode:
   `reg add HKCU\Software\Adobe\CSXS.11 /v PlayerDebugMode /t REG_SZ /d 1 /f`
   ve `panel/` klasörünü `%APPDATA%\Adobe\CEP\extensions\com.fikr.altyazi` olarak bağla / link it there.

## Kurulum dosyası üretmek / Building the installer

`node paketle/paketle.js` şunları ister / needs (depoda yok / not in the repo):

- `paketle/araclar/ZXPSignCmd.exe` (Adobe CEP-Resources)
- `paketle/araclar/inno/ISCC.exe` (Inno Setup 6)
- `paketle/araclar/python-3.12.10-embed-amd64.zip` (python.org, "Windows embeddable package")
- `paketle/imza/fikr-altyazi.p12` + `paketle/imza/sifre.txt`: **kendi** sertifikan / your **own** certificate:
  `ZXPSignCmd -selfSignedCert TR KO Ad "Ad" <şifre> paketle/imza/fikr-altyazi.p12`

Resmî sürümler yalnızca bu deponun Releases sayfasından, Fikr Agency'nin sertifikasıyla çıkar.
Official releases come only from this repository's Releases page, signed by Fikr Agency.

## Kurallar / Guidelines

- Kod, değişken ve arayüz metni Türkçe; yorumlar Türkçe ya da İngilizce olabilir.
  Code identifiers and UI text are Turkish; comments may be Turkish or English.
- Türkçe büyük harf tuzağı: `toUpperCase()` yerine `toLocaleUpperCase("tr")` (`i` → `İ`).
- Arapça metinde paragraf yönü sağdan sola, harf aralığı 0.
- Değişikliğini gerçek bir AE projesinde dene; kişisel ya da müşteri dosyası ekleme.
  Test in a real AE project; never commit personal or client media.
- API anahtarı, sertifika, şifre asla depoya girmez. / Never commit keys, certificates or passwords.
