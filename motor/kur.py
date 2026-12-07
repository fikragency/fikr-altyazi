"""
İlk kurulum — modelleri ve NVIDIA hızlandırmasını indirir, durumu bildirir.

Kurulum dosyası küçük kalsın diye büyük parçalar pakette değil, ilk kullanımda iner:
  - konuşma modelleri (Whisper large-v3 3,1 GB; turbo 1,6 GB)   → modeller/
  - çeviri modeli (MADLAD-400 3B, 3 GB)                          → modeller/madlad400-3b
  - NVIDIA kütüphaneleri (cuBLAS, cuDNN, NVRTC; ~1,2 GB)         → gpu/  (yalnız DLL'ler)
gpu/ ve modeller/ motor klasöründe ama Python'un dışında: güncelleme Python'u silip yeniden
kurar, indirilenlere dokunmaz.

Kullanım:
    python kur.py durum
    python kur.py gpu
    python kur.py model --ad large-v3 | large-v3-turbo | madlad400-3b
"""

import argparse
import fnmatch
import json
import os
import platform
import shutil
import threading
import urllib.request
import zipfile
from pathlib import Path

from ortak import GPU_KLASORU, MODEL_KLASORU, _cuda_klasorleri, bildir, calistir

MODELLER = {
    "large-v3": {"depo": "Systran/faster-whisper-large-v3", "tur": "whisper"},
    "large-v3-turbo": {"depo": "mobiuslabsgmbh/faster-whisper-large-v3-turbo", "tur": "whisper"},
    "madlad400-3b": {"depo": "Nextcloud-AI/madlad400-3b-mt-ct2-int8", "tur": "yerel",
                     "klasor": "madlad400-3b", "desen": ["*.json", "*.bin", "*.model"]},
}
# faster-whisper'ın kendi indirmesiyle aynı dosyalar (utils.download_model).
WHISPER_DESEN = ["config.json", "preprocessor_config.json", "model.bin", "tokenizer.json", "vocabulary.*"]

# Bu sürümlerle ctranslate2 4.8 doğrulandı (CUDA 12, cuDNN 9).
GPU_PAKETLERI = [
    ("nvidia-cublas-cu12", "12.9.2.10"),
    ("nvidia-cudnn-cu12", "9.26.0.51"),
    ("nvidia-cuda-nvrtc-cu12", "12.9.86"),
]


def nvidia_var():
    """NVIDIA ekran kartı ve sürücüsü: sürücünün kurduğu nvcuda.dll yeterli işaret."""
    if platform.system() != "Windows":
        return False
    return (Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "nvcuda.dll").is_file()


def gpu_kurulu():
    return (GPU_KLASORU / "cublas" / "bin" / "cublas64_12.dll").is_file() and \
           (GPU_KLASORU / "cudnn" / "bin" / "cudnn64_9.dll").is_file()


def whisper_klasoru(depo):
    return MODEL_KLASORU / ("models--" + depo.replace("/", "--"))


def model_kurulu(ad):
    m = MODELLER[ad]
    if m["tur"] == "yerel":
        return (MODEL_KLASORU / m["klasor"] / "model.bin").is_file()
    return any(whisper_klasoru(m["depo"]).glob("snapshots/*/model.bin"))


def durum():
    bos = shutil.disk_usage(MODEL_KLASORU.parent).free
    bildir("sonuc", dosya="", durum={
        "platform": platform.system(),
        "nvidia": nvidia_var(),
        "gpu": gpu_kurulu(),
        "modeller": {ad: model_kurulu(ad) for ad in MODELLER},
        "bosAlanGB": round(bos / 1e9, 1),
    })


def klasor_boyutu(yol):
    toplam = 0
    for kok, _, dosyalar in os.walk(yol):
        for d in dosyalar:
            try:
                toplam += os.path.getsize(os.path.join(kok, d))
            except OSError:
                pass
    return toplam


def alan_kontrol(gereken):
    bos = shutil.disk_usage(MODEL_KLASORU.parent).free
    if bos < gereken * 1.1 + 500e6:
        raise RuntimeError(f"Diskte yer yok: {gereken / 1e9:.1f} GB gerekiyor, {bos / 1e9:.1f} GB boş.")


