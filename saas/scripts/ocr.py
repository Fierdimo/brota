#!/usr/bin/env python3
import argparse
import json
import sys
from pathlib import Path

SUPPORTED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".tiff", ".tif", ".bmp"}
HAS_PDF = False
HAS_OCR = False

try:
    from pypdf import PdfReader
    HAS_PDF = True
except ImportError:
    pass

try:
    import pytesseract
    from PIL import Image
    HAS_OCR = True
except ImportError:
    pass


def ocr_file(file_path: str) -> dict:
    path = Path(file_path)
    if not path.exists():
        return {"ok": False, "error": f"Archivo no encontrado: {file_path}"}

    ext = path.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        return {"ok": False, "error": f"Formato no soportado: {ext}"}

    try:
        if ext == ".pdf":
            if not HAS_PDF:
                return {"ok": False, "error": "pypdf no instalado. Corre: pip install pypdf"}
            reader = PdfReader(str(path))
            pages = len(reader.pages)
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
            text = text.strip()
            if not text and HAS_OCR:
                return {"ok": True, "text": "(imagen escaneada)", "pages": pages, "scanned": True, "source": file_path}
            return {"ok": True, "text": text or "(sin texto)", "pages": pages, "source": file_path}
        else:
            if not HAS_OCR:
                return {"ok": False, "error": "pytesseract no instalado. Corre: pip install pytesseract Pillow"}
            img = Image.open(str(path))
            text = pytesseract.image_to_string(img)
            return {"ok": True, "text": text.strip(), "pages": 1, "source": file_path}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def main():
    parser = argparse.ArgumentParser(description="OCR ligero (pypdf + pytesseract)")
    parser.add_argument("file", help="Ruta al archivo")
    parser.add_argument("--format", choices=["text", "json"], default="json")
    args = parser.parse_args()

    result = ocr_file(args.file)

    if args.format == "text" and result.get("ok"):
        print(result["text"])
    else:
        print(json.dumps(result))

    sys.exit(0 if result.get("ok") else 1)


if __name__ == "__main__":
    main()
