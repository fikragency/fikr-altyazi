# Fikr Altyazı — Mac paketi

Mac paketi bir Mac'te üretilir. Adobe, eklenti imzasının hedef platformda atılmasını istiyor;
Apple'ın paket aracı `pkgbuild` de yalnız Mac'te var.

## Paketi üretmek

1. `altyazi/` klasörünü Mac'e kopyala (içindeki `motor/.venv`, `motor/modeller`, `motor/gpu`,
   `dist/` ve `paketle/araclar/` Windows'a özgü; kopyalamasan da olur).
2. Terminal'de:

   ```bash
   cd altyazi
   bash paketle/mac/paketle-mac.sh
   ```

3. Çıktı: `dist/mac/FikrAltyazi-<sürüm>-mac-arm64.pkg` (Apple Silicon) ya da `-x86_64.pkg`
   (Intel). Paket hangi Mac'te üretilirse o işlemci için olur.

Betik ilk çalıştırmada Python'u (python-build-standalone, ~20 MB) ve Adobe'nin imza aracını
(ZXPSignCmd, ~6 MB) indirir; imza sertifikasını `paketle/mac/imza/` altında oluşturur.
Bu klasörü sakla: sonraki sürümler aynı sertifikayla imzalanmalı.

## Kurmak

`.pkg` dosyasına çift tıkla. Apple imzalı olmadığı için macOS ilk seferde "açılamıyor" der:
**Sistem Ayarları › Gizlilik ve Güvenlik** altında "Yine de Aç"a bas (ya da dosyaya sağ tık › Aç).

Kurulumdan sonra After Effects'i aç: **Window › Extensions › Fikr Altyazı**. İlk açılışta panel
konuşma modelini indirmeyi önerir (Mac'te hızlı model, 1,6 GB).

## Herkese açık dağıtım için

- Apple Developer hesabı (yıllık 99 $) ile "Developer ID Installer" sertifikası alınır,
  paket `productsign` ile imzalanır ve `xcrun notarytool` ile Apple'a onaylatılır. O zaman
  "açılamıyor" uyarısı çıkmaz.
- Mac'te NVIDIA yok; döküm işlemcide yapılır. Apple Silicon'da hızlı model makul hızda çalışır.
