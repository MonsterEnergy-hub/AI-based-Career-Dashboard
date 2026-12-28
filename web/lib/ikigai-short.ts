// Kurzform des Ikigai-Fragebogens: eigene Fragen zum Ankreuzen, keine geprüfte Skala.
// Welches Thema auf welcher Quelle beruht, steht im Anhang des README.
export type ShortQuestion = { key: string; theme: string; prompt: string; options: string[] };
/** Frage und Antwort stehen als Text zusammen, damit sie auch nach einer Änderung der Fragen verständlich bleiben. */
export type ShortAnswer = { question: string; choices: string[]; own: string };
export type Form = "short" | "long";

export const MAX_CHOICES = 3;
export const UNSURE = "Das weiss ich noch nicht";

export const shortQuestions: ShortQuestion[] = [
  { key: "s01", theme: "Freude", prompt: "Bei welchen Tätigkeiten vergisst du am ehesten die Zeit?",
    options: ["Menschen beraten oder begleiten", "Etwas gestalten oder schreiben", "Knifflige Probleme lösen", "Planen und organisieren", "Zahlen und Daten auswerten", "Mit den Händen arbeiten", "Etwas Neues lernen", "Andere überzeugen oder gewinnen"] },
  { key: "s02", theme: "Einsatz", prompt: "Wofür strengst du dich gerne an, auch wenn es mühsam wird?",
    options: ["Ein Ziel, das ich mir selbst gesetzt habe", "Jemandem wirklich weiterhelfen", "Etwas besonders gut machen", "Etwas Schwieriges endlich verstehen", "Ein gemeinsames Ziel im Team", "Etwas aufbauen, das bleibt"] },
  { key: "s03", theme: "Anregung", prompt: "Was macht deinen Alltag lebendig?",
    options: ["Neue Themen", "Neue Menschen", "Abwechslung statt Routine", "Aufgaben, die mich fordern", "Andere Kulturen und Sprachen", "Eigene Ideen ausprobieren"] },
  { key: "s04", theme: "Wohlbefinden", prompt: "Was tut dir im Arbeitsalltag gut?",
    options: ["Ruhe und Konzentration", "Vertraute Abläufe", "Gute Gespräche", "Genügend Zeit für Familie und Freunde", "Bewegung und Natur", "Eine klare Grenze zwischen Arbeit und Freizeit"] },
  { key: "s05", theme: "Zugehörigkeit", prompt: "Wo kannst du bei der Arbeit ganz du selbst sein?",
    options: ["In einem kleinen, vertrauten Team", "Mit Menschen, die meine Werte teilen", "Wo verschiedene Meinungen willkommen sind", "Wo man mir vertraut und Fehler erlaubt sind", "Im direkten Kontakt mit Kundschaft", "Wenn ich für mich allein arbeite"] },
  { key: "s06", theme: "Können", prompt: "Wobei bitten dich andere um Hilfe?",
    options: ["Zuhören und Rat geben", "Organisieren und Ordnung schaffen", "Erklären und Wissen weitergeben", "Technik und Computer", "Texte, Bilder und Ideen", "Zahlen und Analysen", "Bei Konflikten vermitteln", "Anpacken und praktisch lösen"] },
  { key: "s07", theme: "Selbstbestimmung", prompt: "Worüber möchtest du bei der Arbeit selbst entscheiden?",
    options: ["Wie ich eine Aufgabe löse", "Wann ich arbeite", "Wo ich arbeite", "Woran ich arbeite", "Mit wem ich arbeite", "Klare Vorgaben sind mir lieber"] },
  { key: "s08", theme: "Beitrag", prompt: "Für wen oder was möchtest du nützlich sein?",
    options: ["Kinder und Jugendliche", "Kranke oder ältere Menschen", "Menschen in schwierigen Lebenslagen", "Kundschaft und Unternehmen", "Mein Team", "Umwelt und Natur", "Bildung, Wissenschaft oder Kultur", "Die Gesellschaft als Ganzes"] },
  { key: "s09", theme: "Kleine Momente", prompt: "Welcher kleine Moment macht einen Arbeitstag für dich gut?",
    options: ["Ein ehrliches Danke", "Etwas ist fertig geworden", "Wir haben zusammen gelacht", "Ich habe etwas dazugelernt", "Ich konnte in Ruhe arbeiten", "Jemandem geht es dank mir besser"] },
  { key: "s10", theme: "Rückblick", prompt: "Worauf bist du auf deinem bisherigen Weg stolz?",
    options: ["Eine schwierige Zeit durchgestanden", "Etwas Neues gelernt oder abgeschlossen", "Menschen unterstützt", "Etwas aufgebaut oder verbessert", "Verantwortung übernommen", "Mutig die Richtung gewechselt"] },
  { key: "s11", theme: "Richtung", prompt: "Was soll in den nächsten Jahren mehr Platz bekommen?",
    options: ["Fachlich tiefer gehen", "Menschen führen", "Etwas Eigenes aufbauen", "Ein neuer Beruf oder eine neue Branche", "Mehr Sinn und Beitrag", "Mehr Zeit neben der Arbeit", "Sicherheit und Stabilität"] },
  { key: "s12", theme: "Beruf", prompt: "Welche Arbeit könntest du heute oder bald gegen Lohn anbieten?",
    options: ["Beratung und Verkauf", "Betreuung, Pflege und Soziales", "Unterricht und Schulung", "Projekte und Organisation", "IT und Technik", "Administration und Finanzen", "Kommunikation und Gestaltung", "Handwerk, Produktion und Logistik"] },
];

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});

/** Gespeicherte oder eingefügte Antworten prüfen; Unlesbares fällt weg. */
export function readShortAnswers(value: unknown): Record<string, ShortAnswer> {
  const stored = record(value);
  return Object.fromEntries(shortQuestions.map((item) => {
    const row = record(stored[item.key]);
    return [item.key, {
      question: typeof row.question === "string" && row.question ? row.question : item.prompt,
      choices: Array.isArray(row.choices) ? row.choices.filter((choice): choice is string => typeof choice === "string") : [],
      own: typeof row.own === "string" ? row.own : "",
    }];
  }));
}
export const isAnswered = (answer?: ShortAnswer) => Boolean(answer && (answer.choices.length || answer.own.trim()));
export const answerText = (answer: ShortAnswer) => [...answer.choices, answer.own.trim()].filter(Boolean).join("; ");

/** Stand beider Formen, für Dashboard und Fragebogen. */
export function progressOf(interview: unknown) {
  const data = record(interview), short = record(data.short);
  const shortCount = Object.values(readShortAnswers(short.answers)).filter(isAnswered).length;
  const longCount = Object.values(record(data.answers)).filter((value) => typeof value === "string" && value.trim()).length;
  const form: Form | null = data.form === "short" || data.form === "long" ? data.form : longCount ? "long" : shortCount ? "short" : null;
  return { form, shortCount, longCount, shortDone: short.completed === true, longDone: data.completed === true, done: short.completed === true || data.completed === true };
}
