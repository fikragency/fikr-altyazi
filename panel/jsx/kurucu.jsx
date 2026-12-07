/*
 * Kurucu — panelden gelen altyazı verisini AE kompozisyonuna döker.
 *
 * Yapı:
 *   Ana kompozisyon
 *     └─ "Altyazı" katmanı (ön kompozisyon; gölge efekti burada, tek seferde)
 *          ├─ "Altyazı Kontrol" boş katmanı: renk, ölçek, konum, süre ayarları
 *          ├─ her altyazı için bir yazı katmanı; kelime zamanları katman işaretçisi
 *          └─ istenirse altyazı kutusu ve aktif kelime kutusu (yazıya bağlı şekil katmanları)
 *
 * Canlı ayarlar (renk, ölçek, süre, konum) Kontrol katmanından ifadelerle okunur;
 * yapısal ayarlar (yazı tipi, boyut, satır düzeni) yeniden kurulumla değişir.
 *
 * ExtendScript ES3: forEach/map/JSON yok.
 */

var FikrAltyazi = FikrAltyazi || {};

(function (F) {
    F.SURUM = "0.2.0";
    var ETIKET = "fikr-altyazi";          // katman yorumuna yazılır; yeniden kurulumda bulmak için
    var KONTROL = "Altyazı Kontrol";

    // ---------------------------------------------------------------- yardımcılar

    function jsonOku(metin) { return eval("(" + metin + ")"); }

    function jsonYaz(o) {
        if (o === null || o === undefined) return "null";
        if (typeof o === "number") return isFinite(o) ? String(o) : "null";
        if (typeof o === "boolean") return String(o);
        if (typeof o === "string") {
            return '"' + o.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
                .replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t") + '"';
        }
        var parca = [], i;
        if (o instanceof Array) {
            for (i = 0; i < o.length; i++) parca.push(jsonYaz(o[i]));
            return "[" + parca.join(",") + "]";
        }
        for (i in o) if (o.hasOwnProperty(i)) parca.push(jsonYaz(i) + ":" + jsonYaz(o[i]));
        return "{" + parca.join(",") + "}";
    }

    F.jsonYaz = jsonYaz;

    function yuvarla(x, basamak) { var k = Math.pow(10, basamak || 2); return Math.round(x * k) / k; }

    // İfadeye gömülecek dize: tırnak ve ters bölüyü kaçır.
    function ifadeDizesi(s) { return '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }

    function efekt(katman, eslesme, ad, deger) {
        var e = katman.property("ADBE Effect Parade").addProperty(eslesme);
        e.name = ad;
        if (deger !== undefined) e.property(1).setValue(deger);
        return e;
    }

    function hedefKompozisyon(kimlik) {
        if (kimlik) {
            var k = app.project.itemByID(kimlik);
            if (k && k instanceof CompItem) return k;
        }
        var a = app.project.activeItem;
        if (a && a instanceof CompItem) return a;
        throw new Error("Açık bir kompozisyon yok. Önce bir kompozisyonu zaman çizelgesinde aç.");
    }

    function klasor(ad) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof FolderItem && it.name === ad) return it;
        }
        return app.project.items.addFolder(ad);
    }

    // Daha önce kurulmuş altyazıyı bul: ana kompozisyonda etiketli katman.
    function mevcutAltyazi(comp) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (L.comment === ETIKET && L.source instanceof CompItem) return L;
        }
        return null;
    }

    // ---------------------------------------------------------------- ifade parçaları

    var K = 'var K=thisComp.layer(' + ifadeDizesi(KONTROL) + ');';

    // n: şu an konuşulan kelimenin sırası (1'den başlar; 0 = henüz yok)
    var AKTIF_N =
        'var M=thisLayer.marker,n=0;' +
        'for(var i=1;i<=M.numKeys;i++){if(M.key(i).time<=time)n=i;else break;}';

    // Kelime (textIndex) etkinleşince yumuşakça 1'e çıkar, sıradaki başlayınca 0'a iner.
    var AKTIF_SECICI =
        'var M=thisLayer.marker,d=0.07;' +
        'if(textIndex>M.numKeys){[0,0,0]}else{' +
        'var t0=M.key(textIndex).time;' +
        'var t1=textIndex<M.numKeys?M.key(textIndex+1).time:1e6;' +
        'var a=ease(time,t0,t0+d,0,100)*ease(time,t1,t1+d,1,0);' +
        '[a,a,a]}';

    // Henüz söylenmemiş kelime: tam etki; söylenince 60 ms'de kalkar.
    var GELECEK_SECICI =
        'var M=thisLayer.marker;' +
        'if(textIndex>M.numKeys){[0,0,0]}else{' +
        'var t0=M.key(textIndex).time;' +
        'var a=ease(time,t0,t0+0.06,100,0);[a,a,a]}';

    // Kelime girişi: söylendiği anda küçükten taşarak gelir (easeOutBack).
    function kelimeGirisSecici() {
        return 'var M=thisLayer.marker;' + K +
            'var d=Math.max(K.effect("Kelime Giriş Süresi")(1),0.001);' +
            'if(textIndex>M.numKeys){[0,0,0]}else{' +
            'var x=Math.min(Math.max((time-M.key(textIndex).time)/d,0),1);' +
            'var c=1.70158,e=1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2);' +
            'var a=100*(1-e);[a,a,a]}';
    }

    function gorunurlukIfadesi() {
        return K +
            'var gi=K.effect("Giriş Süresi")(1),ci=K.effect("Çıkış Süresi")(1);' +
            'var a=gi>0?ease(time,inPoint,inPoint+gi,0,100):100;' +
            'var b=ci>0?ease(time,outPoint-ci,outPoint,100,0):100;' +
            'value*Math.min(a,b)/100';
    }

    function girisOlcekIfadesi() {
        return K +
            'var gi=K.effect("Giriş Süresi")(1),t=time-inPoint;' +
            'if(gi<=0||t>=gi||t<0){value}else{' +
            'var x=t/gi,c=1.70158,e=1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2);' +
            'value*(0.75+0.25*e)}';
    }

    function girisKonumIfadesi() {
        return K +
            'var p=K.effect("Konum")(1),gi=K.effect("Giriş Süresi")(1),t=time-inPoint;' +
            'var y=gi>0?ease(t,0,gi,thisComp.height*0.025,0):0;' +
            'p+[0,y]';
    }

    // ---------------------------------------------------------------- yazı stili

    // Kelime arası. Aktif kelime büyüyünce komşusuna değmesin diye reels stillerinde
    // normal boşluk yerine daha geniş boşluk karakteri kullanılabilir.
    var BOSLUKLAR = { normal: " ", genis: "\u2002", cokGenis: "\u2003" }; // en / em boşluk
    function bosluk(stil) { return BOSLUKLAR[stil.kelimeBoslugu] || " "; }

    function stiliUygula(belge, stil, metin) {
        belge.resetCharStyle();
        belge.resetParagraphStyle();
        belge.text = metin;
        belge.font = stil.yaziTipi;
        belge.fontSize = stil.boyut;
        belge.applyFill = true;
        belge.fillColor = stil.dolgu;
        if (stil.kontur && stil.kontur.acik && stil.kontur.kalinlik > 0) {
            belge.applyStroke = true;
            belge.strokeColor = stil.kontur.renk;
            belge.strokeWidth = stil.kontur.kalinlik;
            belge.strokeOverFill = false; // kontur dolgunun arkasında: harf içleri incelmez
        } else {
            belge.applyStroke = false;
        }
        belge.tracking = stil.izleme || 0;
        belge.autoLeading = false;
        belge.leading = stil.boyut * (stil.satirAraligi || 1.15);
        belge.justification = ParagraphJustification.CENTER_JUSTIFY;
        // AE Arapça metinde de soldan sağa paragraf varsayıyor; salt Arapça satır yine doğru
        // görünüyor ama araya Latin kelime ("ABC", "Instagram") girince kelime sırası bozuluyor.
        if (stil.rtl && typeof ParagraphDirection !== "undefined") {
            belge.direction = ParagraphDirection.DIRECTION_RIGHT_TO_LEFT;
        }
        return belge;
    }

    function metniYaz(katman, stil, metin) {
        var p = katman.property("ADBE Text Properties").property("ADBE Text Document");
        p.setValue(stiliUygula(p.value, stil, metin));
    }

    // ---------------------------------------------------------------- ölçüm

    // Aktif kelime kutusu için kelimelerin yazı katmanındaki yerini ölçer.
    // Tek bir geçici katman kullanılır; aynı dize bir kez ölçülür.
    function Olcer(comp, stil) {
        this.katman = comp.layers.addText("H");
        this.stil = stil;
        this.onbellek = {};
        metniYaz(this.katman, stil, "H");
        var r = this.katman.sourceRectAtTime(0, false);
        this.ustH = r.top;                // büyük harf tepesi (taban çizgisine göre, negatif)
    }
    Olcer.prototype.olc = function (dize) {
        if (this.onbellek.hasOwnProperty(dize)) return this.onbellek[dize];
        metniYaz(this.katman, this.stil, dize);
        var r = this.katman.sourceRectAtTime(0, false);
        // Ortalı paragrafta r.left satırın merkezine göre; genişlik yeterli.
        this.onbellek[dize] = { sol: r.left, gen: r.width };
        return this.onbellek[dize];
    };
    Olcer.prototype.kaldir = function () { this.katman.remove(); };

    // Satır satır kelime kutuları: [x, y, gen, yuk] yazı katmanı uzayında.
    function kelimeKutulari(olcer, satirlar, stil, olcu) {
        var kutular = [];
        var satirYuk = stil.boyut * (stil.satirAraligi || 1.15);
        var ak = stil.aktif.kutu;
        // Her önek ayrı ölçülünce 76 altyazı 46 sn sürüyordu (her ölçüm bir metin ataması).
        // Artık her kelime bir kez ölçülür, önek genişliği toplamla bulunur; kelime arası
        // kerning ihmal edilebilir ve kutunun iç boşluğu bunu örter.
        if (olcer.aralik === undefined) {
            var b = bosluk(stil);
            olcer.aralik = olcer.olc("H" + b + "H").gen - 2 * olcer.olc("H").gen;
        }
        for (var s = 0; s < satirlar.length; s++) {
            var kelimeler = satirlar[s];
            var panelde = olcer.olcek && olcu && olcu[s] && olcu[s].length === kelimeler.length;
            var satir;
            if (panelde) {
                // Panel genişlikleri 1080 ölçeğinde; olcer.olcek = kompozisyon ölçeği × kalibrasyon.
                var toplam = 0;
                for (var q = 0; q < olcu[s].length; q++) toplam += olcu[s][q] * olcer.olcek + (q ? olcer.panelAralik : 0);
                satir = { sol: -toplam / 2, gen: toplam };
            } else satir = olcer.olc(kelimeler.join(bosluk(stil)));
            var tavan = s * satirYuk + olcer.ustH;
            var taban = s * satirYuk + stil.boyut * (ak.alt || 0.12);
            var onekGen = 0;
            for (var i = 0; i < kelimeler.length; i++) {
                var tek = panelde ? { gen: olcu[s][i] * olcer.olcek } : olcer.olc(kelimeler[i]);
                onekGen += (i ? (panelde ? olcer.panelAralik : olcer.aralik) : 0) + tek.gen;
                // Soldan sağa: öneğin sağ kenarı kelimenin sağ kenarıdır.
                // Sağdan sola (Arapça): ilk kelime sağda; öneğin sol kenarı kelimenin sol kenarı.
                var x = stil.rtl ? satir.sol + satir.gen - onekGen
                                 : satir.sol + onekGen - tek.gen;
                kutular.push([
                    yuvarla(x - ak.dolguX, 1),
                    yuvarla(tavan - ak.dolguY, 1),
                    yuvarla(tek.gen + 2 * ak.dolguX, 1),
                    yuvarla(taban - tavan + 2 * ak.dolguY, 1)
                ]);
            }
        }
        return kutular;
    }

    // ---------------------------------------------------------------- katmanlar

    function kontrolKatmani(pc, stil) {
        var L = pc.layers.addNull();
        L.name = KONTROL;
        L.label = 9;
        L.property("ADBE Transform Group").property("ADBE Opacity").setValue(0);
        efekt(L, "ADBE Point Control", "Konum", [pc.width * stil.konum.x, pc.height * stil.konum.y]);
        efekt(L, "ADBE Color Control", "Aktif Renk", stil.aktif.renk.concat([1]).slice(0, 4));
        efekt(L, "ADBE Slider Control", "Aktif Ölçek", stil.aktif.olcek);
        efekt(L, "ADBE Slider Control", "Gelecek Opaklık", stil.gelecek.opaklik);
        efekt(L, "ADBE Color Control", "Kutu Rengi", stil.kutu.renk.concat([1]).slice(0, 4));
        efekt(L, "ADBE Slider Control", "Kutu Opaklık", stil.kutu.opaklik);
        efekt(L, "ADBE Slider Control", "Kutu Köşe", stil.kutu.kose);
        efekt(L, "ADBE Color Control", "Aktif Kutu Rengi", stil.aktif.kutu.renk.concat([1]).slice(0, 4));
        efekt(L, "ADBE Slider Control", "Aktif Kutu Köşe", stil.aktif.kutu.kose);
        efekt(L, "ADBE Slider Control", "Giriş Süresi", stil.giris.sure);
        efekt(L, "ADBE Slider Control", "Çıkış Süresi", stil.cikis.sure);
        efekt(L, "ADBE Slider Control", "Kelime Giriş Süresi", stil.kelimeGiris.sure);
        efekt(L, "ADBE Color Control", "Vurgu Rengi", stil.vurgu.renk.concat([1]).slice(0, 4));
        efekt(L, "ADBE Slider Control", "Vurgu Ölçek", stil.vurgu.olcek);
        efekt(L, "ADBE Slider Control", "Emoji Boyu", stil.emoji.olcek);
        return L;
    }

    function animator(yaziKatmani, ad, seciciIfadesi) {
        var an = yaziKatmani.property("ADBE Text Properties").property("ADBE Text Animators")
            .addProperty("ADBE Text Animator");
        an.name = ad;
        var sec = an.property("ADBE Text Selectors").addProperty("ADBE Text Expressible Selector");
        sec.property("ADBE Text Range Type2").setValue(3); // kelimeye göre
        sec.property("ADBE Text Expressible Amount").expression = seciciIfadesi;
        return an.property("ADBE Text Animator Properties");
    }

    // Anahtar kelime: listedeki kelimeler kalıcı olarak vurgu renginde (ve biraz büyük).
    // Aktif animatöründen önce eklenir; konuşulurken aktif rengi üstte kalır.
    function vurguAnimatoru(L, sira) {
        var v = animator(L, "Anahtar Kelime",
            'var V=' + jsonYaz(sira) + ';var a=V.indexOf(textIndex)>=0?100:0;[a,a,a]');
        v.addProperty("ADBE Text Fill Color").expression = K + 'K.effect("Vurgu Rengi")(1)';
        v.addProperty("ADBE Text Scale 3D").expression = K + 'var s=K.effect("Vurgu Ölçek")(1);[s,s,100]';
    }

    function kelimeGruplamasi(L) {
        // Ölçek her kelimenin kendi ortasından: taban çizgisinden değil.
        var mo = L.property("ADBE Text Properties").property("ADBE Text More Options");
        mo.property("ADBE Text Anchor Point Option").setValue(2);
        mo.property("ADBE Text Anchor Point Align").setValue([0, -35]);
    }

    function kelimeAnimatorleri(L, stil) {
        // Önce eklenen alta düşer; sıralama: gelecek → giriş → aktif
        if (stil.gelecek.mod !== "goster") {
            var g = animator(L, "Gelecek", GELECEK_SECICI);
            g.addProperty("ADBE Text Opacity").expression = K + 'K.effect("Gelecek Opaklık")(1)';
        }
        if (stil.kelimeGiris.tur !== "yok") {
            var kg = animator(L, "Kelime Giriş", kelimeGirisSecici());
            kg.addProperty("ADBE Text Scale 3D").setValue(stil.kelimeGiris.tur === "pop" ? [55, 55, 100] : [100, 100, 100]);
            if (stil.kelimeGiris.tur === "yukari") {
                kg.addProperty("ADBE Text Position 3D").setValue([0, stil.boyut * 0.35, 0]);
            }
        }
        if (stil.aktif.acik) {
            var a = animator(L, "Aktif", AKTIF_SECICI);
            if (stil.aktif.renkAcik !== false) {
                a.addProperty("ADBE Text Fill Color").expression = K + 'K.effect("Aktif Renk")(1)';
            }
            a.addProperty("ADBE Text Scale 3D").expression =
                K + 'var s=K.effect("Aktif Ölçek")(1);[s,s,100]';
        }
    }

    // ---------------------------------------------------------------- emoji

    // Emoji resimleri projeye bir kez alınır, "Fikr Altyazı/Emoji" klasöründe tutulur.
    var emojiOnbellek = {};
    function emojiKaynagi(klasorYolu, kod) {
        if (emojiOnbellek[kod]) return emojiOnbellek[kod];
        var dosya = new File(klasorYolu + "/" + kod + ".png");
        if (!dosya.exists) return null;
        var hedef = klasor("Fikr Altyazı Emoji");
        for (var i = 1; i <= hedef.numItems; i++) {
            var it = hedef.item(i);
            if (it instanceof FootageItem && it.file && it.file.fsName === dosya.fsName) {
                emojiOnbellek[kod] = it;
                return it;
            }
        }
        var yeni = app.project.importFile(new ImportOptions(dosya));
        yeni.parentFolder = hedef;
        emojiOnbellek[kod] = yeni;
        return yeni;
    }

    /*
     * Emoji katmanı: altyazının üstünde (ya da altında) ortada durur, bağlı olduğu kelime
     * söylendiği anda taşarak belirir. Yazıya bağlı (parent) olduğu için yazının giriş
     * hareketini ve konumunu izler; boyu Kontrol'deki "Emoji Boyu"ndan (yazı boyunun katı).
     */
    function emojiKatmani(pc, L, e, stil, klasorYolu) {
        var kaynak = emojiKaynagi(klasorYolu, e.kod);
        if (!kaynak) return null;
        var E = pc.layers.add(kaynak);
        E.name = L.name + " · emoji";
        E.setParentWithJump(L);
        E.moveBefore(L);
        var t = Math.max(e.zaman, L.inPoint);
        E.startTime = 0;
        E.inPoint = t;
        E.outPoint = L.outPoint;
        var tr = E.property("ADBE Transform Group");
        tr.property("ADBE Anchor Point").setValue([kaynak.width / 2, kaynak.height / 2]);
        tr.property("ADBE Rotate Z").setValue(0);
        var boy = stil.boyut; // yazı katmanı uzayında 1 em
        var ust = stil.emoji.konum !== "alt";
        tr.property("ADBE Position").expression =
            'var r=thisLayer.parent.sourceRectAtTime(inPoint,false);' +
            K + 'var h=' + boy + '*K.effect("Emoji Boyu")(1)/100;' +
            (ust ? '[r.left+r.width/2, r.top-h*0.62]' : '[r.left+r.width/2, r.top+r.height+h*0.62]');
        tr.property("ADBE Scale").expression =
            K + 'var h=' + boy + '*K.effect("Emoji Boyu")(1)/100,s=h/' + kaynak.height + '*100;' +
            'var x=Math.min(Math.max((time-inPoint)/0.28,0),1),c=2.2,' +
            'b=1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2);[s*b,s*b]';
        tr.property("ADBE Rotate Z").expression =
            'var x=Math.min(Math.max((time-inPoint)/0.35,0),1);-14*(1-x)*Math.cos(x*9)';
        tr.property("ADBE Opacity").expression = 'thisLayer.parent.transform.opacity';
        return E;
    }

    function sekilKatmani(pc, ad, ebeveyn) {
        var S = pc.layers.addShape();
        S.name = ad;
        // "parent =" dünya konumunu korumak için dönüşümü telafi ediyor; ebeveynin o anki ölçeği
        // tuhafsa (ör. giriş ifadesi) kutu ters dönüyordu. Telafisiz bağla, değerleri kendin koy.
        S.setParentWithJump(ebeveyn);
        var tr = S.property("ADBE Transform Group");
        tr.property("ADBE Anchor Point").setValue([0, 0]);
        tr.property("ADBE Position").setValue([0, 0]);
        tr.property("ADBE Scale").setValue([100, 100]);
        tr.property("ADBE Rotate Z").setValue(0);
        var grup = S.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
        grup.property("ADBE Vectors Group").addProperty("ADBE Vector Shape - Rect");
        S.property("ADBE Root Vectors Group").property(1).property("ADBE Vectors Group")
            .addProperty("ADBE Vector Graphic - Fill");
        S.moveAfter(ebeveyn);
        S.inPoint = ebeveyn.inPoint;
        S.outPoint = ebeveyn.outPoint;
        // AE, gruba özellik eklenince eski referansları geçersiz kılıyor ("Object is invalid");
        // bu yüzden dikdörtgen ve dolgu her istendiğinde yolundan yeniden alınır.
        function icerik() { return S.property("ADBE Root Vectors Group").property(1).property("ADBE Vectors Group"); }
        return {
            katman: S,
            dik: function (ad) { return icerik().property("ADBE Vector Shape - Rect").property(ad); },
            dolgu: function (ad) { return icerik().property("ADBE Vector Graphic - Fill").property(ad); }
        };
    }

    // Altyazının tamamının arkasındaki kutu: boyutunu yazıdan canlı okur.
    function altyaziKutusu(pc, L, stil) {
        var s = sekilKatmani(pc, L.name + " · kutu", L);
        var px = stil.kutu.dolguX, py = stil.kutu.dolguY;
        s.dik("ADBE Vector Rect Size").expression =
            'var r=thisLayer.parent.sourceRectAtTime(time,false);[r.width+' + 2 * px + ',r.height+' + 2 * py + ']';
        s.dik("ADBE Vector Rect Position").expression =
            'var r=thisLayer.parent.sourceRectAtTime(time,false);[r.left+r.width/2,r.top+r.height/2]';
        s.dik("ADBE Vector Rect Roundness").expression = K + 'K.effect("Kutu Köşe")(1)';
        s.dolgu("ADBE Vector Fill Color").expression = K + 'K.effect("Kutu Rengi")(1)';
        s.dolgu("ADBE Vector Fill Opacity").expression = K + 'K.effect("Kutu Opaklık")(1)';
        s.katman.property("ADBE Transform Group").property("ADBE Opacity").expression =
            'thisLayer.parent.transform.opacity';
    }

    // Aktif kelimenin arkasında kelimeden kelimeye kayan kutu.
    function aktifKelimeKutusu(pc, L, kutular) {
        var s = sekilKatmani(pc, L.name + " · aktif", L);
        var R = jsonYaz(kutular);
        var ORTAK = 'var R=' + R + ';var M=thisLayer.parent.marker,n=0;' +
            'for(var i=1;i<=M.numKeys;i++){if(M.key(i).time<=time)n=i;else break;}' +
            'n=Math.min(n,R.length);' +
            'var c=R[Math.max(n,1)-1],p=n>1?R[n-2]:c,a=n>0?ease(time,M.key(n).time,M.key(n).time+0.09,0,1):1;' +
            K + 'var o=1+(K.effect("Aktif Ölçek")(1)-100)/100*a;';
        s.dik("ADBE Vector Rect Size").expression = ORTAK +
            '[(p[2]+(c[2]-p[2])*a)*o,(p[3]+(c[3]-p[3])*a)*o]';
        s.dik("ADBE Vector Rect Position").expression = ORTAK +
            '[p[0]+p[2]/2+(c[0]+c[2]/2-p[0]-p[2]/2)*a,p[1]+p[3]/2+(c[1]+c[3]/2-p[1]-p[3]/2)*a]';
        s.dik("ADBE Vector Rect Roundness").expression = K + 'K.effect("Aktif Kutu Köşe")(1)';
        s.dolgu("ADBE Vector Fill Color").expression = K + 'K.effect("Aktif Kutu Rengi")(1)';
        s.katman.property("ADBE Transform Group").property("ADBE Opacity").expression =
            'var M=thisLayer.parent.marker;(M.numKeys&&time>=M.key(1).time?100:0)*thisLayer.parent.transform.opacity/100';
    }

    function altyaziKatmani(pc, stil, a, sira, olcer, kare, emojiKlasoru) {
        var metin = [];
        for (var s = 0; s < a.satirlar.length; s++) metin.push(a.satirlar[s].join(bosluk(stil)));
        var L = pc.layers.addText(metin.join("\r"));
        metniYaz(L, stil, metin.join("\r"));
        var ilkKelimeler = a.kelimeler.slice(0, 5).join(" ");
        L.name = (sira < 9 ? "0" : "") + (sira + 1) + " · " + ilkKelimeler;

        var bas = Math.round(a.b / kare) * kare, son = Math.round(a.s / kare) * kare;
        if (son <= bas) son = bas + kare;
        L.startTime = 0;
        L.inPoint = bas;
        L.outPoint = son;

        var isaret = L.property("ADBE Marker");
        for (var z = 0; z < a.zaman.length; z++) {
            isaret.setValueAtTime(a.zaman[z], new MarkerValue(a.kelimeler[z]));
        }

        // Dikey hiza: "alt" son satırın taban çizgisini Konum'a oturtur (tek ve çift satırlı
        // altyazılar aynı yerde biter); "orta" bloğun ortasını.
        var satirYuk = stil.boyut * (stil.satirAraligi || 1.15);
        var altSatir = (a.satirlar.length - 1) * satirYuk;
        var ay = stil.dikeyHiza === "orta" ? (altSatir + olcer.ustH) / 2 : altSatir;
        var tr = L.property("ADBE Transform Group");
        tr.property("ADBE Anchor Point").setValue([0, ay]);
        tr.property("ADBE Position").expression =
            stil.giris.tur === "yukari" ? girisKonumIfadesi() : K + 'K.effect("Konum")(1)';
        tr.property("ADBE Opacity").expression = gorunurlukIfadesi();
        if (stil.giris.tur === "pop") tr.property("ADBE Scale").expression = girisOlcekIfadesi();

        var vurgulu = stil.vurgu.acik && a.vurgu && a.vurgu.length;
        if (vurgulu) vurguAnimatoru(L, a.vurgu);
        if (stil.tur === "kelime") kelimeAnimatorleri(L, stil);
        if (vurgulu || stil.tur === "kelime") kelimeGruplamasi(L);
        if (stil.emoji.acik && a.emoji) {
            for (var e = 0; e < a.emoji.length; e++) {
                var em = a.emoji[e];
                emojiKatmani(pc, L, { kod: em.kod, zaman: a.zaman[em.sira - 1] || a.b }, stil, emojiKlasoru);
            }
        }
        if (stil.kutu.acik) altyaziKutusu(pc, L, stil);
        if (stil.tur === "kelime" && stil.aktif.acik && stil.aktif.kutu.acik) {
            aktifKelimeKutusu(pc, L, kelimeKutulari(olcer, a.satirlar, stil, a.olcu));
        }
        return L;
    }

    function golgeUygula(katman, golge) {
        var ef = katman.property("ADBE Effect Parade");
        for (var i = ef.numProperties; i >= 1; i--) {
            if (ef.property(i).matchName === "ADBE Drop Shadow") ef.property(i).remove();
        }
        if (!golge || !golge.acik) return;
        var g = ef.addProperty("ADBE Drop Shadow");
        g.property("ADBE Drop Shadow-0001").setValue(golge.renk.concat([1]).slice(0, 4));
        g.property("ADBE Drop Shadow-0002").setValue(golge.opaklik * 2.55);
        g.property("ADBE Drop Shadow-0003").setValue(golge.aci);
        g.property("ADBE Drop Shadow-0004").setValue(golge.uzaklik);
        g.property("ADBE Drop Shadow-0005").setValue(golge.yumusaklik);
    }

    /*
     * Panel durumunu projenin içinde saklar. AE yorum alanı 16 KB'ı (UTF-8) geçmiyor; iki dilli
     * bir tanıtım filmi bile aşıyor. Veri parçalanıp altyazı katmanlarının yorumlarına dağıtılır
     * ("fikr-veri:sıra:parça"); ön kompozisyonun yorumu parça sayısını tutar. Katman yetmezse
     * gizli veri katmanları eklenir. Böylece veri .aep ile birlikte taşınır.
     */
    var VERI = "fikr-veri:";
    F.VERI_PARCA = 5000; // karakter; Türkçe/Arapça harf UTF-8'de 2-3 bayt, 16 KB'ın altında kalır

    function veriyiSakla(pc, metin) {
        var parcalar = [];
        for (var i = 0; i < metin.length; i += F.VERI_PARCA) parcalar.push(metin.substr(i, F.VERI_PARCA));
        var tasiyicilar = [];
        for (var l = 1; l <= pc.numLayers; l++) {
            var L = pc.layer(l);
            if (L.name !== KONTROL && !(L.comment && L.comment.indexOf(VERI) === 0)) tasiyicilar.push(L);
        }
        while (tasiyicilar.length < parcalar.length) {
            var ek = pc.layers.addNull();
            ek.name = "Altyazı Verisi";
            ek.shy = true;
            ek.enabled = false;
            ek.moveToEnd();
            tasiyicilar.push(ek);
        }
        for (var p = 0; p < parcalar.length; p++) tasiyicilar[p].comment = VERI + p + ":" + parcalar[p];
        pc.comment = VERI + parcalar.length;
    }

    F.veriyiOku = function (pc) {
        var c = pc.comment || "";
        if (c.indexOf(VERI) !== 0) return c; // eski kayıt: durum doğrudan yorumda
        var n = parseInt(c.substr(VERI.length), 10), parcalar = [];
        for (var l = 1; l <= pc.numLayers; l++) {
            var y = pc.layer(l).comment;
            if (y && y.indexOf(VERI) === 0) {
                var iki = y.indexOf(":", VERI.length);
                parcalar[parseInt(y.substring(VERI.length, iki), 10)] = y.substr(iki + 1);
            }
        }
        for (var i = 0; i < n; i++) if (parcalar[i] === undefined) return ""; // bir katman silinmiş
        return parcalar.join("");
    };

    // Stil ölçüleri 1080 kısa kenara göre yazılır; 4K'da iki katına, 720p'de 2/3'üne iner.
    function olcekle(stil, o) {
        stil.vurgu = stil.vurgu || { acik: false, renk: [0.2, 0.9, 0.4], olcek: 100 };
        stil.emoji = stil.emoji || { acik: false, olcek: 140, konum: "ust" };
        stil.boyut *= o;
        if (stil.kontur) stil.kontur.kalinlik *= o;
        stil.kutu.dolguX *= o; stil.kutu.dolguY *= o; stil.kutu.kose *= o;
        stil.aktif.kutu.dolguX *= o; stil.aktif.kutu.dolguY *= o; stil.aktif.kutu.kose *= o;
        if (stil.golge) { stil.golge.uzaklik *= o; stil.golge.yumusaklik *= o; }
        return stil;
    }

    // ---------------------------------------------------------------- ana giriş

    F.kur = function (veriMetni) {
        var basla = new Date().getTime();
        app.beginUndoGroup("Fikr Altyazı: kur");
        try {
            var veri = jsonOku(veriMetni);
            var comp = hedefKompozisyon(veri.compKimlik);
            var stil = olcekle(veri.stil, Math.min(comp.width, comp.height) / 1080);
            var kare = comp.frameDuration;

            var zaman = {}, t0 = new Date().getTime();
            function asama(ad) { var t = new Date().getTime(); zaman[ad] = t - t0; t0 = t; }
            var katman = mevcutAltyazi(comp), pc;
            if (katman) {
                pc = katman.source;
                while (pc.numLayers > 0) pc.layer(1).remove();
                asama("temizlik");
            } else {
                pc = app.project.items.addComp("Altyazı · " + comp.name, comp.width, comp.height,
                    comp.pixelAspect, comp.duration, comp.frameRate);
                pc.parentFolder = klasor("Fikr Altyazı");
                katman = comp.layers.add(pc);
                katman.name = "Altyazı";
                katman.comment = ETIKET;
                katman.label = 9;
                katman.moveToBeginning();
            }
            pc.bgColor = [0.1, 0.1, 0.1];

            // Kurulum boyunca altyazı katmanı kapalı: açıkken AE her ifade atamasından sonra
            // açık kompozisyonu (arkasındaki videoyla) yeniden çizmeye çalışıyor.
            var eskiGorunur = katman.enabled;
            katman.enabled = false;

            // Kontrol önce: ifadeler yazıldığı anda ona bakıyor, yoksa AE ifadeyi kapatıyor.
            var kontrol = kontrolKatmani(pc, stil);
            var olcer = new Olcer(pc, stil);
            // Panel kelime genişliklerini canvas'ta ölçtü (AE'de her ölçüm bir metin ataması,
            // Arapça'da 70 ms). Tek bir cümleyle iki motor arasındaki oranı bul; oran makul değilse
            // (yazı tipi panelde bulunamadı) AE'de ölçmeye dön.
            var o = Math.min(comp.width, comp.height) / 1080;
            if (veri.kalibrasyon && veri.kalibrasyon.gen > 0) {
                var k = olcer.olc(veri.kalibrasyon.metin).gen / (veri.kalibrasyon.gen * o);
                olcer.oran = yuvarla(k, 3);
                if (k > 0.9 && k < 1.1) {
                    olcer.olcek = o * k;
                    olcer.panelAralik = veri.kalibrasyon.aralik * o * k;
                }
            }
            for (var i = 0; i < veri.altyazilar.length; i++) {
                altyaziKatmani(pc, stil, veri.altyazilar[i], i, olcer, kare, veri.emojiKlasoru);
            }
            asama("altyazilar");
            katman.enabled = eskiGorunur;
            olcer.kaldir();
            kontrol.moveToBeginning();
            golgeUygula(katman, stil.golge);

            // Yeniden açınca panel kaldığı yerden devam etsin: kelimeler, gruplar, stil.
            if (veri.durum) veriyiSakla(pc, veri.durum);
            asama("veri");

            return jsonYaz({ tamam: true, sayi: veri.altyazilar.length, ms: new Date().getTime() - basla, comp: pc.name, asamalar: zaman, olcum: olcer.olcek ? "panel" : "ae", oran: olcer.oran });
        } catch (e) {
            return jsonYaz({ tamam: false, mesaj: e.toString() + (e.line ? " (satır " + e.line + ")" : "") });
        } finally {
            app.endUndoGroup();
        }
    };

    // İfadelerde hata var mı: kurulumdan sonra bir altyazı katmanını tarar.
    F.ifadeHatalari = function (compAdi) {
        var hatalar = [];
        function tara(p, yol) {
            for (var i = 1; i <= p.numProperties; i++) {
                var c = p.property(i);
                if (c.propertyType === PropertyType.PROPERTY) {
                    if (c.expressionEnabled && c.expressionError) hatalar.push(yol + "/" + c.name + ": " + c.expressionError);
                } else tara(c, yol + "/" + c.name);
            }
        }
        for (var j = 1; j <= app.project.numItems; j++) {
            var it = app.project.item(j);
            if (it instanceof CompItem && it.name === compAdi) {
                for (var l = 1; l <= Math.min(it.numLayers, 6); l++) tara(it.layer(l), it.layer(l).name);
            }
        }
        return jsonYaz(hatalar);
    };
})(FikrAltyazi);
