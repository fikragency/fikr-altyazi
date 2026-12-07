/*
 * Uygulama — panelin durumu ve akışı.
 *
 *   Döküm  → motor sesi kelime zamanlı metne çevirir
 *   Metin  → kelimeler düzeltilir, altyazılar bölünür/birleştirilir
 *   Stil   → görünüm seçilir, canlı önizlenir
 *   Kur    → her şey AE'ye tek pakette gider (kurucu.jsx)
 *
 * Tek doğruluk kaynağı D.kelimeler + D.gruplar. Grup = [ilkKelime, sonKelime];
 * satır bölme ve zamanlama her kurulumda bu ikisinden yeniden hesaplanır.
 */
(function () {
    "use strict";

    var $ = function (s, k) { return (k || document).querySelector(s); };
    var $$ = function (s, k) { return Array.prototype.slice.call((k || document).querySelectorAll(s)); };

    var ANAHTAR = "fikrAltyazi.";
    function sakla(ad, deger) { try { localStorage.setItem(ANAHTAR + ad, JSON.stringify(deger)); } catch (e) { /* dolu olabilir */ } }
    function oku(ad, varsayilan) { try { var v = localStorage.getItem(ANAHTAR + ad); return v ? JSON.parse(v) : varsayilan; } catch (e) { return varsayilan; } }

    var BELIRSIZ = 0.6;

    var D = {
        kaynak: "katman", dil: "tr", model: "large-v3", sozluk: "",
        dokumDili: "tr",
        kelimeler: [], gruplar: [],
        stil: Stiller.stil("Klasik"), stilAdi: "Klasik",
        ozelStiller: [],
        comp: null, secim: null, kurulu: false,
        aileHaritasi: {}, aileler: [],
        mesgul: false, belirsizFiltre: false, aktifGrup: -1,
        // Dil izleri: orijinal döküm + çeviriler. D.kelimeler/D.gruplar etkin izi gösterir.
        izler: {}, kaynakDil: "tr",
        // Sesli sansür için dökümün alındığı yer ve son kurulumda kısılan aralıklar.
        sesKaynagi: null, sonSansur: [],
        oneriler: [],   // Claude düzeltme önerileri: [{ilk, son, yeni, neden}] kelime sırasıyla
        efekt: { vurguSiklik: "orta", emojiSiklik: "orta", sansurSeviye: "sert", sansurBicim: "yildiz", sansurSes: "bip", sansurOzel: "" },
        claude: { anahtar: "", oner: false },
        eleven: {
            anahtar: "", ses: "", model: "eleven_multilingual_v2", kaynak: "serbest", dil: "tr",
            altyazi: true, esitle: true, orijinal: "kis",
            ayar: { speed: 1, stability: 0.5, similarity_boost: 0.75, style: 0 },
            efekt: { giris: "pop", emoji: "parilti", vurgu: "yok", seviye: -12 },
            ozel: []   // kullanıcının kendi ürettiği efektler: [{ad, baslik, istem, sure}]
        }
    };

    var DIL_ADI = { tr: "Türkçe", en: "English", ar: "العربية", de: "Deutsch", fr: "Français", es: "Español", ru: "Русский", az: "Azərbaycan" };

    // ================================================================ yardımcılar

    // eylem: {yazi, is} verilirse bildirimde düğme çıkar (ör. "Geri al").
    function bildir(mesaj, hata, eylem) {
        var b = $("#bildirim"), d = $("button", b);
        b.classList.toggle("hata", !!hata);
        $("span", b).textContent = mesaj;
        d.classList.toggle("gizli", !eylem);
        d.onclick = eylem ? function () { b.classList.remove("acik"); eylem.is(); } : null;
        if (eylem) d.textContent = eylem.yazi;
        b.classList.add("acik");
        clearTimeout(bildir.z);
        bildir.z = setTimeout(function () { b.classList.remove("acik"); }, hata ? 6000 : eylem ? 7000 : 3200);
    }

    function zamanYaz(t) {
        var m = Math.floor(t / 60), s = t - m * 60;
        return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
    }

    function hex(r) {
        return "#" + r.map(function (x) { var h = Math.round(x * 255).toString(16); return h.length < 2 ? "0" + h : h; }).join("");
    }

    function yolAl(o, yol) { return yol.split(".").reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
    function yolYaz(o, yol, v) {
        var p = yol.split("."), son = p.pop();
        p.reduce(function (a, k) { return a[k]; }, o)[son] = v;
    }

    function kopya(o) { return JSON.parse(JSON.stringify(o)); }

    function sekmeAc(ad) {
        $$(".sekme").forEach(function (s) { s.classList.toggle("secili", s.dataset.sekme === ad); });
        $$(".bolum").forEach(function (b) { b.classList.toggle("secili", b.dataset.bolum === ad); });
        $("#govde").scrollTop = 0;
        if (ad === "stil") onizlemeCiz(); else sahne.durdur();
        if (ad === "ses") { sesDenetimleri(); if (D.eleven.anahtar && !elevenHesap) elevenBaglan(); }
    }

    // ================================================================ altyazı modeli

    function gruplariBol() {
        D.gruplar = Bolucu.bol(D.kelimeler, D.stil.bolme).map(function (a) {
            var son = a.satirlar[a.satirlar.length - 1];
            return [a.satirlar[0][0], son[son.length - 1]];
        });
    }

    // Gruplardan altyazı: satırlar (kelime sırası) + ekranda kalma süreleri.
    function altyazilar() {
        var liste = D.gruplar.map(function (g) {
            var sira = [];
            for (var i = g[0]; i <= g[1]; i++) sira.push(i);
            return {
                b: D.kelimeler[g[0]].b,
                s: D.kelimeler[g[1]].s,
                satirlar: Bolucu.satirlaraBol(D.kelimeler, sira, D.stil.bolme)
            };
        });
        return Bolucu.zamanla(liste, D.stil.bolme);
    }

    // ---------------------------------------------------------------- dil izleri

    function izKaydet() {
        if (!D.kelimeler.length) return;
        D.izler[D.dokumDili] = { kelimeler: D.kelimeler, gruplar: D.gruplar, kaynak: D.dokumDili === D.kaynakDil };
    }

    function izAc(dil) {
        izKaydet();
        var iz = D.izler[dil];
        if (!iz) return;
        D.kelimeler = iz.kelimeler; D.gruplar = iz.gruplar; D.dokumDili = dil;
        D.oneriler = [];
        D.aktifGrup = -1;
        degisti();
        onizlemeCiz();
    }

    // Sesli sansür her zaman konuşulan dilin (kaynak iz) kelimelerinden: çevirinin zamanları tahmini.
    function kaynakKelimeleri() {
        izKaydet();
        var iz = D.izler[D.kaynakDil];
        return iz ? iz.kelimeler : D.kelimeler;
    }

    function durumNesnesi() {
        izKaydet();
        return {
            surum: 2, izler: D.izler, aktifDil: D.dokumDili, kaynakDil: D.kaynakDil,
            stil: D.stil, stilAdi: D.stilAdi, efekt: D.efekt, sesKaynagi: D.sesKaynagi, sonSansur: D.sonSansur
        };
    }

    function oturumuSakla() {
        var d = durumNesnesi();
        d.comp = D.comp && D.comp.kimlik;
        sakla("oturum", d);
    }

    // Eski (sürüm 1) kayıt tek iz taşıyordu; yeni biçime çevir.
    function durumuUygula(d) {
        if (!d) return false;
        if (!d.izler && d.kelimeler) {
            var dil = d.dokumDili || "tr";
            d.izler = {}; d.izler[dil] = { kelimeler: d.kelimeler, gruplar: d.gruplar, kaynak: true };
            d.aktifDil = d.kaynakDil = dil;
        }
        if (!d.izler || !d.izler[d.aktifDil]) return false;
        D.izler = d.izler; D.kaynakDil = d.kaynakDil || d.aktifDil;
        D.dokumDili = d.aktifDil;
        D.kelimeler = d.izler[d.aktifDil].kelimeler; D.gruplar = d.izler[d.aktifDil].gruplar;
        if (d.efekt) D.efekt = Object.assign(D.efekt, d.efekt);
        D.sesKaynagi = d.sesKaynagi || null;
        D.sonSansur = d.sonSansur || [];
        return true;
    }

    // Bir grubun metnini değiştirir. Kelime sayısı aynıysa zamanlar korunur; değilse
    // grubun süresi yeni kelimelere uzunluklarıyla orantılı dağıtılır.
    function grupMetniDegistir(gi, yeniMetin) {
        D.oneriler = [];
        var g = D.gruplar[gi];
        var eski = D.kelimeler.slice(g[0], g[1] + 1);
        var sozler = yeniMetin.trim().split(/\s+/).filter(Boolean);
        if (!sozler.length) return grupSil(gi);

        var yeni;
        if (sozler.length === eski.length) {
            yeni = eski.map(function (k, i) {
                return sozler[i] === k.m ? k : Object.assign({}, k, { m: sozler[i], g: 1 });
            });
        } else {
            var b = eski[0].b, s = eski[eski.length - 1].s;
            var toplam = sozler.reduce(function (t, w) { return t + w.length + 1; }, 0), t = b;
            yeni = sozler.map(function (w) {
                var d = (s - b) * (w.length + 1) / toplam;
                var k = { m: w, b: Math.round(t * 1000) / 1000, s: Math.round((t + d) * 1000) / 1000, g: 1 };
                t += d;
                return k;
            });
        }
        var fark = yeni.length - eski.length;
        Array.prototype.splice.apply(D.kelimeler, [g[0], eski.length].concat(yeni));
        D.gruplar[gi] = [g[0], g[0] + yeni.length - 1];
        for (var j = gi + 1; j < D.gruplar.length; j++) { D.gruplar[j][0] += fark; D.gruplar[j][1] += fark; }
    }

    function grupSil(gi) {
        D.oneriler = [];
        var g = D.gruplar[gi], n = g[1] - g[0] + 1;
        D.kelimeler.splice(g[0], n);
        D.gruplar.splice(gi, 1);
        for (var j = gi; j < D.gruplar.length; j++) { D.gruplar[j][0] -= n; D.gruplar[j][1] -= n; }
    }

    function grupBirlestir(gi) {
        if (gi >= D.gruplar.length - 1) return;
        D.gruplar[gi] = [D.gruplar[gi][0], D.gruplar[gi + 1][1]];
        D.gruplar.splice(gi + 1, 1);
    }

    function grupBol(gi, kacKelime) {
        var g = D.gruplar[gi];
        if (kacKelime <= 0 || kacKelime > g[1] - g[0]) return;
        D.gruplar.splice(gi, 1, [g[0], g[0] + kacKelime - 1], [g[0] + kacKelime, g[1]]);
    }

    function degisti(yenidenCiz) {
        oturumuSakla();
        if (yenidenCiz !== false) listeyiCiz();
        altDurum();
        $("#sayiMetin").textContent = D.gruplar.length;
        $(".sekme[data-sekme=metin]").disabled = !D.gruplar.length;
        $("#kur").disabled = !D.gruplar.length || !D.comp;
        dilSeridiCiz();
        efektSayilari();
    }

    // ================================================================ AE durumu

    function durumYenile() {
        if (D.mesgul) return Promise.resolve();
        return Kopru.durum().then(function (d) {
            D.comp = d.comp; D.secim = d.secim; D.kurulu = d.kurulu;
            var hap = $("#compHap");
            hap.classList.toggle("canli", !!d.comp);
            $("#compAd").textContent = d.comp ? d.comp.ad : "Kompozisyon yok";
            hap.title = d.comp ? d.comp.genislik + "×" + d.comp.yukseklik + " · " + d.comp.fps.toFixed(2).replace(/\.00$/, "") + " fps" : "Bir kompozisyonu zaman çizelgesinde aç";

            var bilgi = $("#katmanBilgi");
            bilgi.classList.remove("uyari");
            if (!d.comp) { bilgi.textContent = "Önce bir kompozisyon aç"; bilgi.classList.add("uyari"); }
            else if (!d.secim) bilgi.textContent = "Zaman çizelgesinde sesli bir katman seç";
            else if (d.secim.coklu) {
                bilgi.textContent = d.secim.sesVar
                    ? d.secim.adet + " katman seçili · " + (d.secim.sesliAdet < d.secim.adet ? d.secim.sesliAdet + " tanesi sesli · " : "") + "birlikte dökülür"
                    : d.secim.adet + " katman seçili — hiçbirinde ses yok";
                if (!d.secim.sesVar) bilgi.classList.add("uyari");
            }
            else if (!d.secim.dosya) bilgi.textContent = d.secim.ad + (d.secim.sesVar ? " · ön kompozisyon, sesi birlikte dökülür" : " — sesi yok");
            else if (!d.secim.sesVar) { bilgi.textContent = d.secim.ad + " — sesi yok"; bilgi.classList.add("uyari"); }
            else bilgi.textContent = d.secim.ad;

            $("#kur").textContent = D.kurulu ? "Güncelle" : "Kompozisyona ekle";
            $("#kur").disabled = !D.gruplar.length || !D.comp;
            altDurum();
        }).catch(function () { /* AE meşgul; bir sonraki turda */ });
    }

    function altDurum() {
        var y = $("#durumYazi");
        if (!D.gruplar.length) { y.innerHTML = D.kurulu ? "<b>Kurulu altyazı var</b><br>Düzenlemek için ⋯ menüsü" : "Kurulu altyazı yok"; return; }
        var belirsiz = D.kelimeler.filter(function (k) { return k.g < BELIRSIZ; }).length;
        y.innerHTML = "<b>" + D.gruplar.length + " altyazı</b> · " + D.stilAdi +
            (belirsiz ? '<br><span style="color:var(--belirsiz)">' + belirsiz + " kelimeye bakmak iyi olur</span>" : "<br>" + D.kelimeler.length + " kelime");
    }

    // ================================================================ ilk kurulum

    var MODEL_ADI = { "large-v3": "Konuşma modeli · en iyi", "large-v3-turbo": "Konuşma modeli · hızlı", "madlad400-3b": "Çeviri modeli" };
    var MODEL_BOYU = { "large-v3": "3,1 GB", "large-v3-turbo": "1,6 GB", "madlad400-3b": "3 GB" };
    var iniyor = {};

    function kurulumKontrol() {
        return Motor.kurulumDurumu().then(function (d) {
            D.kurulum = d;
            kurulumCiz();
            return d;
        }).catch(function () { D.kurulum = null; kurulumCiz(); });
    }

    // Eksik olanlar: seçili kalite için konuşma modeli; NVIDIA kart varsa hızlandırma.
    function kurulumCiz() {
        var kart = $("#kurulum"), d = D.kurulum;
        if (!d) {
            kart.classList.remove("gizli");
            kart.classList.add("hata");
            $("#kurulumAciklama").textContent = "Yapay zekâ motoru bulunamadı. Fikr Altyazı'yı yeniden kurmayı dene.";
            $("#kurulumSatirlari").innerHTML = "";
            return;
        }
        kart.classList.remove("hata");
        var satirlar = [];
        if (!d.modeller[D.model] || iniyor[D.model]) satirlar.push({ is: "model", ad: D.model, baslik: MODEL_ADI[D.model], alt: MODEL_BOYU[D.model] + " · bir kez iner" });
        if (d.nvidia && (!d.gpu || iniyor.gpu)) satirlar.push({ is: "gpu", ad: "gpu", baslik: "NVIDIA hızlandırma", alt: "1,4 GB · ekran kartıyla 10 kat hızlı" });
        kart.classList.toggle("gizli", !satirlar.length);
        $("#kurulumAciklama").textContent = d.nvidia || d.platform !== "Windows"
            ? "Yapay zekâ modelleri bir kez indirilir; sonra her şey internetsiz çalışır."
            : "Bu bilgisayarda NVIDIA ekran kartı yok; işlem işlemcide yapılır. Hızlı model önerilir.";
        $("#kurulumSatirlari").innerHTML = satirlar.map(function (s) {
            var inen = iniyor[s.ad];
            return '<div class="kurulum-satir' + (inen ? " iniyor" : "") + '" data-is="' + s.is + '" data-ad="' + s.ad + '">' +
                "<b>" + s.baslik + "</b>" +
                (inen ? '<span class="ipucu" style="grid-column:2">' + (inen.yazi || "") + "</span>"
                      : '<button class="dugme sari kucuk" data-indir>İndir</button>') +
                "<span>" + s.alt + "</span>" +
                '<div class="cubuk"><i style="width:' + ((inen && inen.yuzde) || 2) + '%"></i></div></div>';
        }).join("");
    }

    // Bir kurulum işini başlatır; aynı iş zaten sürüyorsa onun sözünü döndürür.
    function kurulumIndir(is, ad) {
        var anahtar = is === "gpu" ? "gpu" : ad;
        if (iniyor[anahtar]) return iniyor[anahtar].soz;
        var kayit = { yuzde: 0, yazi: "Başlıyor" };
        iniyor[anahtar] = kayit;
        kurulumCiz();
        kayit.soz = Motor.kur(is, is === "gpu" ? null : ad, function (o) {
            if (o.tur !== "ilerleme") return;
            kayit.yuzde = o.yuzde;
            kayit.yazi = o.toplam ? String(o.inen).replace(".", ",") + " / " + String(o.toplam).replace(".", ",") + " GB" : Math.round(o.yuzde) + "%";
            var satir = document.querySelector('.kurulum-satir[data-ad="' + anahtar + '"]');
            if (satir) {
                $(".cubuk i", satir).style.width = Math.max(2, o.yuzde) + "%";
                var y = $(".ipucu", satir);
                if (y) y.textContent = kayit.yazi;
            }
        }).then(function () {
            delete iniyor[anahtar];
            bildir(is === "gpu" ? "NVIDIA hızlandırma hazır" : MODEL_ADI[ad] + " hazır");
            return kurulumKontrol();
        }, function (e) {
            delete iniyor[anahtar];
            kurulumCiz();
            throw e;
        });
        return kayit.soz;
    }

    // İş öncesi: model yoksa önce indir (kullanıcı "Yazıya dök"e bastıysa beklediği şey bu).
    function modelHazirla(ad) {
        if (Kopru.sahne) return Promise.resolve();
        var d = D.kurulum;
        if (d && d.modeller[ad]) return Promise.resolve();
        return kurulumKontrol().then(function (d2) {
            if (d2 && d2.modeller[ad]) return;
            return kurulumIndir("model", ad);
        });
    }

    // ================================================================ döküm

    var calisan = null;

    function dokumBaslat() {
        if (!D.comp) return bildir("Önce AE'de bir kompozisyon aç.", true);
        var hazirlik;
        var compZamani; // motor zamanı → kompozisyon zamanı

        if (D.kaynak === "katman") {
            var s = D.secim;
            if (!s) return bildir("Zaman çizelgesinde sesli bir katman seç.", true);
            if (!s.sesVar) return bildir(s.coklu ? "Seçili katmanların hiçbirinde ses yok." : "Seçili katmanın sesi yok.", true);
        }
        if (D.kaynak === "katman" && (D.secim.coklu || !D.secim.dosya)) {
            // Birden fazla katman ya da ön kompozisyon: yalnız seçili katmanların sesi, kurgudaki
            // zamanlarıyla tek dosyaya alınır (diğer katmanlar o an susturulur).
            if (Kopru.sahne) return bildir("Bu yalnızca AE içinde çalışır.", true);
            var hedefS = require("path").join(Motor.geciciKlasor(), "secili-ses-" + Date.now() + ".aif");
            ilerlemeGoster("Seçili katmanların sesi hazırlanıyor", null);
            hazirlik = Kopru.sesiDisaAktar(hedefS, "secili").then(function (r) {
                compZamani = function (t) { return r.kaydirma + t; };
                return { girdi: r.dosya };
            });
        } else if (D.kaynak === "katman") {
            var s = D.secim;
            var oran = (s.esneme || 100) / 100;
            var kaynakZamani = function (t) { return (t - s.baslangic) / oran; };
            hazirlik = Promise.resolve({
                girdi: s.dosya,
                baslangic: Math.max(0, kaynakZamani(s.giris)),
                bitis: kaynakZamani(s.cikis)
            });
            compZamani = function (t) { return s.baslangic + t * oran; };
        } else {
            if (Kopru.sahne) return bildir("Kompozisyon sesi yalnızca AE içinde alınabilir.", true);
            var hedef = require("path").join(Motor.geciciKlasor(), "comp-ses-" + Date.now() + ".aif");
            ilerlemeGoster("Kompozisyonun sesi hazırlanıyor", null);
            hazirlik = Kopru.sesiDisaAktar(hedef, true).then(function (r) {
                compZamani = function (t) { return r.kaydirma + t; };
                return { girdi: r.dosya };
            });
        }

        D.mesgul = true;
        $("#dokBaslat").disabled = true;
        $("#dokIptal").classList.remove("gizli");
        var basla = Date.now();
        var saat = setInterval(function () { $("#ilerlemeSure").textContent = Math.round((Date.now() - basla) / 1000) + " sn"; }, 500);
        ilerlemeGoster("Hazırlanıyor", null);

        hazirlik.then(function (g) {
            ilerlemeGoster(MODEL_ADI[D.model] + " indiriliyor", null);
            return modelHazirla(D.model).then(function () { return g; });
        }).then(function (g) {
            calisan = { girdi: g.girdi, dil: D.dil, model: D.model, sozluk: D.sozluk, baslangic: g.baslangic, bitis: g.bitis };
            return Motor.cozumle(calisan, function (o) {
                if (o.tur === "durum") ilerlemeGoster(o.mesaj.indexOf("Model") === 0 ? "Model yükleniyor" : o.mesaj, o.mesaj.indexOf("dökülüyor") > 0 ? 0 : null);
                if (o.tur === "ilerleme") ilerlemeGoster("Yazıya dökülüyor", o.yuzde);
            });
        }).then(function (j) {
            D.kelimeler = j.kelimeler.map(function (k) {
                return { m: k.m, b: Math.round(compZamani(k.b) * 1000) / 1000, s: Math.round(compZamani(k.s) * 1000) / 1000, g: k.g };
            });
            if (!D.kelimeler.length) throw new Error("Konuşma bulunamadı. Doğru katmanı seçtiğinden emin ol.");
            D.dokumDili = D.kaynakDil = j.dil || D.dil;
            D.izler = {};
            D.sesKaynagi = D.kaynak !== "katman" ? { tur: "comp" }
                : D.secim.coklu ? { tur: "katmanlar", adlar: D.secim.adlar } : { tur: "katman", ad: D.secim.ad };
            gruplariBol();
            otomatikEfektler();
            degisti();
            ilerlemeGoster("Bitti", 100);
            var sure = Math.round((Date.now() - basla) / 1000);
            bildir(D.kelimeler.length + " kelime, " + D.gruplar.length + " altyazı · " + sure + " sn");
            setTimeout(function () { sekmeAc("metin"); $("#ilerleme").classList.remove("acik"); }, 500);
        }).catch(function (e) {
            $("#ilerleme").classList.remove("acik");
            if (e.message !== "İptal edildi") bildir(e.message, true);
        }).then(function () {
            clearInterval(saat);
            D.mesgul = false;
            calisan = null;
            $("#dokBaslat").disabled = false;
            $("#dokIptal").classList.add("gizli");
        });
    }

    function ilerlemeGoster(yazi, yuzde) {
        $("#ilerleme").classList.add("acik");
        $("#ilerlemeDurum").textContent = yazi;
        var c = $("#cubuk");
        c.classList.toggle("belirsiz", yuzde === null);
        if (yuzde !== null) $("#cubukDolgu").style.width = Math.max(2, yuzde) + "%";
    }

    // ================================================================ metin düzenleyici

    function kucuk(s) { return s.toLocaleLowerCase("tr-TR"); }

    function listeyiCiz() {
        var liste = $("#liste");
        var aranan = kucuk($("#bul").value.trim());
        var zaman = altyazilar();
        var html = [];
        var belirsizSayi = 0, bulunan = 0;

        D.gruplar.forEach(function (g, gi) {
            var a = zaman[gi];
            var belirsizVar = false;
            var metin = kucuk(D.kelimeler.slice(g[0], g[1] + 1).map(function (k) { return k.m; }).join(" "));
            var eslesme = aranan && metin.indexOf(aranan) >= 0;
            if (eslesme) bulunan++;
            var satirHtml = a.satirlar.map(function (satir) {
                return satir.map(function (i) {
                    var k = D.kelimeler[i], sinif = "kelime";
                    if (k.g < BELIRSIZ) { sinif += " belirsiz"; belirsizVar = true; }
                    if (aranan && kucuk(k.m).indexOf(aranan) >= 0) sinif += " bulundu";
                    if (k.v) sinif += " vurgulu";
                    if (oneriVar(i)) sinif += " oneri";
                    if (k._d) sinif += " duzeltildi";
                    if (k.k) sinif += " sansurlu";
                    var emj = k.e ? '<i class="emj" style="background-image:url(emoji/' + Emoji.kodu(k.e) + '.png)"></i>' : "";
                    return '<span class="' + sinif + '" data-i="' + i + '"' + (k.g < BELIRSIZ ? ' title="Yapay zekâ emin değil (%' + Math.round(k.g * 100) + ')"' : "") + ">" + kacir(k.m) + emj + "</span>";
                }).join(" ");
            }).join('<span class="br"></span>');
            if (belirsizVar) belirsizSayi++;
            if (D.belirsizFiltre && !belirsizVar) return;
            if (aranan && !eslesme) return;
            var uzun = (a.s - a.b) < 0.7 && D.stil.tur === "satir";
            html.push('<div class="satir' + (gi === D.aktifGrup ? " aktif" : "") + (uzun ? " uzun" : "") + '" data-g="' + gi + '"' + (Paket.SAGDAN_SOLA[D.dokumDili] ? ' dir="rtl"' : "") + '>' +
                '<span class="zaman"' + (uzun ? ' title="Ekranda çok kısa kalıyor"' : "") + ">" + zamanYaz(a.b) + "</span>" +
                '<div class="yazi">' + satirHtml + "</div>" + oneriHaplari(g) +
                '<textarea class="duzenle" rows="2"></textarea>' +
                '<div class="duzenle-ipucu">Enter kaydet · Shift+Enter imleçten böl · Esc vazgeç</div>' +
                '<div class="islemler">' +
                '<button class="ikon-dugme" data-is="duzenle" title="Düzenle"><svg><use href="#i-kalem"/></svg></button>' +
                (gi < D.gruplar.length - 1 ? '<button class="ikon-dugme" data-is="birlestir" title="Alttakiyle birleştir"><svg><use href="#i-birlestir"/></svg></button>' : "") +
                '<button class="ikon-dugme" data-is="sil" title="Sil"><svg><use href="#i-sil"/></svg></button>' +
                "</div></div>");
        });
        liste.innerHTML = html.join("");
        $("#metinBos").classList.toggle("gizli", D.gruplar.length > 0);

        var ozet = [];
        ozet.push('<span class="cip">' + D.gruplar.length + " altyazı</span>");
        if (belirsizSayi) ozet.push('<span class="cip tik uyari' + (D.belirsizFiltre ? " secili" : "") + '" id="belirsizCip">' + belirsizSayi + " altyazıda şüpheli kelime</span>");
        if (aranan) ozet.push('<span class="cip">' + bulunan + " eşleşme</span>");
        if (D.oneriler.length) {
            ozet.push('<span class="cip oneri-cip" id="oneriGit" title="Sıradaki öneriye git">' + D.oneriler.length + " öneri</span>");
            ozet.push('<span class="cip oneri-cip" id="oneriTumu" title="Tüm önerileri uygula">Tümünü uygula</span>');
        }
        $("#ozet").innerHTML = ozet.join("");
    }

    function kacir(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

    function duzenlemeyiAc(satir) {
        $$(".satir.duzenleniyor").forEach(function (s) { if (s !== satir) s.classList.remove("duzenleniyor"); });
        var g = D.gruplar[+satir.dataset.g];
        var ta = $(".duzenle", satir);
        ta.value = D.kelimeler.slice(g[0], g[1] + 1).map(function (k) { return k.m; }).join(" ");
        satir.classList.add("duzenleniyor");
        ta.style.height = "auto";
        ta.style.height = (ta.scrollHeight + 2) + "px";
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
    }

    function listeOlaylari() {
        var liste = $("#liste");

        liste.addEventListener("click", function (e) {
            var ou = e.target.closest("[data-oneri-uygula]"), og = e.target.closest("[data-oneri-gec]");
            if (ou || og) {
                e.stopPropagation();
                var o = D.oneriler[+(ou || og).dataset[ou ? "oneriUygula" : "oneriGec"]];
                if (ou) {
                    var geri = anlikGoruntu();
                    var eski = D.kelimeler.slice(o.ilk, o.son + 1).map(function (k) { return k.m; }).join(" ");
                    oneriUygula(o);
                    bildir("“" + eski + "” → “" + o.yeni + "”", false, { yazi: "Geri al", is: geri });
                } else D.oneriler.splice(D.oneriler.indexOf(o), 1);
                degisti();
                if (D.oneriler.length) setTimeout(onerilereGit, 60);
                return;
            }
            var satir = e.target.closest(".satir");
            if (!satir) return;
            var gi = +satir.dataset.g;
            var is = e.target.closest("[data-is]");
            if (is) {
                e.stopPropagation();
                if (is.dataset.is === "duzenle") return duzenlemeyiAc(satir);
                if (is.dataset.is === "birlestir") { grupBirlestir(gi); degisti(); return; }
                if (is.dataset.is === "sil") { grupSil(gi); degisti(); bildir("Altyazı silindi"); return; }
            }
            if (satir.classList.contains("duzenleniyor")) return;
            D.aktifGrup = gi;
            $$(".satir.aktif").forEach(function (s) { s.classList.remove("aktif"); });
            satir.classList.add("aktif");
            // Tıklanan kelimenin, yoksa altyazının başına git.
            var k = e.target.closest(".kelime");
            Kopru.zamanaGit(k ? D.kelimeler[+k.dataset.i].b : D.kelimeler[D.gruplar[gi][0]].b);
            if (k) { e.stopPropagation(); kelimeMenusuAc(+k.dataset.i, k); }
        });

        liste.addEventListener("dblclick", function (e) {
            var satir = e.target.closest(".satir");
            if (satir && !satir.classList.contains("duzenleniyor")) duzenlemeyiAc(satir);
        });

        liste.addEventListener("keydown", function (e) {
            if (!e.target.classList.contains("duzenle")) return;
            var satir = e.target.closest(".satir"), gi = +satir.dataset.g, ta = e.target;
            if (e.key === "Escape") { satir.classList.remove("duzenleniyor"); return; }
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (e.shiftKey) {
                // İmleçten önceki kelime sayısı kadarı üstte kalır.
                var once = ta.value.slice(0, ta.selectionStart).trim().split(/\s+/).filter(Boolean).length;
                grupMetniDegistir(gi, ta.value);
                grupBol(gi, once);
            } else {
                grupMetniDegistir(gi, ta.value);
            }
            degisti();
        });

        liste.addEventListener("input", function (e) {
            if (!e.target.classList.contains("duzenle")) return;
            e.target.style.height = "auto";
            e.target.style.height = (e.target.scrollHeight + 2) + "px";
        });

        $("#ozet").addEventListener("click", function (e) {
            if (e.target.id === "belirsizCip") { D.belirsizFiltre = !D.belirsizFiltre; listeyiCiz(); }
            if (e.target.id === "oneriGit") onerilereGit();
            if (e.target.id === "oneriTumu") {
                var n = D.oneriler.length, geri = anlikGoruntu();
                // Sondan başa: öndeki uygulama sonrakilerin sırasını kaydırmasın.
                D.oneriler.slice().sort(function (a, b) { return b.ilk - a.ilk; }).forEach(oneriUygula);
                degisti();
                bildir(n + " düzeltme uygulandı", false, { yazi: "Geri al", is: geri });
            }
        });

        $("#bul").addEventListener("input", listeyiCiz);
        $("#gozdenGecir").addEventListener("click", function () { gozdenGecir(this); });
        $("#degistirAc").addEventListener("click", function () {
            $("#degistirSatiri").classList.toggle("acik");
            $("#degistirYeni").focus();
        });
        $("#degistirTumu").addEventListener("click", function () {
            var aranan = $("#bul").value.trim(), yeni = $("#degistirYeni").value;
            if (!aranan) return bildir("Önce aranacak metni yaz.", true);
            var desen = new RegExp(aranan.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
            var sayi = 0;
            for (var gi = D.gruplar.length - 1; gi >= 0; gi--) {
                var g = D.gruplar[gi];
                var metin = D.kelimeler.slice(g[0], g[1] + 1).map(function (k) { return k.m; }).join(" ");
                var degisik = metin.replace(desen, function () { sayi++; return yeni; });
                if (degisik !== metin) grupMetniDegistir(gi, degisik);
            }
            degisti();
            bildir(sayi ? sayi + " yerde değiştirildi" : "Eşleşme yok", !sayi);
        });
        $("#yenidenBol").addEventListener("click", function () {
            gruplariBol();
            degisti();
            bildir("Metin '" + D.stilAdi + "' kurallarıyla yeniden bölündü");
        });
    }

    // ================================================================ stil

    var sahne = new Onizleme.Sahne($("#onizleme"), $("#sahneYazi"));

    function ornekSatirlar() {
        var st = D.stil;
        // Etkin izden örnek: tercihen vurgu ya da emoji taşıyan, en az üç kelimelik bir altyazı.
        var sira = null, yedek = null;
        for (var gi = 0; gi < D.gruplar.length && !sira; gi++) {
            var g = D.gruplar[gi];
            if (g[1] - g[0] < 2) continue;
            var aday = [];
            for (var i = g[0]; i <= g[1]; i++) aday.push(i);
            if (aday.some(function (j) { return D.kelimeler[j].v || D.kelimeler[j].e; })) sira = aday;
            else if (!yedek) yedek = aday;
        }
        sira = sira || yedek;
        var kelimeler = D.kelimeler, dil = D.dokumDili;
        if (!sira) {
            // Örnek metin vurgu ve emojiyi de göstersin: stil kartı gibi, işaretli bir cümle.
            // İ, Ş, Ğ bilerek var: Türkçe büyük harf dönüşümü örnekte görünsün.
            kelimeler = [{ m: "Bu" }, { m: "fikir", e: "💡" }, { m: "işinizi" }, { m: "tamamen", v: true },
                { m: "değiştirecek" }];
            dil = "tr";
            sira = kelimeler.map(function (k, i) { return i; });
            if (st.bolme.maxKelime) sira = sira.slice(0, st.bolme.maxKelime);
        }
        var s2 = Paket.dileUyarla(st, dil);
        return {
            stil: s2,
            satirlar: Bolucu.satirlaraBol(kelimeler, sira, st.bolme).map(function (satir) {
                return satir.map(function (i) {
                    var w = kelimeler[i];
                    return { m: Paket.bicimle(w.k ? Sansur.maskele(w.m, D.efekt.sansurBicim) : w.m, s2, dil), v: !!w.v, e: w.e || null };
                });
            })
        };
    }

    function onizlemeCiz() {
        if (!$(".bolum[data-bolum=stil]").classList.contains("secili")) return;
        var ps = Paket.SAGDAN_SOLA[D.dokumDili] ? (D.stil.yaziTipiAR || "Cairo-Bold") : D.stil.yaziTipi;
        if (!Kopru.sahne && !yuklenenler[ps]) { yaziTipiYukle(ps).then(function (y) { if (y) onizlemeCiz(); }); }
        var oran = D.comp ? D.comp.genislik / D.comp.yukseklik : 9 / 16;
        var o = ornekSatirlar();
        sahne.ciz(o.stil, o.satirlar, oran, D.aileHaritasi);
        $("#onizlemeEtiket").textContent = D.comp ? D.comp.genislik + "×" + D.comp.yukseklik : "Önizleme";
    }

    function tumStiller() {
        return Stiller.LISTE.map(function (s) { return { ad: s.ad, stil: Stiller.stil(s.ad), hazir: true }; })
            .concat(D.ozelStiller.map(function (s) { return { ad: s.ad, stil: s.stil, hazir: false }; }));
    }

    function stilKartlariniCiz() {
        var k = $("#stilKartlari");
        k.innerHTML = "";
        tumStiller().forEach(function (s) {
            var el = document.createElement("div");
            el.className = "stil-karti" + (s.ad === D.stilAdi ? " secili" : "");
            el.innerHTML = '<div class="mini"></div><div class="ad"></div>' +
                (s.hazir ? "" : '<button class="ikon-dugme sil" title="Stili sil"><svg><use href="#i-sil"/></svg></button>');
            $(".ad", el).textContent = s.ad;
            Onizleme.mini(s.stil, $(".mini", el), D.aileHaritasi);
            el.addEventListener("click", function (e) {
                if (e.target.closest(".sil")) {
                    D.ozelStiller = D.ozelStiller.filter(function (o) { return o.ad !== s.ad; });
                    sakla("ozelStiller", D.ozelStiller);
                    stilKartlariniCiz();
                    return;
                }
                stilSec(s.ad, kopya(s.stil));
            });
            k.appendChild(el);
        });
    }

    function stilSec(ad, stil) {
        var eskiBolme = JSON.stringify(D.stil.bolme);
        D.stil = Stiller.derinBirlestir(Stiller.TEMEL, stil);
        D.stilAdi = ad;
        sakla("stil", { ad: ad, stil: D.stil });
        denetimleriDoldur();
        stilKartlariniCiz();
        // Önce yeniden böl: önizleme örneği yeni gruplardan seçilsin.
        if (D.kelimeler.length && JSON.stringify(D.stil.bolme) !== eskiBolme) {
            gruplariBol();
            degisti();
            bildir("Metin yeni stile göre yeniden bölündü");
        } else altDurum();
        onizlemeCiz();
    }

    // Denetimler data-alan ile stil nesnesine bağlı. Birkaç alan türetilmiş:
    // kelimeTuru ↔ tur, cikisAcik ↔ cikis.tur.
    function alanDegeri(alan) {
        if (alan === "kelimeTuru") return D.stil.tur === "kelime";
        if (alan === "cikisAcik") return D.stil.cikis.tur !== "yok";
        return yolAl(D.stil, alan);
    }

    function alanYaz(alan, v) {
        if (alan === "kelimeTuru") {
            D.stil.tur = v ? "kelime" : "satir";
            if (v && !D.stil.aktif.acik) D.stil.aktif.acik = true;
        } else if (alan === "cikisAcik") {
            D.stil.cikis = v ? { tur: "solma", sure: 0.1 } : { tur: "yok", sure: 0 };
        } else if (alan === "aktif.kutu.acik") {
            yolYaz(D.stil, alan, v);
            if (v) D.stil.aktif.acik = true;
        } else if (alan === "gelecek.mod") {
            D.stil.gelecek = { mod: v, opaklik: v === "gizle" ? 0 : v === "soluk" ? 35 : 100 };
        } else {
            yolYaz(D.stil, alan, v);
        }
    }

    function ciktiYaz(input) {
        var o = input.parentNode.querySelector("output");
        if (!o) return;
        var v = +input.value, a = input.dataset.alan;
        o.textContent = a === "konum.y" ? Math.round(v * 100) + "%" :
            a === "satirAraligi" ? v.toFixed(2) :
            a === "bolme.maxKelime" && v === 0 ? "—" :
            a === "aktif.olcek" ? "%" + v : String(v);
        var min = +input.min, max = +input.max;
        input.style.setProperty("--dolu", ((v - min) / (max - min) * 100) + "%");
    }

    function denetimleriDoldur() {
        $$("[data-alan]").forEach(function (el) {
            var v = alanDegeri(el.dataset.alan);
            if (el.type === "checkbox") el.checked = !!v;
            else if (el.type === "color") {
                el.value = hex(v);
                el.nextElementSibling.style.background = el.value;
                var kod = el.closest(".yan") && el.closest(".yan").querySelector(".renk-kod");
                if (kod) kod.textContent = el.value.toUpperCase();
            } else if (el.type === "range") { el.value = v; ciktiYaz(el); }
        });
        $$("[data-alan-secici]").forEach(function (grup) {
            var v = yolAl(D.stil, grup.dataset.alanSecici);
            $$(".secenek", grup).forEach(function (b) { b.classList.toggle("secili", b.dataset.deger === v); });
        });
        var kelime = D.stil.tur === "kelime";
        $$(".vurgu-alani").forEach(function (el) { el.classList.toggle("gizli", !kelime); });
        yazitipiSeciciDoldur();
    }

    function yazitipiSeciciDoldur() {
        var ps = D.stil.yaziTipi, k = D.aileHaritasi[ps];
        var aile = $("#fAile"), bicem = $("#fBicem");
        if (!aile.options.length) {
            aile.innerHTML = D.aileler.map(function (a) { return "<option>" + kacir(a[0]) + "</option>"; }).join("");
        }
        var aileAd = k ? k[0] : null;
        if (!aileAd) {
            // Stildeki yazı tipi bu bilgisayarda yok: listede görünsün, uyarı ver.
            aile.insertAdjacentHTML("afterbegin", "<option>" + kacir(ps) + " (yok)</option>");
            aile.selectedIndex = 0;
            bicem.innerHTML = "";
            return;
        }
        aile.value = aileAd;
        var bulunan = D.aileler.filter(function (a) { return a[0] === aileAd; })[0];
        bicem.innerHTML = bulunan[1].map(function (b) { return '<option value="' + b[1] + '">' + kacir(b[0]) + "</option>"; }).join("");
        bicem.value = ps;
    }

    var cizZamani = null;
    function stilDegisti() {
        if (D.stilAdi.slice(-1) !== "*") D.stilAdi = D.stilAdi + " *";
        sakla("stil", { ad: D.stilAdi, stil: D.stil });
        clearTimeout(cizZamani);
        cizZamani = setTimeout(function () { onizlemeCiz(); stilKartlariniCiz(); }, 60);
        altDurum();
    }

    function stilOlaylari() {
        $("#govde").addEventListener("input", function (e) {
            var el = e.target, alan = el.dataset.alan;
            if (!alan) return;
            var v = el.type === "checkbox" ? el.checked : el.type === "color" ? Stiller.hex(el.value) : el.type === "range" ? +el.value : el.value;
            alanYaz(alan, v);
            if (el.type === "range") ciktiYaz(el);
            if (el.type === "color") {
                el.nextElementSibling.style.background = el.value;
                var kod = el.closest(".yan").querySelector(".renk-kod");
                if (kod) kod.textContent = el.value.toUpperCase();
            }
            if (alan === "kelimeTuru" || alan === "aktif.kutu.acik") denetimleriDoldur();
            stilDegisti();
            if (alan.indexOf("bolme.") === 0 && D.kelimeler.length) {
                clearTimeout(stilOlaylari.bol);
                stilOlaylari.bol = setTimeout(function () { gruplariBol(); degisti(); }, 250);
            }
        });

        $$("[data-alan-secici]").forEach(function (grup) {
            grup.addEventListener("click", function (e) {
                var b = e.target.closest(".secenek");
                if (!b) return;
                alanYaz(grup.dataset.alanSecici, b.dataset.deger);
                $$(".secenek", grup).forEach(function (x) { x.classList.toggle("secili", x === b); });
                stilDegisti();
            });
        });

        $("#fAile").addEventListener("change", function () {
            var a = D.aileler.filter(function (x) { return x[0] === $("#fAile").value; })[0];
            if (!a) return;
            // Aynı ağırlığa en yakın biçemi seç; yoksa ilkini.
            var eski = (D.aileHaritasi[D.stil.yaziTipi] || [])[1] || "Bold";
            var uygun = a[1].filter(function (b) { return b[0] === eski; })[0] ||
                a[1].filter(function (b) { return /bold|black|heavy/i.test(b[0]) && !/italic/i.test(b[0]); })[0] || a[1][0];
            D.stil.yaziTipi = uygun[1];
            yazitipiSeciciDoldur();
            stilDegisti();
        });
        $("#fBicem").addEventListener("change", function () {
            D.stil.yaziTipi = $("#fBicem").value;
            stilDegisti();
        });

        $("#stilKaydet").addEventListener("click", function () {
            var sira = $("#stilKaydet").parentNode;
            if ($("#stilAdGir")) return;
            sira.insertAdjacentHTML("afterbegin",
                '<input type="text" id="stilAdGir" placeholder="Stil adı" style="flex:1;height:28px;border-radius:999px;padding:4px 12px">');
            var giris = $("#stilAdGir");
            giris.value = D.stilAdi.replace(/ \*$/, "") + " (benim)";
            giris.focus(); giris.select();
            giris.addEventListener("keydown", function (e) {
                if (e.key === "Escape") return giris.remove();
                if (e.key !== "Enter") return;
                var ad = giris.value.trim();
                if (!ad) return;
                D.ozelStiller = D.ozelStiller.filter(function (o) { return o.ad !== ad; });
                D.ozelStiller.push({ ad: ad, stil: kopya(D.stil) });
                sakla("ozelStiller", D.ozelStiller);
                D.stilAdi = ad;
                sakla("stil", { ad: ad, stil: D.stil });
                giris.remove();
                stilKartlariniCiz();
                altDurum();
                bildir("'" + ad + "' kaydedildi");
            });
        });

        window.addEventListener("resize", function () { clearTimeout(cizZamani); cizZamani = setTimeout(onizlemeCiz, 120); });
    }

    // ================================================================ kurulum

    function kur() {
        if (!D.gruplar.length || !D.comp) return;
        var dugme = $("#kur");
        dugme.disabled = true;
        var eskiYazi = dugme.textContent;
        dugme.textContent = "Kuruluyor…";
        D.mesgul = true;
        var paket = Paket.paketle(D.kelimeler, altyazilar(), kopya(D.stil), {
            dil: D.dokumDili, compKimlik: D.comp.kimlik, sansurBicim: D.efekt.sansurBicim,
            emojiKlasoru: Kopru.sahne ? "" : Kopru.kok.replace(/\\/g, "/") + "/emoji"
        });
        // Sesli sansür: konuşulan dilin sansürlü kelimeleri (çeviri izinde zamanlar tahmini olduğu için).
        var araliklar = D.efekt.sansurSes === "yok" ? [] : kaynakKelimeleri().filter(function (k) { return k.k; })
            .map(function (k) { return [Math.round(k.b * 1000) / 1000, Math.round(k.s * 1000) / 1000]; });
        var eskiAraliklar = D.sonSansur || [];
        D.sonSansur = araliklar;
        paket.durum = JSON.stringify(durumNesnesi());
        var sonuc;
        olcuEkle(paket).then(function () { return Kopru.kur(paket); }).then(function (r) {
            D.kurulu = true;
            sonuc = r;
            if (!araliklar.length && !eskiAraliklar.length) return null;
            return Kopru.sesiSansurle({
                compKimlik: D.comp.kimlik, araliklar: araliklar, eskiAraliklar: eskiAraliklar,
                mod: D.efekt.sansurSes, kaynak: D.sesKaynagi || { tur: "comp" },
                bipDosyasi: Kopru.sahne ? "" : Motor.bipDosyasi().replace(/\\/g, "/")
            });
        }).then(function (ses) {
            oturumuSakla();
            bildir(sonuc.sayi + " altyazı kuruldu · " + (sonuc.ms / 1000).toFixed(1).replace(".", ",") + " sn" +
                (ses && ses.aralik ? " · " + ses.aralik + " yerde ses " + (D.efekt.sansurSes === "bip" ? "biplendi" : "kısıldı") : ""));
        }).catch(function (e) {
            bildir(e.message, true);
        }).then(function () {
            D.mesgul = false;
            dugme.disabled = false;
            dugme.textContent = D.kurulu ? "Güncelle" : eskiYazi;
        });
    }

    /*
     * Yazı tipini panele yükler. Adobe Fonts'tan etkinleşen yazı tiplerini (ör. Cairo) AE görür
     * ama panelin Chromium'u görmez: önizleme yanlış yazı tipiyle çizer, ölçüm %40 sapar.
     * Dosya AE'den öğrenilir, Node ile okunur, PostScript adıyla FontFace olarak eklenir;
     * cssYazi zaten PostScript adını yedek aile olarak yazıyor.
     */
    var yuklenenler = {};
    function yaziTipiYukle(ps) {
        if (Kopru.sahne || !ps) return Promise.resolve(false);
        if (yuklenenler[ps]) return yuklenenler[ps];
        yuklenenler[ps] = Kopru.yaziTipiDosyasi(ps).then(function (r) {
            if (!r.yer) return false;
            var veri = require("fs").readFileSync(r.yer);
            var k = D.aileHaritasi[ps] || [ps, "Regular"];
            var y = Onizleme.cssYazi({ yaziTipi: ps }, D.aileHaritasi);
            var yuz = new FontFace(ps, veri.buffer.slice(veri.byteOffset, veri.byteOffset + veri.byteLength),
                { weight: String(y.agirlik), style: y.italik ? "italic" : "normal" });
            return yuz.load().then(function (f) { document.fonts.add(f); return true; });
        }).catch(function () { return false; });
        return yuklenenler[ps];
    }

    // Aktif kelime kutusu için kelime genişlikleri: canvas'ta, stilin yazı tipiyle, 1080
    // ölçeğinde. AE bir kalibrasyon cümlesiyle oranı düzeltir (bkz. kurucu.jsx).
    function olcuEkle(paket) {
        var st = paket.stil;
        if (!(st.tur === "kelime" && st.aktif.acik && st.aktif.kutu.acik)) return Promise.resolve();
        return yaziTipiYukle(st.yaziTipi).then(function () { olcuHesapla(paket); });
    }

    function olcuHesapla(paket) {
        var st = paket.stil;
        var y = Onizleme.cssYazi(st, D.aileHaritasi);
        var c = document.createElement("canvas").getContext("2d");
        // Yüklenen yüz PostScript adıyla kayıtlı; önce onu dene ki sistemdeki başka bir sürüme kaymasın.
        c.font = (y.italik ? "italic " : "") + y.agirlik + " " + st.boyut + "px \"" + st.yaziTipi + "\", " + y.aile;
        var iz = (st.izleme || 0) / 1000 * st.boyut;
        var gen = function (m) { return c.measureText(m).width + iz * Array.from(m).length; };
        var bosluk = { normal: " ", genis: " ", cokGenis: " " }[st.kelimeBoslugu] || " ";
        var ornek = st.rtl ? "مرحبا بكم في المدينة"
                           : "HAMBURGEFONSTIV hamburgefonstiv 0123";
        paket.kalibrasyon = { metin: ornek, gen: gen(ornek), aralik: gen("H" + bosluk + "H") - 2 * gen("H") };
        paket.altyazilar.forEach(function (a) {
            a.olcu = a.satirlar.map(function (satir) { return satir.map(function (m) { return Math.round(gen(m) * 10) / 10; }); });
        });
    }

    function durumuYukle(ham, sessiz) {
        var d;
        try { d = JSON.parse(ham); } catch (e) { if (!sessiz) bildir("Kayıtlı altyazı okunamadı.", true); return false; }
        if (!durumuUygula(d)) return false;
        if (d.stil) { D.stil = Stiller.derinBirlestir(Stiller.TEMEL, d.stil); D.stilAdi = d.stilAdi || "Kayıtlı"; }
        efektDenetimleriDoldur();
        denetimleriDoldur();
        stilKartlariniCiz();
        degisti();
        return true;
    }

    // ================================================================ efekt: vurgu, emoji, sansür

    function claudeHazir() { return !!(D.claude.anahtar && D.claude.oner) && !Kopru.sahne; }

    // Claude anahtarını dener (model listesi; kredi harcamaz) ve alanın altına yazar.
    var claudeDogrulandi = false, claudeSira = 0, claudeAnahtarDugmesi = null;
    function claudeDogrula() {
        var durum = $("#claudeAnahtarDurum"), sira = ++claudeSira;
        claudeDogrulandi = false;
        if (!D.claude.anahtar) { baglantiYaz(durum, "bos", "Anahtar: console.anthropic.com › API Keys"); return; }
        baglantiYaz(durum, "bekliyor", "Anahtar kontrol ediliyor…");
        Motor.claude("dogrula", {}, D.claude.anahtar).then(function () {
            if (sira !== claudeSira) return;
            claudeDogrulandi = true;
            baglantiYaz(durum, "bagli", "<b>Bağlandı</b> · anahtar çalışıyor");
        }, function (e) {
            if (sira !== claudeSira) return;
            baglantiYaz(durum, "hata", kacir(e.message));
        });
    }

    function efektSayilari() {
        var v = 0, e = 0, k = 0;
        D.kelimeler.forEach(function (w) { if (w.v) v++; if (w.e) e++; if (w.k) k++; });
        $("#sayiVurgu").textContent = v ? v + " kelime" : "";
        $("#sayiEmoji").textContent = e ? e + " emoji" : "";
        $("#sayiSansur").textContent = k ? k + " kelime" : "";
        $("#claudeDurum").textContent = D.claude.anahtar ? (D.claude.oner ? "açık" : "anahtar kayıtlı · kapalı") : "kapalı";
        document.documentElement.style.setProperty("--vurgu-rengi", hex(D.stil.vurgu.renk));
    }

    function efektDenetimleriDoldur() {
        $$("[data-efekt-secici]").forEach(function (grup) {
            var v = D.efekt[grup.dataset.efektSecici];
            $$(".secenek", grup).forEach(function (b) { b.classList.toggle("secili", b.dataset.deger === v); });
        });
        $("#sansurOzel").value = D.efekt.sansurOzel || "";
        $("#claudeAnahtar").value = D.claude.anahtar || "";
        if (claudeAnahtarDugmesi) claudeAnahtarDugmesi();
        $("#claudeOner").checked = !!D.claude.oner;
    }

    // Döküm ya da çeviri bittiğinde: sansür her zaman taranır; vurgu ve emoji stilde açıksa önerilir.
    function otomatikEfektler() {
        sansurTara(true);
        if (D.stil.vurgu.acik) vurguOnerYerel();
        if (D.stil.emoji.acik) emojiOnerYerel();
    }

    function vurguOnerYerel() {
        D.kelimeler.forEach(function (w) { delete w.v; });
        Oneri.vurgu(D.kelimeler, D.gruplar, D.dokumDili, D.efekt.vurguSiklik).forEach(function (i) { D.kelimeler[i].v = true; });
    }

    function emojiOnerYerel() {
        D.kelimeler.forEach(function (w) { delete w.e; });
        var o = Emoji.oner(D.kelimeler, D.gruplar, D.efekt.emojiSiklik, D.dokumDili);
        Object.keys(o).forEach(function (i) { D.kelimeler[i].e = o[i]; });
    }

    // Claude'dan vurgu ve emoji birlikte gelir; hangisi istendiyse o uygulanır.
    function claudeOner(neler) {
        var istek = {
            dil: D.dokumDili, siklik: D.efekt.emojiSiklik,
            emojiler: Emoji.liste().map(function (x) { return { e: x.e, ad: x.ad }; }),
            altyazilar: D.gruplar.map(function (g, gi) {
                return { id: gi, kelimeler: D.kelimeler.slice(g[0], g[1] + 1).map(function (w) { return w.m; }) };
            })
        };
        return Motor.claude("zenginlestir", istek, D.claude.anahtar).then(function (r) {
            if (neler.vurgu) D.kelimeler.forEach(function (w) { delete w.v; });
            if (neler.emoji) D.kelimeler.forEach(function (w) { delete w.e; });
            r.altyazilar.forEach(function (a) {
                var g = D.gruplar[a.id];
                if (!g) return;
                if (neler.vurgu) a.vurgu.forEach(function (i) { if (g[0] + i <= g[1]) D.kelimeler[g[0] + i].v = true; });
                if (neler.emoji && a.emoji && a.emojiKelime >= 0 && g[0] + a.emojiKelime <= g[1]) D.kelimeler[g[0] + a.emojiKelime].e = a.emoji;
            });
        });
    }

    function sansurTara(sessiz) {
        var bulunan = Sansur.tara(D.kelimeler, D.dokumDili, { seviye: D.efekt.sansurSeviye, ozel: D.efekt.sansurOzel });
        D.kelimeler.forEach(function (w) { delete w.k; });
        bulunan.forEach(function (i) { D.kelimeler[i].k = true; });
        if (!sessiz) bildir(bulunan.length ? bulunan.length + " kelime sansürlenecek" : "Sansürlenecek kelime bulunamadı");
        return bulunan.length;
    }

    function isleyen(dugme, is) {
        var yazi = dugme.textContent;
        dugme.disabled = true;
        dugme.textContent = "…";
        return Promise.resolve().then(is).catch(function (e) { bildir(e.message, true); }).then(function () {
            dugme.disabled = false;
            dugme.textContent = yazi;
            degisti();
            onizlemeCiz();
        });
    }

    function efektOlaylari() {
        $$("[data-efekt-secici]").forEach(function (grup) {
            grup.addEventListener("click", function (e) {
                var b = e.target.closest(".secenek");
                if (!b) return;
                D.efekt[grup.dataset.efektSecici] = b.dataset.deger;
                $$(".secenek", grup).forEach(function (x) { x.classList.toggle("secili", x === b); });
                sakla("efekt", D.efekt);
                if (grup.dataset.efektSecici === "sansurBicim") { listeyiCiz(); onizlemeCiz(); }
            });
        });
        $("#sansurOzel").addEventListener("input", function () { D.efekt.sansurOzel = $("#sansurOzel").value; sakla("efekt", D.efekt); });

        $("#vurguOner").addEventListener("click", function () {
            if (!D.kelimeler.length) return bildir("Önce metin gerekiyor.", true);
            isleyen(this, function () {
                if (claudeHazir()) return claudeOner({ vurgu: true }).then(function () { bildir("Claude anahtar kelimeleri seçti"); });
                vurguOnerYerel();
                bildir(D.kelimeler.filter(function (w) { return w.v; }).length + " anahtar kelime seçildi");
            });
        });
        $("#emojiOner").addEventListener("click", function () {
            if (!D.kelimeler.length) return bildir("Önce metin gerekiyor.", true);
            isleyen(this, function () {
                if (claudeHazir()) return claudeOner({ emoji: true }).then(function () { bildir("Claude emojileri seçti"); });
                emojiOnerYerel();
                bildir(D.kelimeler.filter(function (w) { return w.e; }).length + " emoji eklendi");
            });
        });
        $("#vurguTemizle").addEventListener("click", function () { D.kelimeler.forEach(function (w) { delete w.v; }); degisti(); onizlemeCiz(); });
        $("#emojiTemizle").addEventListener("click", function () { D.kelimeler.forEach(function (w) { delete w.e; }); degisti(); onizlemeCiz(); });
        $("#sansurTara").addEventListener("click", function () { sansurTara(); degisti(); });
        $("#sansurTemizle").addEventListener("click", function () { D.kelimeler.forEach(function (w) { delete w.k; }); degisti(); });

        claudeAnahtarDugmesi = anahtarAlani($("#claudeAnahtar"), $("#claudeKaydet"),
            function () { return D.claude.anahtar; },
            function (v) {
                D.claude.anahtar = v;
                if (v && !D.claude.oner) { D.claude.oner = true; $("#claudeOner").checked = true; }
                sakla("claude", D.claude);
                efektSayilari();
                claudeDogrula();
                if (v) bildir("Claude anahtarı kaydedildi");
            });
        // Kayıtlı anahtar, bölüm ilk açıldığında bir kez denenir.
        $("#grupClaude").addEventListener("toggle", function () { if (this.open && D.claude.anahtar && !claudeDogrulandi) claudeDogrula(); });
        $("#claudeOner").addEventListener("change", function () {
            D.claude.oner = $("#claudeOner").checked;
            if (D.claude.oner && !D.claude.anahtar) { bildir("Önce API anahtarını gir.", true); D.claude.oner = false; $("#claudeOner").checked = false; }
            sakla("claude", D.claude);
            efektSayilari();
        });
    }

    // ================================================================ kelime menüsü

    var menuKelime = -1;

    function kelimeMenusuAc(i, el) {
        menuKelime = i;
        var w = D.kelimeler[i], m = $("#kelimeMenu");
        $('[data-km="vurgu"]', m).classList.toggle("acik", !!w.v);
        $('[data-km="sansur"]', m).classList.toggle("acik", !!w.k);
        $$("#kmEmojiler button").forEach(function (b) { b.classList.toggle("secili", b.dataset.e === w.e); });
        m.classList.add("acik");
        var r = el.getBoundingClientRect(), g = m.offsetWidth, y = m.offsetHeight;
        var x = Math.min(Math.max(8, r.left + r.width / 2 - g / 2), window.innerWidth - g - 8);
        var ust = r.bottom + 6 + y > window.innerHeight - 8 ? r.top - y - 6 : r.bottom + 6;
        m.style.left = x + "px";
        m.style.top = Math.max(8, ust) + "px";
    }

    function kelimeMenusuKapat() { $("#kelimeMenu").classList.remove("acik"); menuKelime = -1; }

    function kelimeMenusuOlaylari() {
        var kutu = $("#kmEmojiler");
        kutu.innerHTML = Emoji.liste().map(function (x) {
            return '<button data-e="' + x.e + '" title="' + x.ad + '" style="background-image:url(emoji/' + x.kod + '.png)"></button>';
        }).join("");
        $("#kelimeMenu").addEventListener("click", function (e) {
            e.stopPropagation();
            if (menuKelime < 0) return;
            var w = D.kelimeler[menuKelime];
            var b = e.target.closest("[data-km], [data-e]");
            if (!b) return;
            if (b.dataset.km === "vurgu") w.v = !w.v;
            else if (b.dataset.km === "sansur") w.k = !w.k;
            else if (b.dataset.km === "emojiYok") delete w.e;
            else if (b.dataset.e) w.e = b.dataset.e;
            if (!w.v) delete w.v;
            if (!w.k) delete w.k;
            kelimeMenusuKapat();
            degisti();
        });
        document.addEventListener("click", kelimeMenusuKapat);
        $("#govde").addEventListener("scroll", kelimeMenusuKapat);
    }

    // ================================================================ diller ve çeviri

    function dilSeridiCiz() {
        var k = $("#diller");
        if (!D.kelimeler.length) { k.innerHTML = ""; return; }
        izKaydet();
        var diller = Object.keys(D.izler);
        if (diller.indexOf(D.kaynakDil) > 0) { diller.splice(diller.indexOf(D.kaynakDil), 1); diller.unshift(D.kaynakDil); }
        k.innerHTML = diller.map(function (d) {
            return '<button class="dil-hap' + (d === D.dokumDili ? " secili" : "") + '" data-dil="' + d + '">' +
                (DIL_ADI[d] || d.toUpperCase()) + (d === D.kaynakDil ? " <small>orijinal</small>" : '<span class="kapat" data-sil="' + d + '" title="Çeviriyi sil">×</span>') +
                "</button>";
        }).join("") + '<button class="dil-hap ekle" id="ceviriAc">+ Çevir</button>';
    }

    var ceviriHedefi = null;

    function ceviriOlaylari() {
        $("#diller").addEventListener("click", function (e) {
            var sil = e.target.closest("[data-sil]");
            if (sil) {
                e.stopPropagation();
                var d = sil.dataset.sil;
                if (d === D.dokumDili) izAc(D.kaynakDil);
                delete D.izler[d];
                degisti();
                return;
            }
            if (e.target.closest("#ceviriAc")) {
                var kutu = $("#ceviriKutusu");
                kutu.classList.toggle("acik");
                $$("#ceviriHedef .secenek").forEach(function (b) { b.disabled = b.dataset.deger === D.kaynakDil; });
                return;
            }
            var h = e.target.closest("[data-dil]");
            if (h && h.dataset.dil !== D.dokumDili) izAc(h.dataset.dil);
        });
        $("#ceviriHedef").addEventListener("click", function (e) {
            var b = e.target.closest(".secenek");
            if (!b || b.disabled) return;
            ceviriHedefi = b.dataset.deger;
            $$("#ceviriHedef .secenek").forEach(function (x) { x.classList.toggle("secili", x === b); });
        });
        $("#ceviriMotor").addEventListener("click", function (e) {
            var b = e.target.closest(".secenek");
            if (!b) return;
            if (b.dataset.deger === "claude" && !D.claude.anahtar) {
                bildir("Claude için Efekt sekmesinden API anahtarını gir.", true);
                return;
            }
            $$("#ceviriMotor .secenek").forEach(function (x) { x.classList.toggle("secili", x === b); });
            $("#ceviriNot").textContent = b.dataset.deger === "claude" ? "Claude · bağlamı anlar, özel adları korur" : "yerel çeviri · internetsiz";
        });
        $("#ceviriKapat").addEventListener("click", function () { $("#ceviriKutusu").classList.remove("acik"); });
        $("#ceviriBaslat").addEventListener("click", function () {
            if (!ceviriHedefi) return bildir("Hedef dili seç.", true);
            var claudeIle = $("#ceviriMotor .secili").dataset.deger === "claude";
            var dugme = this;
            isleyen(dugme, function () { return cevir(ceviriHedefi, claudeIle); });
        });
    }

    // Kaynak izden çevirir, yeni izi açar. Özel adlar (Döküm'deki liste) korunur.
    function cevir(hedef, claudeIle) {
        izKaydet();
        var kaynak = D.izler[D.kaynakDil] || { kelimeler: D.kelimeler };
        var koru = D.sozluk;
        var durum = $("#ceviriDurum");
        var olay = function (o) {
            if (o.tur === "durum") durum.textContent = o.mesaj;
            if (o.tur === "ilerleme") durum.textContent = "Çevriliyor · %" + Math.round(o.yuzde);
        };
        var is = claudeIle ? claudeCevir(kaynak.kelimeler, hedef, koru, olay)
            : modelHazirla("madlad400-3b").then(function () { durum.textContent = "Çevriliyor"; }).then(function () { return Motor.cevir(kaynak.kelimeler.map(function (w) { return { m: w.m, b: w.b, s: w.s }; }), D.kaynakDil, hedef, koru, olay)
                .then(function (j) { return j.kelimeler; }); });
        return is.then(function (kelimeler) {
            durum.textContent = "";
            D.izler[hedef] = { kelimeler: kelimeler, gruplar: [], kaynak: false };
            D.kelimeler = kelimeler; D.dokumDili = hedef;
            gruplariBol();
            otomatikEfektler();
            izKaydet();
            $("#ceviriKutusu").classList.remove("acik");
            bildir((DIL_ADI[hedef] || hedef) + " çevirisi hazır · " + D.gruplar.length + " altyazı");
        }, function (e) { durum.textContent = ""; throw e; });
    }

    // Claude çevirisi de cümle cümle; zamanlar yerel çeviriyle aynı biçimde yayılır.
    function claudeCevir(kelimeler, hedef, koru, olay) {
        var cumleler = [], mevcut = [];
        kelimeler.forEach(function (w, i) {
            if (mevcut.length) {
                var o = kelimeler[i - 1];
                if (/[.?!…]["'”»)]*$/.test(o.m) || w.b - o.s >= 0.7 || mevcut.length >= 45) { cumleler.push(mevcut); mevcut = []; }
            }
            mevcut.push(i);
        });
        if (mevcut.length) cumleler.push(mevcut);
        olay({ tur: "durum", mesaj: "Claude çeviriyor" });
        return Motor.claude("cevir", {
            kaynak: D.kaynakDil, hedef: hedef,
            koru: (koru || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean),
            cumleler: cumleler.map(function (c, id) { return { id: id, metin: c.map(function (i) { return kelimeler[i].m; }).join(" ") }; })
        }, D.claude.anahtar, olay).then(function (r) {
            var metin = {};
            r.ceviriler.forEach(function (c) { metin[c.id] = c.metin; });
            var yeni = [];
            cumleler.forEach(function (c, id) {
                var sozler = (metin[id] || "").split(/\s+/).filter(Boolean);
                var b = kelimeler[c[0]].b, s = kelimeler[c[c.length - 1]].s;
                var toplam = sozler.reduce(function (t, x) { return t + x.length + 1; }, 0), t = b;
                sozler.forEach(function (x) {
                    var d = (s - b) * (x.length + 1) / toplam;
                    yeni.push({ m: x, b: Math.round(t * 1000) / 1000, s: Math.round((t + d) * 1000) / 1000, g: 1 });
                    t += d;
                });
            });
            return yeni;
        });
    }

    // ================================================================ Claude ile gözden geçirme

    // Geri alma: kelimeler, gruplar ve bekleyen öneriler birlikte eski hâline döner.
    function anlikGoruntu() {
        var k = kopya(D.kelimeler), g = kopya(D.gruplar), o = kopya(D.oneriler);
        return function () {
            D.kelimeler = k; D.gruplar = g; D.oneriler = o;
            degisti();
            setTimeout(onerilereGit, 60);
            bildir("Geri alındı");
        };
    }

    // Sıradaki öneriyi ekranın ortasına getirir ve satırı kısa süre parlatır.
    var oneriSirasi = 0;
    function onerilereGit() {
        var haplar = $$(".oneri-hap");
        if (!haplar.length) return;
        var satir = haplar[oneriSirasi++ % haplar.length].closest(".satir");
        var govde = $("#govde");
        govde.scrollTop = satir.offsetTop - govde.clientHeight / 2 + satir.offsetHeight / 2;
        satir.classList.remove("odak");
        void satir.offsetWidth;
        satir.classList.add("odak");
    }

    function oneriVar(i) {
        return D.oneriler.some(function (o) { return i >= o.ilk && i <= o.son; });
    }

    function oneriHaplari(g) {
        var hap = [];
        D.oneriler.forEach(function (o, n) {
            if (o.ilk < g[0] || o.ilk > g[1]) return;
            var eski = D.kelimeler.slice(o.ilk, o.son + 1).map(function (k) { return k.m; }).join(" ");
            hap.push('<span class="oneri-hap" title="' + kacir(o.neden).replace(/"/g, "&quot;") + '"><s>' + kacir(eski) +
                "</s> → <b>" + kacir(o.yeni) + '</b><button class="evet" data-oneri-uygula="' + n + '" title="Uygula">✓</button>' +
                '<button data-oneri-gec="' + n + '" title="Geç">×</button></span>');
        });
        return hap.length ? '<div class="oneriler">' + hap.join("") + "</div>" : "";
    }

    // Kelime aralığını yeni metinle değiştirir. Kelime sayısı aynıysa zamanlar ve işaretler
    // korunur; değilse aralığın süresi yeni kelimelere uzunluklarıyla orantılı dağıtılır.
    function oneriUygula(o) {
        var i = D.oneriler.indexOf(o);
        if (i >= 0) D.oneriler.splice(i, 1);
        var eski = D.kelimeler.slice(o.ilk, o.son + 1);
        var sozler = o.yeni.trim().split(/\s+/).filter(Boolean);
        if (!sozler.length || !eski.length) return;
        var yeni;
        if (sozler.length === eski.length) {
            yeni = eski.map(function (k, j) { return Object.assign({}, k, { m: sozler[j], g: 1, _d: true }); });
        } else {
            var b = eski[0].b, s = eski[eski.length - 1].s, t = b;
            var toplam = sozler.reduce(function (a, w) { return a + w.length + 1; }, 0);
            yeni = sozler.map(function (w) {
                var d = (s - b) * (w.length + 1) / toplam;
                var k = { m: w, b: Math.round(t * 1000) / 1000, s: Math.round((t + d) * 1000) / 1000, g: 1, _d: true };
                t += d;
                return k;
            });
        }
        var fark = yeni.length - eski.length;
        Array.prototype.splice.apply(D.kelimeler, [o.ilk, eski.length].concat(yeni));
        D.gruplar.forEach(function (g) {
            if (g[0] > o.son) g[0] += fark;
            if (g[1] >= o.son) g[1] += fark;
        });
        D.oneriler.forEach(function (x) { if (x.ilk > o.son) { x.ilk += fark; x.son += fark; } });
    }

    function gozdenGecir(dugme) {
        if (!D.kelimeler.length) return bildir("Önce metin gerekiyor.", true);
        if (Kopru.sahne) return bildir("Gözden geçirme AE içinde çalışır.", true);
        if (!D.claude.anahtar) {
            bildir("Gözden geçirme Claude ile yapılır: Efekt sekmesindeki Claude bölümüne API anahtarını gir.", true);
            return;
        }
        isleyen(dugme, function () {
            D.kelimeler.forEach(function (k) { delete k._d; }); // önceki turun "düzeltildi" işaretleri
            var istek = {
                dil: D.dokumDili,
                koru: (D.sozluk || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean),
                cumleler: D.gruplar.map(function (g) {
                    var c = [];
                    for (var i = g[0]; i <= g[1]; i++) c.push([i, D.kelimeler[i].m]);
                    return c;
                })
            };
            return Motor.claude("duzelt", istek, D.claude.anahtar).then(function (r) {
                var n = D.kelimeler.length;
                // Geçersiz ya da boş değişiklikleri at; aynı kelimeye iki öneri gelirse ilki kalır.
                D.oneriler = r.duzeltmeler.filter(function (o) {
                    if (!(o.ilk >= 0 && o.son >= o.ilk && o.son < n && o.yeni && o.yeni.trim())) return false;
                    var eski = D.kelimeler.slice(o.ilk, o.son + 1).map(function (k) { return k.m; }).join(" ");
                    return eski !== o.yeni.trim();
                }).sort(function (a, b) { return a.ilk - b.ilk; }).filter(function (o, i, dizi) {
                    return !i || o.ilk > dizi[i - 1].son;
                });
                oneriSirasi = 0;
                bildir(D.oneriler.length ? D.oneriler.length + " düzeltme önerisi · mor çizgili kelimeler" : "Yanlış duyulmuş kelime bulunamadı");
                if (D.oneriler.length) setTimeout(onerilereGit, 120);
            });
        });
    }

    // ================================================================ ses: ElevenLabs

    // Efekt sesleri: istem İngilizce (ses modeli İngilizce tarifte daha tutarlı), süre saniye.
    var IKON_CAL = '<svg viewBox="0 0 10 12"><path d="M1 1.2v9.6c0 .6.7 1 1.2.7l7.4-4.8a.8.8 0 000-1.4L2.2.5C1.7.2 1 .6 1 1.2z" fill="currentColor"/></svg>';
    var IKON_YENILE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/></svg>';

    var IKON_EKLE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg>';
    var IKON_KAPAT = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
    var IKON_TIK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>';

    var EFEKTLER = [
        { ad: "pop", baslik: "Pop", istem: "short soft bubble pop, clean UI sound", sure: 0.5 },
        { ad: "whoosh", baslik: "Whoosh", istem: "fast airy whoosh transition", sure: 0.8 },
        { ad: "tik", baslik: "Tık", istem: "crisp single mouse click tick", sure: 0.5 },
        { ad: "ding", baslik: "Ding", istem: "bright short notification ding bell", sure: 1 },
        { ad: "swoosh", baslik: "Swoosh", istem: "quick swoosh swipe up", sure: 0.6 },
        { ad: "boing", baslik: "Boing", istem: "playful cartoon boing spring", sure: 0.8 },
        { ad: "parilti", baslik: "Pırıltı", istem: "magical sparkle shimmer twinkle", sure: 1.2 },
        { ad: "deklansor", baslik: "Deklanşör", istem: "camera shutter click", sure: 0.6 },
        { ad: "klavye", baslik: "Klavye", istem: "short fast keyboard typing burst", sure: 1 },
        { ad: "vurus", baslik: "Vuruş", istem: "deep punchy cinematic impact hit", sure: 0.8 }
    ];
    var elevenHesap = null, elevenAnahtarDugmesi = null;

    function tumEfektler() { return EFEKTLER.concat(D.eleven.ozel || []); }
    function efektBul(ad) { return tumEfektler().filter(function (x) { return x.ad === ad; })[0]; }

    function elevenKaydet() { sakla("eleven", D.eleven); }

    function efektDosyasi(ad) {
        return require("path").join(Motor.kullaniciKlasoru("efektler"), ad + ".mp3");
    }
    function efektVar(ad) { return !Kopru.sahne && require("fs").existsSync(efektDosyasi(ad)); }

    // Anahtar alanlarının altındaki satır: bos · bekliyor · bagli · hata
    function baglantiYaz(el, durum, html) { el.dataset.durum = durum; el.innerHTML = html; }

    var elevenSira = 0;
    function elevenBaglan(sessiz) {
        var durum = $("#elevenDurum"), sira = ++elevenSira;
        $("#sesAyarlari").classList.toggle("gizli", !D.eleven.anahtar);
        if (!D.eleven.anahtar) { elevenHesap = null; baglantiYaz(durum, "bos", "Anahtar: elevenlabs.io › Profil › API Keys"); return Promise.resolve(); }
        if (!sessiz || durum.dataset.durum !== "bagli") baglantiYaz(durum, "bekliyor", "Anahtar kontrol ediliyor…");
        return Motor.eleven("hesap", null, D.eleven.anahtar).then(function (r) {
            if (sira !== elevenSira) return;  // bu arada anahtar değişti
            elevenHesap = r;
            var h = r.hesap, plan = h.plan ? h.plan.charAt(0).toUpperCase() + h.plan.slice(1) : "ElevenLabs";
            baglantiYaz(durum, "bagli", "<b>Bağlandı</b> · " + kacir(plan) + " · kalan <b>" + sayiYaz(h.limit - h.kullanilan) +
                "</b> / " + sayiYaz(h.limit) + " kredi");
            var sesler = r.sesler.slice().sort(function (a, b) {
                var ka = a.tur === "premade" ? 1 : 0, kb = b.tur === "premade" ? 1 : 0;
                return ka - kb || a.ad.localeCompare(b.ad, "tr");
            });
            $("#sesSec").innerHTML = sesler.map(function (v) {
                var dil = v.diller.length ? " · " + v.diller.slice(0, 3).join(", ") : "";
                return '<option value="' + v.id + '">' + kacir(v.ad) + (v.tur === "premade" ? "" : " (senin)") + kacir(dil) + "</option>";
            }).join("");
            $("#sesSayisi").textContent = sesler.length + " ses";
            if (!D.eleven.ses || !sesler.some(function (v) { return v.id === D.eleven.ses; })) D.eleven.ses = sesler.length ? sesler[0].id : "";
            $("#sesSec").value = D.eleven.ses;
            $("#sesModel").innerHTML = r.modeller.map(function (m) { return '<option value="' + m.id + '">' + kacir(m.ad) + "</option>"; }).join("");
            if (!r.modeller.some(function (m) { return m.id === D.eleven.model; }) && r.modeller.length) D.eleven.model = r.modeller[0].id;
            $("#sesModel").value = D.eleven.model;
            modelNotu();
            elevenKaydet();
            sesMaliyet();
        }, function (e) {
            if (sira !== elevenSira) return;
            elevenHesap = null;
            $("#sesAyarlari").classList.add("gizli");
            baglantiYaz(durum, "hata", kacir(e.message));
        });
    }

    // v3 en doğal okuyan model ama hız ayarını yok sayıyor ve komşu cümle bağlamı almıyor.
    function modelNotu() {
        var v3 = /^eleven_v3/.test(D.eleven.model || "");
        $("#sesModelNot").classList.toggle("gizli", !v3);
        $("#sesModelNot").textContent = "v3 en doğal okuyan model ama hız ayarını dinlemiyor. Altyazıdaki metni seslendirirken cümleler süresine sığmazsa Multilingual v2 ya da Flash v2.5 seç.";
    }

    function sayiYaz(n) { return (n || 0).toLocaleString("tr-TR"); }

    function sesDenetimleri() {
        var e = D.eleven;
        $$("#sesKaynak .secenek").forEach(function (b) { b.classList.toggle("secili", b.dataset.deger === e.kaynak); });
        $$("#sesOrijinal .secenek").forEach(function (b) { b.classList.toggle("secili", b.dataset.deger === e.orijinal); });
        $("#sesSerbest").classList.toggle("gizli", e.kaynak !== "serbest");
        $("#sesDenemeler").classList.toggle("gizli", !denemeler.length || e.kaynak !== "serbest");
        $("#sesIzden").classList.toggle("gizli", e.kaynak !== "iz");
        $("#sesDil").value = e.dil; $("#sesAltyazi").checked = e.altyazi; $("#sesEsitle").checked = e.esitle;
        $("#elevenAnahtar").value = e.anahtar;
        if (elevenAnahtarDugmesi) elevenAnahtarDugmesi();
        $$("[data-ses]").forEach(function (el) {
            el.value = e.ayar[el.dataset.ses];
            el.parentNode.querySelector("output").textContent = el.dataset.ses === "speed" ? "×" + (+el.value).toFixed(2) : Math.round(el.value * 100) + "%";
            el.style.setProperty("--dolu", ((el.value - el.min) / (el.max - el.min) * 100) + "%");
        });
        var sec = tumEfektler().map(function (x) { return '<option value="' + x.ad + '">' + x.baslik + "</option>"; }).join("");
        $$("[data-efekt-olay]").forEach(function (s) { s.innerHTML = '<option value="yok">—</option>' + sec; s.value = e.efekt[s.dataset.efektOlay]; });
        var sv = $("#efektSeviye"); sv.value = e.efekt.seviye; sv.parentNode.querySelector("output").textContent = e.efekt.seviye + " dB";
        sv.style.setProperty("--dolu", ((+sv.value + 30) / 30 * 100) + "%");
        $("#efektListesi").innerHTML = tumEfektler().map(function (x) {
            var var_ = efektVar(x.ad), ozel = /^ozel-/.test(x.ad);
            return '<div class="efekt-hap' + (var_ ? " hazir" : "") + (ozel ? " ozel" : "") + '" title="' + kacir(x.istem + (x.istemEN ? "\n→ " + x.istemEN : "")) + '">' +
                '<button class="efekt-cal" data-cal="efekt:' + x.ad + '" data-efekt-dinle="' + x.ad + '" title="Dinle"' + (var_ ? "" : " disabled") + ">" + IKON_CAL + "</button>" +
                '<span class="ad">' + kacir(x.baslik) + "<small>" + (var_ ? (ozel ? "senin" : "hazır") : "üretilmedi") + "</small></span>" +
                (var_ ? '<span class="eylemler">' +
                        (ozel ? '<button class="efekt-uret sil" data-efekt-sil="' + x.ad + '" title="Listeden kaldır">' + IKON_KAPAT + "</button>" : "") +
                        '<button class="efekt-uret" data-efekt-uret="' + x.ad + '" title="Yeniden üret">' + IKON_YENILE + "</button>" +
                        '<button class="efekt-ekle" data-efekt-ekle="' + x.ad + '" title="Zaman imlecinin olduğu yere ekle">' + IKON_EKLE + "</button></span>"
                      : '<button class="efekt-uret metinli" data-efekt-uret="' + x.ad + '">Üret</button>') + "</div>";
        }).join("");
        calmaCiz();
        sesIzBilgi();
        sesMaliyet();
    }

    function sesIzBilgi() {
        $("#sesIzBilgi").textContent = D.gruplar.length
            ? "Okunacak: " + (DIL_ADI[D.dokumDili] || D.dokumDili) + " izi · " + D.gruplar.length + " altyazı. Her cümle kendi altyazısının zamanına yerleşir; sığmazsa biraz hızlandırılır."
            : "Önce Döküm ya da Metin sekmesinden bir altyazı izi oluştur.";
    }

    function sesMetni() {
        if (D.eleven.kaynak === "serbest") return $("#sesMetin").value.trim();
        return D.kelimeler.filter(function (k) { return !k.k; }).map(function (k) { return k.m; }).join(" ");
    }

    function sesMaliyet() {
        var n = sesMetni().length;
        var kalan = elevenHesap ? elevenHesap.hesap.limit - elevenHesap.hesap.kullanilan : null;
        $("#sesMaliyet").textContent = n ? "~" + sayiYaz(n) + " karakter" + (kalan !== null ? " · kalan " + sayiYaz(kalan) : "") : "";
    }

    function sesIlerleme(yazi, yuzde) {
        var k = $("#sesIlerleme");
        k.classList.toggle("acik", yazi !== null);
        if (yazi === null) return;
        $("#sesIlerlemeDurum").textContent = yazi;
        $("#sesCubuk").style.width = Math.max(2, yuzde || 0) + "%";
    }

    // Serbest metni ~500 karakterlik, cümle sınırında biten parçalara böler: uzun metin tek istekte
    // model sınırını aşabilir; parçalar komşu metinle bağlam paylaştığı için tonlama kopmaz.
    function serbestParcalar(metin) {
        var cumleler = metin.replace(/\s+/g, " ").split(/(?<=[.!?…])\s+/), parcalar = [], p = "";
        cumleler.forEach(function (c) {
            if (p && (p + " " + c).length > 500) { parcalar.push(p); p = c; } else p = p ? p + " " + c : c;
        });
        if (p) parcalar.push(p);
        return parcalar.map(function (m, i) { return { id: i, metin: m }; });
    }

    // Altyazı izini cümlelere böler; her cümle kendi zamanında, bir sonrakine kadar sığmalı.
    function izParcalari() {
        var liste = [], mevcut = [], k = D.kelimeler;
        k.forEach(function (w, i) {
            if (mevcut.length) {
                var o = k[i - 1];
                if (/[.?!…]["'”»)]*$/.test(o.m) || w.b - o.s >= 0.7 || mevcut.length >= 40) { liste.push(mevcut); mevcut = []; }
            }
            mevcut.push(i);
        });
        if (mevcut.length) liste.push(mevcut);
        var son = D.comp ? D.comp.sure : Infinity;
        return liste.map(function (c, n) {
            var okunan = c.filter(function (i) { return !k[i].k; }); // sansürlü kelime okunmaz
            var bas = k[c[0]].b, sonraki = n + 1 < liste.length ? k[liste[n + 1][0]].b : son;
            return { id: n, metin: okunan.map(function (i) { return k[i].m; }).join(" "), b: bas,
                     sinir: Math.max(0.3, sonraki - bas - 0.05), sira: okunan };
        }).filter(function (p) { return p.metin; });
    }

    // Yazılan metin sıfırdan üretildiği için önce dinlenir: her üretim bir "deneme" olur, beğenilen
    // AE'ye eklenir. Altyazı izinin dublajı ise doğrudan yerine konur (zamanı zaten belli).
    var denemeler = [];

    function sesAdi() {
        var v = elevenHesap && elevenHesap.sesler.filter(function (x) { return x.id === D.eleven.ses; })[0];
        return v ? v.ad.split(" - ")[0] : "";
    }

    function seslendir() {
        if (!D.eleven.ses) return bildir("Bir ses seç.", true);
        var serbest = D.eleven.kaynak === "serbest";
        if (!serbest && !D.comp) return bildir("Önce AE'de bir kompozisyon aç.", true);
        var parcalar = serbest ? serbestParcalar($("#sesMetin").value) : izParcalari();
        if (!parcalar.length) return bildir(serbest ? "Seslendirilecek metni yaz." : "Altyazı izinde okunacak metin yok.", true);
        var on = (serbest ? "ses-" : "dublaj-") + Date.now();
        var dugme = $("#sesBaslat");
        dugme.disabled = true;
        D.mesgul = true;
        sesIlerleme("Hazırlanıyor", 2);
        return (serbest ? Promise.resolve() : Kopru.durum().then(function (d) { if (d.comp) D.comp = d.comp; })).then(function () {
            return Motor.eleven("seslendir", {
                ses: D.eleven.ses, model: D.eleven.model, dil: serbest ? (D.eleven.dil || null) : D.dokumDili,
                ayar: D.eleven.ayar, klasor: Motor.kullaniciKlasoru("seslendirme"), on: on,
                parcalar: parcalar.map(function (p) { return { id: p.id, metin: p.metin, sinir: serbest ? null : p.sinir }; })
            }, D.eleven.anahtar, function (o) {
                if (o.tur === "durum") sesIlerleme(o.mesaj, null);
                if (o.tur === "ilerleme") sesIlerleme("Seslendiriliyor", o.yuzde);
            });
        }).then(function (r) {
            krediDus(r.karakter);
            if (!serbest) return sesleriKoy(r, parcalar, false, on);
            sesIlerleme(null);
            var deneme = {
                no: (denemeler.length ? denemeler[0].no : 0) + 1, on: on, sonuc: r, parcalar: parcalar,
                metin: parcalar.map(function (p) { return p.metin; }).join(" "), ses: sesAdi(),
                sure: r.parcalar.reduce(function (t, x) { return t + x.sure; }, 0) + 0.25 * (r.parcalar.length - 1)
            };
            denemeler.unshift(deneme);
            denemeler = denemeler.slice(0, 6);
            denemeleriCiz();
            denemeyiCal(deneme.no);   // hemen dinlet
        }).catch(function (e) {
            sesIlerleme(null);
            bildir(e.message, true);
        }).then(function () { dugme.disabled = false; D.mesgul = false; });
    }

    function krediDus(n) {
        if (elevenHesap) elevenHesap.hesap.kullanilan += n;
        elevenBaglan(true);   // kalan krediyi sessizce tazele
    }

    // Seslendirmeyi AE'ye koyar. Serbest metin: zaman imlecinden başlayarak, parçalar arası 0,25 sn.
    function sesleriKoy(r, parcalar, serbest, on) {
        return Kopru.durum().then(function (d) {
            if (!d.comp) throw new Error("Önce AE'de bir kompozisyon aç.");
            D.comp = d.comp;
            // Dublaj: sığmayan cümle bir sonrakinin üstüne binmesin; sonrakiler gerektiği kadar kayar
            // ve ilk sessizlikte kendi zamanına geri oturur.
            var yer = [], t = D.comp.zaman || 0, tasan = 0, sonBitis = -Infinity, kayan = 0, kayma = 0;
            r.parcalar.forEach(function (s, n) {
                var zaman = serbest ? t : Math.max(parcalar[n].b, sonBitis + 0.08);
                if (serbest) t += s.sure + 0.25;
                else {
                    if (zaman > parcalar[n].b + 0.01) { kayan++; kayma = Math.max(kayma, zaman - parcalar[n].b); }
                    sonBitis = zaman + s.sure;
                }
                if (s.tasma) tasan++;
                s.zaman = zaman;
                yer.push({ dosya: s.dosya, zaman: zaman, ad: (serbest ? "Seslendirme " : "Dublaj ") + (n + 1) });
            });
            var geri = anlikGoruntu();
            if (serbest && D.eleven.altyazi) sesliAltyazi(r.parcalar);
            if (!serbest && D.eleven.esitle) sesEsitle(r.parcalar, parcalar);
            return Kopru.sesleriYerlestir({
                compKimlik: D.comp.kimlik, parcalar: yer,
                etiket: serbest ? "fikr-altyazi-ses-" + on + "-" + Date.now() : "fikr-altyazi-dublaj",
                klasorAdi: "Fikr Altyazı Seslendirme",
                orijinal: serbest ? null : { mod: D.eleven.orijinal, kaynak: D.sesKaynagi || { tur: "comp" } }
            }).then(function () {
                degisti();
                sesIlerleme(null);
                var ek = tasan ? " · " + tasan + " cümle süresine sığmadı" +
                    (kayan ? "; üst üste binmesin diye " + kayan + " cümle en fazla " + kayma.toFixed(1).replace(".", ",") + " sn kaydırıldı" : "") : "";
                var altyazili = (serbest && D.eleven.altyazi) || (!serbest && D.eleven.esitle);
                bildir((serbest ? "Seslendirme " + zamanYaz(yer[0].zaman) + "'e eklendi" : r.parcalar.length + " cümle seslendirildi · " + sayiYaz(r.karakter) + " karakter") + ek,
                    !!tasan, altyazili ? { yazi: "Altyazıyı geri al", is: geri } : null);
            });
        });
    }

    function denemeBul(no) { return denemeler.filter(function (d) { return d.no === +no; })[0]; }

    function denemeyiCal(no) {
        var d = denemeBul(no);
        oynat(d.sonuc.parcalar.map(function (x) { return { url: "file:///" + x.dosya.replace(/\\/g, "/"), sure: x.sure }; }), "deneme:" + no);
    }

    function denemeleriCiz() {
        var k = $("#sesDenemeler");
        sakla("denemeler", denemeler);
        k.classList.toggle("gizli", !denemeler.length || D.eleven.kaynak !== "serbest");
        if (!denemeler.length) { k.innerHTML = ""; return; }
        k.innerHTML = '<div class="denemeler-baslik">Dinle, beğendiğini ekle' +
            "<small>Beğenmezsen ses ya da ayarları değiştirip yeniden seslendir; denemeler burada kalır.</small></div>" +
            denemeler.map(function (d) {
                return '<div class="deneme' + (d.eklendi ? " eklendi" : "") + '">' +
                    '<button class="efekt-cal buyuk" data-cal="deneme:' + d.no + '" data-deneme-dinle="' + d.no + '" title="Dinle">' + IKON_CAL + "</button>" +
                    '<div class="bilgi"><b>Deneme ' + d.no + "</b><span>" + [kacir(d.ses), d.sure.toFixed(1).replace(".", ",") + " sn",
                        sayiYaz(d.sonuc.karakter) + " karakter"].filter(Boolean).join(" · ") +
                        (d.eklendi ? ' · <i class="tamam">' + IKON_TIK + "eklendi</i>" : "") + "</span>" +
                    "<p>" + kacir(d.metin) + "</p></div>" +
                    '<div class="eylem">' +
                    '<button class="dugme kucuk ' + (d.eklendi ? "hayalet" : "yesil") + '" data-deneme-ekle="' + d.no + '">' + (d.eklendi ? "Tekrar ekle" : "AE'ye ekle") + "</button>" +
                    '<button class="efekt-uret sil" data-deneme-sil="' + d.no + '" title="Denemeyi sil">' + IKON_KAPAT + "</button></div></div>";
            }).join("");
        calmaCiz();
    }

    // Serbest metnin seslendirmesinden altyazı: kelime zamanları ElevenLabs'ten, kusursuz eşli.
    function sesliAltyazi(parcalar) {
        var kelimeler = [];
        parcalar.forEach(function (s) {
            s.kelimeler.forEach(function (w) {
                kelimeler.push({ m: w.m, b: Math.round((s.zaman + w.b) * 1000) / 1000, s: Math.round((s.zaman + w.s) * 1000) / 1000, g: 1 });
            });
        });
        if (!kelimeler.length) return;
        izKaydet();
        var dil = D.eleven.dil || "tr";
        if (!D.kelimeler.length) { D.izler = {}; D.kaynakDil = dil; }
        D.izler[dil] = { kelimeler: kelimeler, gruplar: [], kaynak: dil === D.kaynakDil };
        D.kelimeler = kelimeler; D.dokumDili = dil; D.oneriler = [];
        gruplariBol();
        izKaydet();
    }

    // Dublaj: altyazı kelimeleri seslendirmenin gerçek zamanlarına taşınır (kelime sayısı tutarsa).
    function sesEsitle(sonuc, parcalar) {
        sonuc.forEach(function (s, n) {
            var p = parcalar[n];
            if (s.kelimeler.length !== p.sira.length) return;
            p.sira.forEach(function (i, j) {
                D.kelimeler[i].b = Math.round((s.zaman + s.kelimeler[j].b) * 1000) / 1000;
                D.kelimeler[i].s = Math.round((s.zaman + s.kelimeler[j].s) * 1000) / 1000;
            });
        });
        izKaydet();
    }

    // Efekt modeli yalnız İngilizce tarifi anlıyor; Türkçe tarifi ses efekti yerine sesli okuyor.
    // Kendi efektlerinin tarifi bir kez İngilizceye çevrilip saklanır: önce Claude, yoksa yerel çevirmen.
    var KONUSMA_YOK = ", sound effect only, no voice, no speech, no words";
    function efektIstemi(x) {
        if (!/^ozel-/.test(x.ad)) return Promise.resolve(x.istem);
        if (x.istemEN) return Promise.resolve(x.istemEN);
        var kaydet = function (en) { x.istemEN = en; elevenKaydet(); return en; };
        if (D.claude.anahtar) {
            return Motor.claude("efekt_istemi", { metin: x.istem }, D.claude.anahtar)
                .then(function (r) { return kaydet(r.istem + KONUSMA_YOK); });
        }
        if (D.kurulum && D.kurulum.modeller["madlad400-3b"]) {
            var kelimeler = x.istem.split(/\s+/).map(function (m, i) { return { m: m, b: i, s: i + 0.9 }; });
            return Motor.cevir(kelimeler, "tr", "en", "").then(function (j) {
                return kaydet(j.cumleler.map(function (c) { return c.ceviri; }).join(" ") + KONUSMA_YOK);
            });
        }
        // Çevirecek bir şey yok: kullanıcı İngilizce yazdıysa iyi, yazmadıysa en azından konuşmayı yasakla.
        return Promise.resolve(x.istem + KONUSMA_YOK);
    }

    function efektUret(ad) {
        var x = efektBul(ad);
        return efektIstemi(x).then(function (istem) {
            return Motor.eleven("efekt", { metin: istem, sure: x.sure, cikti: efektDosyasi(ad) }, D.eleven.anahtar);
        });
    }

    function efektleriYerlestir(dugme) {
        if (!D.gruplar.length) return bildir("Önce altyazı gerekiyor.", true);
        var e = D.eleven.efekt, olaylar = [];
        if (e.giris !== "yok") altyazilar().forEach(function (a) { olaylar.push({ ad: e.giris, zaman: a.b }); });
        D.kelimeler.forEach(function (k) {
            if (k.e && e.emoji !== "yok") olaylar.push({ ad: e.emoji, zaman: k.b });
            if (k.v && e.vurgu !== "yok") olaylar.push({ ad: e.vurgu, zaman: k.b });
        });
        if (!olaylar.length) return bildir("Yerleştirilecek efekt yok: olaylara efekt seç.", true);
        var eksik = olaylar.map(function (o) { return o.ad; }).filter(function (ad, i, d) { return d.indexOf(ad) === i && !efektVar(ad); });
        isleyen(dugme, function () {
            return eksik.reduce(function (s, ad) { return s.then(function () { return efektUret(ad); }); }, Promise.resolve())
                .then(function () {
                    return Kopru.sesleriYerlestir({
                        compKimlik: D.comp.kimlik, etiket: "fikr-altyazi-efekt", klasorAdi: "Fikr Altyazı Efekt",
                        parcalar: olaylar.map(function (o) {
                            var x = efektBul(o.ad);
                            return { dosya: efektDosyasi(o.ad), zaman: Math.max(0, o.zaman - 0.03), ad: x.baslik, seviye: e.seviye, sure: x.sure ? x.sure + 0.2 : undefined };
                        })
                    });
                }).then(function (r) { sesDenetimleri(); bildir(r.sayi + " efekt sesi yerleştirildi"); });
        });
    }

    // Tek bir efekti etkin kompozisyonda zaman imlecinin olduğu yere koyar. Her ekleme ayrı katman;
    // "Otomatikleri kaldır" bunlara dokunmaz.
    function imleceEkle(ad) {
        var x = efektBul(ad);
        return Kopru.durum().then(function (d) {
            if (!d.comp) throw new Error("Önce bir kompozisyon aç.");
            D.comp = d.comp;
            var t = d.comp.zaman || 0;
            return Kopru.sesleriYerlestir({
                compKimlik: d.comp.kimlik, etiket: "fikr-altyazi-sfx-" + Date.now(), klasorAdi: "Fikr Altyazı Efekt",
                parcalar: [{ dosya: efektDosyasi(ad), zaman: t, ad: x.baslik, seviye: D.eleven.efekt.seviye, sure: x.sure ? x.sure + 0.2 : undefined }]
            }).then(function () { bildir(x.baslik + " eklendi · " + zamanYaz(t)); });
        });
    }

    // Önizleme çalma: aynı anda tek ses. Çalan düğme sarı olur, ikonu "durdur"a döner, çevresinde
    // ilerleme halkası dolar; ses bitince ya da düğmeye yeniden basınca eski hâline döner.
    var calan = null;   // { ses: Audio, anahtar: "efekt:<ad>" | "ornek" }
    function oynat(kaynak, anahtar) {
        var ayni = calan && calan.anahtar === anahtar;
        durdur();
        if (ayni) return;
        var liste = [].concat(kaynak).map(function (k) { return typeof k === "string" ? { url: k, sure: 0 } : k; });
        var c = calan = { anahtar: anahtar, ses: null, sira: 0, gecen: 0,
                          toplam: liste.every(function (k) { return k.sure; }) ? liste.reduce(function (t, k) { return t + k.sure; }, 0) : 0 };
        (function sonraki() {
            if (calan !== c) return;
            if (c.sira >= liste.length) return durdur();
            var a = c.ses = new Audio(liste[c.sira].url);
            a.addEventListener("ended", function () {
                if (calan !== c) return;
                c.gecen += a.duration || liste[c.sira].sure; c.sira++; sonraki();
            });
            a.addEventListener("error", function () { if (calan === c) { durdur(); bildir("Ses çalınamadı.", true); } });
            a.play().catch(function () {});
        })();
        (function kare() { if (calan === c) { calmaCiz(); requestAnimationFrame(kare); } })();
    }
    function durdur() {
        if (calan) { if (calan.ses) calan.ses.pause(); calan = null; }
        calmaCiz();
    }
    function calmaCiz() {
        var el = calan ? document.querySelector('[data-cal="' + calan.anahtar + '"]') : null;
        $$(".caliyor").forEach(function (x) { if (x !== el) { x.classList.remove("caliyor"); x.style.removeProperty("--ilerleme"); } });
        $$(".calan").forEach(function (x) { if (!el || x !== el.closest(".efekt-hap, .deneme")) x.classList.remove("calan"); });
        if (!el) return;
        var kart = el.closest(".efekt-hap, .deneme");
        if (kart) kart.classList.add("calan");
        var a = calan.ses, oran = !a ? 0 : calan.toplam ? (calan.gecen + a.currentTime) / calan.toplam : a.duration ? a.currentTime / a.duration : 0;
        el.classList.add("caliyor");
        el.style.setProperty("--ilerleme", (Math.min(1, oran) * 100).toFixed(1) + "%");
    }
    function efektiCal(ad) { oynat("file:///" + efektDosyasi(ad).replace(/\\/g, "/"), "efekt:" + ad); }

    function ozelEfektUret(dugme) {
        var istem = $("#ozelIstem").value.trim();
        if (!istem) return bildir("Önce nasıl bir ses istediğini yaz.", true);
        var baslik = $("#ozelAd").value.trim() ||
            istem.split(/\s+/).slice(0, 2).join(" ").replace(/^./, function (h) { return h.toLocaleUpperCase("tr"); });
        var x = { ad: "ozel-" + Date.now().toString(36), baslik: baslik.slice(0, 24), istem: istem, sure: +$("#ozelSure").value || 0 };
        isleyen(dugme, function () {
            return efektIstemi(x).then(function (istem) {
                return Motor.eleven("efekt", { metin: istem, sure: x.sure, cikti: efektDosyasi(x.ad) }, D.eleven.anahtar);
            }).then(function () {
                D.eleven.ozel.push(x);
                elevenKaydet();
                $("#ozelIstem").value = ""; $("#ozelAd").value = "";
                sesDenetimleri();
                efektiCal(x.ad);
                bildir(x.baslik + " hazır", false, { yazi: "İmlece ekle", is: function () { imleceEkle(x.ad).catch(function (h) { bildir(h.message, true); }); } });
            });
        });
    }

    // Anahtar alanı düğmesi: değişiklik varsa sarı "Kaydet", kayıtlıysa "Kaydedildi ✓".
    function anahtarDugmesi(giris, dugme, kayitli) {
        var v = giris.value.trim(), degisti = v !== (kayitli || "");
        dugme.disabled = !degisti;
        dugme.className = "dugme kucuk " + (degisti ? "sari" : kayitli ? "kayitli" : "hayalet");
        dugme.innerHTML = degisti ? (v ? "Kaydet" : "Kaldır") : kayitli ? IKON_TIK + "Kaydedildi" : "Kaydet";
    }
    function anahtarAlani(giris, dugme, kayitliAl, kaydet) {
        var guncelle = function () { anahtarDugmesi(giris, dugme, kayitliAl()); };
        giris.addEventListener("input", guncelle);
        giris.addEventListener("keydown", function (e) { if (e.key === "Enter" && !dugme.disabled) dugme.click(); });
        dugme.addEventListener("click", function () { kaydet(giris.value.trim()); guncelle(); });
        guncelle();
        return guncelle;
    }

    function sesOlaylari() {
        elevenAnahtarDugmesi = anahtarAlani($("#elevenAnahtar"), $("#elevenKaydetDugme"),
            function () { return D.eleven.anahtar; },
            function (v) { D.eleven.anahtar = v; elevenKaydet(); elevenBaglan(); if (v) bildir("ElevenLabs anahtarı kaydedildi"); });
        $("#sesKaynak").addEventListener("click", function (e) {
            var b = e.target.closest(".secenek"); if (!b) return;
            D.eleven.kaynak = b.dataset.deger; elevenKaydet(); sesDenetimleri();
        });
        $("#sesOrijinal").addEventListener("click", function (e) {
            var b = e.target.closest(".secenek"); if (!b) return;
            D.eleven.orijinal = b.dataset.deger; elevenKaydet(); sesDenetimleri();
        });
        $("#sesMetin").addEventListener("input", sesMaliyet);
        $("#sesDil").addEventListener("change", function () { D.eleven.dil = this.value; elevenKaydet(); });
        $("#sesAltyazi").addEventListener("change", function () { D.eleven.altyazi = this.checked; elevenKaydet(); });
        $("#sesEsitle").addEventListener("change", function () { D.eleven.esitle = this.checked; elevenKaydet(); });
        $("#sesSec").addEventListener("change", function () { D.eleven.ses = this.value; elevenKaydet(); });
        $("#sesModel").addEventListener("change", function () { D.eleven.model = this.value; elevenKaydet(); modelNotu(); });
        $$("[data-ses]").forEach(function (el) {
            el.addEventListener("input", function () { D.eleven.ayar[el.dataset.ses] = +el.value; elevenKaydet(); sesDenetimleri(); });
        });
        $$("[data-efekt-olay]").forEach(function (s) {
            s.addEventListener("change", function () { D.eleven.efekt[s.dataset.efektOlay] = s.value; elevenKaydet(); });
        });
        $("#efektSeviye").addEventListener("input", function () { D.eleven.efekt.seviye = +this.value; elevenKaydet(); sesDenetimleri(); });
        $("#sesDinle").innerHTML = IKON_CAL;
        $("#sesDinle").dataset.cal = "ornek";
        $("#sesDenemeler").addEventListener("click", function (e) {
            var dn = e.target.closest("[data-deneme-dinle]"), ek = e.target.closest("[data-deneme-ekle]"), sl = e.target.closest("[data-deneme-sil]");
            if (dn) denemeyiCal(dn.dataset.denemeDinle);
            if (sl) {
                if (calan && calan.anahtar === "deneme:" + sl.dataset.denemeSil) durdur();
                denemeler = denemeler.filter(function (d) { return d.no !== +sl.dataset.denemeSil; });
                denemeleriCiz();
            }
            if (ek && !ek.disabled) {
                var d = denemeBul(ek.dataset.denemeEkle);
                durdur();
                isleyen(ek, function () {
                    return sesleriKoy(d.sonuc, d.parcalar, true, d.on).then(function () { d.eklendi = true; });
                }).then(denemeleriCiz);
            }
        });
        $("#sesSec").addEventListener("change", function () { if (calan && calan.anahtar === "ornek") durdur(); });
        $("#sesDinle").addEventListener("click", function () {
            var v = elevenHesap && elevenHesap.sesler.filter(function (x) { return x.id === D.eleven.ses; })[0];
            if (v && v.onizleme) oynat(v.onizleme, "ornek"); else bildir("Bu sesin örneği yok.", true);
        });
        $("#ozelUret").addEventListener("click", function () { ozelEfektUret(this); });
        $("#efektListesi").addEventListener("click", function (e) {
            var d = e.target.closest("[data-efekt-dinle]"), u = e.target.closest("[data-efekt-uret]"),
                ek = e.target.closest("[data-efekt-ekle]"), sil = e.target.closest("[data-efekt-sil]");
            if (ek && !ek.disabled) {
                ek.disabled = true;
                imleceEkle(ek.dataset.efektEkle).catch(function (h) { bildir(h.message, true); }).then(function () { ek.disabled = false; });
                return;
            }
            if (sil) {
                // Dosya diskte kalır: AE'ye eklenmiş kopyalar "eksik dosya" olmasın.
                D.eleven.ozel = D.eleven.ozel.filter(function (x) { return x.ad !== sil.dataset.efektSil; });
                ["giris", "emoji", "vurgu"].forEach(function (o) { if (D.eleven.efekt[o] === sil.dataset.efektSil) D.eleven.efekt[o] = "yok"; });
                elevenKaydet(); sesDenetimleri();
                return;
            }
            if (d) efektiCal(d.dataset.efektDinle);
            if (u && !u.disabled) {
                u.disabled = true;
                u.closest(".efekt-hap").classList.add("calisiyor");
                efektUret(u.dataset.efektUret).then(function () { bildir("Efekt sesi hazır"); }, function (e) { bildir(e.message, true); })
                    .then(sesDenetimleri);
            }
        });
        $("#efektYerlestir").addEventListener("click", function () { efektleriYerlestir(this); });
        $("#efektKaldir").addEventListener("click", function () {
            Kopru.sesleriYerlestir({ compKimlik: D.comp && D.comp.kimlik, etiket: "fikr-altyazi-efekt", klasorAdi: "Fikr Altyazı Efekt", parcalar: [] })
                .then(function () { bildir("Efekt sesleri kaldırıldı"); }, function (e) { bildir(e.message, true); });
        });
        $("#sesBaslat").addEventListener("click", seslendir);
    }

    // ================================================================ menü: SRT, kayıtlı

    function menuOlaylari() {
        var menu = $("#menu");
        $("#menuAc").addEventListener("click", function (e) { e.stopPropagation(); menu.classList.toggle("acik"); });
        document.addEventListener("click", function () { menu.classList.remove("acik"); });

        $("#srtVer").addEventListener("click", function () {
            if (!D.gruplar.length) return bildir("Dışa verilecek altyazı yok.", true);
            var metin = Srt.yaz(altyazilar().map(function (a) {
                return { b: a.b, s: a.s, satirlar: a.satirlar.map(function (s) { return s.map(function (i) { return D.kelimeler[i].m; }); }) };
            }));
            if (Kopru.sahne) { console.log(metin); return bildir("SRT hazır (önizlemede kaydedilmez)"); }
            Kopru.kaydetYolu("SRT olarak kaydet", (D.comp ? D.comp.ad : "altyazi") + ".srt", "srt").then(function (yol) {
                if (!yol) return;
                if (!/\.srt$/i.test(yol)) yol += ".srt";
                Kopru.dosyaYaz(yol, metin);
                bildir("SRT kaydedildi");
            });
        });

        $("#srtAl").addEventListener("click", function () {
            if (Kopru.sahne) return bildir("SRT almak AE içinde çalışır.", true);
            Kopru.acYolu("SRT dosyası seç", ["srt"]).then(function (yol) {
                if (!yol) return;
                var r = Srt.oku(Kopru.dosyaOku(yol));
                if (!r.kelimeler.length) return bildir("Bu dosyada altyazı bulunamadı.", true);
                D.kelimeler = r.kelimeler; D.gruplar = r.gruplar;
                D.izler = {}; D.kaynakDil = D.dokumDili = D.dil === "otomatik" ? "tr" : D.dil;
                degisti();
                sekmeAc("metin");
                bildir(r.gruplar.length + " altyazı alındı");
            });
        });

        $("#kayitliYukle").addEventListener("click", function () {
            Kopru.kayitliDurum().then(function (r) {
                if (!r.durum) return bildir("Bu kompozisyonda kurulu altyazı yok.", true);
                if (durumuYukle(r.durum)) { sekmeAc("metin"); bildir("Kurulu altyazı yüklendi"); }
            });
        });
    }

    // ================================================================ döküm sekmesi olayları

    function dokumOlaylari() {
        $$(".kart[data-kaynak]").forEach(function (k) {
            k.addEventListener("click", function () {
                D.kaynak = k.dataset.kaynak;
                $$(".kart[data-kaynak]").forEach(function (x) { x.classList.toggle("secili", x === k); });
                sakla("kaynak", D.kaynak);
            });
        });
        $$("[data-secici]").forEach(function (grup) {
            grup.addEventListener("click", function (e) {
                var b = e.target.closest(".secenek");
                if (!b) return;
                D[grup.dataset.secici] = b.dataset.deger;
                $$(".secenek", grup).forEach(function (x) { x.classList.toggle("secili", x === b); });
                sakla(grup.dataset.secici, b.dataset.deger);
                if (grup.dataset.secici === "model") {
                    kurulumCiz();
                    $("#kaliteNot").textContent = b.dataset.deger === "large-v3" ? "en doğru sonuç" : "yaklaşık 3 kat hızlı · ilk kullanımda 1,6 GB indirir";
                }
            });
        });
        $("#sozluk").addEventListener("input", function () { D.sozluk = $("#sozluk").value; sakla("sozluk", D.sozluk); });
        $("#dokBaslat").addEventListener("click", dokumBaslat);
        $("#dokIptal").addEventListener("click", function () { if (calisan && calisan.iptal) calisan.iptal(); });
    }

    // ================================================================ açılış

    /*
     * AE aynı aileyi birden çok grup olarak verebiliyor: bir kalınlık başka bir dosyadan
     * ikinci kez kurulmuşsa ("Goldplay" iki kez: birinde yalnız Light, ötekinde 12 kalınlık).
     * Panel ilk grubu seçince aile eksik görünüyordu. Aynı adlıları birleştir, tekrarları at,
     * kalınlıkları Windows'taki gibi incelikten kalınlığa diz (italik hemen yanında).
     */
    var KALINLIK = [["thin", 1], ["hairline", 1], ["extralight", 2], ["ultralight", 2], ["light", 3], ["book", 4],
        ["regular", 4], ["normal", 4], ["roman", 4], ["medium", 5], ["semibold", 6], ["demibold", 6],
        ["extrabold", 8], ["ultrabold", 8], ["bold", 7], ["heavy", 8], ["black", 9], ["ultra", 9]];

    function bicemSirasi(ad) {
        var s = ad.toLowerCase().replace(/[\s-]/g, ""), k = 4;
        for (var i = 0; i < KALINLIK.length; i++) if (s.indexOf(KALINLIK[i][0]) >= 0) { k = KALINLIK[i][1]; break; }
        return k * 2 + (/italic|oblique|\bit\b|it$/i.test(ad) ? 1 : 0);
    }

    function aileleriBirlestir(aileler) {
        var harita = {};
        aileler.forEach(function (a) {
            var g = harita[a[0]] || (harita[a[0]] = { ad: a[0], bicemler: [], gorulen: {} });
            a[1].forEach(function (b) {
                if (g.gorulen[b[1]]) return;
                g.gorulen[b[1]] = 1;
                g.bicemler.push(b);
            });
        });
        return Object.keys(harita).map(function (ad) {
            var g = harita[ad];
            g.bicemler.sort(function (x, y) { return bicemSirasi(x[0]) - bicemSirasi(y[0]) || x[0].localeCompare(y[0]); });
            return [g.ad, g.bicemler];
        }).sort(function (a, b) { return a[0].localeCompare(b[0], "tr"); });
    }

    function tercihleriYukle() {
        D.kaynak = oku("kaynak", "katman");
        D.dil = oku("dil", "tr");
        D.model = oku("model", "large-v3");
        D.sozluk = oku("sozluk", "");
        D.ozelStiller = oku("ozelStiller", []);
        var st = oku("stil", null);
        if (st && st.stil) { D.stil = Stiller.derinBirlestir(Stiller.TEMEL, st.stil); D.stilAdi = st.ad; }

        $$(".kart[data-kaynak]").forEach(function (x) { x.classList.toggle("secili", x.dataset.kaynak === D.kaynak); });
        [["dil", D.dil], ["model", D.model]].forEach(function (p) {
            $$('[data-secici="' + p[0] + '"] .secenek').forEach(function (b) { b.classList.toggle("secili", b.dataset.deger === p[1]); });
        });
        $("#sozluk").value = D.sozluk;

        var o = oku("oturum", null);
        if (o) durumuUygula(o);
        D.efekt = Object.assign(D.efekt, oku("efekt", {}));
        D.claude = Object.assign(D.claude, oku("claude", {}));
        // Önceki denemeler: ses dosyası diskte duranlar geri gelir.
        denemeler = oku("denemeler", []).filter(function (d) {
            return !Kopru.sahne && d.sonuc.parcalar.every(function (x) { return require("fs").existsSync(x.dosya); });
        });
        denemeleriCiz();
        var e = oku("eleven", null);
        if (e) {
            D.eleven = Object.assign(D.eleven, e);
            D.eleven.ayar = Object.assign({ speed: 1, stability: 0.5, similarity_boost: 0.75, style: 0 }, e.ayar);
            D.eleven.efekt = Object.assign({ giris: "pop", emoji: "parilti", vurgu: "yok", seviye: -12 }, e.efekt);
            D.eleven.ozel = e.ozel || [];
        }
        sesDenetimleri();
        efektDenetimleriDoldur();
    }

    function baslat() {
        $$(".sekme").forEach(function (s) { s.addEventListener("click", function () { if (!s.disabled) sekmeAc(s.dataset.sekme); }); });
        $("#compHap").addEventListener("click", durumYenile);
        $("#kur").addEventListener("click", kur);
        dokumOlaylari();
        listeOlaylari();
        $("#kurulumSatirlari").addEventListener("click", function (e) {
            var b = e.target.closest("[data-indir]");
            if (!b) return;
            var s = b.closest(".kurulum-satir");
            kurulumIndir(s.dataset.is, s.dataset.ad).catch(function (h) { bildir(h.message, true); });
        });
        stilOlaylari();
        menuOlaylari();
        efektOlaylari();
        ceviriOlaylari();
        kelimeMenusuOlaylari();
        sesOlaylari();
        tercihleriYukle();

        Kopru.yukle()
            .then(durumYenile)
            .then(function () { return Kopru.yazitipleri(); })
            .then(function (r) {
                D.aileler = aileleriBirlestir(r.aileler);
                D.aileler.forEach(function (a) { a[1].forEach(function (b) { D.aileHaritasi[b[1]] = [a[0], b[0]]; }); });
            })
            .catch(function (e) { bildir("AE'ye bağlanılamadı: " + e.message, true); })
            .then(kurulumKontrol)
            .then(function (d) {
                // Kalite hiç seçilmemişse: ekran kartı yoksa hızlı model (işlemcide en iyi model çok yavaş).
                if (d && !d.nvidia && oku("model", null) === null) {
                    D.model = "large-v3-turbo";
                    $$('[data-secici="model"] .secenek').forEach(function (b) { b.classList.toggle("secili", b.dataset.deger === D.model); });
                    kurulumCiz();
                }
            })
            .then(function () {
                denetimleriDoldur();
                stilKartlariniCiz();
                degisti();
                // Panel boşsa ve bu kompozisyonda kurulu altyazı varsa kaldığı yerden aç.
                if (!D.kelimeler.length && D.kurulu) {
                    Kopru.kayitliDurum().then(function (r) { if (r.durum && durumuYukle(r.durum, true)) bildir("Kurulu altyazı yüklendi"); });
                }
            });

        // AE'de seçim ve etkin kompozisyon değişir; panel kendini güncel tutar.
        setInterval(function () { if (!document.hidden) durumYenile(); }, 2000);
    }

    baslat();
})();
