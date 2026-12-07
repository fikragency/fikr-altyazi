/*
 * Paket — kelimeler + altyazılar + stil → kurucu.jsx'in beklediği veri.
 *
 * Büyük harf çevrimi burada, dile göre yapılır. AE'nin "All Caps" düğmesi
 * Türkçe'de i → I yapıyor (İ olmalı); tarayıcının yerel çevrimi doğru.
 *
 * Kelime bayrakları (düzenleyicide ya da otomatik öneriyle konur):
 *   v: true   anahtar kelime (vurgu rengi)
 *   e: "🔥"   bu kelime söylenince çıkacak emoji
 *   k: true   sansürlenecek
 */
(function (kok, fabrika) {
    // CEP'te Node açıkken module de tanımlı; pencere varsa ona yaz, yoksa (test) Node.
    if (typeof window === "undefined" && typeof module === "object" && module.exports) {
        module.exports = fabrika(require("./emoji.js"), require("./sansur.js"));
    } else kok.Paket = fabrika(kok.Emoji, kok.Sansur);
})(typeof self !== "undefined" ? self : this, function (Emoji, Sansur) {
    "use strict";

    var YEREL = { tr: "tr-TR", az: "az-AZ", en: "en-US", de: "de-DE", fr: "fr-FR" };
    var SAGDAN_SOLA = { ar: 1, fa: 1, ur: 1, he: 1 };

    function bicimle(m, stil, dil) {
        if (stil.noktalamaGizle) {
            // Sondaki , . ; : … (Arapça virgül dahil) düşer; soru ve ünlem anlam taşıdığı için kalır.
            m = m.replace(/[.,;:…،؛]+(["'”»)]*)$/, "$1");
            if (!m) m = "—";
        }
        if (stil.buyukHarf) m = m.toLocaleUpperCase(YEREL[dil] || undefined);
        return m;
    }

    // Dile göre stil düzeltmesi: Arapça harfleri Latin yazı tiplerinde yok (AE başka yazı
    // tipine düşüp ince ve sönük çiziyor); harf aralığı da bitişik yazıyı koparıyor.
    function dileUyarla(stil, dil) {
        var s = JSON.parse(JSON.stringify(stil));
        if (SAGDAN_SOLA[dil]) {
            s.rtl = true;
            s.yaziTipi = stil.yaziTipiAR || "Cairo-Bold";
            s.izleme = 0;
        }
        return s;
    }

    /*
     * secenek: {dil, compKimlik, sansurBicim: "yildiz"|"tam"|"isaret", emojiKlasoru}
     */
    function paketle(kelimeler, altyazilar, stil, secenek) {
        secenek = secenek || {};
        var dil = secenek.dil || "tr";
        var s = dileUyarla(stil, dil);
        return {
            compKimlik: secenek.compKimlik || 0,
            emojiKlasoru: secenek.emojiKlasoru || "",
            stil: s,
            altyazilar: altyazilar.map(function (a) {
                var duz = [], zaman = [], vurgu = [], emoji = [];
                var satirlar = a.satirlar.map(function (satir) {
                    return satir.map(function (i) {
                        var w = kelimeler[i];
                        var m = w.k ? Sansur.maskele(w.m, secenek.sansurBicim) : w.m;
                        m = bicimle(m, s, dil);
                        duz.push(m);
                        zaman.push(w.b);
                        if (w.v) vurgu.push(duz.length);          // textIndex 1'den başlar
                        if (w.e) emoji.push({ kod: Emoji.kodu(w.e), sira: duz.length });
                        return m;
                    });
                });
                return {
                    b: a.b, s: a.s, satirlar: satirlar, kelimeler: duz, zaman: zaman,
                    vurgu: vurgu, emoji: emoji
                };
            })
        };
    }

    return { paketle: paketle, bicimle: bicimle, dileUyarla: dileUyarla, SAGDAN_SOLA: SAGDAN_SOLA };
});
