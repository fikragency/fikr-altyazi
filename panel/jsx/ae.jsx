/*
 * AE yardımcıları — panelin AE'ye sorduğu küçük işler.
 * Hepsi JSON dizesi döndürür: {tamam: true, ...} ya da {tamam: false, mesaj}.
 * kurucu.jsx'ten sonra yüklenir (jsonYaz oradan).
 */

(function (F) {
    var yaz = F.jsonYaz;

    function sar(is) {
        try { return yaz(is()); }
        catch (e) { return yaz({ tamam: false, mesaj: e.toString() + (e.line ? " (satır " + e.line + ")" : "") }); }
    }

    function aktifComp() {
        var a = app.project.activeItem;
        return (a && a instanceof CompItem) ? a : null;
    }

    function compBilgisi(c) {
        return {
            kimlik: c.id, ad: c.name, genislik: c.width, yukseklik: c.height,
            fps: c.frameRate, sure: c.duration,
            calismaBas: c.workAreaStart, calismaSure: c.workAreaDuration, zaman: c.time
        };
    }

    // Etiketli altyazı katmanı ve onun ön kompozisyonunda saklanan panel durumu.
    function kuruluAltyazi(c) {
        for (var i = 1; i <= c.numLayers; i++) {
            var L = c.layer(i);
            if (L.comment === "fikr-altyazi" && L.source instanceof CompItem) return L;
        }
        return null;
    }

    F.durum = function () {
        return sar(function () {
            var c = aktifComp();
            var sonuc = { tamam: true, surum: F.SURUM, comp: c ? compBilgisi(c) : null, secim: null, kurulu: false };
            if (!c) return sonuc;
            sonuc.kurulu = !!kuruluAltyazi(c);
            var s = c.selectedLayers;
            // Birden fazla katman (ör. aynı çekimden kesilmiş parçalar): yalnız bunların sesi
            // kurgudaki zamanlarıyla birlikte dışa alınır.
            var sesli = [];
            for (var k = 0; k < s.length; k++) if (s[k] instanceof AVLayer && s[k].hasAudio && s[k].audioEnabled) sesli.push(s[k]);
            if (s.length > 1) {
                var adlar = [], gir = Infinity, cik = -Infinity;
                for (k = 0; k < sesli.length; k++) {
                    if (adlar.indexOf(sesli[k].name) < 0) adlar.push(sesli[k].name);
                    gir = Math.min(gir, sesli[k].inPoint); cik = Math.max(cik, sesli[k].outPoint);
                }
                sonuc.secim = { coklu: true, adet: s.length, sesliAdet: sesli.length, adlar: adlar,
                                sesVar: sesli.length > 0, giris: sesli.length ? gir : 0, cikis: sesli.length ? cik : 0 };
            } else if (s.length === 1 && s[0] instanceof AVLayer) {
                var L = s[0];
                var dosya = (L.source instanceof FootageItem && L.source.file) ? L.source.file.fsName : null;
                sonuc.secim = {
                    ad: L.name, sira: L.index, sesVar: L.hasAudio, dosya: dosya,
                    baslangic: L.startTime, giris: L.inPoint, cikis: L.outPoint, esneme: L.stretch
                };
            }
            return sonuc;
        });
    };

    // Kurulu altyazının panel durumunu geri verir (düzenlemeye kaldığı yerden devam).
    F.kayitliDurum = function () {
        return sar(function () {
            var c = aktifComp();
            var L = c ? kuruluAltyazi(c) : null;
            return { tamam: true, durum: L ? F.veriyiOku(L.source) : "" };
        });
    };

    F.zamanaGit = function (t) {
        return sar(function () {
            var c = aktifComp();
            if (c) c.time = t;
            return { tamam: !!c };
        });
    };

    // Kompozisyonun sesini AIFF olarak dışa alır; motor bunu okur.
    // kip: true = çalışma alanı, false = tüm kompozisyon,
    //      "secili" = yalnız seçili katmanların sesi, ilkinin girişinden sonuncunun çıkışına.
    // "secili"de diğer katmanların sesi render süresince kapatılır ve sonra aynen geri açılır.
    F.sesiDisaAktar = function (hedefYol, kip) {
        return sar(function () {
            var c = aktifComp();
            if (!c) throw new Error("Açık kompozisyon yok.");
            var bas = kip === true ? c.workAreaStart : 0;
            var sure = kip === true ? c.workAreaDuration : c.duration;
            var susturulan = [];
            if (kip === "secili") {
                var sec = c.selectedLayers, gir = Infinity, cik = -Infinity, n;
                for (n = 0; n < sec.length; n++) {
                    if (sec[n] instanceof AVLayer && sec[n].hasAudio && sec[n].audioEnabled) {
                        gir = Math.min(gir, sec[n].inPoint); cik = Math.max(cik, sec[n].outPoint);
                    }
                }
                if (gir === Infinity) throw new Error("Seçili katmanların hiçbirinde ses yok.");
                bas = Math.max(0, gir); sure = Math.min(c.duration, cik) - bas;
                for (n = 1; n <= c.numLayers; n++) {
                    var L = c.layer(n);
                    if (L.selected || !L.hasAudio || !L.audioEnabled) continue;
                    // Kilitli katman değiştirilemez: geçici olarak açılıp yine kilitlenir.
                    var kilit = L.locked;
                    if (kilit) L.locked = false;
                    L.audioEnabled = false;
                    if (kilit) L.locked = true;
                    susturulan.push({ L: L, kilit: kilit });
                }
            }
            try {
                return sesiRenderEt(c, hedefYol, bas, sure);
            } finally {
                for (var m = 0; m < susturulan.length; m++) {
                    var y = susturulan[m];
                    if (y.kilit) y.L.locked = false;
                    y.L.audioEnabled = true;
                    if (y.kilit) y.L.locked = true;
                }
            }
        });
    };

    function sesiRenderEt(c, hedefYol, bas, sure) {
        {
            var rq = app.project.renderQueue;
            var is = rq.items.add(c);
            is.timeSpanStart = bas;
            is.timeSpanDuration = sure;
            var om = is.outputModule(1);
            om.applyTemplate("AIFF 48kHz");
            var hedef = new File(hedefYol);
            if (hedef.exists) hedef.remove();
            om.file = hedef;
            // Kuyruktaki başka işler bu arada render edilmesin.
            var bekleyen = [];
            for (var i = 1; i <= rq.numItems; i++) {
                var r = rq.item(i);
                if (r !== is && r.status === RQItemStatus.QUEUED) { r.render = false; bekleyen.push(r); }
            }
            try { rq.render(); }
            finally {
                for (var j = 0; j < bekleyen.length; j++) bekleyen[j].render = true;
                is.remove();
            }
            // AE uzantıyı kendisi ekleyebiliyor; gerçekte yazılan dosyayı bul.
            var yazilan = om.file ? om.file : hedef;
            return { tamam: true, dosya: hedef.exists ? hedef.fsName : yazilan.fsName, kaydirma: bas };
        }
    }

    /*
     * Sesli sansür. Küfür aralıklarında kaynak katmanın sesini kısar, istenirse bip ekler.
     * veri: {araliklar: [[b, s], ...], eskiAraliklar: [...], mod: "bip"|"sessiz"|"yok",
     *        kaynak: {tur: "katman", ad} | {tur: "comp"}, bipDosyasi, compKimlik}
     * Önceki kurulumun anahtar kareleri (eskiAraliklar) ve bip katmanları önce temizlenir;
     * kullanıcının kendi ses anahtar karelerine dokunulmaz.
     */
    var BIP = "fikr-altyazi-bip";

    // Dökümün alındığı ses kaynağı bu katman mı? {tur:"comp"} ise tüm sesli katmanlar.
    function kaynakKatmani(kaynak, L) {
        if (!kaynak || kaynak.tur === "comp") return true;
        if (kaynak.tur === "katman") return L.name === kaynak.ad;
        if (kaynak.tur === "katmanlar") {
            for (var i = 0; i < kaynak.adlar.length; i++) if (L.name === kaynak.adlar[i]) return true;
            return false;
        }
        return true;
    }

    F.sesiSansurle = function (veriMetni) {
        return sar(function () {
            var veri = eval("(" + veriMetni + ")");
            var c = (veri.compKimlik && app.project.itemByID(veri.compKimlik)) || aktifComp();
            if (!c) throw new Error("Açık kompozisyon yok.");
            app.beginUndoGroup("Fikr Altyazı: sesli sansür");
            try {
                var i, j, L;
                for (i = c.numLayers; i >= 1; i--) if (c.layer(i).comment === BIP) c.layer(i).remove();

                // Hedef katmanlar: dökümün alındığı katman; kompozisyon sesiyse tüm sesli katmanlar.
                var hedefler = [];
                for (i = 1; i <= c.numLayers; i++) {
                    L = c.layer(i);
                    // Altyazının kendisi ve eklentinin eklediği sesler (seslendirme, efekt) sansürlenmez.
                    if (!(L instanceof AVLayer) || !L.hasAudio || /^fikr-altyazi/.test(L.comment)) continue;
                    if (!kaynakKatmani(veri.kaynak, L)) continue;
                    hedefler.push(L);
                }

                var PAY = 0.02;
                for (j = 0; j < hedefler.length; j++) {
                    var p = hedefler[j].property("ADBE Audio Group").property("ADBE Audio Levels");
                    // Bizim eklediğimiz eski anahtar kareler: eski aralıkların çevresindekiler.
                    var eski = veri.eskiAraliklar || [];
                    for (var k = p.numKeys; k >= 1; k--) {
                        var t = p.keyTime(k);
                        for (var e = 0; e < eski.length; e++) {
                            if (t >= eski[e][0] - PAY - 0.001 && t <= eski[e][1] + PAY + 0.001) { p.removeKey(k); break; }
                        }
                    }
                    if (veri.mod === "yok") continue;
                    for (var a = 0; a < veri.araliklar.length; a++) {
                        var b = veri.araliklar[a][0], s = veri.araliklar[a][1];
                        var once = p.valueAtTime(b - PAY, true), sonra = p.valueAtTime(s + PAY, true);
                        p.setValueAtTime(b - PAY, once);
                        p.setValueAtTime(b, [-96, -96]);
                        p.setValueAtTime(s, [-96, -96]);
                        p.setValueAtTime(s + PAY, sonra);
                    }
                }

                var bipSayisi = 0;
                if (veri.mod === "bip" && veri.araliklar.length) {
                    var dosya = new File(veri.bipDosyasi), kaynak = null;
                    for (i = 1; i <= app.project.numItems; i++) {
                        var it = app.project.item(i);
                        if (it instanceof FootageItem && it.file && it.file.fsName === dosya.fsName) kaynak = it;
                    }
                    if (!kaynak) {
                        kaynak = app.project.importFile(new ImportOptions(dosya));
                        var kl = null;
                        for (i = 1; i <= app.project.numItems; i++) {
                            if (app.project.item(i) instanceof FolderItem && app.project.item(i).name === "Fikr Altyazı") kl = app.project.item(i);
                        }
                        if (kl) kaynak.parentFolder = kl;
                    }
                    for (a = 0; a < veri.araliklar.length; a++) {
                        var B = c.layers.add(kaynak);
                        B.name = "Bip " + (a + 1);
                        B.comment = BIP;
                        B.label = 1;
                        B.startTime = veri.araliklar[a][0];
                        B.outPoint = Math.min(veri.araliklar[a][1], veri.araliklar[a][0] + kaynak.duration);
                        B.moveToEnd();
                        bipSayisi++;
                    }
                }
                return { tamam: true, katman: hedefler.length, aralik: veri.araliklar.length, bip: bipSayisi };
            } finally {
                app.endUndoGroup();
            }
        });
    };

    /*
     * Ses dosyalarını (seslendirme ya da efekt) kompozisyona katman olarak yerleştirir.
     * veri: {compKimlik, etiket: "fikr-altyazi-ses" | "fikr-altyazi-efekt", klasorAdi,
     *        parcalar: [{dosya, zaman, ad, seviye (dB, isteğe bağlı), sure (isteğe bağlı)}],
     *        orijinal: {mod: "birak"|"kis"|"kapat", kaynak: {tur, ad}} }
     * Aynı etiketli eski katmanlar önce silinir: yeniden seslendirme üst üste binmez.
     */
    F.sesleriYerlestir = function (veriMetni) {
        return sar(function () {
            var veri = eval("(" + veriMetni + ")");
            var c = (veri.compKimlik && app.project.itemByID(veri.compKimlik)) || aktifComp();
            if (!c) throw new Error("Açık kompozisyon yok.");
            app.beginUndoGroup("Fikr Altyazı: ses");
            try {
                var i, L;
                for (i = c.numLayers; i >= 1; i--) if (c.layer(i).comment === veri.etiket) c.layer(i).remove();

                var kl = null;
                for (i = 1; i <= app.project.numItems; i++) {
                    var it = app.project.item(i);
                    if (it instanceof FolderItem && it.name === veri.klasorAdi) kl = it;
                }
                if (!kl) kl = app.project.items.addFolder(veri.klasorAdi);

                // Aynı dosya bir kez alınır (efektler her altyazıda tekrar eder).
                var alinan = {};
                function kaynak(yol) {
                    var d = new File(yol);
                    if (alinan[d.fsName]) return alinan[d.fsName];
                    for (var j = 1; j <= kl.numItems; j++) {
                        var x = kl.item(j);
                        if (x instanceof FootageItem && x.file && x.file.fsName === d.fsName) { alinan[d.fsName] = x; return x; }
                    }
                    var y = app.project.importFile(new ImportOptions(d));
                    y.parentFolder = kl;
                    alinan[d.fsName] = y;
                    return y;
                }

                var sayi = 0;
                for (var p = 0; p < veri.parcalar.length; p++) {
                    var pr = veri.parcalar[p];
                    var S = c.layers.add(kaynak(pr.dosya));
                    S.name = pr.ad || S.name;
                    S.comment = veri.etiket;
                    S.label = veri.etiket === "fikr-altyazi-ses" ? 11 : 13;
                    S.startTime = pr.zaman;
                    if (pr.sure) S.outPoint = Math.min(S.outPoint, pr.zaman + pr.sure);
                    if (pr.seviye !== undefined && pr.seviye !== 0) {
                        S.property("ADBE Audio Group").property("ADBE Audio Levels").setValue([pr.seviye, pr.seviye]);
                    }
                    S.moveToEnd();
                    sayi++;
                }

                // Orijinal ses: dublajda konuşmacının sesi ya kısılır ya kapatılır.
                // Kullanıcının kendi ses anahtar kareleri varsa seviyeye dokunulmaz.
                var ori = veri.orijinal;
                if (ori && ori.mod && ori.mod !== "birak") {
                    for (i = 1; i <= c.numLayers; i++) {
                        L = c.layer(i);
                        if (!(L instanceof AVLayer) || !L.hasAudio) continue;
                        if (/^fikr-altyazi/.test(L.comment)) continue; // eklentinin kendi katmanları
                        if (!kaynakKatmani(ori.kaynak, L)) continue;
                        var sv = L.property("ADBE Audio Group").property("ADBE Audio Levels");
                        if (ori.mod === "kapat") { L.audioEnabled = false; }
                        else {
                            L.audioEnabled = true;
                            if (sv.numKeys === 0) sv.setValue(ori.mod === "kis" ? [-18, -18] : [0, 0]);
                        }
                    }
                }
                return { tamam: true, sayi: sayi };
            } finally {
                app.endUndoGroup();
            }
        });
    };

    // Yazı tipi dosyasının diskteki yeri. Adobe Fonts'tan etkinleşenleri AE görür ama panelin
    // Chromium'u görmez; panel dosyayı buradan okuyup kendisi yükler (ölçüm ve önizleme için).
    // Not: Font nesnesinin "technology" / "fontSource" alanlarına dokunmak betiği sessizce düşürüyor.
    F.yaziTipiDosyasi = function (ps) {
        return sar(function () {
            var f = app.fonts.getFontsByPostScriptName(ps);
            return { tamam: true, yer: f.length ? f[0].location : "" };
        });
    };

    // Kurulu yazı tipleri: aile → biçemler (PostScript adıyla). Panel açılışında bir kez.
    F.yazitipleri = function () {
        return sar(function () {
            var aileler = app.fonts.allFonts, liste = [];
            for (var i = 0; i < aileler.length; i++) {
                var g = aileler[i], bicemler = [];
                for (var j = 0; j < g.length; j++) {
                    bicemler.push([g[j].styleName, g[j].postScriptName]);
                }
                if (bicemler.length) liste.push([g[0].familyName, bicemler]);
            }
            return { tamam: true, aileler: liste };
        });
    };
})(FikrAltyazi);
