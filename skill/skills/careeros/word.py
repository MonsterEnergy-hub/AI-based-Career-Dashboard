"""Macht aus dem Kompass (Markdown) ein gestaltetes Word-Dokument, ohne zusätzliche Pakete.

Aufruf: python word.py kompass.md "Mein Karriere-Kompass.docx"
Hängt die Anleitungen suche.md, weiterbildung.md und lebenslauf.md an, wenn sie neben diesem Skript liegen.
"""
import re
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

HIER = Path(__file__).parent
ROT, DUNKEL, GRAU, HELL, LINIE = "A63D2F", "1D2420", "5D6962", "F4F6F2", "DFE5DF"
KREISE = (("FBE9E6", "CF5A45"), ("FBF3E0", "E0A33E"), ("E6F1EC", "3F8F6B"), ("E8EEF7", "4470AD"))
BREITE = 9640
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'


def lauf(text: str, *, fett=False, farbe="", groesse=0) -> str:
    art = ("<w:b/>" if fett else "") + (f'<w:color w:val="{farbe}"/>' if farbe else "") + (f'<w:sz w:val="{groesse}"/>' if groesse else "")
    return f'<w:r><w:rPr>{art}</w:rPr><w:t xml:space="preserve">{escape(text)}</w:t></w:r>'


def laeufe(text: str, **art) -> str:
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text).replace("`", "")
    fett = art.pop("fett", False)
    return "".join(lauf(teil, fett=fett or bool(i % 2), **art) for i, teil in enumerate(text.split("**")) if teil)


def absatz(inhalt: str, stil="", mehr="") -> str:
    return f'<w:p><w:pPr>{f"<w:pStyle w:val={chr(34)}{stil}{chr(34)}/>" if stil else ""}{mehr}</w:pPr>{inhalt}</w:p>'


def zelle(inhalt: str, breite: int, fuellung="", balken="", lage="top") -> str:
    rand = f'<w:tcBorders><w:left w:val="single" w:sz="36" w:space="0" w:color="{balken}"/></w:tcBorders>' if balken else ""
    farbe = f'<w:shd w:val="clear" w:color="auto" w:fill="{fuellung}"/>' if fuellung else ""
    return f'<w:tc><w:tcPr><w:tcW w:w="{breite}" w:type="dxa"/>{rand}{farbe}<w:vAlign w:val="{lage}"/></w:tcPr>{inhalt}</w:tc>'


def tabelle(zeilen: list[str], breiten: list[int], *, linien="", innen=120, kopf=False) -> str:
    rand = "".join(f'<w:{seite} w:val="single" w:sz="6" w:space="0" w:color="{linien}"/>' for seite in ("top", "left", "bottom", "right", "insideH", "insideV")) if linien else ""
    raster = "".join(f'<w:gridCol w:w="{breite}"/>' for breite in breiten)
    reihen = "".join(f'<w:tr><w:trPr><w:cantSplit/>{"<w:tblHeader/>" if kopf and i == 0 else ""}</w:trPr>{zeile}</w:tr>' for i, zeile in enumerate(zeilen))
    return (
        f'<w:tbl><w:tblPr><w:tblW w:w="{sum(breiten)}" w:type="dxa"/>{f"<w:tblBorders>{rand}</w:tblBorders>" if rand else ""}<w:tblLayout w:type="fixed"/>'
        f'<w:tblCellMar><w:top w:w="{innen}" w:type="dxa"/><w:left w:w="160" w:type="dxa"/><w:bottom w:w="{innen}" w:type="dxa"/><w:right w:w="160" w:type="dxa"/></w:tblCellMar></w:tblPr>'
        f'<w:tblGrid>{raster}</w:tblGrid>{reihen}</w:tbl>' + absatz("", "Klein")
    )


def kopf(titel: str, stand: str) -> str:
    seite = 1700000
    bild = (
        '<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0">'
        f'<wp:extent cx="{seite}" cy="{seite}"/><wp:docPr id="1" name="Ikigai" descr="Vier Kreise mit Ikigai in der Mitte"/>'
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="ikigai.png"/><pic:cNvPicPr/></pic:nvPicPr>'
        '<pic:blipFill><a:blip r:embed="rId3"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{seite}" cy="{seite}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
        "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"
    ) if (HIER / "ikigai.png").is_file() else ""
    links = absatz(lauf("CareerOS", fett=True, farbe=ROT, groesse=26)) + absatz(lauf(titel, fett=True, farbe=DUNKEL, groesse=52), "Title") + absatz(laeufe(stand, farbe=GRAU))
    return tabelle([zelle(links, 5840, HELL, lage="center") + zelle(absatz(bild, mehr='<w:jc w:val="right"/>'), 3800, HELL)], [5840, 3800], innen=120)


