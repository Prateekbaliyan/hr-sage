"""OCR engine wrapper with Tesseract default and lazy RapidOCR fallback (Section 7.1)."""

from dataclasses import dataclass
import logging
import shutil
import threading
from typing import TYPE_CHECKING

from app.memory import record_memory_stage

if TYPE_CHECKING:
    from PIL import Image

logger = logging.getLogger(__name__)

_rapidocr_instance = None
_rapidocr_lock = threading.Lock()
_tesseract_invoked = False


def is_ocr_engine_loaded() -> bool:
    """Return True only after an OCR engine has been loaded or invoked at runtime."""
    return _rapidocr_instance is not None or _tesseract_invoked


@dataclass
class OcrResult:
    """Extracted text, 0-100 confidence score, and engine identifier."""

    text: str
    confidence: float
    engine: str


def preprocess_for_ocr(image: "Image.Image") -> "Image.Image":
    """Apply lightweight grayscale, autocontrast, and contrast boost before OCR."""
    from PIL import ImageEnhance, ImageOps

    gray = image.convert("L")
    normalized = ImageOps.autocontrast(gray, cutoff=1)
    boosted = ImageEnhance.Contrast(normalized).enhance(1.35)
    gray.close()
    normalized.close()
    return boosted


def is_tesseract_available() -> bool:
    """Check whether the Tesseract OCR binary is installed on the host."""
    return shutil.which("tesseract") is not None


def _run_tesseract(image: "Image.Image", language: str) -> OcrResult:
    global _tesseract_invoked
    import pytesseract

    if not _tesseract_invoked:
        _tesseract_invoked = True
        record_memory_stage("ocr_engine_load", "tesseract")

    data = pytesseract.image_to_data(
        image,
        lang=language,
        output_type=pytesseract.Output.DICT,
    )
    words: list[str] = []
    confs: list[float] = []
    n = len(data.get("text", []))
    for i in range(n):
        word = (data["text"][i] or "").strip()
        try:
            conf = float(data["conf"][i])
        except (TypeError, ValueError):
            conf = -1.0
        if word:
            words.append(word)
            if conf >= 0:
                confs.append(conf)

    # Use image_to_string for clean line structure, fallback to joined words
    text = pytesseract.image_to_string(image, lang=language).strip()
    if not text:
        text = " ".join(words).strip()
    avg_conf = round(sum(confs) / len(confs), 1) if confs else (50.0 if text else 0.0)
    return OcrResult(text=text, confidence=avg_conf, engine="tesseract")


def _get_rapidocr():
    global _rapidocr_instance
    if _rapidocr_instance is None:
        with _rapidocr_lock:
            if _rapidocr_instance is None:
                from rapidocr import RapidOCR

                _rapidocr_instance = RapidOCR()
                record_memory_stage("ocr_engine_load", "rapidocr")
    return _rapidocr_instance


def _run_rapidocr(image: "Image.Image") -> OcrResult:
    import numpy as np

    engine = _get_rapidocr()
    rgb_img = image.convert("RGB")
    try:
        rgb_array = np.array(rgb_img)
    finally:
        rgb_img.close()
    output = engine(rgb_array)
    del rgb_array

    texts: list[str] = []
    scores: list[float] = []

    # Support RapidOCR v2/v3 object output (.txts / .scores) and legacy list output
    if hasattr(output, "txts") and output.txts is not None:
        texts = [str(t).strip() for t in output.txts if str(t).strip()]
        raw_scores = getattr(output, "scores", None) or []
        scores = [float(s) for s in raw_scores]
    else:
        items = output[0] if isinstance(output, tuple) else output
        if items:
            for item in items:
                if len(item) >= 3:
                    txt = str(item[1]).strip()
                    sc = float(item[2])
                    if txt:
                        texts.append(txt)
                        scores.append(sc)

    joined = "\n".join(texts).strip()
    avg_conf = round((sum(scores) / len(scores)) * 100.0, 1) if scores else 0.0
    return OcrResult(text=joined, confidence=avg_conf, engine="rapidocr")


def run_ocr_on_image(
    image: "Image.Image",
    language: str = "eng",
    force_fallback: bool = False,
) -> OcrResult:
    """Run OCR on a PIL image using Tesseract by default, falling back to RapidOCR."""
    prepared = preprocess_for_ocr(image)
    try:
        if not force_fallback and is_tesseract_available():
            try:
                return _run_tesseract(prepared, language=language)
            except Exception as exc:  # noqa: BLE001 — fall back if Tesseract fails at runtime
                logger.warning("Tesseract failed (%s); falling back to RapidOCR.", exc)

        return _run_rapidocr(prepared)
    finally:
        prepared.close()