def model_indir(ad):
    from huggingface_hub import HfApi, snapshot_download

    m = MODELLER[ad]
    desen = m.get("desen", WHISPER_DESEN)
    bilgi = HfApi().model_info(m["depo"], files_metadata=True)
    toplam = sum((s.size or 0) for s in bilgi.siblings
                 if any(fnmatch.fnmatch(s.rfilename, d) for d in desen))
    alan_kontrol(toplam)
    MODEL_KLASORU.mkdir(parents=True, exist_ok=True)
    hedef = MODEL_KLASORU / m["klasor"] if m["tur"] == "yerel" else whisper_klasoru(m["depo"])
    once = klasor_boyutu(hedef) if hedef.exists() else 0

    # İlerleme: indirme ayrı iş parçacığında, klasörün büyümesi ölçülür. huggingface_hub'ın
    # kendi ilerleme çubuğu hızlı indirme yolunda (xet) bayt bazında güvenilir değil.
    hata = []

    def is_():
        try:
            if m["tur"] == "yerel":
                snapshot_download(m["depo"], local_dir=str(hedef), allow_patterns=desen)
            else:
                snapshot_download(m["depo"], cache_dir=str(MODEL_KLASORU), allow_patterns=desen)
        except Exception as e:  # iş parçacığı dışına taşı
            hata.append(e)

    t = threading.Thread(target=is_, daemon=True)
    t.start()
    bildir("durum", mesaj=f"{ad} indiriliyor ({toplam / 1e9:.1f} GB)")
    while t.is_alive():
        t.join(0.7)
        simdi = klasor_boyutu(hedef) - once if hedef.exists() else 0
        bildir("ilerleme", yuzde=round(min(simdi / max(toplam, 1), 0.99) * 100, 1),
               inen=round(simdi / 1e9, 2), toplam=round(toplam / 1e9, 2))
    if hata:
        raise RuntimeError(f"İndirme yarıda kaldı: {hata[0]}")
    if not model_kurulu(ad):
        raise RuntimeError("Model indi ama dosyaları eksik görünüyor.")
    bildir("ilerleme", yuzde=100)
    bildir("sonuc", dosya="", model=ad)


def pypi_teker(paket, surum):
    with urllib.request.urlopen(f"https://pypi.org/pypi/{paket}/{surum}/json", timeout=30) as r:
        veri = json.load(r)
    for d in veri["urls"]:
        if d["filename"].endswith("win_amd64.whl"):
            return d["url"], d["size"]
    raise RuntimeError(f"{paket} için Windows paketi bulunamadı.")


def gpu_indir():
    if not nvidia_var():
        raise RuntimeError("Bu bilgisayarda NVIDIA ekran kartı bulunamadı; işlemci kullanılacak.")
    tekerler = [pypi_teker(p, s) for p, s in GPU_PAKETLERI]
    toplam = sum(b for _, b in tekerler)
    alan_kontrol(toplam * 2.2)  # teker + açılmış DLL'ler
    gecici = GPU_KLASORU.parent / "gpu-indirme"
    gecici.mkdir(parents=True, exist_ok=True)
    inen = 0
    for url, boyut in tekerler:
        dosya = gecici / url.rsplit("/", 1)[1]
        if not (dosya.exists() and dosya.stat().st_size == boyut):
            with urllib.request.urlopen(url, timeout=60) as r, open(dosya, "wb") as f:
                while True:
                    parca = r.read(1 << 20)
                    if not parca:
                        break
                    f.write(parca)
                    inen += len(parca)
                    bildir("ilerleme", yuzde=round(inen / toplam * 95, 1),
                           inen=round(inen / 1e9, 2), toplam=round(toplam / 1e9, 2))
        else:
            inen += boyut
        # Yalnız DLL'ler: nvidia/<kütüphane>/bin/*.dll → gpu/<kütüphane>/bin/
        with zipfile.ZipFile(dosya) as z:
            for ad in z.namelist():
                if ad.startswith("nvidia/") and "/bin/" in ad and ad.endswith(".dll"):
                    hedef = GPU_KLASORU / ad[len("nvidia/"):]
                    hedef.parent.mkdir(parents=True, exist_ok=True)
                    with z.open(ad) as kaynak, open(hedef, "wb") as yaz:
                        shutil.copyfileobj(kaynak, yaz)
        dosya.unlink()
    shutil.rmtree(gecici, ignore_errors=True)
    if not gpu_kurulu():
        raise RuntimeError("NVIDIA kütüphaneleri açıldı ama beklenen dosyalar yok.")
    bildir("ilerleme", yuzde=100)
    bildir("sonuc", dosya="", gpu=True)


def main():
    p = argparse.ArgumentParser(description="Fikr Altyazı ilk kurulum.")
    p.add_argument("is_", choices=["durum", "gpu", "model"])
    p.add_argument("--ad", choices=list(MODELLER))
    a = p.parse_args()
    if a.is_ == "durum":
        calistir(durum)
    elif a.is_ == "gpu":
        calistir(gpu_indir)
    else:
        if not a.ad:
            p.error("--ad gerekli")
        calistir(lambda: model_indir(a.ad))


if __name__ == "__main__":
    main()
