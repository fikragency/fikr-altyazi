/*
 * Sansür — küfür ve argo tespiti, yazıda maskeleme.
 *
 * Liste kasıtlı olarak kısa ve temkinli: yanlış pozitif (masum kelimeyi sansürlemek)
 * yanlış negatiften daha kötü görünüyor. Kök eşleşmesi Türkçe'de tehlikeli
 * ("göt" → "götürmek", "sik" → "sikke"), bu yüzden riskli kökler "=" ile yalnızca tam
 * biçimleriyle yazıldı. Kullanıcı panelden kendi kelimelerini ekler; eksik kalan
 * kelime Metin sekmesinde tek tıkla sansürlenir.
 */
(function (kok, fabrika) {
    // CEP'te Node açıkken module de tanımlı; pencere varsa ona yaz, yoksa (test) Node.
    if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = fabrika();
    else kok.Sansur = fabrika();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var SERT = {
        tr: "amına,amina,amcık,amcik,=amk,=aq,=mk,orospu,oç,=oc,siktir,=sik,sikeyim,sikerim,sikim,sikik,sikiş," +
            "sikişmek,=siker,yarrak,yarak,dalyarak,=göt,götün,götüne,götünü,götveren,piç,=pic,kahpe,pezevenk," +
            "ibne,gavat,puşt,pust,kaltak,sürtük,şerefsiz,serefsiz,haysiyetsiz,ananı,ananızı,bacını",
        en: "fuck,fucking,fucked,fucker,motherfucker,shit,shitty,bullshit,bitch,bitches,asshole,bastard,=dick," +
            "dickhead,cunt,=cock,pussy,whore,slut,=wanker,=twat",
        ar: "كس,شرموط,منيوك,=زب,عرص,قحب,خول,نيك,=طيز"
    };
    var HAFIF = {
        tr: "salak,aptal,gerizekalı,gerizekali,mal herif,=lan,lanet,kahrolası,defol,hıyar,angut,dangalak,ahmak",
        en: "damn,=crap,stupid,idiot,dumb,=hell,moron,jerk",
        ar: "=غبي,=حمار,=تافه,=لعنة"
    };

    function kucuk(s) { return s.toLocaleLowerCase("tr-TR").replace(/[.,;:!?…"'“”()«»’‘`]/g, ""); }

    function derle(kaynak) {
        var d = {};
        Object.keys(kaynak).forEach(function (dil) {
            d[dil] = kaynak[dil].split(",").map(function (k) {
                k = k.trim();
                var tam = k.charAt(0) === "=";
                return { kok: kucuk(tam ? k.slice(1) : k), tam: tam };
            }).filter(function (g) { return g.kok; });
        });
        return d;
    }
    var LISTE = { sert: derle(SERT), hafif: derle(HAFIF) };

    function eslesir(g, k) {
        if (g.tam) return k === g.kok;
        return k.indexOf(g.kok) === 0; // kök + ek: "siktirin", "fucking"
    }

    /*
     * Hangi kelimeler sansürlenmeli? Dönüş: kelime sıralarının listesi.
     * ayar: {seviye: "sert"|"hafif", ozel: "virgüllü, kendi kelimelerin"}
     * Özel kelimeler her dilde ve kök olarak eşleşir; "=" ile başlayan tam eşleşir.
     */
    function tara(kelimeler, dil, ayar) {
        ayar = ayar || {};
        var gruplar = [LISTE.sert[dil] || LISTE.sert.tr];
        // İngilizce küfür her dilde araya giriyor ("fucking", "shit"); onları da tara.
        if (dil !== "en") gruplar.push(LISTE.sert.en);
        if (ayar.seviye === "hafif") gruplar.push(LISTE.hafif[dil] || LISTE.hafif.tr);
        var ozel = (ayar.ozel || "").split(",").map(function (k) {
            k = k.trim();
            var tam = k.charAt(0) === "=";
            return { kok: kucuk(tam ? k.slice(1) : k), tam: tam };
        }).filter(function (g) { return g.kok; });
        gruplar.push(ozel);

        var bulunan = [];
        kelimeler.forEach(function (w, i) {
            var k = kucuk(w.m);
            if (!k) return;
            for (var a = 0; a < gruplar.length; a++) {
                for (var b = 0; b < gruplar[a].length; b++) {
                    if (eslesir(gruplar[a][b], k)) { bulunan.push(i); return; }
                }
            }
        });
        return bulunan;
    }

    /*
     * Yazıda maskeleme. Harf sayısı korunur ki satır bölmesi ve ölçü değişmesin.
     *   yildiz:  s*****     (ilk harf kalır)
     *   tam:     ******
     *   isaret:  #$@!&%     (çizgi roman küfrü)
     * Kelimenin sonundaki noktalama korunur.
     */
    function maskele(m, bicim) {
        var eslesme = /^(.*?)([.,;:!?…"'”»)]*)$/.exec(m);
        var govde = eslesme[1], son = eslesme[2];
        var harfler = Array.from ? Array.from(govde) : govde.split("");
        if (!harfler.length) return m;
        var sonuc;
        if (bicim === "tam") sonuc = harfler.map(function () { return "*"; }).join("");
        else if (bicim === "isaret") {
            var IS = "#$@!&%";
            sonuc = harfler.map(function (_, i) { return IS.charAt(i % IS.length); }).join("");
        } else sonuc = harfler[0] + harfler.slice(1).map(function () { return "*"; }).join("");
        return sonuc + son;
    }

    return { tara: tara, maskele: maskele };
});
