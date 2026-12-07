"""
Motor betiklerinin ortak parçaları: panelle konuşma biçimi, model klasörü, CUDA kütüphaneleri.

Panel her betiği alt süreç olarak çalıştırır ve stdout'u satır satır okur; her satır
tek bir JSON nesnesidir: {"tur": "durum" | "ilerleme" | "sonuc" | "hata", ...}
"""

import json
import os
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
sys.stderr.reconfigure(encoding="utf-8")

# Modeller motorun yanında durur. AppData kullanılmıyor: Windows paketli uygulamalar için
# AppData'yı sanallaştırıyor ve farklı süreçler (AE, kurulum aracı) farklı klasör görüyor.
MOTOR = Path(__file__).resolve().parent


def _kullanici_klasoru():
    """Motor klasörüne yazılamıyorsa (Mac'te sisteme kurulu) indirilenler kullanıcının klasörüne."""
    if sys.platform == "win32":
        return Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "FikrAltyazi"
    return Path.home() / "Library" / "Application Support" / "FikrAltyazi"


_YAZILABILIR = os.access(MOTOR, os.W_OK)
MODEL_KLASORU = Path(os.environ.get("FIKR_ALTYAZI_MODELLER")
                     or (MOTOR / "modeller" if _YAZILABILIR else _kullanici_klasoru() / "modeller"))
# İlk açılışta inen NVIDIA DLL'leri (kur.py gpu). Python klasörünün dışında: güncelleme silmesin.
GPU_KLASORU = Path(os.environ.get("FIKR_ALTYAZI_GPU")
                   or (MOTOR / "gpu" if _YAZILABILIR else _kullanici_klasoru() / "gpu"))


def bildir(tur, **alanlar):
    print(json.dumps({"tur": tur, **alanlar}, ensure_ascii=False), flush=True)


def _cuda_klasorleri():
    """cuBLAS/cuDNN DLL'lerinin olabileceği yerler: geliştirme ortamında pip'in nvidia/ klasörü,
    kurulu sürümde ilk açılışta inen gpu/ klasörü."""
    import site

    kokler = [GPU_KLASORU] + [Path(k) / "nvidia" for k in site.getsitepackages()]
    return [b for k in kokler if k.is_dir() for b in k.glob("*/bin")]


def cuda_kutuphanelerini_tanit():
    """DLL'ler PATH'te değil; ctranslate2 bulsun diye ekliyoruz (yalnız Windows)."""
    if not hasattr(os, "add_dll_directory"):
        return
    for bin_klasoru in _cuda_klasorleri():
        os.add_dll_directory(str(bin_klasoru))
        os.environ["PATH"] = str(bin_klasoru) + os.pathsep + os.environ["PATH"]


def cihaz_sec(istenen="otomatik"):
    if istenen != "otomatik":
        return istenen
    try:
        import ctranslate2

        if ctranslate2.get_cuda_device_count() == 0:
            return "cpu"
    except Exception:
        return "cpu"
    # Ekran kartı var ama NVIDIA kütüphaneleri henüz inmemişse çökme, işlemciye geç.
    if not any((b / "cublas64_12.dll").is_file() for b in _cuda_klasorleri()):
        return "cpu"
    return "cuda"


def calistir(is_fonksiyonu):
    """Betiğin ana gövdesini sarar: her hata panele okunur bir satır olarak gider."""
    try:
        is_fonksiyonu()
    except RuntimeError as hata:
        # Bizim yazdığımız, kullanıcıya dönük mesajlar: ön eksiz.
        bildir("hata", mesaj=str(hata))
        sys.exit(1)
    except Exception as hata:
        bildir("hata", mesaj=f"{type(hata).__name__}: {hata}")
        sys.exit(1)
