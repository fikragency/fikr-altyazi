// Manifest'in ScriptPath'i. Asıl yükleme panelden yapılır (Kopru.yukle): bu motorda
// $.fileName güvenilir değil. Burası yalnızca yol bulunabilirse erken yüklemeyi dener.
(function () {
    try {
        var kok = File($.fileName).parent;
        if (kok && new File(kok.fsName + "/kurucu.jsx").exists) {
            $.evalFile(new File(kok.fsName + "/kurucu.jsx"));
            $.evalFile(new File(kok.fsName + "/ae.jsx"));
        }
    } catch (e) { /* panel yükleyecek */ }
})();
