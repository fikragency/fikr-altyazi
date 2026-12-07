/*
 * Motor — Python betiklerini alt süreçte çalıştırır (motor/*.py).
 * Her stdout satırı bir JSON olay: durum / ilerleme / sonuc / hata.
 *
 *   cozumle.py   sesi kelime zamanlı yazıya döker (Whisper)
 *   cevir.py     yerel çeviri (MADLAD-400)
 *   claude_is.py Claude ile çeviri ve vurgu/emoji önerisi (API anahtarı gerekir)
 */
(function (kok) {
    "use strict";

    function geciciKlasor() {
        var path = kok.require("path"), fs = kok.require("fs"), os = kok.require("os");
        var k = path.join(process.env.LOCALAPPDATA || os.tmpdir(), "FikrAltyazi", "gecici");
        fs.mkdirSync(k, { recursive: true });
        return k;
    }

    /*
     * Motor iki yerde olabilir:
     *   geliştirme: panel klasörünün yanındaki motor/ (.venv ile)
     *   kurulu:     Windows %LOCALAPPDATA%/Programs/FikrAltyazi/motor, Mac /Library/Application Support/FikrAltyazi/motor
     *               (gömülü Python: motor/python)
     */
    function yollar() {
        var path = kok.require("path"), fs = kok.require("fs"), os = kok.require("os");
        var win = process.platform === "win32";
        var adaylar = [path.join(Kopru.kok, "..", "motor")];
        if (win) adaylar.push(path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Programs", "FikrAltyazi", "motor"));
        // Mac paketi sisteme kurar (/Library); elle kurulumda kullanıcı klasörü.
        else adaylar.push("/Library/Application Support/FikrAltyazi/motor",
                          path.join(os.homedir(), "Library", "Application Support", "FikrAltyazi", "motor"));
        var pythonlar = win ? [[".venv", "Scripts", "python.exe"], ["python", "python.exe"]]
                            : [[".venv", "bin", "python3"], ["python", "bin", "python3"]];
        for (var i = 0; i < adaylar.length; i++) {
            for (var j = 0; j < pythonlar.length; j++) {
                var py = path.join.apply(path, [adaylar[i]].concat(pythonlar[j]));
                if (fs.existsSync(py) && fs.existsSync(path.join(adaylar[i], "cozumle.py"))) return { motor: adaylar[i], python: py };
            }
        }
        return { motor: adaylar[adaylar.length - 1], python: null };
    }

    function geciciDosya(on, uzanti) {
        return kok.require("path").join(geciciKlasor(), on + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "." + uzanti);
    }

    /*
     * betik: "cozumle.py" gibi; arg: dizi; olay: her satır için; ortam: ek ortam değişkenleri.
     * Dönüş: Promise<sonuç dosyasının JSON içeriği>. calistirma.iptal() süreci durdurur.
     */
    function calistir(betik, arg, olay, ortam, calistirma) {
        var cp = kok.require("child_process"), fs = kok.require("fs"), path = kok.require("path");
        var y = yollar();
        if (!y.python) {
            return Promise.reject(new Error("Yapay zekâ motoru bulunamadı. Fikr Altyazı'yı yeniden kurmayı dene."));
        }
        calistirma = calistirma || {};
        return new Promise(function (coz, reddet) {
            var p = cp.spawn(y.python, [path.join(y.motor, betik)].concat(arg), {
                windowsHide: true,
                cwd: y.motor,
                env: Object.assign({}, process.env, { PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1" }, ortam || {})
            });
            var tampon = "", sonHata = "", bitti = false;
            calistirma.iptal = function () { bitti = true; p.kill(); reddet(new Error("İptal edildi")); };

            p.stdout.on("data", function (parca) {
                tampon += parca.toString("utf8");
                var satirlar = tampon.split(/\r?\n/);
                tampon = satirlar.pop();
                satirlar.forEach(function (s) {
                    if (!s.trim()) return;
                    var o;
                    try { o = JSON.parse(s); } catch (e) { return; }
                    if (olay) olay(o);
                    if (o.tur === "hata") sonHata = o.mesaj;
                    if (o.tur === "sonuc" && !bitti) {
                        bitti = true;
                        // Büyük sonuçlar dosyayla gelir; küçükler (kurulum durumu) satırın kendisinde.
                        if (!o.dosya) return coz(o);
                        try { coz(JSON.parse(fs.readFileSync(o.dosya, "utf8"))); }
                        catch (e) { reddet(e); }
                    }
                });
            });
            // stderr'e kütüphane uyarıları düşer; yalnızca son satırı hata açıklaması için tut.
            p.stderr.on("data", function (parca) {
                var s = parca.toString("utf8").trim();
                if (s) sonHata = sonHata || s.split(/\r?\n/).pop();
            });
            p.on("error", function (e) { if (!bitti) { bitti = true; reddet(e); } });
            p.on("close", function (kodu) {
                if (!bitti) { bitti = true; reddet(new Error(sonHata || ("Motor " + kodu + " koduyla kapandı"))); }
            });
        });
    }

    // ---------------------------------------------------------------- tarayıcı önizlemesi (sahne)

    function sahneBekle(olay, sonuc) {
        return new Promise(function (coz) {
            var y = 0;
            var z = setInterval(function () {
                y += 9 + Math.random() * 12;
                if (y < 100) { olay({ tur: "ilerleme", yuzde: y }); return; }
                clearInterval(z);
                coz(sonuc());
            }, 220);
        });
    }

    // ---------------------------------------------------------------- işler

    // ayar: {girdi, dil, model, sozluk, baslangic, bitis}
    function cozumle(ayar, olay) {
        if (Kopru.sahne) {
            olay({ tur: "durum", mesaj: "Yazıya dökülüyor" });
            return sahneBekle(olay, function () { return fetch("../test/film.json").then(function (r) { return r.json(); }); });
        }
        var arg = ["--girdi", ayar.girdi, "--cikti", geciciDosya("dokum", "json"), "--dil", ayar.dil || "tr",
            "--model", ayar.model || "large-v3"];
        if (ayar.sozluk) arg.push("--sozluk", ayar.sozluk);
        if (ayar.baslangic) arg.push("--baslangic", String(ayar.baslangic));
        if (ayar.bitis) arg.push("--bitis", String(ayar.bitis));
        return calistir("cozumle.py", arg, olay, null, ayar);
    }

    // Yerel çeviri. kelimeler: [{m,b,s}], hedef: "en" ...; koru: özel adlar (virgüllü)
    function cevir(kelimeler, kaynakDil, hedef, koru, olay, calistirma) {
        if (Kopru.sahne) {
            return sahneBekle(olay, function () { return fetch("../test/film-" + hedef + ".json").then(function (r) { return r.json(); }); });
        }
        var fs = kok.require("fs"), girdi = geciciDosya("cevir-girdi", "json");
        fs.writeFileSync(girdi, JSON.stringify({ dil: kaynakDil, kelimeler: kelimeler }), "utf8");
        var arg = ["--girdi", girdi, "--hedef", hedef, "--cikti", geciciDosya("ceviri", "json")];
        if (koru) arg.push("--koru", koru);
        return calistir("cevir.py", arg, olay, null, calistirma);
    }

    // Claude işleri. is: "zenginlestir" | "cevir"; anahtar yalnız ortam değişkeniyle geçer.
    function claude(is, veri, anahtar, olay) {
        if (Kopru.sahne) return Promise.reject(new Error("Claude yalnızca AE içinde çalışır."));
        var fs = kok.require("fs"), girdi = geciciDosya("claude-girdi", "json");
        fs.writeFileSync(girdi, JSON.stringify(veri), "utf8");
        return calistir("claude_is.py", ["--is", is, "--girdi", girdi, "--cikti", geciciDosya("claude", "json")],
            olay, anahtar ? { ANTHROPIC_API_KEY: anahtar } : null);
    }

    // ElevenLabs (motor/eleven.py). Anahtar yalnız ortam değişkeniyle geçer.
    function eleven(is, veri, anahtar, olay) {
        if (Kopru.sahne) return Promise.reject(new Error("ElevenLabs yalnızca AE içinde çalışır."));
        var ortam = { ELEVENLABS_API_KEY: anahtar || "" };
        if (is === "hesap") return calistir("eleven.py", ["hesap"], olay, ortam);
        if (is === "efekt") return calistir("eleven.py", ["efekt", "--metin", veri.metin, "--sure", String(veri.sure || 0), "--cikti", veri.cikti], olay, ortam);
        var fs = kok.require("fs"), girdi = geciciDosya("eleven-girdi", "json");
        fs.writeFileSync(girdi, JSON.stringify(veri), "utf8");
        return calistir("eleven.py", ["seslendir", "--girdi", girdi, "--cikti", geciciDosya("eleven", "json")], olay, ortam);
    }

    // Kalıcı kullanıcı klasörü (seslendirmeler ve efekt sesleri): AE projesi bu dosyalara bağlanır,
    // geçici klasöre konursa temizlikte silinip projede "eksik dosya" olur.
    function kullaniciKlasoru(alt) {
        var path = kok.require("path"), fs = kok.require("fs"), os = kok.require("os");
        var kok_ = process.platform === "win32"
            ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "FikrAltyazi")
            : path.join(os.homedir(), "Library", "Application Support", "FikrAltyazi");
        var k = path.join(kok_, alt);
        fs.mkdirSync(k, { recursive: true });
        return k;
    }

    function bipDosyasi() {
        return kok.require("path").join(Kopru.kok, "ses", "bip.wav");
    }

    // İlk kurulum: durum, NVIDIA hızlandırması, model indirme (motor/kur.py).
    function kurulumDurumu() {
        if (Kopru.sahne) {
            return Promise.resolve({ platform: "Windows", nvidia: true, gpu: false, modeller: { "large-v3": false, "large-v3-turbo": false, "madlad400-3b": false }, bosAlanGB: 120 });
        }
        if (!yollar().python) return Promise.resolve(null);
        return calistir("kur.py", ["durum"]).then(function (o) { return o.durum; });
    }

    function kur(is, ad, olay, calistirma) {
        if (Kopru.sahne) return sahneBekle(olay, function () { return {}; });
        return calistir("kur.py", ad ? [is, "--ad", ad] : [is], olay, null, calistirma);
    }

    kok.Motor = {
        cozumle: cozumle, cevir: cevir, claude: claude, bipDosyasi: bipDosyasi,
        kurulumDurumu: kurulumDurumu, kur: kur, eleven: eleven, kullaniciKlasoru: kullaniciKlasoru,
        geciciKlasor: function () { return Kopru.sahne ? "" : geciciKlasor(); }
    };
})(window);
