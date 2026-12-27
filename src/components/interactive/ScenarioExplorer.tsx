import { useState } from 'react';

export interface ScenarioChoice {
  id: string;
  label: string;
  verdict: 'strong' | 'tradeoff' | 'risky';
  consequence: string;
  nextQuestion: string;
}

export interface ScenarioPrompt {
  id: string;
  tag: string;
  title: string;
  setup: string;
  constraints: string[];
  question: string;
  choices: ScenarioChoice[];
  reflectionPrompts: string[];
}

interface Props {
  scenarios: ScenarioPrompt[];
  articleUrl: string;
  articleTitle: string;
}

const VERDICT_LABEL: Record<ScenarioChoice['verdict'], string> = {
  strong: 'Defensible move',
  tradeoff: 'Workable with clear cost',
  risky: 'Likely failure mode',
};

/**
 * Pure interaction / scenario-based "food for thought" view component.
 * No explainer prose: poses concrete constraints and prompts the reader to reason before revealing trade-offs.
 */
export default function ScenarioExplorer({ scenarios, articleUrl, articleTitle }: Props) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedByScenario, setSelectedByScenario] = useState<Record<string, string>>({});
  const [revealedReflections, setRevealedReflections] = useState<Record<string, boolean>>({});

  const current = scenarios[activeIdx];
  const selectedId = selectedByScenario[current.id];
  const selectedChoice = current.choices.find((c) => c.id === selectedId);
  const showReflection = !!revealedReflections[current.id];
  const completedCount = Object.keys(selectedByScenario).length;

  return (
    <section className="sp-scenario-lab" data-sp-scenario-lab aria-label="Interactive scenarios">
      <div className="sp-scenario-bar">
        <div className="sp-scenario-tabs" role="tablist" aria-label="Choose a scenario">
          {scenarios.map((s, idx) => {
            const done = !!selectedByScenario[s.id];
            const active = idx === activeIdx;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`sp-scenario-pill${active ? ' is-active' : ''}${done ? ' is-done' : ''}`}
                onClick={() => setActiveIdx(idx)}
              >
                <span className="sp-mono">{String(idx + 1).padStart(2, '0')}</span>
                <span>{s.tag}</span>
              </button>
            );
          })}
        </div>
        <span className="sp-scenario-progress sp-mono" aria-live="polite">
          {completedCount}/{scenarios.length} explored
        </span>
      </div>

      <article className="sp-scenario-card" data-sp-scenario-id={current.id}>
        <div className="sp-scenario-eyebrow">
          <span>Scenario {activeIdx + 1} of {scenarios.length}</span>
          <span aria-hidden="true">·</span>
          <span>{current.tag}</span>
        </div>
        <h2 className="sp-scenario-title">{current.title}</h2>
        <p className="sp-scenario-setup">{current.setup}</p>

        <ul className="sp-scenario-constraints" aria-label="Constraints">
          {current.constraints.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>

        <p className="sp-scenario-question">{current.question}</p>

        <div className="sp-scenario-choices" role="radiogroup" aria-label={current.question}>
          {current.choices.map((choice) => {
            const isSelected = selectedId === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`sp-scenario-choice${isSelected ? ' is-selected' : ''}`}
                onClick={() => setSelectedByScenario((prev) => ({ ...prev, [current.id]: choice.id }))}
              >
                <span className="sp-scenario-choice-marker" aria-hidden="true">
                  {isSelected ? '●' : '○'}
                </span>
                <span>{choice.label}</span>
              </button>
            );
          })}
        </div>

        {selectedChoice && (
          <div className={`sp-scenario-outcome sp-scenario-verdict-${selectedChoice.verdict}`} role="status" aria-live="polite">
            <div className="sp-scenario-outcome-head">
              <strong>{VERDICT_LABEL[selectedChoice.verdict]}</strong>
            </div>
            <p>{selectedChoice.consequence}</p>
            <p className="sp-scenario-followup">
              <strong>Think next:</strong> {selectedChoice.nextQuestion}
            </p>
          </div>
        )}

        <div className="sp-scenario-actions">
          <button
            type="button"
            className="sp-action-btn"
            aria-expanded={showReflection}
            onClick={() =>
              setRevealedReflections((prev) => ({ ...prev, [current.id]: !prev[current.id] }))
            }
          >
            {showReflection ? 'Hide open questions' : 'Show open questions to stress-test your design'}
          </button>
          <div className="sp-scenario-nav">
            <button
              type="button"
              className="sp-action-btn"
              disabled={activeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            >
              ← Previous
            </button>
            <button
              type="button"
              className="sp-action-btn"
              disabled={activeIdx === scenarios.length - 1}
              onClick={() => setActiveIdx((i) => Math.min(scenarios.length - 1, i + 1))}
            >
              Next →
            </button>
          </div>
        </div>

        {showReflection && (
          <div className="sp-scenario-reflections">
            <h3>Food for thought</h3>
            <ul>
              {current.reflectionPrompts.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </div>
        )}
      </article>

      <p className="sp-scenario-foot">
        Need the underlying mechanics or verified limits? Return to the{' '}
        <a href={articleUrl}>full article: {articleTitle}</a>.
      </p>
    </section>
  );
}
