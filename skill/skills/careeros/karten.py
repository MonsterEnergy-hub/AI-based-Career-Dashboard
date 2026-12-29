"""Zeigt Stellen oder Weiterbildungen als Karten wie im Programm CareerOS, zum Bewerten im Browser.

Aufruf: python karten.py treffer.json Stellen.html
Die Texte stammen aus Inseraten und gelten als unsicher: Alles wird maskiert, Links nur mit http(s).
"""
import html
import json
import sys
from pathlib import Path

WORTE = {
    "de": ("KI von 10", "Deine Bewertung", "passt nicht", "passt sehr", "Zum Original", "Klick bei jeder Karte auf eine Zahl. Kopier die Bewertung danach und füg sie im Chat ein.", "Bewertung kopieren", "Kopiert. Füg sie jetzt im Chat ein.", "Markier den Text und kopier ihn:", "Meine Bewertung"),
    "en": ("AI out of 10", "Your rating", "not for me", "great fit", "Original page", "Click a number on each card. Then copy your ratings and paste them into the chat.", "Copy ratings", "Copied. Now paste them into the chat.", "Select the text and copy it:", "My ratings"),
}
ZEICHEN = {"ja": "✓", "yes": "✓", "teils": "~", "partly": "~", "nein": "✗", "no": "✗"}
UNKLAR = "?"
STIL = """*{box-sizing:border-box}body{margin:0;padding:32px 16px 110px;background:#f4f6f2;color:#1d2420;font:17px/1.5 Inter,"Segoe UI",system-ui,sans-serif}
main{max-width:860px;margin:auto}h1{font-size:28px;margin:0 0 4px}.grau{color:#5d6962}
article{display:grid;grid-template-columns:84px 1fr;gap:16px;background:#fff;border:1px solid #dfe5df;border-radius:16px;padding:22px 24px 22px 12px;margin-top:18px}
.kreise{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:10px 0;padding:0;font-size:15px}.kreise li{border:1px solid #dfe5df;border-radius:14px;padding:3px 10px}
.note{text-align:center;color:#5d6962;font-size:14px}.note b{display:block;font-size:40px;line-height:1.1;color:#a63d2f}
h2{font-size:20px;margin:0}p{margin:8px 0;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0}dt{color:#5d6962;font-size:15px}dd{margin:0}
fieldset{border:0;padding:0;margin:14px 0 10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}legend{font-weight:700;font-size:16px;padding:0;margin-bottom:6px}
label{cursor:pointer}label input{position:absolute;opacity:0}label span{display:grid;place-items:center;width:44px;height:44px;border:1px solid #dfe5df;border-radius:50%;font-weight:700}
label input:checked+span{background:#a63d2f;border-color:#a63d2f;color:#fff}label input:focus-visible+span{outline:3px solid #1d2420;outline-offset:2px}
a{color:#a63d2f;text-underline-offset:4px}footer{position:fixed;inset:auto 0 0;background:#fff;border-top:1px solid #dfe5df;padding:14px 16px;text-align:center}
button{font:inherit;font-weight:700;color:#fff;background:#a63d2f;border:0;border-radius:10px;padding:11px 20px;cursor:pointer}textarea{display:block;width:100%;max-width:860px;margin:10px auto 0;font:inherit}
@media(max-width:560px){article{grid-template-columns:1fr;padding:18px}.note{text-align:left}.note b{display:inline;margin-right:6px}}"""
SKRIPT = """document.querySelector('button').onclick=async()=>{const t=document.body.dataset,s=document.querySelector('[role=status]'),a=document.querySelector('textarea');
const text=t.kopf+': '+[...document.querySelectorAll('article')].map((e,i)=>[i+1,e.querySelector('input:checked')?.value]).filter(x=>x[1]).map(x=>x.join('=')).join(', ');
try{await navigator.clipboard.writeText(text);s.textContent=t.fertig}catch{s.textContent=t.selbst;a.hidden=false;a.value=text;a.select()}}"""


def karte(nummer: int, treffer: dict, worte: tuple) -> str:
    e = lambda wert: html.escape(str(wert))  # noqa: E731
    link = str(treffer.get("link", ""))
    absaetze = "".join(f"<p><b>{e(name)}:</b> {e(text)}</p>" for name, text in treffer.get("absaetze", []))
    kreise = "".join(f"<li>{ZEICHEN.get(str(antwort), UNKLAR)} {e(name)}: {e(antwort)}</li>" for name, antwort in treffer.get("kreise", []))
    if kreise:
        kreise = f'<ul class="kreise">{kreise}</ul>'
    fakten = "".join(f"<div><dt>{e(name)}</dt><dd>{e(wert)}</dd></div>" for name, wert in treffer.get("fakten", []))
    zahlen = "".join(f'<label><input type="radio" name="n{nummer}" value="{z}"><span>{z}</span></label>' for z in range(1, 6))
    return (
        f'<article><div class="note"><b>{e(treffer["note"])}</b>{worte[0]}</div><div><h2>{nummer}. {e(treffer["titel"])}</h2>'
        f'<p class="grau">{e(treffer.get("zeile", ""))}</p>{kreise}{absaetze}{f"<dl>{fakten}</dl>" if fakten else ""}'
        f'<fieldset><legend>{worte[1]}</legend><span class="grau">{worte[2]}</span>{zahlen}<span class="grau">{worte[3]}</span></fieldset>'
        + (f'<a href="{e(link)}" target="_blank" rel="noopener noreferrer">{worte[4]} ↗</a>' if link.startswith(("https://", "http://")) else "")
        + "</div></article>"
    )


def seite(daten: dict) -> str:
    sprache = "en" if daten.get("sprache") == "en" else "de"
    worte, titel = WORTE[sprache], html.escape(daten["titel"])
    karten = "".join(karte(nummer, treffer, worte) for nummer, treffer in enumerate(daten["treffer"], 1))
    return (
        f'<!DOCTYPE html><html lang="{sprache}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>{titel}</title><style>{STIL}</style>'
        f'<body data-kopf="{worte[9]}" data-fertig="{worte[7]}" data-selbst="{worte[8]}"><main><h1>{titel}</h1><p class="grau">{worte[5]}</p>{karten}</main>'
        f'<footer><button type="button">{worte[6]}</button> <span role="status"></span><textarea hidden rows="2" aria-label="{worte[9]}"></textarea></footer><script>{SKRIPT}</script></body></html>'
    )


if __name__ == "__main__":
    Path(sys.argv[2]).write_text(seite(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))), encoding="utf-8")
