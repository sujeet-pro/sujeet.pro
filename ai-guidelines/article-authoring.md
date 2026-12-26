# Article authoring contract

This contract applies to every outline, article, lab specification, and review in the sujeet.pro editorial roadmap. It extends [the article workflow](workflows/article.md), [the archetype standards](archetypes-and-standards.md), and [voice and quality rules](voice-and-quality.md); it does not override them.

## Audience and thesis

Write for staff and principal engineers, directors, and VPs. Lead with the decision and the constraint that made it right-sized. The article is a judgment case study: a vague request becomes clarified requirements, realistic options, a justified pick, explicit deferrals, and a migration trigger. Explain why the ideal end state was not needed first and who carries each accepted trade-off.

Each post owns one bounded problem and remains useful when read by itself. State its brief, baseline, terms, options, constraints, chosen metric, and decision. Re-state the context needed from prerequisites; use no more than three foundations links. Links add depth, never comprehension.

Frame not only what the system is, but what adjacent system it is not and why that boundary matters. Name the product use cases and decision each forces, plus semantic edge cases and their defaults. Pick one success metric and at least one guardrail, then describe how the evidence would be collected without implying an unrun test.

## Evidence boundary and design frame

The topic plan proposes **Northloom**, a fictional direct-to-consumer brand, as a consistent example. The supplied starting frame is 50M monthly active users and 20K average page views per minute. The 100K page views/minute peak is `ASSUMPTION:` (5× average); 20K SKUs and 100K variants are also `ASSUMPTION:`. Keep rates per minute and show arithmetic for every derived number. The baseline is an owner-provided design frame, not an observed business or production result.

The planned `northloom` companion repository, Compose profiles, article tags, runnable labs, and benchmark scripts are not assets of this site. Do not claim they exist, link to nonexistent artifacts, or present a proposed benchmark as measured evidence. A POC result must be labelled as a POC; never state an invented business outcome or use employer data.

Facts have only these acceptable bases:

1. A transparent calculation from the supplied design frame, with assumptions labelled.
2. A current primary source for public limits, prices, latencies, standards, and vendor behavior; include an as-of date where values can change.
3. A reproducible measurement from an artifact that actually exists, with its exact code revision and method.

The v6 material at `../legacy-personal-site/v6/content/articles/` is a reading source, not a current fact authority. Some legacy numbers have already been identified as wrong. Use the verified paths in `docs/legacy-v6-source-map.md` to locate material, then independently recalculate every derived value and re-source mutable or consequential claims. Unmatched titles in that map are search hints, not verified links.

## Post shape

Adapt this sequence to the selected archetype; do not pad a focused post to the length of a pillar:

1. `Summary`: problem, decision, phase plan, and outcome direction.
2. Situation and clarification: the request, stakeholders, unknowns, constraints, and definition of done.
3. Base knowledge: at most three self-contained prerequisites.
4. Candidate solutions: usually two to four real options, including the simplest viable option, with mechanisms, trade-offs, time to first value, and sourced cost where applicable.
5. Decision: a comparison or decision matrix, deciding constraint, rejected option, and what would change the call.
6. Phased delivery and cost: each phase independently useful and reversible, with adopters, scope, deferrals, list-price basis/as-of date, unit cost, people-cost `ASSUMPTION:`, budget guardrail, and exit signal.
7. Implementation and scale breakpoints: architecture, data flow, ownership, and what changes at higher load.
8. Rollout and rollback: flags, canary/shadow approach, go/no-go signals, rollback trigger, procedure, and data reversibility.
9. Outcome direction and day 2: mechanism, guardrails, failure modes, alert, runbook, operating cost, and owner. Do not invent a measured result.
10. Glossary and categorized references.

Adapt the depth bar to the scope: a five-line mental model; precise sourced definitions; numbered misconceptions where useful; the option spectrum and decision matrix; real-world examples with problem, approach, accepted trade-off, and when to use; pitfalls with mechanism and mitigation; scale breakpoints; day-2 operations; and a glossary/references appendix. Include requirements with a `why this number` basis and show the arithmetic for scale estimates. Add API, schema, code, monitoring, or implementation tables when the chosen problem requires them; do not pad a focused post with irrelevant sections.

Every article declares one primary outcome lever: Revenue, Margin, Conversion, Cost, Latency, Risk, or Velocity. If the topic plan lists several, choose one during discussion and treat the others as guardrails or unresolved choices until agreed.

## Evolution and labs

For `design-x` and other evolution-first posts, every level needs a concrete trigger, minimum design, deliberate deferrals with conditions, exit criteria, build-vs-buy verdict, and sourced or explicitly assumed cost band. No component arrives before the requirement that earns it. Each phase must be independently useful and reversible, name its adopter and adoption path, show a list-price cost with an as-of date, unit cost, people-cost `ASSUMPTION:`, budget guardrail, and retirement trigger for a cheaper first phase. A pillar may introduce the ladder; each linked deep dive still explains its own scope and stands alone.

Specify every interactive lab before implementation. Record:

- the prose question it answers;
- inputs and defaults;
- outputs and visible state transitions;
- the model or algorithm used;
- data sources and assumptions;
- keyboard and offline behavior.

Use the smallest interaction that exposes the decision: a phase picker, fault injection, parameter simulator, pipeline step-through, view toggle, calculator, rollout timeline, or real playground. Do not describe a proposed control as live or runnable until it has been implemented and tested.

## Draft lifecycle and roadmap

- `docs/editorial-queue.md` is the top-to-bottom selection list. Unless the owner chooses otherwise, take the first unchecked row. Its checkbox is editorial bookkeeping; the article's `phase` field is authoritative.
- Generated drafts begin at `idea`. Their prose is an AI-generated outline that requires owner, technical, and factual review. Do not represent an outline, legacy source pointer, or proposed lab as final content.
- Move phases only under [the article workflow](workflows/article.md), recording owner decisions and open facts in the session log.
- Only the owner can approve `published`; the site-wide WIP notice stays until the owner removes it.
- Keep each new blog in one responsive content file (`pages/index.mdx`). While in progress (`phase !== 'published'`), produce only the blog and supporting concept images (`diagrams/`) — never PDF, audio, monologue script, thumbnails, LinkedIn copy, or slides.
- Publish the blog first with `features: { "audio": false, "pdf": false, "thumbnails": false }`. Drafts deploy directly at `/<slug>/` with `noindex, nofollow` and are listed only at `/drafts/`.
- After `phase === 'published'`, produce the companion bundle: long-form LinkedIn article (`social/linkedin-article.md`), short-form LinkedIn post (`social/linkedin.md`), screen-share slides (`slides/deck.html`, ≤ 25 slides), and recording script (`audio/script.json`, ≤ 4,350 spoken words for a 20–30 min video at ~145 WPM `ASSUMPTION:`). Audio, PDF, and thumbnails remain opt-in.
