/*
 * Emoji — kelimeden emoji seçen yerel sözlük ve seçim kuralları.
 *
 * Resimler Microsoft Fluent Emoji 3B (MIT lisansı): panel/emoji/<kod>.png.
 * AE yazı tipiyle çizilen emoji renksiz çıkıyor (Segoe UI Emoji tek renk); bu yüzden resim.
 *
 * Her kayıt: [emoji, Fluent klasör adı, Türkçe kökler, İngilizce kelimeler, Arapça kökler].
 * Türkçe eklemeli dil: kök kelimenin başıyla eşleşir ("eğitim" → "eğitimde", "eğitimin").
 * Kısa ya da çok anlamlı kökler "=" ile başlar ve yalnızca tam eşleşir ("=ev" ≠ "evet").
 */
(function (kok, fabrika) {
    // CEP'te Node açıkken module de tanımlı; pencere varsa ona yaz, yoksa (test) Node.
    if (typeof window === "undefined" && typeof module === "object" && module.exports) module.exports = fabrika();
    else kok.Emoji = fabrika();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var SOZLUK = [
        // para, iş, satış
        ["💰", "Money bag", "para,parayı,paran,kazanç,kazandı,kazanmak,gelir,zengin,servet", "money,cash,rich,income,profit", "مال,فلوس,ربح"],
        ["💸", "Money with wings", "harca,masraf,borç,israf", "spend,expense,waste,debt", "إنفاق,مصروف"],
        ["💳", "Credit card", "kart,kredi,ödeme,taksit", "card,payment,pay", "بطاقة,دفع"],
        ["🏷️", "Label", "fiyat,etiket", "price,tag", "سعر"],
        ["🛒", "Shopping cart", "alışveriş,sepet,market,sipariş", "shopping,cart,order", "تسوق,طلب"],
        ["🛍️", "Shopping bags", "mağaza,butik,koleksiyon", "store,boutique,collection", "متجر,مجموعة"],
        ["🎁", "Wrapped gift", "hediye,sürpriz,kampanya,çekiliş", "gift,present,giveaway", "هدية,مفاجأة"],
        ["💼", "Briefcase", "işyeri,şirket,kariyer,firma,ofis", "business,company,career,office", "عمل,شركة"],
        ["🤝", "Handshake", "anlaşma,ortak,işbirliği,güven", "deal,partner,trust,agreement", "اتفاق,شراكة,ثقة"],
        ["📈", "Chart increasing", "büyü,artış,yüksel,arttı,gelişim", "growth,increase,grow,rise", "نمو,زيادة"],
        ["📉", "Chart decreasing", "düşüş,azal,kayıp,düştü", "decrease,drop,loss", "انخفاض,خسارة"],
        ["📊", "Bar chart", "istatistik,veri,rapor,analiz", "data,report,statistics", "بيانات,تقرير"],
        ["🏢", "Office building", "bina,kurum", "building,institution,headquarters", "مبنى,مؤسسة"],
        // başarı, hedef
        ["🏆", "Trophy", "başarı,şampiyon,kazan,zafer,ödül", "success,champion,win,winner,award", "نجاح,فوز,بطل"],
        ["🥇", "1st place medal", "madalya,lider", "medal,leader,first", "ميدالية"],
        ["🎯", "Bullseye", "hedef,amaç,odak", "target,goal,focus", "هدف"],
        ["🚀", "Rocket", "roket", "launch,rocket,boost,start", "انطلاق,صاروخ"],
        ["⭐", "Star", "yıldız,kalite,en iyi", "star,quality,best", "نجمة,جودة"],
        ["✨", "Sparkles", "sihir,muhteşem,harika", "magic,amazing", "جديد,مميز,رائع"],
        ["💎", "Gem stone", "değer,elmas,premium,lüks,değerli", "value,diamond,luxury,precious", "قيمة,فاخر"],
        ["👑", "Crown", "kral,kraliçe,lider", "king,queen,royal", "ملك,ملكة"],
        ["💯", "Hundred points", "tamamen,kesinlikle,mükemmel", "perfect,absolutely,totally", "تماما,مثالي"],
        ["🔥", "Fire", "ateş,yangın,çılgın,efsane", "fire,hot,lit,crazy", "نار,حار"],
        ["⚡", "High voltage", "hızlı,enerji,anında,şimşek", "fast,energy,instant,power", "سريع,طاقة"],
        ["💪", "Flexed biceps", "güç,güçlü,kuvvet,dayanıklı", "strong,power,strength", "قوة,قوي"],
        ["🧠", "Brain", "beyin,zeka,akıl,zihin", "brain,mind,smart,think", "عقل,ذكاء,تفكير"],
        ["💡", "Light bulb", "fikir,öneri,ipucu,çözüm", "idea,tip,solution", "فكرة,حل"],
        ["🔑", "Key", "anahtar,sır", "key,secret", "مفتاح,سر"],
        ["🔒", "Locked", "güvenlik,güvenli,kilit,gizli", "security,safe,lock,private", "أمان,آمن"],
        ["⚠️", "Warning", "dikkat,uyarı,tehlike,sakın", "warning,danger,careful", "تحذير,خطر,انتبه"],
        ["❌", "Cross mark", "yanlış,hata,asla,=hayır", "wrong,mistake,never", "خطأ,أبدا"],
        ["✅", "Check mark button", "onay", "correct,right,done,yes", "صحيح,تم,نعم"],
        ["❓", "Red question mark", "soru,neden,niye,nasıl", "question,why,how", "سؤال,لماذا,كيف"],
        ["❗", "Red exclamation mark", "önemli,mutlaka", "important,must", "مهم"],
        ["🛑", "Stop sign", "durdur,yasak", "stop,forbidden", "قف,ممنوع"],
        ["🆕", "New button", "=yeni,yenilik", "new", "جديد"],
        ["📍", "Round pushpin", "konum,adres,şube", "location,address,branch", "موقع,عنوان,فرع"],
        ["🗺️", "World map", "harita,rota", "map,route", "خريطة"],
        ["🌍", "Globe showing europe-africa", "dünya,küresel,uluslararası", "world,global,international", "عالم,دولي"],
        // zaman
        ["⏰", "Alarm clock", "sabah,uyan,erken", "alarm,clock,morning,early", "ساعة,صباح"],
        ["⏳", "Hourglass not done", "zaman,süre,bekle,yakında,sabır", "time,wait,soon,patience", "وقت,انتظر,قريبا"],
        ["📅", "Calendar", "tarih,takvim,randevu", "date,calendar,day,appointment", "تاريخ,موعد,يوم"],
        ["🎉", "Party popper", "kutla,tebrik,parti,açılış,yıldönümü", "celebrate,congrats,party,opening", "احتفال,مبروك,افتتاح"],
        ["🎂", "Birthday cake", "doğum günü,pasta", "birthday,cake", "عيد ميلاد"],
        // eğitim, bilgi
        ["🎓", "Graduation cap", "eğitim,mezun,üniversite,okul,öğrenci,diploma", "education,graduate,university,school,student", "تعليم,تخرج,جامعة,مدرسة,طالب"],
        ["📚", "Books", "kitap,ders,öğren", "book,learn,knowledge,read", "كتاب,تعلم,معرفة"],
        ["✏️", "Pencil", "ödev,sınav", "write,note,homework,exam", "اكتب,امتحان"],
        ["👩‍🏫", "Woman teacher", "öğretmen,hoca,eğitmen", "teacher,trainer", "معلم,مدرس"],
        ["🧩", "Puzzle piece", "bulmaca,parça", "puzzle,piece", "لغز"],
        ["🗣️", "Speaking head", "konuş", "speak,talk,speech,say", "تكلم,كلام"],
        ["👂", "Ear", "dinle,işit,duy,işitme", "listen,hear,hearing", "استمع,سمع"],
        ["👀", "Eyes", "izle,dikkatle", "look,see,watch", "انظر,شاهد"],
        // sağlık
        ["🩺", "Stethoscope", "doktor,sağlık,muayene,hastane,tedavi,klinik", "doctor,health,hospital,treatment,clinic", "طبيب,صحة,مستشفى,علاج"],
        ["💊", "Pill", "ilaç,hap,vitamin", "medicine,pill", "دواء"],
        ["🦷", "Tooth", "diş,dişçi", "tooth,dental,dentist", "سن,أسنان"],
        ["🏃", "Person running", "koş,spor,egzersiz,antrenman", "run,sport,exercise,workout", "جري,رياضة,تمرين"],
        ["🧘", "Person in lotus position", "meditasyon,rahatla,sakin,huzur", "yoga,relax,calm,peace", "استرخاء,هدوء"],
        ["😴", "Sleeping face", "uyku,uyu,yorgun", "sleep,tired", "نوم,متعب"],
        ["❤️", "Red heart", "sevgi,aşk,kalp,sevdi", "love,heart", "حب,قلب"],
        ["🥰", "Smiling face with hearts", "mutlu,bayıl", "happy,adore,cute", "سعيد,لطيف"],
        ["😂", "Face with tears of joy", "komik,gül,kahkaha", "funny,laugh,lol", "مضحك,ضحك"],
        ["😢", "Crying face", "üzgün,ağla,hüzün,maalesef", "sad,cry,unfortunately", "حزين,بكاء"],
        ["😠", "Angry face", "sinir,kızgın,öfke", "angry,mad,rage", "غاضب,غضب"],
        ["😱", "Face screaming in fear", "şok,korku,inanılmaz,şaşır", "shock,scary,unbelievable", "صدمة,خوف"],
        ["🤔", "Thinking face", "acaba,merak", "hmm,wonder,think", "أفكر,ربما"],
        ["😎", "Smiling face with sunglasses", "havalı,tarz,rahat", "cool,style", "أنيق"],
        ["🙏", "Folded hands", "teşekkür,lütfen,dua,sağol,rica", "thanks,please,pray", "شكرا,من فضلك,دعاء"],
        ["👏", "Clapping hands", "alkış,tebrikler", "bravo,applause,bravo,well done", "تصفيق,أحسنت"],
        ["👋", "Waving hand", "merhaba,selam,hoşgeldin,hoş geldiniz", "hello,hi,welcome", "مرحبا,أهلا,السلام"],
        ["👉", "Backhand index pointing right", "tıkla", "click", "اضغط,الآن"],
        ["👍", "Thumbs up", "beğen,süper", "good,like,nice,great", "جيد,رائع"],
        // insanlar, aile
        ["👶", "Baby", "bebek,yenidoğan", "baby,newborn", "طفل رضيع,رضيع"],
        ["🧒", "Child", "çocuk,çocuklar,çocuğ,minik,öğrenci", "child,kid,kids,children", "طفل,أطفال"],
        ["🫂", "People hugging", "aile,anne,baba,ebeveyn,veli", "family,mother,father,parent", "عائلة,أم,أب"],
        ["👥", "Busts in silhouette", "ekip,takım,kadro,insanlar,topluluk,birlikte", "team,staff,people,community,together", "فريق,مجتمع,معا"],
        ["🧑‍⚕️", "Health worker", "terapist,uzman,hemşire,fizyoterap", "therapist,specialist,nurse", "أخصائي,معالج"],
        // yer, ev, ulaşım
        ["🏠", "House", "=ev,evde,evin,evim,yuva,konut", "home,house", "بيت,منزل"],
        ["🏫", "School", "okul,kurs,anaokulu,kreş", "school,kindergarten,course", "مدرسة,روضة"],
        ["🏥", "Hospital", "hastane", "hospital", "مستشفى"],
        ["🏟️", "Stadium", "stadyum", "stadium", "ملعب"],
        ["🚐", "Minibus", "servis,minibüs,ulaşım", "shuttle,transport", "حافلة,نقل"],
        ["🚗", "Automobile", "araba,araç,otomobil,sürüş", "car,drive,vehicle", "سيارة"],
        ["✈️", "Airplane", "uçak,seyahat,tatil,yurtdışı", "travel,flight,trip,vacation", "سفر,طائرة,رحلة"],
        ["🏖️", "Beach with umbrella", "plaj,deniz", "beach,sea,summer", "شاطئ,بحر,صيف"],
        ["🌳", "Deciduous tree", "doğa,ağaç,park,bahçe,yeşil", "nature,tree,garden,green", "طبيعة,شجرة,حديقة"],
        ["☀️", "Sun", "güneş,güneşli,sıcak hava", "sun,sunny", "شمس"],
        ["🌧️", "Cloud with rain", "yağmur,yağış", "rain,rainy", "مطر"],
        ["❄️", "Snowflake", "kış,soğuk", "snow,winter,cold", "ثلج,شتاء,برد"],
        // yeme içme
        ["☕", "Hot beverage", "kahve,çay,sıcak içecek", "coffee,tea", "قهوة,شاي"],
        ["🍽️", "Fork and knife with plate", "yemek,restoran,menü,lezzet", "food,meal,restaurant,dinner", "طعام,مطعم"],
        ["🍕", "Pizza", "", "pizza", "بيتزا"],
        ["🍰", "Shortcake", "pasta", "dessert,cake", "حلوى"],
        ["💧", "Droplet", "su,sıvı,nem", "water,drop", "ماء"],
        // teknoloji, iletişim
        ["📱", "Mobile phone", "telefon,uygulama,mobil,instagram,sosyal medya", "phone,app,mobile", "هاتف,تطبيق"],
        ["💻", "Laptop", "bilgisayar,internet,web,online,çevrimiçi,yazılım", "computer,laptop,software", "كمبيوتر,إنترنت"],
        ["🤖", "Robot", "yapay zeka,yapay zekâ,otomasyon", "robot,ai,automation", "ذكاء اصطناعي,روبوت"],
        ["📸", "Camera with flash", "fotoğraf,kamera,çekim", "photo,camera,shoot", "صورة,كاميرا"],
        ["🎬", "Clapper board", "film,sahne,çekim", "video,movie,scene", "فيديو,فيلم"],
        ["🎵", "Musical note", "müzik,şarkı", "music,song,sound", "موسيقى,أغنية"],
        ["📢", "Loudspeaker", "duyuru,haber,ilan,açıklama", "announce,news,announcement", "إعلان,خبر"],
        ["🔔", "Bell", "bildirim,abone,hatırlat", "notification,subscribe,reminder", "إشعار,اشترك"],
        ["💬", "Speech balloon", "yorum,mesaj,sohbet,iletişim", "comment,message,chat,contact", "تعليق,رسالة,تواصل"],
        ["📞", "Telephone receiver", "arayın,telefon et,randevu al", "call", "تواصل,اتصل"],
        ["📩", "Envelope with arrow", "mail,e-posta,posta", "email", "بريد"],
        // spor, eğlence
        ["⚽", "Soccer ball", "futbol,maç,gol", "football,soccer,match,goal", "كرة القدم,مباراة,هدف"],
        ["🏀", "Basketball", "basketbol", "basketball", "كرة السلة"],
        ["🏊", "Person swimming", "yüz,havuz,yüzme", "swim,pool", "سباحة,مسبح"],
        ["🎮", "Video game", "oyna", "game,play,gaming", "لعبة,لعب"],
        ["🎨", "Artist palette", "sanat,resim,boya,tasarım", "art,paint,design", "فن,رسم,تصميم"],
        // moda, güzellik
        ["👗", "Dress", "elbise,kıyafet,giyim,moda", "dress,fashion,clothes,outfit", "فستان,أزياء,ملابس"],
        ["👠", "High-heeled shoe", "ayakkabı,topuklu", "shoe,heels", "حذاء"],
        ["💄", "Lipstick", "makyaj,güzellik,ruj,bakım", "makeup,beauty,lipstick", "مكياج,جمال"],
        ["💅", "Nail polish", "tırnak,manikür", "nails,manicure", "أظافر"],
        ["🧵", "Thread", "dikiş,terzi,kumaş,iplik", "sewing,tailor,fabric", "خياطة,قماش"],
        ["🌸", "Cherry blossom", "çiçek,bahar,zarif", "flower,spring,elegant", "زهرة,ربيع"],
        // hayvanlar
        ["🐶", "Dog face", "köpek", "dog,puppy", "كلب"],
        ["🐱", "Cat face", "kedi", "cat,kitten", "قطة"],
        // sayı ve sıralama
        ["1️⃣", "Keycap 1", "", "one,first", "واحد"],
        ["2️⃣", "Keycap 2", "", "two,second", "اثنان"],
        ["3️⃣", "Keycap 3", "", "three,third", "ثلاثة"],
        ["🔟", "Keycap 10", "", "ten", "عشرة"]
    ];

    function kucuk(s) { return s.toLocaleLowerCase("tr-TR").replace(/[.,;:!?…"'“”()«»’]/g, ""); }

    // Dile göre kök listeleri. Türkçe ve Arapça kök başı eşleşir (ekler: "eğitimde", "والتعليم"
    // değil ama "التعليمية" evet); İngilizce yalnızca tam kelime ya da -s/-es/-ed/-ing ekiyle.
    // Diller karışmaz: Türkçe metinde İngilizce "art" "artırarak"ı yakalamasın.
    var KOKLER = { tr: [], en: [], ar: [] };
    SOZLUK.forEach(function (k, i) {
        [["tr", 2], ["en", 3], ["ar", 4]].forEach(function (d) {
            k[d[1]].split(",").forEach(function (kok) {
                kok = kok.trim();
                if (!kok) return;
                var tam = kok.charAt(0) === "=";
                if (tam) kok = kok.slice(1);
                KOKLER[d[0]].push({ kok: kucuk(kok), tam: tam || d[0] === "en", sira: i });
            });
        });
    });
    Object.keys(KOKLER).forEach(function (d) {
        // Uzun kök önce: "doğum günü" "doğ"dan önce denensin.
        KOKLER[d].sort(function (a, b) { return b.kok.length - a.kok.length; });
    });

    function kodu(emoji) {
        // Dosya adı kod noktalarından: "1f525.png". Değişken seçici (fe0f) atılır.
        var parca = [];
        for (var i = 0; i < emoji.length; i++) {
            var c = emoji.codePointAt(i);
            if (c > 0xffff) i++;
            if (c !== 0xfe0f) parca.push(c.toString(16));
        }
        return parca.join("-");
    }

    function eslesir(g, hedef, dil) {
        if (dil === "en") return new RegExp("^" + g.kok + "(s|es|ed|ing|d)?$").test(hedef);
        if (g.tam) return hedef === g.kok;
        // Arapça'da kelimenin başına bağlaç/edat/harf-i tarif yapışır (و، ف، ب، ل، ال...).
        // Bunları soyup kökü kelime başında ara; içinde aramak "حل"yi "المحلي"de buluyordu.
        if (dil === "ar") {
            var govde = hedef.replace(/^(و|ف)?(بال|كال|فال|لل|ال|ب|ك|ل)?/, "");
            // İki harfli kökler ("أم" anne, "سن" diş) yalnız tam eşleşir: "أملا", "السنة" değil.
            if (g.tam || g.kok.length <= 2) return govde === g.kok || hedef === g.kok;
            return govde.indexOf(g.kok) === 0 || hedef.indexOf(g.kok) === 0;
        }
        return g.kok.length >= 3 && hedef.indexOf(g.kok) === 0;
    }

    // Tek kelime (ya da iki kelimelik öbek) için emoji; yoksa null.
    function bul(kelime, sonraki, dil) {
        var liste = KOKLER[dil] || KOKLER.tr;
        var k = kucuk(kelime);
        if (k.length < 2) return null;
        var ikili = sonraki ? k + " " + kucuk(sonraki) : null;
        for (var i = 0; i < liste.length; i++) {
            var g = liste[i];
            var hedef = g.kok.indexOf(" ") > 0 ? ikili : k;
            if (hedef && eslesir(g, hedef, dil)) return SOZLUK[g.sira][0];
        }
        return null;
    }

    /*
     * Gruplar için emoji önerir. kelimeler: [{m,...}], gruplar: [[ilk, son], ...]
     * siklik: "az" | "orta" | "cok". Dönüş: {kelimeSirasi: emoji}
     * Son üç emojiden biri tekrarlanmaz; "az"da en fazla her dördüncü, "orta"da her ikinci altyazı.
     */
    function oner(kelimeler, gruplar, siklik, dil) {
        var aralik = { az: 4, orta: 2, cok: 1 }[siklik || "orta"];
        var sonuc = {}, sonlar = [], sonGrup = -99;
        gruplar.forEach(function (g, gi) {
            if (gi - sonGrup < aralik) return;
            for (var i = g[0]; i <= g[1]; i++) {
                var e = bul(kelimeler[i].m, i < g[1] ? kelimeler[i + 1].m : null, dil);
                // Son üç emojiden biri tekrar gelmesin: aynı şapka dört kez çıkınca etkisi kalmıyor.
                if (e && sonlar.indexOf(e) < 0) {
                    sonuc[i] = e;
                    sonlar = [e].concat(sonlar).slice(0, 3);
                    sonGrup = gi;
                    return;
                }
            }
        });
        return sonuc;
    }

    function liste() {
        return SOZLUK.map(function (k) { return { e: k[0], ad: k[1].toLowerCase(), kod: kodu(k[0]) }; });
    }

    return { SOZLUK: SOZLUK, bul: bul, oner: oner, kodu: kodu, liste: liste };
});
