/*
 * Önizleme — stilin AE'de nasıl duracağını panelde canlı gösterir.
 * Birebir değil ama yakın: aynı yazı tipi, aynı oranlar (1080 kısa kenar ölçeği),
 * aynı vurgu mantığı. Kesin sonuç için AE'ye kurmak gerekir.
 */
(function (kok) {
    "use strict";

    var AGIRLIK = [
        [/thin|hairline/i, 100], [/extra ?light|ultra ?light/i, 200], [/light/i, 300],
        [/semi ?bold|demi ?bold/i, 600], [/extra ?bold|ultra ?bold|heavy/i, 800],
        [/black|ultra/i, 900], [/bold/i, 700], [/medium/i, 500]
    ];

    function agirlik(bicem) {
        for (var i = 0; i < AGIRLIK.length; i++) if (AGIRLIK[i][0].test(bicem)) return AGIRLIK[i][1];
        return 400;
    }

    // PostScript adından CSS yazı tipi tanımı. aileHaritasi: ps → [aile, biçem]
    function cssYazi(stil, aileHaritasi) {
        var k = aileHaritasi[stil.yaziTipi];
        var aile = k ? k[0] : stil.yaziTipi.split("-")[0];
        var bicem = k ? k[1] : (stil.yaziTipi.split("-")[1] || "Regular");
        return {
            aile: '"' + aile + " " + bicem + '", "' + aile + '", "' + stil.yaziTipi + '", sans-serif',
            agirlik: agirlik(bicem),
            italik: /italic|oblique/i.test(bicem)
        };
    }

    function rgb(r, a) {
        return "rgba(" + Math.round(r[0] * 255) + "," + Math.round(r[1] * 255) + "," + Math.round(r[2] * 255) + "," + (a === undefined ? 1 : a) + ")";
    }

    var BOSLUK = { normal: " ", genis: " ", cokGenis: " " };

    /*
     * Canlı sahne. kutu: .onizleme öğesi; yaziKutusu: .sahne-yazi öğesi.
     */
    function Sahne(kutu, yaziKutusu) {
        this.kutu = kutu;
        this.yazi = yaziKutusu;
        this.zamanlayici = null;
    }

    Sahne.prototype.ciz = function (stil, satirlar, oran, aileHaritasi) {
        var self = this;
        clearTimeout(this.zamanlayici);
        cancelAnimationFrame(this.kare);

        // Kompozisyon oranında kare: dikeyde yükseklik, yatayda genişlik sınırlı.
        var genislik = this.kutu.parentNode.clientWidth;
        var w, h;
        if (oran < 1) { h = Math.min(340, genislik * 1.25); w = h * oran; }
        else { w = genislik; h = w / oran; }
        this.kutu.style.width = w + "px";
        this.kutu.style.height = h + "px";
        var o = Math.min(w, h) / 1080; // stil ölçüleri 1080 kısa kenara göre

        var y = cssYazi(stil, aileHaritasi);
        var Y = this.yazi;
        Y.innerHTML = "";
        Y.style.fontFamily = y.aile;
        Y.style.fontWeight = y.agirlik;
        Y.style.fontStyle = y.italik ? "italic" : "normal";
        Y.style.fontSize = (stil.boyut * o) + "px";
        Y.style.lineHeight = (stil.satirAraligi || 1.15);
        Y.style.letterSpacing = ((stil.izleme || 0) / 1000) + "em";
        Y.style.color = rgb(stil.dolgu);
        Y.style.top = (stil.konum.y * 100) + "%";
        Y.style.transform = stil.dikeyHiza === "orta" ? "translateY(-50%)" : "translateY(-88%)";
        if (stil.golge && stil.golge.acik) {
            var gu = stil.golge.uzaklik * o * 0.7071;
            Y.style.filter = "drop-shadow(" + gu + "px " + gu + "px " + (stil.golge.yumusaklik * o * 0.5) + "px " + rgb(stil.golge.renk, stil.golge.opaklik / 100) + ")";
        } else Y.style.filter = "none";

        var bosluk = BOSLUK[stil.kelimeBoslugu] || " ";
        var kelimeler = [], bayraklar = [];
        if (stil.rtl) Y.style.direction = "rtl"; else Y.style.direction = "";
        satirlar.forEach(function (satir) {
            var s = document.createElement("span");
            s.className = "sahne-satir";
            satir.forEach(function (w, i) {
                var m = typeof w === "string" ? w : w.m;
                bayraklar.push(typeof w === "string" ? {} : w);
                if (i) s.appendChild(document.createTextNode(bosluk));
                var k = document.createElement("span");
                k.className = "sahne-kelime";
                // Kontur: arkada ayrı katman (AE'de "kontur dolgunun arkasında").
                if (stil.kontur && stil.kontur.acik && stil.kontur.kalinlik > 0) {
                    var kt = document.createElement("span");
                    kt.textContent = m;
                    kt.style.cssText = "position:absolute;left:0;top:0;z-index:-1;color:transparent;-webkit-text-stroke:" +
                        (stil.kontur.kalinlik * o) + "px " + rgb(stil.kontur.renk) + ";";
                    k.appendChild(kt);
                }
                var dolgu = document.createElement("span");
                dolgu.textContent = m;
                k.appendChild(dolgu);
                s.appendChild(k);
                kelimeler.push(k);
            });
            Y.appendChild(s);
        });

        // Altyazı kutusu
        var arka = null;
        if (stil.kutu.acik) {
            arka = document.createElement("span");
            arka.className = "sahne-arka";
            arka.style.background = rgb(stil.kutu.renk, stil.kutu.opaklik / 100);
            arka.style.borderRadius = (stil.kutu.kose * o) + "px";
            Y.appendChild(arka);
        }
        // Aktif kelime kutusu
        var akKutu = null, ak = stil.aktif;
        var kelimeTuru = stil.tur === "kelime";
        if (kelimeTuru && ak.acik && ak.kutu.acik) {
            akKutu = document.createElement("span");
            akKutu.className = "sahne-kutu";
            akKutu.style.background = rgb(ak.kutu.renk);
            akKutu.style.borderRadius = (ak.kutu.kose * o) + "px";
            Y.appendChild(akKutu);
        }

        var emojiEl = null, emojiSira = -1;
        if (stil.emoji && stil.emoji.acik) {
            bayraklar.forEach(function (b, i) { if (b.e && emojiSira < 0) emojiSira = i; });
            if (emojiSira >= 0) {
                emojiEl = document.createElement("i");
                emojiEl.className = "sahne-emoji";
                var boy = stil.boyut * o * stil.emoji.olcek / 100;
                emojiEl.style.width = emojiEl.style.height = boy + "px";
                emojiEl.style.backgroundImage = "url(emoji/" + Emoji.kodu(bayraklar[emojiSira].e) + ".png)";
                if (stil.emoji.konum === "alt") emojiEl.style.top = "calc(100% + " + boy * 0.1 + "px)";
                else emojiEl.style.top = (-boy * 1.1) + "px";
                Y.appendChild(emojiEl);
            }
        }

        function yerlestirArka() {
            if (!arka) return;
            var r = Y.getBoundingClientRect(), px = stil.kutu.dolguX * o, py = stil.kutu.dolguY * o;
            var sat = Y.querySelectorAll(".sahne-satir"), sol = Infinity, sag = -Infinity;
            sat.forEach(function (s) { var q = s.getBoundingClientRect(); sol = Math.min(sol, q.left); sag = Math.max(sag, q.right); });
            arka.style.left = (sol - r.left - px) + "px";
            arka.style.width = (sag - sol + 2 * px) + "px";
            arka.style.top = (-py + stil.boyut * o * 0.12) + "px";
            arka.style.height = (r.height + 2 * py - stil.boyut * o * 0.2) + "px";
        }
        yerlestirArka();

        // Zaman çizelgesi: her kelime 0,42 sn; sonunda kısa bekleme, sonra baştan.
        var ADIM = 420, BEKLE = 900;
        var toplam = kelimeler.length * ADIM + BEKLE;
        var basla = performance.now();

        function durum(n, gecen) {
            // Altyazı girişi
            var gi = Math.max(stil.giris.sure * 1000, 1);
            var x = Math.min(gecen / gi, 1);
            var ust = Y.style.transform.replace(/ scale\([^)]*\)| translateY\([^)]*px\)/g, "");
            var op = 1, sc = 1, ty = 0;
            if (stil.giris.tur === "solma") op = x;
            if (stil.giris.tur === "pop") { var c = 1.70158, e = 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); sc = 0.75 + 0.25 * e; op = Math.min(1, x * 3); }
            if (stil.giris.tur === "yukari") { ty = (1 - (1 - Math.pow(1 - x, 3))) * h * 0.025; op = x; }
            Y.style.opacity = op;
            Y.style.transform = ust + (sc !== 1 ? " scale(" + sc + ")" : "") + (ty ? " translateY(" + ty + "px)" : "");

            kelimeler.forEach(function (k, i) {
                var aktif = kelimeTuru && ak.acik && i === n;
                var gelecek = kelimeTuru && i > n;
                var vurgulu = stil.vurgu && stil.vurgu.acik && bayraklar[i].v;
                k.style.color = aktif && ak.renkAcik !== false ? rgb(ak.renk) : vurgulu ? rgb(stil.vurgu.renk) : "";
                var olcek = (aktif ? ak.olcek / 100 : 1) * (vurgulu ? stil.vurgu.olcek / 100 : 1);
                var kop = 1;
                if (gelecek) kop = stil.gelecek.mod === "gizle" ? 0 : stil.gelecek.mod === "soluk" ? stil.gelecek.opaklik / 100 : 1;
                if (kelimeTuru && stil.kelimeGiris.tur !== "yok" && i === n) {
                    var kx = Math.min((gecen - n * ADIM) / Math.max(stil.kelimeGiris.sure * 1000, 1), 1);
                    var c2 = 1.70158, e2 = 1 + (c2 + 1) * Math.pow(kx - 1, 3) + c2 * Math.pow(kx - 1, 2);
                    if (stil.kelimeGiris.tur === "pop") olcek *= 0.55 + 0.45 * e2;
                    else k.style.transform = "translateY(" + ((1 - e2) * stil.boyut * o * 0.35) + "px)";
                }
                k.style.opacity = kop;
                if (!(stil.kelimeGiris.tur === "yukari" && i === n)) k.style.transform = "scale(" + olcek + ")";
            });

            if (emojiEl) {
                // Satır stilinde kelime sırası yok; emoji yazının girişinden kısa süre sonra gelsin.
                var goster = kelimeTuru ? n >= emojiSira : gecen > 250;
                emojiEl.style.setProperty("--s", goster ? 1 : 0);
            }

            if (akKutu) {
                var hedef = kelimeler[Math.max(0, Math.min(n, kelimeler.length - 1))];
                var r = Y.getBoundingClientRect(), q = hedef.getBoundingClientRect();
                var px = ak.kutu.dolguX * o, py = ak.kutu.dolguY * o;
                // Kutu büyük harf yüksekliğini sarar; alt çıkıntılar taşar (AE ile aynı).
                var yaziBoy = stil.boyut * o;
                akKutu.style.left = (q.left - r.left - px) + "px";
                akKutu.style.width = (q.width + 2 * px) + "px";
                akKutu.style.top = (q.top - r.top + (q.height - yaziBoy) / 2 + yaziBoy * 0.12 - py) + "px";
                akKutu.style.height = (yaziBoy * 0.84 + 2 * py) + "px";
                akKutu.style.opacity = n >= 0 ? 1 : 0;
            }
        }

        function dongu(simdi) {
            var t = (simdi - basla) % toplam;
            var n = Math.min(Math.floor(t / ADIM), kelimeler.length - 1);
            durum(n, t);
            self.kare = requestAnimationFrame(dongu);
        }
        self.kare = requestAnimationFrame(dongu);
    };

    Sahne.prototype.durdur = function () { cancelAnimationFrame(this.kare); };

    // Stil kartındaki küçük örnek: iki kelime, ikincisi "konuşuluyor".
    function mini(stil, el, aileHaritasi) {
        var y = cssYazi(stil, aileHaritasi);
        var m1 = Paket.bicimle("Harika", stil, "tr"), m2 = Paket.bicimle("iş", stil, "tr");
        var boy = stil.tur === "kelime" ? 14 : 12;
        // Kontur ayrı katmanda, yazının arkasında. AE panelinin Chromium'u "paint-order" tanımıyor;
        // aynı öğede kontur harfin üstüne çiziliyor ve harfler çizik gibi görünüyordu.
        var konturKalin = stil.kontur && stil.kontur.acik && stil.kontur.kalinlik > 0
            ? Math.max(1.5, stil.kontur.kalinlik * boy / stil.boyut) : 0;
        function katmanli(metin) {
            if (!konturKalin) return metin;
            return '<span style="position:relative;display:inline-block">' +
                '<span style="position:absolute;left:0;top:0;color:transparent;-webkit-text-stroke:' +
                konturKalin + "px " + rgb(stil.kontur.renk) + '">' + metin + "</span>" +
                '<span style="position:relative">' + metin + "</span></span>";
        }
        var kontur = "";
        var ak = stil.aktif, kelime = stil.tur === "kelime" && ak.acik;
        var ikinci = "";
        if (kelime && ak.kutu.acik) ikinci = "background:" + rgb(ak.kutu.renk) + ";border-radius:4px;padding:0 3px;";
        if (kelime && ak.renkAcik !== false) ikinci += "color:" + rgb(ak.renk) + ";";
        var arka = stil.kutu.acik ? "background:" + rgb(stil.kutu.renk, stil.kutu.opaklik / 100) + ";padding:2px 6px;border-radius:4px;" : "";
        el.innerHTML = '<span style="' + arka + 'font-family:' + y.aile.replace(/"/g, "'") + ';font-weight:' + y.agirlik +
            ';font-size:' + boy + 'px;color:' + rgb(stil.dolgu) + ';' + kontur + '">' +
            katmanli(m1) + '&nbsp;<span style="display:inline-block;' + ikinci + '">' + katmanli(m2) + '</span></span>';
    }

    kok.Onizleme = { Sahne: Sahne, mini: mini, rgb: rgb, cssYazi: cssYazi };
})(window);
