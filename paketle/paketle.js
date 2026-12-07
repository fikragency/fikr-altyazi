/*
 * Paketle — Windows kurulum dosyasını üretir: dist/FikrAltyazi-Kurulum-<sürüm>.exe
 *
 *   node paketle/paketle.js            (altyazi/ klasöründen)
 *
 * Adımlar:
 *   1. Motor: .py dosyaları + gömülü Python 3.12 + paketler (site-packages).
 *      Modeller ve NVIDIA kütüphaneleri pakete girmez; ilk açılışta iner (motor/kur.py).
 *   2. Panel: .debug gibi geliştirme dosyaları çıkarılır, ZXPSignCmd ile imzalanır.
 *      İmzalı paket açılıp kuruluma konur; imza dosya kümesine bağlı olduğundan kurulum
 *      eski sürümün klasörünü önce tamamen siler.
 *   3. Inno Setup ile tek .exe.
 *   4. Duman testi: gömülü Python'la motor gerçekten çalışıyor mu?
 *
 * Gereken araçlar paketle/araclar/ altında (ZXPSignCmd.exe, inno/ISCC.exe,
 * python-3.12.10-embed-amd64.zip); imza sertifikası paketle/imza/ (bu bilgisayarda kalır).
 */
"use strict";

const fs = require("fs");
const path = require("path");
const cp = require("child_process");

const KOK = path.resolve(__dirname, "..");
const P = (...a) => path.join(KOK, ...a);
const ARAC = P("paketle", "araclar");
const DIST = P("dist");
const HAZIRLIK = path.join(DIST, "hazirlik");

const surum = /ExtensionBundleVersion="([^"]+)"/.exec(fs.readFileSync(P("panel", "CSXS", "manifest.xml"), "utf8"))[1];
const PYTHON_SURUM = "3.12.10";
const PAKETLER = ["faster-whisper", "sentencepiece", "anthropic"];
const MOTOR_DOSYALARI = ["ortak.py", "cozumle.py", "cevir.py", "claude_is.py", "kur.py", "eleven.py"];
// Panelden kuruluma girmeyecekler: geliştirici hata ayıklama portu vb.
const PANEL_DISI = new Set([".debug"]);

function adim(yazi) { console.log("\n== " + yazi); }

function calistir(komut, arg, secenek) {
    const r = cp.spawnSync(komut, arg, Object.assign({ stdio: "inherit", windowsHide: true }, secenek));
    if (r.status !== 0) throw new Error(`${path.basename(komut)} ${r.status} koduyla bitti`);
}

function kopyala(kaynak, hedef, disla) {
    fs.mkdirSync(hedef, { recursive: true });
    for (const ad of fs.readdirSync(kaynak)) {
        if (disla && disla.has(ad)) continue;
        const k = path.join(kaynak, ad), h = path.join(hedef, ad);
        const bilgi = fs.lstatSync(k);
        // Paket içinde sembolik bağlantı olmamalı (Adobe imza doğrulaması bozuluyor).
        if (bilgi.isSymbolicLink()) throw new Error("Panelde sembolik bağlantı var: " + k);
        if (bilgi.isDirectory()) kopyala(k, h, disla);
        else fs.copyFileSync(k, h);
    }
}

function boyut(yol) {
    let t = 0;
    for (const ad of fs.readdirSync(yol)) {
        const k = path.join(yol, ad), b = fs.statSync(k);
        t += b.isDirectory() ? boyut(k) : b.size;
    }
    return t;
}

// ---------------------------------------------------------------- 1. motor

adim(`Fikr Altyazı ${surum} paketleniyor`);
fs.rmSync(HAZIRLIK, { recursive: true, force: true });
fs.mkdirSync(HAZIRLIK, { recursive: true });

adim("Motor ve gömülü Python");
const motor = path.join(HAZIRLIK, "motor");
const python = path.join(motor, "python");
fs.mkdirSync(python, { recursive: true });
for (const d of MOTOR_DOSYALARI) fs.copyFileSync(P("motor", d), path.join(motor, d));
calistir("powershell", ["-NoProfile", "-Command",
    `Expand-Archive -LiteralPath '${path.join(ARAC, `python-${PYTHON_SURUM}-embed-amd64.zip`)}' -DestinationPath '${python}' -Force`]);

