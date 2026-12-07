/*
 * Öneri — anahtar kelime (vurgu) seçimi için yerel kurallar.
 * Claude seçeneği açıksa bunun yerine Claude seçer; bu yol internetsiz de çalışır.
 *
 * Puan: sayı +6, cümle ortasında büyük harfle başlayan (özel ad) +4, emoji sözlüğünde
 * karşılığı olan (anlamlı içerik kelimesi) +3, uzunluk en fazla +4. Dolgu kelimeleri hiç seçilmez.
 */
(function (kok, fabrika) {
    // CEP'te Node açıkken module de tanımlı; pencere varsa ona yaz, yoksa (test) Node.
    if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = fabrika(require("./emoji.js"));
    else kok.Oneri = fabrika(kok.Emoji);
})(typeof self !== "undefined" ? self : this, function (Emoji) {
    "use strict";

    var DOLGU = {
        tr: "ve,ile,veya,ya,da,de,ki,mi,mı,mu,mü,bir,bu,şu,o,için,gibi,kadar,daha,çok,en,her,hem,ama,fakat,ancak,çünkü,eğer,ne,nasıl,olan,olarak,olmak,oldu,olur,var,yok,biz,siz,ben,sen,onlar,bizim,sizin,benim,şey,yani,işte,sonra,önce,diye,ise,değil,hiç,tüm,bütün,çok,artık,hep,bile,yine,aynı,şimdi,burada",
        en: "the,a,an,and,or,but,of,to,in,on,at,for,with,by,from,as,is,are,was,were,be,been,it,this,that,these,those,we,you,they,he,she,our,your,their,my,its,not,no,so,very,just,also,than,then,there,here,all,more,most,into,about,will,would,can,could",
        ar: "و,في,من,على,إلى,الى,عن,مع,هذا,هذه,ذلك,التي,الذي,أن,إن,كان,كانت,لا,ما,هو,هي,نحن,أنتم,هم,كل,قد,ثم,أو,بعد,قبل"
    };
    var DOLGU_KUME = {};
    Object.keys(DOLGU).forEach(function (d) {
        DOLGU_KUME[d] = {};
        DOLGU[d].split(",").forEach(function (k) { DOLGU_KUME[d][k] = 1; });
    });

    function sade(m) { return m.toLocaleLowerCase("tr-TR").replace(/[.,;:!?…"'“”()«»’،؟]/g, ""); }

    function puan(kelimeler, i, dil, cumleBasi) {
        var m = kelimeler[i].m.replace(/[.,;:!?…"'“”()«»’،؟]/g, "");
        var s = sade(m);
        if (!s || s.length < 2 || (DOLGU_KUME[dil] || DOLGU_KUME.tr)[s]) return 0;
        var p = Math.min(s.length, 12) / 3;
        if (/\d/.test(s)) p += 6;
        if (!cumleBasi && dil !== "ar" && /^[A-ZÇĞİÖŞÜ]/.test(m)) p += 4;
        if (Emoji.bul(m, null, dil)) p += 3;
        return p;
    }

    /*
     * Her altyazıdan en fazla bir anahtar kelime. siklik: "az" (yalnız çok güçlü adaylar),
     * "orta", "cok" (neredeyse her altyazı). Dönüş: kelime sıraları.
     */
    function vurgu(kelimeler, gruplar, dil, siklik) {
        var esik = { az: 8, orta: 6, cok: 4 }[siklik || "orta"];
        var secilen = [];
        gruplar.forEach(function (g) {
            var en = -1, enPuan = 0;
            for (var i = g[0]; i <= g[1]; i++) {
                var onceki = i > 0 ? kelimeler[i - 1].m : ".";
                var p = puan(kelimeler, i, dil, /[.?!…]$/.test(onceki));
                if (p > enPuan) { enPuan = p; en = i; }
            }
            if (en >= 0 && enPuan >= esik) secilen.push(en);
        });
        return secilen;
    }

    return { vurgu: vurgu };
});
