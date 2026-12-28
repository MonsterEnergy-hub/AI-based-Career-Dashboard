"""Lebensläufe als PDF und Word: Die Bibliotheken müssen auch in der festen Installationsliste stehen."""
import io
import re
from pathlib import Path

from docx import Document

from app.api.routes.master_knowledge import _extract_document


def simple_pdf(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 20 100 Td ({text}) Tj ET".encode()
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length %d>>stream\n%s\nendstream" % (len(stream), stream),
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    body, offsets = b"%PDF-1.4\n", []
    for number, content in enumerate(objects, 1):
        offsets.append(len(body))
        body += b"%d 0 obj%s endobj\n" % (number, content)
    table = b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    return body + b"xref\n0 6\n0000000000 65535 f \n" + table + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % len(body)


def test_pdf_and_word_documents_can_be_read():
    assert "Projektleitung" in _extract_document("cv.pdf", simple_pdf("Projektleitung"))
    document, file = Document(), io.BytesIO()
    document.add_paragraph("Weiterbildung")
    document.save(file)
    assert "Weiterbildung" in _extract_document("cv.docx", file.getvalue())


def test_every_declared_package_is_in_the_lock_file():
    folder = Path(__file__).resolve().parents[1]
    names = lambda file: {match.lower().replace("_", "-") for match in re.findall(r"^([A-Za-z0-9_.-]+)[=<>]", (folder / file).read_text(encoding="utf-8"), re.M)}
    assert names("requirements.txt") <= names("requirements.lock")
