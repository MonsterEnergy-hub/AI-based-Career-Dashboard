// Prüft, ob jeder sichtbare deutsche Text der Oberfläche eine englische Fassung in lib/i18n/en.json hat.
// Läuft mit `npm run lint`.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(root + "lib/i18n/en.json", "utf8"));
const files = ["app", "lib"].flatMap((folder) => readdirSync(root + folder, { recursive: true }).map((name) => `${folder}/${name}`))
  .filter((name) => /\.tsx?$/.test(name) && !name.replaceAll("\\", "/").startsWith("lib/i18n/"));

const ATTRIBUTES = new Set(["title", "aria-label", "placeholder", "alt", "label", "hint"]);
const PROPERTIES = new Set(["label", "title", "theme", "group", "prompt", "hint", "empty", "placeholder", "detail", "description", "eyebrow", "name", "setup", "what", "why", "where"]);
/** Eigennamen und Werte, die in beiden Sprachen gleich sind. */
const SAME = new Set(["CareerOS", "CAREEROS / IKIGAI", "Claude", "ChatGPT", "Gemini", "OpenAI", "Google Gemini", "Claude (API)", "LinkedIn", "Indeed", "jobs.ch", "JobScout24", "Deutsch", "English", "kontakt@unternehmen.ch"]);
const german = (text) => /[äöüÄÖÜ«»„“]/.test(text) || /\b(der|die|das|und|oder|nicht|kein|keine|ein|eine|für|mit|von|zu|dein|deine|ist|wird|noch|bitte|konnte|konnten)\b/i.test(text);
const words = (text) => /\p{L}{2}/u.test(text);
const clean = (text) => text.replace(/\s+/g, " ").trim();

/** Zusammengesetzte Texte werden zu einem Muster mit {0}, {1} … */
function pattern(node) {
  let index = -1;
  const read = (part) => {
    if (ts.isStringLiteral(part) || ts.isNoSubstitutionTemplateLiteral(part)) return part.text;
    if (ts.isBinaryExpression(part) && part.operatorToken.kind === ts.SyntaxKind.PlusToken) return read(part.left) + read(part.right);
    if (ts.isTemplateExpression(part)) return part.head.text + part.templateSpans.map((span) => read(span.expression) + span.literal.text).join("");
    index += 1;
    return `{${index}}`;
  };
  return read(node);
}

/** Steht der Text direkt als Inhalt oder sichtbares Attribut in einem Element, auch hinter einer Bedingung? */
function displayed(node) {
  let child = node, parent = node.parent;
  while (ts.isParenthesizedExpression(parent) || (ts.isConditionalExpression(parent) && parent.condition !== child)
    || (ts.isBinaryExpression(parent) && parent.right === child && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(parent.operatorToken.kind))) {
    child = parent; parent = parent.parent;
  }
  return ts.isJsxExpression(parent) && (!ts.isJsxAttribute(parent.parent) || ATTRIBUTES.has(parent.parent.name.getText()));
}

const missing = [];
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(root + file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const need = (node, text) => {
    const key = clean(text);
    if (words(key.replace(/\{\d\}/g, "")) && !SAME.has(key) && !(key in en)) missing.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}  ${key}`);
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isJsxText(node)) need(node, node.text);
    else if (ts.isTemplateExpression(node) || (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken)) {
      const text = pattern(node);
      if (german(text) || displayed(node)) { need(node, text); return; }
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const parent = node.parent;
      const shown = (ts.isJsxAttribute(parent) && ATTRIBUTES.has(parent.name.getText())) || (ts.isPropertyAssignment(parent) && parent.initializer === node && PROPERTIES.has(parent.name.getText()));
      if (shown || displayed(node) || german(node.text)) need(node, node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

if (missing.length) {
  console.error(`Englische Fassung fehlt in lib/i18n/en.json (${missing.length}):\n` + missing.join("\n"));
  process.exit(1);
}
console.log(`Übersetzung vollständig: ${Object.keys(en).length} Texte.`);
