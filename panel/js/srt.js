/*
 * SRT — altyazıyı dışa ver, dışarıdan al.
 * İçe alınan SRT'de kelime zamanı yok: altyazının süresi kelimelere uzunluklarıyla orantılı
 * dağıtılır. Klasik stilde bu görünmez; reels vurgusunda yaklaşık kalır.
 */
(function (kok, fabrika) {
    // CEP'te Node açıkken module de tanımlı; pencere varsa ona yaz, yoksa (test) Node.
    if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = fabrika();
    else kok.Srt = fabrika();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    function zaman(t) {
        var ms = Math.round(t * 1000);
        function iki(n, u) { n = String(n); while (n.length < (u || 2)) n = "0" + n; return n; }
        return iki(Math.floor(ms / 3600000)) + ":" + iki(Math.floor(ms / 60000) % 60) + ":" +
            iki(Math.floor(ms / 1000) % 60) + "," + iki(ms % 1000, 3);
    }

    function saniye(s) {
        var m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(s);
        return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000 : 0;
    }

    // altyazilar: [{b, s, satirlar: [["kelime", ...], ...]}] — metin hâli
    function yaz(altyazilar) {
        return altyazilar.map(function (a, i) {
            return (i + 1) + "\n" + zaman(a.b) + " --> " + zaman(a.s) + "\n" +
                a.satirlar.map(function (s) { return s.join(" "); }).join("\n");
        }).join("\n\n") + "\n";
    }

    // Dönüş: {kelimeler: [{m,b,s,g}], gruplar: [[ilk, son], ...]}
    function oku(metin) {
        var kelimeler = [], gruplar = [];
        metin.replace(/\r/g, "").replace(/^﻿/, "").split(/\n\s*\n/).forEach(function (blok) {
            var satirlar = blok.trim().split("\n");
            var zi = satirlar.findIndex(function (s) { return s.indexOf("-->") > 0; });
            if (zi < 0) return;
            var p = satirlar[zi].split("-->");
            var b = saniye(p[0]), s = saniye(p[1]);
            var sozler = satirlar.slice(zi + 1).join(" ").replace(/<[^>]+>/g, "").split(/\s+/).filter(Boolean);
            if (!sozler.length) return;
            var toplam = sozler.reduce(function (t, w) { return t + w.length + 1; }, 0);
            var t = b, ilk = kelimeler.length;
            sozler.forEach(function (w) {
                var d = (s - b) * (w.length + 1) / toplam;
                kelimeler.push({ m: w, b: Math.round(t * 1000) / 1000, s: Math.round((t + d) * 1000) / 1000, g: 1 });
                t += d;
            });
            gruplar.push([ilk, kelimeler.length - 1]);
        });
        return { kelimeler: kelimeler, gruplar: gruplar };
    }

    return { yaz: yaz, oku: oku, zaman: zaman };
});
