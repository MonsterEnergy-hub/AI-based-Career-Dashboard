# Kartenansicht

Nur wenn du Dateien erstellen und Python ausführen kannst. Schreib die Treffer in `treffer.json`, erstell die Seite mit `python karten.py treffer.json Stellen.html` und gib sie dem Nutzer zum Öffnen. Wiederhol die Texte nicht im Chat: Dort steht je Treffer nur Nummer, Score, Titel mit Link und Firma. Danach folgen «Auch möglich» nur im Chat, Bewertung und Ausweiten.

`sprache` ist `de` oder `en`. Leere Angaben lässt du weg. Auf Englisch heissen die Kreise Love, Good at, World und Paid, die Antworten yes, partly, no und unclear.

```json
{"sprache": "de", "titel": "Deine Stellen", "treffer": [{"note": 9, "titel": "", "link": "", "zeile": "Firma · Ort · Pensum · Start · Weg: ÖV ca. 35 Min.", "kreise": [["Begeistert", "ja"], ["Können", "teils"], ["Welt", "ja"], ["Bezahlt", "unklar"]], "absaetze": [["Firma", "1 Satz"], ["Stelle", "1 Satz"], ["KI-Einschätzung zum Score", "was passt, was fehlt oder unsicher ist"]]}]}
```

Weiterbildungen: `zeile` ist der Anbieter, `absaetze` sind «Bringt dich weiter bei» und «Einschätzung des Gremiums». Dazu `"fakten": [["Abschluss", ""], ["Dauer", ""], ["Aufwand", ""], ["Kosten", ""], ["Start", ""], ["Ort", ""]]`.

Der Nutzer klickt auf der Seite Zahlen von 1 bis 5 an, kopiert sie und fügt sie im Chat ein, zum Beispiel «Meine Bewertung: 1=5, 3=2».
