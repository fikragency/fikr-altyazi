/*
 * Hazır stiller. Ölçüler 1080 piksellik kısa kenara göredir; kurucu kompozisyona ölçekler.
 * Renkler 0–1 aralığında [r, g, b].
 *
 * bolme: bu stilin altyazıyı nasıl böleceği (bolucu.js kuralları)
 * tur:   "satir"  → altyazı bütün olarak görünür (klasik)
 *        "kelime" → kelime kelime vurgu (reels)
 */
(function (kok, fabrika) {
    // CEP'te Node açıkken module de tanımlı; pencere varsa ona yaz, yoksa (test) Node.
    if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = fabrika();
    else kok.Stiller = fabrika();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    function hex(h) {
        h = h.replace("#", "");
        return [0, 2, 4].map(function (i) { return Math.round(parseInt(h.substr(i, 2), 16) / 255 * 1000) / 1000; });
    }

    // Her stil bu temelin üstüne yazılır; eksik alan kalmasın.
    var TEMEL = {
        ad: "", tur: "satir",
        yaziTipi: "Montserrat-SemiBold", yaziTipiAR: "Cairo-Bold", boyut: 46, izleme: 0, satirAraligi: 1.2,
        buyukHarf: false, noktalamaGizle: false, kelimeBoslugu: "normal",
        dolgu: hex("#FFFFFF"),
        kontur: { acik: false, renk: hex("#000000"), kalinlik: 0 },
        golge: { acik: true, renk: hex("#000000"), opaklik: 55, aci: 135, uzaklik: 3, yumusaklik: 14 },
        kutu: { acik: false, renk: hex("#000000"), opaklik: 65, dolguX: 22, dolguY: 12, kose: 10 },
        aktif: {
            acik: false, renkAcik: true, renk: hex("#FFD60A"), olcek: 100,
            kutu: { acik: false, renk: hex("#7C3AED"), kose: 12, dolguX: 12, dolguY: 8, alt: 0.12 }
        },
        gelecek: { mod: "goster", opaklik: 100 },
        // Klasik altyazıda renkli kelime ve emoji çoğu zaman istenmez: temelde kapalı, reels'te açık.
        vurgu: { acik: false, renk: hex("#2EE59D"), olcek: 100 },  // anahtar kelime
        emoji: { acik: false, olcek: 190, konum: "ust" },           // yazı boyunun yüzdesi
        giris: { tur: "solma", sure: 0.12 },
        kelimeGiris: { tur: "yok", sure: 0.14 },
        cikis: { tur: "solma", sure: 0.1 },
        konum: { x: 0.5, y: 0.9 },
        dikeyHiza: "alt",
        bolme: { maxKarakter: 42, maxSatir: 2, maxKelime: 0 }
    };

    var LISTE = [
        {
            ad: "Klasik",
            aciklama: "Film ve tanıtım videosu: alt ortada, sade, yumuşak gölge.",
            ayar: {}
        },
        {
            ad: "Klasik Kutulu",
            aciklama: "Yarı saydam kutu içinde; açık ve karışık zeminde de okunur.",
            ayar: {
                golge: { acik: false },
                kutu: { acik: true, opaklik: 62, dolguX: 22, dolguY: 12, kose: 8 }
            }
        },
        {
            ad: "Vurgu",
            aciklama: "Reels: büyük, kalın, konuşulan kelime sarı ve hafif büyük.",
            ayar: {
                tur: "kelime", yaziTipi: "Montserrat-Black", boyut: 84, satirAraligi: 1.08, izleme: -10,
                buyukHarf: true, noktalamaGizle: true, kelimeBoslugu: "genis",
                kontur: { acik: true, kalinlik: 12 },
                golge: { opaklik: 45, uzaklik: 6, yumusaklik: 18 },
                aktif: { acik: true, renk: hex("#FFD60A"), olcek: 110 },
                // Anahtar kelime reels'te yalnız renkle: büyüme aktif kelimeninkiyle çarpılıp komşuya taşıyor.
                giris: { tur: "pop", sure: 0.18 }, cikis: { tur: "yok", sure: 0 },
                konum: { y: 0.7 }, dikeyHiza: "orta", emoji: { acik: true, olcek: 150 },
                // Anahtar kelime reels'te yalnız renkle: büyüme aktif kelimeninkiyle çarpılıp komşuya taşıyor.
                vurgu: { acik: true, olcek: 100 },
                bolme: { maxKarakter: 16, maxSatir: 2, maxKelime: 4, duraklama: 0.45, bekleme: 0.15, minSure: 0.5, virgulEsigi: 0 }
            }
        },
        {
            ad: "Kutu Vurgu",
            aciklama: "Konuşulan kelimenin arkasında kelimeden kelimeye kayan renkli kutu.",
            ayar: {
                tur: "kelime", yaziTipi: "Gilroy-ExtraBold", boyut: 80, satirAraligi: 1.18, izleme: -5,
                buyukHarf: true, noktalamaGizle: true, kelimeBoslugu: "genis",
                golge: { opaklik: 40, uzaklik: 5, yumusaklik: 16 },
                aktif: {
                    acik: true, renkAcik: false, olcek: 106,
                    kutu: { acik: true, renk: hex("#7C3AED"), kose: 14, dolguX: 14, dolguY: 10, alt: 0.1 }
                },
                giris: { tur: "pop", sure: 0.16 }, cikis: { tur: "yok", sure: 0 },
                konum: { y: 0.7 }, dikeyHiza: "orta", emoji: { acik: true, olcek: 150 },
                // Anahtar kelime reels'te yalnız renkle: büyüme aktif kelimeninkiyle çarpılıp komşuya taşıyor.
                vurgu: { acik: true, olcek: 100 },
                bolme: { maxKarakter: 16, maxSatir: 2, maxKelime: 4, duraklama: 0.45, bekleme: 0.15, minSure: 0.5, virgulEsigi: 0 }
            }
        },
        {
            ad: "Kelime Kelime",
            aciklama: "Kelimeler söylendikçe taşarak belirir; son gelen yeşil.",
            ayar: {
                tur: "kelime", yaziTipi: "Montserrat-ExtraBold", boyut: 80, satirAraligi: 1.1, izleme: -10,
                buyukHarf: true, noktalamaGizle: true, kelimeBoslugu: "genis",
                kontur: { acik: true, kalinlik: 10 },
                aktif: { acik: true, renk: hex("#39E75F"), olcek: 108 },
                gelecek: { mod: "gizle", opaklik: 0 },
                kelimeGiris: { tur: "pop", sure: 0.16 },
                giris: { tur: "yok", sure: 0 }, cikis: { tur: "yok", sure: 0 },
                konum: { y: 0.7 }, dikeyHiza: "orta", emoji: { acik: true, olcek: 150 },
                // Anahtar kelime reels'te yalnız renkle: büyüme aktif kelimeninkiyle çarpılıp komşuya taşıyor.
                vurgu: { acik: true, olcek: 100 },
                bolme: { maxKarakter: 16, maxSatir: 2, maxKelime: 4, duraklama: 0.45, bekleme: 0.15, minSure: 0.5, virgulEsigi: 0 }
            }
        }
    ];

    function derinBirlestir(temel, ek) {
        var s = JSON.parse(JSON.stringify(temel));
        (function kat(h, k) {
            for (var a in k) {
                if (k[a] && typeof k[a] === "object" && !Array.isArray(k[a]) && h[a] && typeof h[a] === "object") kat(h[a], k[a]);
                else h[a] = k[a];
            }
        })(s, ek || {});
        return s;
    }

    function stil(ad) {
        for (var i = 0; i < LISTE.length; i++) {
            if (LISTE[i].ad === ad) {
                var s = derinBirlestir(TEMEL, LISTE[i].ayar);
                s.ad = ad;
                return s;
            }
        }
        throw new Error("Stil yok: " + ad);
    }

    return { TEMEL: TEMEL, LISTE: LISTE, stil: stil, hex: hex, derinBirlestir: derinBirlestir };
});
