# Fikr Altyazı

**After Effects için ücretsiz, otomatik altyazı. Bilgisayarında çalışır; hesap, abonelik, internet gerekmez.**

▶ **[Tanıtım videosunu YouTube'da izle](https://youtu.be/sW0M-8Ss5K8)** (1:31) · [English](README.md)

![Fikr Altyazı: yazıya dök, düzelt, stil seç, kompozisyona ekle](docs/demo.gif)

Videonu seç, "Yazıya dök"e bas: konuşma yazıya dökülür, kelime kelime zamanlanır ve hazır stilli altyazı
katmanları kompozisyonuna yerleşir. İstersen başka dile çevirir, anahtar kelimeleri vurgular, emoji ve
sansür ekler.

- **Ücretsiz ve yerel.** Konuşmayı tanıma (Whisper) ve çeviri (MADLAD-400) senin bilgisayarında çalışır.
  Sesin hiçbir yere gönderilmez.
- **Türkçe, Arapça ve daha fazlası.** Whisper 99 dili tanır; çeviri 400'den fazla dile yapılır.
  Arapça sağdan sola doğru dizilir.
- **Reels'e hazır stiller.** Konuşulan kelimeyi parlatan reels stili, kutulu, sade ve daha fazlası.
  Yazı, renk, hareket ve yerleşim panelden ayarlanır.
- **İstersen daha fazlası.** Kendi Claude ya da ElevenLabs hesabını bağlarsan daha akıllı çeviri ve
  öneriler, seslendirme ve efekt sesleri de gelir. Bağlamazsan hiçbir şey eksik kalmaz.

---

## 1. Doğrudan kur, kullan

Hiçbir anahtar, hesap ya da ayar gerekmez.

**Gerekenler**

- Windows 10 ya da 11 (64 bit)
- After Effects 2022 ya da daha yenisi
- Diskte yaklaşık 8 GB boş yer (yapay zekâ modelleri için)
- NVIDIA ekran kartı *önerilir*. Yoksa da çalışır, yalnızca daha yavaş.

**Kurulum**

1. [Sürümler](../../releases) sayfasından `FikrAltyazi-Kurulum-<sürüm>.exe` dosyasını indir.
2. Çalıştır. Yönetici izni istemez.
   Windows "bilinmeyen yayıncı" uyarısı verirse **Ek bilgi › Yine de çalıştır**'a bas.
3. After Effects'i aç: **Window › Extensions › Fikr Altyazı**.
4. İlk açılışta panel modelleri indirir (yaklaşık 8 GB, bir kez). Bitince hazırsın.

**Kullanım**

1. Kompozisyonunu aç, **Döküm** sekmesinde dili seç, **Yazıya dök**'e bas.
2. **Metin** sekmesinde yanlış kelimenin satırına çift tıklayıp düzelt, istersen çeviri dili ekle.
3. **Stil** sekmesinden görünümü seç, **Kompozisyona ekle**'ye bas. Altyazılar katman olarak yerleşir.

İpucu: Marka ve yer adlarını Döküm sekmesindeki kutuya virgülle yazarsan yapay zekâ onları doğru yazmaya
çalışır.

---

## 2. İstersen: Claude ve ElevenLabs bağlantısı

İkisi de **isteğe bağlıdır** ve **kendi hesabınla** çalışır. Anahtarın yalnızca senin bilgisayarında
saklanır ve yalnızca ilgili servise gider. Harcama senin hesabından düşer; bize hiçbir şey gelmez.

### Claude: daha akıllı çeviri ve öneriler

Ne kazandırır: Yerel model bir kelimeyi emin bir şekilde yanlış duyduğunda bunu yakalar ve düzeltir.
Çeviride bağlamı anlar, özel adları korur. Vurgulanacak anahtar kelimeyi ve emojiyi önerir.
Claude'a yalnızca **metin** gider, ses gitmez. 2 dakikalık bir video birkaç sent tutar.

1. [console.anthropic.com](https://console.anthropic.com)'da hesap aç.
2. **Billing** bölümünden hesabına kredi yükle.
3. **API Keys › Create Key** ile bir anahtar oluştur ve kopyala (`sk-ant-` ile başlar).
4. Panelde **Efekt** sekmesi › **Claude ile daha iyi** bölümünü aç, anahtarı yapıştır, **Kaydet**'e bas.
5. Durum "bağlı" olunca **Önerilerde kullan**'ı aç.

### ElevenLabs: seslendirme ve efekt sesleri

Ne kazandırır: Metni doğal bir sesle okutur, "pop", "whoosh", "ding" gibi efekt sesleri üretir. Seçtiğin
ses her altyazıda, emojide ya da anahtar kelimede kendiliğinden çalabilir. Önce dinlersin, beğendiğini
zaman imlecinin olduğu yere eklersin.

1. [elevenlabs.io](https://elevenlabs.io)'da hesap aç.
2. **Profil › API Keys**'ten bir anahtar oluştur ve kopyala.
3. Panelde **Ses** sekmesine anahtarı yapıştır, **Kaydet**'e bas.

Harcama ElevenLabs hesabındaki karakter kredisinden düşer.

---

## Kaldırma

**Ayarlar › Uygulamalar › Fikr Altyazı (After Effects) › Kaldır.** İndirilen modeller de silinir.

## Katkı

Hata bildirimi, yeni dil, yeni stil, Mac sürümü: hepsine açığız. Bir [konu](../../issues) aç ya da
doğrudan değişiklik gönder.

## Lisans

Kod [GPL-3.0](LICENSE) lisanslıdır: özgürce kullanabilir, inceleyebilir, değiştirebilirsin. Değiştirip
dağıtan, kendi sürümünü de aynı lisansla ve kaynak koduyla birlikte açmak, telif notunu korumak zorundadır.
Kapalı bir ürüne çevrilip satılamaz.

"Fikr Altyazı" adı ve logosu lisansa dahil değildir. Değiştirilmiş sürümler başka bir adla dağıtılmalıdır.
Ayrıntı: [MARKA.md](MARKA.md).

Kullanılan modeller ve varlıkların kendi lisansları vardır: Whisper ve faster-whisper (MIT),
MADLAD-400 (Apache 2.0), Microsoft Fluent Emoji (MIT).

Güvenlik açığı bulduysan herkese açık konu açma, [SECURITY.md](SECURITY.md)'deki yolu izle.

[Fikr Agency](https://fikragency.com) tarafından geliştirildi.