def kacheln(punkte: list[str]) -> str:
    breite, zellen = BREITE // 2, []
    for punkt, (fuellung, balken) in zip(punkte, KREISE):
        name, text = re.match(r"\*\*(.+?):?\*\*:?\s*(.*)", punkt).groups()
        zellen.append(zelle(absatz(lauf(name, fett=True)) + absatz(laeufe(text)), breite, fuellung, balken))
    return tabelle([zellen[0] + zellen[1], zellen[2] + zellen[3]], [breite, breite], linien="FFFFFF")


def raster(zeilen: list[list[str]]) -> str:
    spalten = len(zeilen[0])
    # Breite nach Textmenge, aber nie schmaler als das längste Wort der Spalte, damit keines umbricht.
    mindest = [340 + 106 * max(len(wort) for zeile in zeilen for wort in re.split(r"\s+|(?<=-)", zeile[i])) for i in range(spalten)]
    menge = [sum(len(zeile[i]) for zeile in zeilen) or 1 for i in range(spalten)]
    fest: set[int] = set()
    while True:
        frei = [i for i in range(spalten) if i not in fest]
        rest = max(0, BREITE - sum(mindest[i] for i in fest))
        breiten = [mindest[i] if i in fest else rest * menge[i] // sum(menge[j] for j in frei) for i in range(spalten)]
        zu_schmal = {i for i in frei if breiten[i] < mindest[i]}
        if not zu_schmal:
            break
        fest |= zu_schmal
    breiten = [breite * BREITE // max(BREITE, sum(breiten)) for breite in breiten]
    return tabelle(["".join(zelle(absatz(laeufe(text, fett=nr == 0 or i == 0, groesse=19), "Zelle"), breiten[i], HELL if nr == 0 else "") for i, text in enumerate(zeile)) for nr, zeile in enumerate(zeilen)], breiten, linien=LINIE, innen=80, kopf=True)


def inhalt(text: str, kacheln_moeglich=False) -> str:
    zeilen, teile, i = text.split("\n"), [], 0
    while i < len(zeilen):
        zeile = zeilen[i].strip()
        if zeile.startswith("|"):
            block = []
            while i < len(zeilen) and zeilen[i].strip().startswith("|"):
                block.append([feld.strip() for feld in zeilen[i].strip().strip("|").split("|")])
                i += 1
            block = [z for z in block if not all(re.fullmatch(r":?-+:?", feld) for feld in z)]
            teile.append(raster([(z + [""] * len(block[0]))[: len(block[0])] for z in block]))
            continue
        if zeile.startswith("- "):
            punkte = []
            while i < len(zeilen) and zeilen[i].strip().startswith("- "):
                punkte.append(zeilen[i].strip()[2:])
                i += 1
            if kacheln_moeglich and len(punkte) == 4 and all(punkt.startswith("**") for punkt in punkte):
                teile.append(kacheln(punkte))
            else:
                teile += [absatz(lauf("•\t", farbe=ROT, fett=True) + laeufe(punkt), "Liste") for punkt in punkte]
            kacheln_moeglich = False
            continue
        if "karten.md" in zeile:  # Die Kartenansicht braucht den Skill, im Word nützt der Verweis nichts.
            i += 1
            continue
        nummer = re.match(r"(\d+\.) (.+)", zeile)
        if zeile.startswith("#"):
            tiefe = len(zeile) - len(zeile.lstrip("#"))
            teile.append(absatz(laeufe(zeile.lstrip("# ")), "Heading1" if tiefe <= 2 else "Heading2"))
        elif nummer:
            teile.append(absatz(lauf(nummer[1] + "\t", farbe=ROT, fett=True) + laeufe(nummer[2]), "Liste"))
        elif zeile and not zeile.startswith("```"):
            teile.append(absatz(laeufe(zeile.lstrip("> "))))
        i += 1
    return "".join(teile)


def stile() -> str:
    def stil(kennung, name, absatzart, laufart="", basis="Normal"):
        return f'<w:style w:type="paragraph" w:styleId="{kennung}"><w:name w:val="{name}"/>{f"<w:basedOn w:val={chr(34)}{basis}{chr(34)}/>" if basis else ""}<w:pPr>{absatzart}</w:pPr><w:rPr>{laufart}</w:rPr></w:style>'
    return (
        f'<w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:color w:val="{DUNKEL}"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>'
        + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="100" w:line="269" w:lineRule="auto"/></w:pPr></w:style>'
        + stil("Title", "Title", '<w:spacing w:before="60" w:after="120" w:line="240" w:lineRule="auto"/>')
        + stil("Heading1", "heading 1", f'<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="{LINIE}"/></w:pBdr><w:spacing w:before="320" w:after="140"/><w:outlineLvl w:val="0"/>', f'<w:b/><w:color w:val="{ROT}"/><w:sz w:val="32"/>')
        + stil("Heading2", "heading 2", '<w:keepNext/><w:spacing w:before="180" w:after="60"/><w:outlineLvl w:val="1"/>', '<w:b/><w:sz w:val="24"/>')
        + stil("Liste", "Liste", '<w:tabs><w:tab w:val="left" w:pos="360"/></w:tabs><w:spacing w:after="60"/><w:ind w:left="360" w:hanging="360"/>')
        + stil("Zelle", "Zelle", '<w:spacing w:after="0"/>') + stil("Klein", "Klein", '<w:spacing w:after="0" w:line="120" w:lineRule="exact"/>', '<w:sz w:val="8"/>') + "</w:styles>"
    )


def dokument(kompass: str) -> str:
    kompass = re.sub(r"\A---\n.*?\n---\n", "", kompass.replace("\r\n", "\n").lstrip(), flags=re.S)
    titel, stand, abschnitte = "Mein Karriere-Kompass", "", re.split(r"^(?=## )", kompass, flags=re.M)
    if not abschnitte[0].startswith("## "):
        zeilen = [zeile.strip() for zeile in abschnitte.pop(0).split("\n") if zeile.strip()]
        titel = zeilen.pop(0)[2:] if zeilen and zeilen[0].startswith("# ") else titel
        stand = " ".join(zeilen)
    # Verweise auf Dateien nützen im Word nichts, die Anleitungen stehen am Schluss.
    abschnitte = [teil for teil in abschnitte if "weiterbildung.md" not in teil]
    koerper = kopf(titel, stand) + "".join(inhalt(teil, nr == 0) for nr, teil in enumerate(abschnitte))
    anleitungen = [HIER / name for name in ("suche.md", "weiterbildung.md", "lebenslauf.md") if (HIER / name).is_file()]
    koerper += "".join(inhalt(datei.read_text(encoding="utf-8")) for datei in anleitungen)
    seite = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1133" w:bottom="1000" w:left="1133" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr>'
    return f"<w:document {W}><w:body>{koerper}{seite}</w:body></w:document>"


def schreibe(kompass: str, ziel: Path) -> None:
    xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    paket, office = "http://schemas.openxmlformats.org/package/2006", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    art = "application/vnd.openxmlformats-officedocument.wordprocessingml"
    bild = HIER / "ikigai.png"
    with zipfile.ZipFile(ziel, "w", zipfile.ZIP_DEFLATED) as datei:
        datei.writestr("[Content_Types].xml", f'{xml}<Types xmlns="{paket}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="{art}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="{art}.styles+xml"/></Types>')
        datei.writestr("_rels/.rels", f'{xml}<Relationships xmlns="{paket}/relationships"><Relationship Id="rId1" Type="{office}/officeDocument" Target="word/document.xml"/></Relationships>')
        datei.writestr("word/_rels/document.xml.rels", f'{xml}<Relationships xmlns="{paket}/relationships"><Relationship Id="rId1" Type="{office}/styles" Target="styles.xml"/>' + (f'<Relationship Id="rId3" Type="{office}/image" Target="media/ikigai.png"/>' if bild.is_file() else "") + "</Relationships>")
        datei.writestr("word/styles.xml", xml + stile())
        datei.writestr("word/document.xml", xml + dokument(kompass))
        if bild.is_file():
            datei.write(bild, "word/media/ikigai.png")


if __name__ == "__main__":
    schreibe(Path(sys.argv[1]).read_text(encoding="utf-8"), Path(sys.argv[2]))
