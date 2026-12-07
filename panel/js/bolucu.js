/*
 * Bölücü — kelime listesini ekranda okunacak altyazılara ayırır.
 *
 * Girdi: motorun verdiği kelimeler [{m, b, s, g}] (metin, başlangıç, son, güven)
 * Çıktı: [{b, s, satirlar: [[kelimeSirasi, ...], ...]}]
 *
 * Altyazı kelimeleri kopyalamaz, sırayla gösterir; böylece düzenleyicide bir
 * kelime düzeltilince altyazılar yeniden bölünmeden de güncel kalır.
 *
 * Panelde <script> ile, testte Node'da require ile yüklenir.
 */
(function (kok, fabrika) {
    // CEP'te Node açıkken module de tanımlı; pencere varsa ona yaz, yoksa (test) Node.
    if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = fabrika();
    else kok.Bolucu = fabrika();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var VARSAYILAN = {
        maxKarakter: 42,     // satır başına
        maxSatir: 2,
        maxKelime: 0,        // altyazı başına; 0 = sınır yok (reels'te 3-4)
        minSure: 0.8,        // saniye
        maxSure: 6,
        duraklama: 0.6,      // bu kadar sessizlik altyazıyı her durumda böler
        cumledeBol: true,    // . ? ! sonrası yeni altyazı
        virgulEsigi: 0.5,    // altyazı bu kadar dolmuşsa , ; : sonrası böl
        bekleme: 0.35,       // son kelimeden sonra ekranda kalma
        yapistir: 0.3        // sonraki altyazıya bu kadar yakınsa arayı kapat
    };

    // Altyazının sonunda asılı kalmaması gereken sözcükler: bir sonrakine taşınır.
    // "ABC ürünleri ve / hizmetleri" yerine "ABC ürünleri / ve hizmetleri".
    var YAPISKAN = {
        "ve": 1, "ile": 1, "veya": 1, "ya": 1, "ama": 1, "fakat": 1, "ancak": 1,
        "çünkü": 1, "ki": 1, "bir": 1, "bu": 1, "şu": 1, "o": 1, "her": 1, "en": 1,
        "daha": 1, "çok": 1, "hem": 1, "ne": 1,
        "and": 1, "or": 1, "the": 1, "a": 1, "an": 1, "of": 1, "to": 1, "in": 1, "with": 1
    };

    // Öncekine yapışık ekler: ayrı yazılır ama önceki sözcükle okunur.
    // "bizimle / de" yerine "bizimle de /".
    var ONCEKINE_BAGLI = { "da": 1, "de": 1, "mi": 1, "mı": 1, "mu": 1, "mü": 1, "ki": 1 };

    function birlestir(temel, ek) {
        var s = {};
        for (var a in temel) s[a] = temel[a];
        for (var b in ek || {}) if (ek[b] !== undefined) s[b] = ek[b];
        return s;
    }

    function sade(m) {
        return m.toLocaleLowerCase("tr-TR").replace(/[.,;:!?…"'“”()«»\-–—]/g, "");
    }
    function cumleSonu(m) { return /[.?!…]["'”»)]*$/.test(m); }
    function araNoktalama(m) { return /[,;:]["'”»)]*$/.test(m); }
    function yapiskanMi(m) { return YAPISKAN[sade(m)] === 1; }
    function oncekineBagliMi(m) { return ONCEKINE_BAGLI[sade(m)] === 1; }

    // i'den sonra bölmenin cezası (satır ya da altyazı arası). Negatif = iyi bölme yeri.
    function bolmeCezasi(kelimeler, i) {
        var m = kelimeler[i].m, sonraki = kelimeler[i + 1];
        var c = 0;
        if (yapiskanMi(m)) c += 40;
        if (sonraki && oncekineBagliMi(sonraki.m)) c += 60;
        if (araNoktalama(m) || cumleSonu(m)) c -= 25;
        else if (sonraki) {
            // Özel ad zinciri ("ABC Yapı") ve sayı + birimi ("2018 yılında") bölünmesin.
            if (/^[A-ZÇĞİÖŞÜ]/.test(m) && /^[A-ZÇĞİÖŞÜ]/.test(sonraki.m)) c += 30;
            if (/^\d+$/.test(m)) c += 30;
        }
        if (sonraki) c -= Math.min(sonraki.b - kelimeler[i].s, 0.5) * 40; // kısa duraklama da iyi yer
        return c;
    }

    // Satır uzunluğu: karakter sayısı genişliğin iyi bir vekili; stil tarafı maxKarakter'i
    // yazı tipine göre ayarlar (Bebas'ta satıra daha çok harf sığar).
    function uzunluk(kelimeler, sira) {
        var n = 0;
        for (var i = 0; i < sira.length; i++) n += kelimeler[sira[i]].m.length + (i ? 1 : 0);
        return n;
    }

    // Açgözlü doldurmayla kaç satır gerektiğini sayar; sığmıyorsa Infinity.
    function satirSayisi(kelimeler, sira, k) {
        var satir = 1, n = 0;
        for (var i = 0; i < sira.length; i++) {
            var l = kelimeler[sira[i]].m.length;
            if (l > k.maxKarakter) return sira.length === 1 ? 1 : Infinity; // tek dev kelime: kendi satırı
            if (n === 0) n = l;
            else if (n + 1 + l <= k.maxKarakter) n += 1 + l;
            else { satir++; n = l; }
        }
        return satir;
    }

    // Satırları dengeli böler: en az satır sayısıyla, uzunluklar birbirine yakın.
    // Alt satırın biraz uzun olması (piramit) okumayı rahatlatır; ceza küçük tutuldu.
    function satirlaraBol(kelimeler, sira, k) {
        var n = satirSayisi(kelimeler, sira, k);
        if (n <= 1) return [sira.slice()];
        if (!isFinite(n) || n > k.maxSatir) {
            // Grup satır sınırına sığmıyor (elle birleştirilmiş ya da stil sonradan değişmiş).
            // Satır sayısını aşmak yerine satır genişliğini esnet: taşan tek satırdan iyidir.
            var esnek = {}, a;
            for (a in k) esnek[a] = k[a];
            while (satirSayisi(kelimeler, sira, esnek) > k.maxSatir) esnek.maxKarakter += 2;
            return satirlaraBol(kelimeler, sira, esnek);
        }
        var hedef = uzunluk(kelimeler, sira) / n;
        // dp[i][j]: ilk i kelimeyi j satıra koymanın en düşük maliyeti
        var dp = [], geri = [];
        for (var i = 0; i <= sira.length; i++) { dp.push([]); geri.push([]); }
        dp[0][0] = 0;
        for (var j = 1; j <= n; j++) {
            for (var son = 1; son <= sira.length; son++) {
                for (var bas = j - 1; bas < son; bas++) {
                    if (dp[bas][j - 1] === undefined) continue;
                    var parca = sira.slice(bas, son);
                    var l = uzunluk(kelimeler, parca);
                    if (l > k.maxKarakter && parca.length > 1) continue;
                    var maliyet = Math.pow(l - hedef, 2);
                    if (son < sira.length) {
                        maliyet += bolmeCezasi(kelimeler, parca[parca.length - 1]);
                    } else if (j > 1 && l < hedef) {
                        maliyet += 6; // üst satır alttan uzun olmasın
                    }
                    var toplam = dp[bas][j - 1] + maliyet;
                    if (dp[son][j] === undefined || toplam < dp[son][j]) {
                        dp[son][j] = toplam;
                        geri[son][j] = bas;
                    }
                }
            }
        }
        if (dp[sira.length][n] === undefined) return [sira.slice()];
        var satirlar = [], s = sira.length;
        for (var t = n; t > 0; t--) {
            var b = geri[s][t];
            satirlar.unshift(sira.slice(b, s));
            s = b;
        }
        return satirlar;
    }

    // Önce kesin sınırlar: uzun duraklama ve (açıksa) cümle sonu. Bunlar blok ayırır.
    function bloklaraAyir(kelimeler, k) {
        var bloklar = [], mevcut = [];
        for (var i = 0; i < kelimeler.length; i++) {
            if (mevcut.length) {
                var onceki = kelimeler[i - 1];
                if (kelimeler[i].b - onceki.s >= k.duraklama ||
                    (k.cumledeBol && cumleSonu(onceki.m))) {
                    bloklar.push(mevcut);
                    mevcut = [];
                }
            }
            mevcut.push(i);
        }
        if (mevcut.length) bloklar.push(mevcut);
        return bloklar;
    }

    function sigarMi(kelimeler, parca, k) {
        if (parca.length === 1) return true;
        if (k.maxKelime > 0 && parca.length > k.maxKelime) return false;
        if (kelimeler[parca[parca.length - 1]].s - kelimeler[parca[0]].b > k.maxSure) return false;
        return satirSayisi(kelimeler, parca, k) <= k.maxSatir;
    }

    // Bir bloğu altyazılara böler. Açgözlü doldurma cümle sonunda öksüz kelime bırakıyordu
    // ("geliyoruz." tek başına); burada tüm bölme noktaları birlikte seçiliyor.
    function blokBol(kelimeler, blok, k) {
        var kapasite = k.maxKarakter * k.maxSatir;
        var n = blok.length, en = [0], geri = [0];
        for (var son = 1; son <= n; son++) {
            en[son] = Infinity;
            for (var bas = son - 1; bas >= 0; bas--) {
                var parca = blok.slice(bas, son);
                if (!sigarMi(kelimeler, parca, k)) break; // daha geriye gitmek daha da sığmaz
                var doluluk = Math.min(uzunluk(kelimeler, parca) / kapasite, 1);
                var maliyet = Math.pow(1 - doluluk, 2) * 100 + 15; // +15: az sayıda altyazı iyi
                if (k.maxKelime > 0) maliyet = Math.pow(1 - parca.length / k.maxKelime, 2) * 60 + 15;
                if (son < n) {
                    var sonKelime = kelimeler[blok[son - 1]].m;
                    maliyet += bolmeCezasi(kelimeler, blok[son - 1]);
                    if (araNoktalama(sonKelime) && doluluk >= k.virgulEsigi) maliyet -= 20;
                }
                if (parca.length === 1 && n > 1) maliyet += 35; // tek kelimelik altyazı son çare
                if (en[bas] + maliyet < en[son]) {
                    en[son] = en[bas] + maliyet;
                    geri[son] = bas;
                }
            }
        }
        var gruplar = [], s = n;
        while (s > 0) {
            gruplar.unshift(blok.slice(geri[s], s));
            s = geri[s];
        }
        return gruplar;
    }

    function bol(kelimeler, ayar) {
        var k = birlestir(VARSAYILAN, ayar);
        var gruplar = [];
        bloklaraAyir(kelimeler, k).forEach(function (blok) {
            gruplar = gruplar.concat(blokBol(kelimeler, blok, k));
        });

        var altyazilar = gruplar.map(function (g) {
            return {
                b: kelimeler[g[0]].b,
                s: kelimeler[g[g.length - 1]].s,
                satirlar: satirlaraBol(kelimeler, g, k)
            };
        });
        zamanla(altyazilar, k);
        return altyazilar;
    }

    // Ekranda kalma sürelerini ayarlar: çok kısa altyazıyı uzatır, yakın olanların
    // arasını kapatır (göz kırpması gibi boş kare kalmasın), sonrakinin üstüne binmez.
    function zamanla(altyazilar, k) {
        for (var i = 0; i < altyazilar.length; i++) {
            var a = altyazilar[i], sonraki = altyazilar[i + 1];
            var sinir = sonraki ? sonraki.b : Infinity;
            var son = a.s + k.bekleme;
            if (son - a.b < k.minSure) son = a.b + k.minSure;
            if (sonraki && sinir - son < k.yapistir) son = sinir;
            a.s = Math.min(son, sinir);
            a.b = Math.round(a.b * 1000) / 1000;
            a.s = Math.round(a.s * 1000) / 1000;
        }
        return altyazilar;
    }

    return {
        VARSAYILAN: VARSAYILAN,
        bol: bol,
        satirlaraBol: function (kelimeler, sira, ayar) { return satirlaraBol(kelimeler, sira, birlestir(VARSAYILAN, ayar)); },
        zamanla: function (a, ayar) { return zamanla(a, birlestir(VARSAYILAN, ayar)); }
    };
});
