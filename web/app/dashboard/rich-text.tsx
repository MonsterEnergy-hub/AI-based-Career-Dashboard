import type { ReactNode } from "react";

/** Fett, Links, Überschriften, Listen und Tabellen aus KI-Antworten; alles andere bleibt reiner Text. */
const PARTS = /(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>|)\]]*[^\s<>|)\].,;:!?])/g;
const link = (url: string, label: string, key: number) => <a key={key} href={url} target="_blank" rel="noreferrer">{label}</a>;
const inline = (text: string): ReactNode[] => text.split(PARTS).map((part, index) => {
  if (/^\*\*[^*\n]+\*\*$/.test(part)) return <strong key={index}>{inline(part.slice(2, -2))}</strong>;
  const named = part.match(/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/);
  if (named) return link(named[2], named[1], index);
  return /^https?:\/\//.test(part) ? link(part, part.replace(/^https?:\/\/(?:www\.)?([^/]+).*$/, "$1"), index) : part;
});

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll("\\|", "|"));
const score = (cell = "") => cell.replaceAll("*", "").match(/^(10|[1-9])(?:\s*\/\s*10)?$/)?.[1];

/** Benotete Zeilen sehen aus wie Stellenkarten, alles andere bleibt eine Tabelle. */
function Table({ rows }: { rows: string[] }) {
  const [head, , ...body] = rows.map(cells);
  if (/^(?:note|score|punkte|rating)/i.test(head[0]) && body.length > 0 && body.every((row) => score(row[0]) && row.length > 1))
    return <>{body.map((row, index) => <article key={index} className="job-result">
      <div className="job-score"><strong>{score(row[0])}</strong><span>KI von 10</span></div>
      <div className="job-body"><h3>{inline(row[1])}</h3>{row.slice(2).map((cell, column) => cell && <p key={column}><b>{head[column + 2]}:</b> {inline(cell)}</p>)}</div>
    </article>)}</>;
  return <div className="rich-table" tabIndex={0} role="region" aria-label="Tabelle"><table><thead><tr>{head.map((cell, index) => <th key={index}>{inline(cell)}</th>)}</tr></thead>
    <tbody>{body.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{inline(cell)}</td>)}</tr>)}</tbody></table></div>;
}

export default function RichText({ text }: { text: string }) {
  const lines = text.split("\n");
  const isRow = (index: number) => /^\s*\|.*\|\s*$/.test(lines[index] ?? "");
  const starts = (index: number) => isRow(index) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1] ?? "");
  const result: ReactNode[] = [];
  for (let index = 0; index < lines.length; index++) {
    if (starts(index)) {
      let end = index;
      while (isRow(end)) end++;
      result.push(<Table key={index} rows={lines.slice(index, end)}/>);
      index = end - 1;
      continue;
    }
    const line = lines[index];
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    const item = line.match(/^\s*[-*•]\s+(.*)$/);
    result.push(heading ? <strong key={index} className="rich-line">{inline(heading[1].replaceAll("**", ""))}</strong>
      : item ? <span key={index} className="rich-line rich-item">{inline(item[1])}</span>
      : <span key={index} className="rich-line">{line ? inline(line) : "\u00a0"}</span>);
  }
  return <>{result}</>;
}
