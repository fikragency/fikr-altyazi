# Fikr Altyazı

**Free, automatic captions for After Effects. Runs on your own computer: no account, no subscription, no internet needed.**

▶ **[Watch the intro video on YouTube](https://youtu.be/sW0M-8Ss5K8)** (1:31, English captions) · [Türkçe](BENIOKU.md)

![Fikr Altyazı: transcribe, fix, pick a style, add to the composition](docs/demo.gif)

Pick your footage and press **Yazıya dök** (Transcribe): speech becomes text, timed word by word, and styled caption
layers land in your composition. Optionally translate them, highlight keywords, add emoji and bleeps.

- **Free and local.** Speech recognition (Whisper) and translation (MADLAD-400) run on your machine.
  Your audio never leaves it.
- **Turkish, Arabic and many more.** Whisper recognises 99 languages; translation covers 400+.
  Arabic is laid out right to left.
- **Reels-ready styles.** Spoken-word highlight, boxed, minimal and more. Font, colour, motion and
  layout are all set from the panel.
- **More if you want it.** Connect your own Claude or ElevenLabs account for smarter translation and
  suggestions, voice-over and sound effects. Skip it and nothing is missing.

---

## 1. Install and use

No keys, accounts or setup.

**Requirements**

- Windows 10 or 11 (64-bit)
- After Effects 2022 or newer
- About 8 GB free disk space (for the AI models)
- An NVIDIA GPU is *recommended*. Without one it still works, only slower.

**Install**

1. Download `FikrAltyazi-Kurulum-<version>.exe` from [Releases](../../releases).
2. Run it. No admin rights needed.
   If Windows warns about an unknown publisher, click **More info › Run anyway**.
3. In After Effects: **Window › Extensions › Fikr Altyazı**.
4. On first launch the panel downloads the models (about 8 GB, once). Then you're ready.

**Use**

1. Open your composition, pick the language on the **Döküm** (Transcribe) tab, press **Yazıya dök**.
2. On the **Metin** (Text) tab, double-click a line to fix a wrong word; add a translation language if you like.
3. Pick a look on the **Stil** (Style) tab and press **Kompozisyona ekle** (Add to composition). Captions land as a layer.

Tip: type brand and place names, comma separated, in the box on the Transcribe tab and the model will
try to spell them correctly.

> The panel interface is in Turkish for now. An English interface is a good first contribution.

---

## 2. Optional: connect Claude and ElevenLabs

Both are **optional** and run on **your own account**. Your key is stored only on your computer and
sent only to that service. Usage is billed to you; nothing goes through us.

### Claude: smarter translation and suggestions

What you get: catches words the local model confidently misheard and fixes them; context-aware
translation that keeps proper names intact; keyword and emoji suggestions. Only **text** is sent to
Claude, never audio. A 2-minute video costs a few cents.

1. Create an account at [console.anthropic.com](https://console.anthropic.com).
2. Add credit under **Billing**.
3. **API Keys › Create Key**, then copy it (it starts with `sk-ant-`).
4. In the panel open **Efekt** (Effects) › **Claude ile daha iyi**, paste the key, press **Kaydet** (Save).
5. Once it shows connected, turn on **Önerilerde kullan** (Use for suggestions).

### ElevenLabs: voice-over and sound effects

What you get: natural voice-over from your text, and generated sound effects like "pop", "whoosh",
"ding". A chosen sound can play automatically on every caption, emoji or keyword. Preview first, then
drop what you like at the playhead.

1. Create an account at [elevenlabs.io](https://elevenlabs.io).
2. **Profile › API Keys**: create a key and copy it.
3. Paste it on the panel's **Ses** (Sound) tab and press **Kaydet** (Save).

Usage comes out of your ElevenLabs character credits.

---

## Uninstall

**Settings › Apps › Fikr Altyazı (After Effects) › Uninstall.** Downloaded models are removed too.

## Contributing

Bug reports, new languages, new styles, an English interface, a Mac build: all welcome.
Open an [issue](../../issues) or send a pull request.

## License

The code is licensed under [GPL-3.0](LICENSE): use, study and modify it freely. Anyone who distributes a
modified version must release it under the same license with its source code, and keep the copyright
notice. It cannot be turned into a closed product.

The "Fikr Altyazı" name and logo are not covered by the license. Modified versions must be distributed
under a different name. See [MARKA.md](MARKA.md).

Models and assets carry their own licenses: Whisper and faster-whisper (MIT), MADLAD-400 (Apache 2.0),
Microsoft Fluent Emoji (MIT).

Found a security issue? Please don't open a public issue; follow [SECURITY.md](SECURITY.md).

Made by [Fikr Agency](https://fikragency.com).