// Gömülü Python sys.path'i yalnız ._pth dosyasından kurar: site-packages'ı ve motor
// klasörünü (betikler "from ortak import" diyor) buraya yazmak gerekiyor.
const pth = fs.readdirSync(python).find((d) => d.endsWith("._pth"));
const zipAdi = fs.readdirSync(python).find((d) => /^python\d+\.zip$/.test(d));
fs.writeFileSync(path.join(python, pth), [zipAdi, ".", "Lib\\site-packages", "..", "import site", ""].join("\r\n"));

adim("Paketler (" + PAKETLER.join(", ") + ")");
const siteP = path.join(python, "Lib", "site-packages");
calistir(P("motor", ".venv", "Scripts", "python.exe"), ["-m", "pip", "install", "--quiet", "--disable-pip-version-check",
    "--target", siteP, "--platform", "win_amd64", "--python-version", PYTHON_SURUM.split(".").slice(0, 2).join("."),
    "--implementation", "cp", "--only-binary=:all:", "--no-compile",
    // Sürüm kilidi: denenmiş sürümler (kilitsiz paketleme av 19'u getirdi, ses okuma bozuldu).
    "-c", P("paketle", "kilit.txt")].concat(PAKETLER));
for (const ad of fs.readdirSync(siteP)) {
    // NVIDIA kütüphaneleri pakete girmez (1,4 GB); ilk açılışta gpu/ klasörüne iner.
    if (/^nvidia/.test(ad)) fs.rmSync(path.join(siteP, ad), { recursive: true, force: true });
}
console.log("motor: " + (boyut(motor) / 1e6).toFixed(0) + " MB");

// ---------------------------------------------------------------- 2. panel

adim("Panel imzalanıyor");
const panelHam = path.join(DIST, "panel-imzasiz");
fs.rmSync(panelHam, { recursive: true, force: true });
kopyala(P("panel"), panelHam, PANEL_DISI);
const zxp = path.join(DIST, `FikrAltyazi-${surum}.zxp`);
fs.rmSync(zxp, { force: true });
const sifre = fs.readFileSync(P("paketle", "imza", "sifre.txt"), "utf8").trim();
const zxpArac = path.join(ARAC, "ZXPSignCmd.exe");
// Zaman damgası: sertifika süresi dolsa bile imza geçerli kalsın. Sunucuya erişilemezse damgasız.
try {
    calistir(zxpArac, ["-sign", panelHam, zxp, P("paketle", "imza", "fikr-altyazi.p12"), sifre, "-tsa", "http://timestamp.digicert.com"]);
} catch (e) {
    console.log("zaman damgası alınamadı, damgasız imzalanıyor");
    calistir(zxpArac, ["-sign", panelHam, zxp, P("paketle", "imza", "fikr-altyazi.p12"), sifre]);
}
calistir(zxpArac, ["-verify", zxp]);
const uzanti = path.join(HAZIRLIK, "uzanti");
calistir("powershell", ["-NoProfile", "-Command",
    `Copy-Item -LiteralPath '${zxp}' -Destination '${zxp}.zip' -Force; Expand-Archive -LiteralPath '${zxp}.zip' -DestinationPath '${uzanti}' -Force; Remove-Item -LiteralPath '${zxp}.zip'`]);
fs.rmSync(panelHam, { recursive: true, force: true });

// ---------------------------------------------------------------- 3. kurulum dosyası

adim("Kurulum dosyası (Inno Setup)");
calistir(path.join(ARAC, "inno", "ISCC.exe"), ["/Q", `/DSurum=${surum}`, P("paketle", "kurulum.iss")]);
const exe = path.join(DIST, `FikrAltyazi-Kurulum-${surum}.exe`);
console.log(`hazır: ${exe} (${(fs.statSync(exe).size / 1e6).toFixed(0)} MB)`);

// ---------------------------------------------------------------- 4. duman testi

adim("Duman testi: gömülü Python");
const test = cp.spawnSync(path.join(python, "python.exe"), [path.join(motor, "kur.py"), "durum"],
    { encoding: "utf8", env: Object.assign({}, process.env, { PYTHONIOENCODING: "utf-8" }) });
console.log((test.stdout || "").trim() || test.stderr);
if (test.status !== 0) throw new Error("gömülü Python'la motor çalışmadı");
