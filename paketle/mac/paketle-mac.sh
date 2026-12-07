#!/bin/bash
# Fikr Altyazı — Mac kurulum paketi (.pkg) üretir. Bir Mac'te çalıştırılır:
#
#   bash paketle/mac/paketle-mac.sh        (altyazi/ klasöründen)
#
# Çıktı: dist/mac/FikrAltyazi-<sürüm>-mac-<arm64|x86_64>.pkg
#
# Kurulan yerler (tüm kullanıcılar, kurulumda Mac parolası sorulur):
#   /Library/Application Support/FikrAltyazi/motor                    gömülü Python + betikler
#   /Library/Application Support/Adobe/CEP/extensions/com.fikr.altyazi  imzalı panel
# Modeller ilk açılışta kullanıcının klasörüne iner (~/Library/Application Support/FikrAltyazi).
# Mac'te NVIDIA yok: işlem işlemcide (Apple Silicon'da hızlı model önerilir).
#
# Adobe, eklenti imzasının hedef platformda atılmasını istiyor; bu yüzden Windows'ta
# imzalanmış paket Mac'te kullanılmaz, imza burada yeniden atılır.
set -euo pipefail

KOK="$(cd "$(dirname "$0")/../.." && pwd)"
SURUM=$(sed -n 's/.*ExtensionBundleVersion="\([^"]*\)".*/\1/p' "$KOK/panel/CSXS/manifest.xml")
MIMARI=$(uname -m)
case "$MIMARI" in
  arm64)  UCLU="aarch64-apple-darwin" ;;
  x86_64) UCLU="x86_64-apple-darwin" ;;
  *) echo "Desteklenmeyen işlemci: $MIMARI"; exit 1 ;;
esac

ARAC="$KOK/paketle/mac/araclar"
IMZA="$KOK/paketle/mac/imza"
DIST="$KOK/dist/mac"
PKGKOK="$DIST/kok"
MOTOR="$PKGKOK/Library/Application Support/FikrAltyazi/motor"
UZANTI="$PKGKOK/Library/Application Support/Adobe/CEP/extensions/com.fikr.altyazi"

adim() { printf '\n== %s\n' "$1"; }

adim "Fikr Altyazı $SURUM ($MIMARI) paketleniyor"
rm -rf "$DIST"; mkdir -p "$MOTOR" "$UZANTI" "$ARAC" "$IMZA"

# ------------------------------------------------------------ 1. gömülü Python
adim "Python 3.12 (python-build-standalone)"
PY_TAR="$ARAC/python-$UCLU.tar.gz"
if [ ! -f "$PY_TAR" ]; then
  URL=$(curl -s https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest \
    | grep -o "https://[^\"]*cpython-3\.12\.[0-9]*+[0-9]*-$UCLU-install_only\.tar\.gz" | head -1)
  [ -n "$URL" ] || { echo "Python indirme adresi bulunamadı"; exit 1; }
  echo "$URL"
  curl -L --fail -o "$PY_TAR" "$URL"
fi
tar -xzf "$PY_TAR" -C "$MOTOR"          # motor/python/…
PY="$MOTOR/python/bin/python3"

adim "Paketler"
"$PY" -m pip install --quiet --disable-pip-version-check --no-compile faster-whisper sentencepiece anthropic
cp "$KOK"/motor/{ortak,cozumle,cevir,claude_is,kur,eleven}.py "$MOTOR/"

# ------------------------------------------------------------ 2. panel imzası
adim "Panel imzalanıyor"
ZXP_ARAC="$ARAC/ZXPSignCmd"
if [ ! -x "$ZXP_ARAC" ]; then
  curl -L --fail -o "$ZXP_ARAC" https://raw.githubusercontent.com/Adobe-CEP/CEP-Resources/master/ZXPSignCMD/4.1.3/macOS/ZXPSignCmd
  chmod +x "$ZXP_ARAC"
  xattr -d com.apple.quarantine "$ZXP_ARAC" 2>/dev/null || true
fi
if [ ! -f "$IMZA/fikr-altyazi.p12" ]; then
  SIFRE=$(openssl rand -base64 18 | tr -d '/+=')
  printf '%s' "$SIFRE" > "$IMZA/sifre.txt"
  "$ZXP_ARAC" -selfSignedCert TR Konya "Fikr Agency" "Fikr Altyazi" "$SIFRE" "$IMZA/fikr-altyazi.p12" -validityDays 3650
fi
SIFRE=$(cat "$IMZA/sifre.txt")
HAM="$DIST/panel-imzasiz"
rsync -a --exclude '.debug' --exclude '.DS_Store' --exclude '__MACOSX' "$KOK/panel/" "$HAM/"
if find "$HAM" -type l | grep -q .; then echo "Panelde sembolik bağlantı var; imza bozulur."; exit 1; fi
ZXP="$DIST/FikrAltyazi-$SURUM-mac.zxp"
"$ZXP_ARAC" -sign "$HAM" "$ZXP" "$IMZA/fikr-altyazi.p12" "$SIFRE" -tsa http://timestamp.digicert.com \
  || "$ZXP_ARAC" -sign "$HAM" "$ZXP" "$IMZA/fikr-altyazi.p12" "$SIFRE"
"$ZXP_ARAC" -verify "$ZXP"
unzip -q "$ZXP" -d "$UZANTI"
rm -rf "$HAM"

# ------------------------------------------------------------ 3. duman testi
adim "Duman testi"
FIKR_ALTYAZI_MODELLER="$DIST/model-testi" "$PY" "$MOTOR/kur.py" durum

# ------------------------------------------------------------ 4. .pkg
adim "Kurulum paketi"
PKG="$DIST/FikrAltyazi-$SURUM-mac-$MIMARI.pkg"
pkgbuild --root "$PKGKOK" --identifier com.fikr.altyazi --version "$SURUM" \
  --install-location / --scripts "$KOK/paketle/mac/betikler" "$PKG"
echo "hazır: $PKG ($(du -h "$PKG" | cut -f1))"
