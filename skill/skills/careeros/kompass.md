# Auswerten und Kompass anlegen

## Auswerten

Nutze die Antworten als Reflexion, nicht als Eignungstest. Trenne, was gesagt wurde, von deiner Vermutung. Zeig im Chat, höchstens eine Seite:

1. Zusammenfassung in 3 Sätzen
2. Die vier Perspektiven: was dich begeistert, was du gut kannst, was die Welt braucht, wofür du bezahlt werden kannst
3. 3 bis 5 berufliche Richtungen, je mit Begründung, 2 bis 3 Jobtiteln, einer Unsicherheit und einem kleinen Versuch für 30 Tage
4. Spannungen und Unverzichtbares

Nach der Kurzform sag dazu, dass das Bild grob ist. Frag, was nicht stimmt, und korrigiere es.

## Vorschau und Ja

Zeig danach den ganzen Kompass und frag, ob du ihn so speichern darfst. Ohne Ja speicherst du nichts. Name, Adresse, Telefon, E-Mail, Geburtsdatum, Gesundheit und Familie gehören nicht hinein, ausser der Nutzer verlangt es ausdrücklich.

## Inhalt

```markdown
---
name: mein-karriere-kompass
description: Persönlicher Karriere-Kompass mit Ikigai, Profil und Suchregeln. Verwenden, wenn der Nutzer Stellen, Weiterbildungen oder einen angepassten Lebenslauf für sich möchte.
---
# Mein Karriere-Kompass
Stand: <Datum>, aus der <Kurzform oder Langform>
## Ikigai
<Zusammenfassung in 2 Sätzen, danach genau diese vier Punkte, je 1 bis 2 Sätze>
- **Was dich begeistert:** …
- **Was du gut kannst:** …
- **Was die Welt braucht:** …
- **Wofür du bezahlt wirst:** …
## Richtungen und Jobtitel
<Tabelle: Richtung | Jobtitel | Noch unsicher | Versuch für 30 Tage>
## Profil
<Berufserfahrung, Ausbildung, Kompetenzen, Sprachen, nur was gesagt oder belegt ist>
## Rahmenbedingungen
<Region, Arbeitsweg (Wohnort ohne Adresse, ÖV oder Auto, Minuten pro Weg), Pensum, Arbeitsmodell, Wunschfirmen, Unverzichtbares, Ausschlüsse>
## Suchregeln
<Nur Persönliches: Wünsche, Ausschlüsse, Gelerntes aus Bewertungen. Das Verfahren steht in suche.md.>
## Weitere Aufgaben
Stellen suchen: lies suche.md. Firmen-Radar: lies radar.md. Weiterbildungen: lies weiterbildung.md. Lebenslauf: lies lebenslauf.md.
```

Höchstens etwa 600 Wörter: Der Kompass wird bei jeder Nutzung gelesen.

## Ablegen

- **Claude Code oder Codex:** Schreib ihn nach `~/.claude/skills/mein-karriere-kompass/SKILL.md`, in Codex nach `~/.agents/skills/mein-karriere-kompass/SKILL.md`, und kopier [suche.md](suche.md), [radar.md](radar.md), [weiterbildung.md](weiterbildung.md) und [lebenslauf.md](lebenslauf.md) daneben. Liegen dort noch `karten.md` und `karten.py` aus einer älteren Fassung, brauchst du sie nicht mehr. Gibt es ihn schon, zeig zuerst, was sich ändert. Ab der nächsten Sitzung heisst der Aufruf `/mein-karriere-kompass`, in Codex `$mein-karriere-kompass`.
- **Im Web oder in der App (Claude, ChatGPT):** Dort kannst du nichts dauerhaft ablegen. Gib dem Nutzer das Word-Dokument, mit den vier Anleitungen für Suche, Firmen-Radar, Weiterbildung und Lebenslauf darin. Er hängt es im nächsten Chat an oder legt es in ein Projekt.
- **Word-Dokument:** Erstell zusätzlich «Mein Karriere-Kompass.docx» mit `python word.py kompass.md "Mein Karriere-Kompass.docx"`. Das Skript liegt neben dieser Datei, gestaltet das Dokument samt Ikigai-Bild und hängt die Anleitungen an. Schreib keine eigene Gestaltung. Läuft Python nicht, erstell es von Hand mit denselben Abschnitten. Leg es in den Ordner, den der Nutzer nennt, sonst in seinen Dokumente-Ordner. Geht kein Word, sag es und gib eine Textdatei.
- Speichere persönliche Daten nie in ein Git-Repository oder an einen öffentlichen Ort.

Bringt der Nutzer später ein geändertes Word-Dokument, übernimm die Änderungen nach einer Vorschau in den Kompass.
