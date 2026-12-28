import { MAX_CHOICES, UNSURE, type ShortAnswer, type ShortQuestion } from "../../lib/ikigai-short";

export default function ShortQuestionFields({ question, answer, onChange }: { question: ShortQuestion; answer: ShortAnswer; onChange: (next: ShortAnswer) => void }) {
  const unsure = answer.choices.includes(UNSURE);
  const full = answer.choices.length >= MAX_CHOICES;
  const update = (part: Partial<ShortAnswer>) => onChange({ ...answer, question: question.prompt, ...part });

  function toggle(option: string) {
    if (answer.choices.includes(option)) update({ choices: answer.choices.filter((item) => item !== option) });
    else if (option === UNSURE) update({ choices: [UNSURE], own: "" });
    else update({ choices: [...answer.choices.filter((item) => item !== UNSURE), option] });
  }

  return <>
    <fieldset className="ikigai-options"><legend>Wähle höchstens drei Antworten. <span role="status">{unsure ? "" : `(${answer.choices.length} gewählt)`}</span></legend>
      {[...question.options, UNSURE].map((option) => {
        const checked = answer.choices.includes(option);
        return <label key={option} className={checked ? "checked" : ""}><input type="checkbox" checked={checked} disabled={!checked && full && option !== UNSURE} onChange={() => toggle(option)}/> {option}</label>;
      })}
    </fieldset>
    <label className="ikigai-own">Eigene Antwort (freiwillig)
      <input value={answer.own} maxLength={300} onChange={(event) => update({ own: event.target.value, choices: answer.choices.filter((item) => item !== UNSURE) })} placeholder="Etwas fehlt? Schreib es hier."/></label>
    <span className="ikigai-hint">Es gibt keine richtigen oder falschen Antworten. Nimm, was dir zuerst einfällt.</span>
  </>;
}
