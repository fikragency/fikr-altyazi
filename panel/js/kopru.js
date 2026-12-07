/*
 * Köprü — panel ile AE (ExtendScript) ve Node arasındaki tek geçiş noktası.
 *
 * AE içinde: window.__adobe_cep__ ve require var.
 * Tarayıcıda (tasarım önizlemesi): ikisi de yok; örnek veriyle "sahne" kipinde çalışır,
 * böylece arayüz AE açmadan tasarlanıp denenebilir.
 */
(function (kok) {
    "use strict";

    var cep = kok.__adobe_cep__;
    var nodeVar = typeof kok.require === "function";
    var sahne = !cep;

    function jsxDize(s) { return JSON.stringify(String(s)); }

    // evalScript → Promise; dönen JSON'u çözer, {tamam:false} ise hata fırlatır.
    function ae(ifade) {
        return new Promise(function (coz, reddet) {
            cep.evalScript(ifade, function (sonuc) {
                if (sonuc === "EvalScript error.") return reddet(new Error("AE betiği çalıştıramadı: " + ifade.slice(0, 60)));
                var v;
                try { v = JSON.parse(sonuc); } catch (e) { return reddet(new Error("AE'den beklenmeyen yanıt: " + String(sonuc).slice(0, 120))); }
                if (v && v.tamam === false) return reddet(new Error(v.mesaj || "AE hatası"));
                coz(v);
            });
        });
    }

    function uzantiKoku() {
        if (sahne) return "";
        var yol = cep.getSystemPath("extension");
        // "file:///C:/..." (Windows) ya da "file:///Users/..." (Mac): Mac'te baştaki "/" kalmalı.
        yol = decodeURIComponent(yol.replace(/^file:\/\//, ""));
        if (/^\/[A-Za-z]:/.test(yol)) yol = yol.slice(1);
        if (nodeVar) {
            // Uzantı klasörü proje klasörüne bağlantı (junction); motor gerçek yolun yanında.
            try { yol = kok.require("fs").realpathSync(yol); } catch (e) { /* olduğu gibi */ }
        }
        return yol;
    }

    // ---------------------------------------------------------------- sahne (tarayıcı) verisi

    var SAHNE_FONTLAR = [
        ["Montserrat", [["SemiBold", "Montserrat-SemiBold"], ["Bold", "Montserrat-Bold"], ["ExtraBold", "Montserrat-ExtraBold"], ["Black", "Montserrat-Black"]]],
        ["Gilroy", [["ExtraBold", "Gilroy-ExtraBold"]]],
        ["Bebas Neue", [["Regular", "BebasNeue-Regular"]]],
        ["Archivo Black", [["Regular", "ArchivoBlack-Regular"]]]
    ];

    function bekle(ms) { return new Promise(function (c) { setTimeout(c, ms); }); }

    var Kopru = {
        sahne: sahne,
        node: nodeVar,
        kok: uzantiKoku(),

        // AE tarafına kurucu ve yardımcıları yükler. Yol panelden verilir: panel motorunda
        // $.fileName dosya yolu yerine bir sayı döndürüyor, jsx kendi klasörünü bulamıyor.
        yukle: function () {
            if (sahne) return Promise.resolve();
            var jsx = Kopru.kok.replace(/\\/g, "/") + "/jsx/";
            var ifade = "try{$.evalFile(new File(" + jsxDize(jsx + "kurucu.jsx") + "));" +
                "$.evalFile(new File(" + jsxDize(jsx + "ae.jsx") + "));'{\"tamam\":true}'}" +
                "catch(e){'{\"tamam\":false,\"mesaj\":\"'+String(e).replace(/\"/g,\"'\")+'\"}'}";
            return ae(ifade);
        },

        durum: function () {
            if (sahne) {
                return Promise.resolve({
                    tamam: true, surum: "0.1.0", kurulu: false,
                    comp: { kimlik: 1, ad: "Tanıtım Filmi", genislik: 1080, yukseklik: 1920, fps: 25, sure: 140, calismaBas: 0, calismaSure: 140 },
                    secim: { ad: "tanitim-filmi.mp4", sira: 2, sesVar: true, dosya: "C:/ornek.mp4", baslangic: 0, giris: 0, cikis: 138.8, esneme: 100 }
                });
            }
            return ae("FikrAltyazi.durum()");
        },

        kayitliDurum: function () {
            if (sahne) return Promise.resolve({ tamam: true, durum: "" });
            return ae("FikrAltyazi.kayitliDurum()");
        },

        yazitipleri: function () {
            if (sahne) return Promise.resolve({ tamam: true, aileler: SAHNE_FONTLAR });
            return ae("FikrAltyazi.yazitipleri()");
        },

        yaziTipiDosyasi: function (ps) {
            if (sahne) return Promise.resolve({ tamam: true, yer: "" });
            return ae("FikrAltyazi.yaziTipiDosyasi(" + jsxDize(ps) + ")");
        },

        zamanaGit: function (t) {
            if (sahne) return Promise.resolve();
            return ae("FikrAltyazi.zamanaGit(" + Number(t) + ")");
        },

        sesiDisaAktar: function (hedef, calismaAlani) {
            var kip = calismaAlani === "secili" ? '"secili"' : calismaAlani ? "true" : "false";
            return ae("FikrAltyazi.sesiDisaAktar(" + jsxDize(hedef.replace(/\\/g, "/")) + "," + kip + ")");
        },

        kur: function (paket) {
            if (sahne) return bekle(900).then(function () { return { tamam: true, sayi: paket.altyazilar.length, ms: 900 }; });
            return ae("FikrAltyazi.kur(" + jsxDize(JSON.stringify(paket)) + ")");
        },

        sesleriYerlestir: function (veri) {
            if (sahne) return Promise.resolve({ tamam: true, sayi: veri.parcalar.length });
            return ae("FikrAltyazi.sesleriYerlestir(" + jsxDize(JSON.stringify(veri)) + ")");
        },

        sesiSansurle: function (veri) {
            if (sahne) return Promise.resolve({ tamam: true, aralik: veri.araliklar.length, bip: 0 });
            return ae("FikrAltyazi.sesiSansurle(" + jsxDize(JSON.stringify(veri)) + ")");
        },

        // Kaydet penceresi (SRT dışa aktarım) — CEP'in yerel penceresi.
        kaydetYolu: function (baslik, varsayilanAd, uzanti) {
            if (sahne) return Promise.resolve(null);
            var r = kok.cep.fs.showSaveDialogEx(baslik, "", [uzanti], varsayilanAd);
            return Promise.resolve(r && r.data ? r.data : null);
        },
        acYolu: function (baslik, uzantilar) {
            if (sahne) return Promise.resolve(null);
            var r = kok.cep.fs.showOpenDialogEx(false, false, baslik, "", uzantilar);
            return Promise.resolve(r && r.data && r.data.length ? r.data[0] : null);
        },
        dosyaYaz: function (yol, metin) { kok.require("fs").writeFileSync(yol, metin, "utf8"); },
        dosyaOku: function (yol) { return kok.require("fs").readFileSync(yol, "utf8"); }
    };

    kok.Kopru = Kopru;
})(window);
