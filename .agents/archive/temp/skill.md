---
name: interactive-article-authoring
description: Standards for writing an in-depth, interactive engineering article (e-commerce problem framing, phased delivery and cost, depth bar, lab design, evidence). Use when drafting, outlining, or reviewing any article for sujeet.pro or its series plan.
---

# Interactive article authoring

## Positioning (this drives every decision in the article)

The author is a principal engineer. The readers are staff and principal engineers, directors, and VPs.

That audience cares less about the final architecture than about how the result was reached from vague requirements and organizational noise. Each article is a judgment case study:

- a real-world situation;
- the real constraints behind it;
- the options considered;
- the **right-sized** pick, meaning the one that gives the best result for the current state;
- how the design evolved as requirements arrived.

Say it plainly when the pick is not the ideal design, and explain why the ideal design was not needed yet.

Canonical example: the first redirection ask was "path A should go to path B", and path A was not being taken down. An in-memory hash map in the existing service solved it in days, so no complex system was built. Query rules, bulk moves, and an edge evaluator came later, each one unlocked by a specific new requirement.

What this audience scans for:

- scoping under ambiguity;
- cost and time to first value;
- sequencing and adoption;
- risk and reversibility;
- saying no to over-engineering, with a reason.

Articles are also references worth keeping. They deliver the design in phases, at a cost a real company would approve.

## 0. Precedence

Inside the `sujeet-pro/sujeet.pro` repo, `ai-guidelines/` is the source of truth. Read `ai-guidelines/README.md`, `archetypes-and-standards.md`, `voice-and-quality.md` and `interactive-ux.md`. Follow the `article` workflow for files, phases and validators.

This skill adds problem framing, phased delivery, the depth bar and lab design on top of those rules. It never overrides a repo rule. If the two conflict, follow the repo and tell the owner.

## 1. Design baseline (every article)

| Quantity | Value | Note |
| --- | --- | --- |
| Monthly active users | 50M | Owner baseline |
| Page views, average | 20K/min (about 333/s) | Owner baseline |
| Page views, peak | 100K/min | ASSUMPTION: 5x for launches and Black Friday |
| Backend requests per page view | 10 to 30 | ASSUMPTION |
| Backend requests | 200K to 600K/min average, 1M to 3M/min peak | Derived |
| Catalog | About 20k SKUs, about 100k variants | ASSUMPTION |

- State every rate per minute. CloudWatch and Datadog report at one-minute granularity.
- The running company is **Northloom**, a fictional DTC apparel and home brand at this baseline. Use the name consistently.
- Every implementation lives in the public `northloom` monorepo. It runs on `docker compose`, uses Varnish with xkey plus `workerd` as the emulated CDN, and gives each article its own compose profile, a `labs/<slug>/` folder, and an `article/<slug>` git tag. Each article links its profile and tag, and every benchmark in it must be reproducible from that tag.

## 2. Frame the problem

- **The situation as it arrived**: the vague ask, the conflicting stakeholders, and what was unknown. For example: "Organic sessions dropped after the PDP redesign. Find out why and fix it." Use no invented result numbers.
- **Clarify**: the questions you asked, who you asked, and the real constraints the answers surfaced (scope, timeline, team, budget, risk).
- **The adjacent system it is not**, and why that difference changes the design.
- **Product use cases**, and the decision each one forces.
- **Semantic edge cases**: the options for each, and the default you chose.
- **Outcome lever**: one of Revenue, Margin, Conversion, Cost, Latency, Risk, Velocity. Name the success metric, the guardrail metric, and how you would test it.

## 3. Post structure (vertical and design posts)

1. **TL;DR**: the problem, the decision, the phase plan, the outcome direction.
2. **Situation and clarification**: the ask as it arrived, the clarifying questions, and the constraints they surfaced, all at the design baseline.
3. **Base knowledge**: at most three bullets, each linking a foundations post.
4. **Candidate solutions**: 2 to 4 real options. Each gets Definition, Mechanism, Trade-offs, Real-world, cost, and time to first value.
5. **Why we picked one**: the right-sized pick for the current state, even when it is not the ideal design. Include the decision matrix, the deciding constraint, what would have changed the call, and the trade-offs you took on and who felt them.
6. **Phased delivery and cost**: see section 4.
7. **How we implemented it**: architecture per phase, data flow, key code, scale breakpoints.
8. **Rollout and rollback**: flags, canary and shadow traffic, go/no-go metrics per minute, the rollback trigger and procedure, data reversibility.
9. **How the pick did**: the direction of the outcome metric per phase, adoption, guardrails held, surprises, what we would do differently.
10. **Failure modes and day 2**: the alert, the runbook, the cost to run, the owner.
11. **Appendix**: glossary and references.

Never state actual business results; give direction and mechanism instead. Design numbers are fine: capacity, latency budgets, list-price cost models, POC benchmarks.

## 4. Phased delivery and cost (mandatory)

Real teams do not get months to build one thing end to end. The best design is the end state, never Phase 1.

| Phase | Goal | Typical shape | Must state |
| --- | --- | --- | --- |
| Phase 1: first value | Working in production for one surface, category or team, within weeks | Configure or buy over build; manual fallbacks allowed; narrow scope; behind a flag | Scope, what is deferred, the first adopter, cost per month, the adoption signal that unlocks Phase 2 |
| Phase 2: expand and onboard | More coverage, more teams | Automate Phase 1's manual steps; self-serve tooling, docs, an onboarding path | New adopters and how they onboard, cost at the new scale, what is still deferred |
| Phase 3: scale and optimize | Full baseline, lower unit cost | Platformize; replace bought parts only where cost or control justify it | Unit cost, the build-vs-buy revisit, the ownership model |

Rules:

- Each phase must be independently useful and independently reversible.
- Each phase names its adopters and the adoption path: pilot team, champions, docs, migration help.
- Cost goes on every option and every phase:
  - a list-price band with an as-of date;
  - a unit cost tied to per-minute traffic (per 1K page views, per 1K requests, or per SKU);
  - people cost, labelled `ASSUMPTION:`;
  - the budget alert that guards it.
- Name the cheaper option you would accept for Phase 1 and the trigger that retires it.
- In sujeet.pro, each phase maps to an evolution ladder level with a `business` or `org` trigger.

## 5. Pick the archetype

| Archetype | Use when | Shape |
| --- | --- | --- |
| `design-x` | A system to design | Evolution ladder L0 to Ln, topology, fault injection, cost model |
| `business-story` | An org problem: migration, cost, platform, process | Constraint and trade-off configurators, phased |
| `building-block` | One primitive to build or tune | When and why, internals, a working build, a benchmark against the real thing |
| `standard` | A focused technique, or a foundations post | Crisp sections, visuals, one lab |

A series has one pillar post shaped as an evolution ladder. Each level of that ladder links to a self-contained deep-dive post.

## 6a. The reference pair

Two existing pieces are the quality bar. Read both before writing a pillar post.

- Depth: https://projects.sujeet.pro/legacy-personal-site/v6/articles/url-shortener-design.html (about 8,000 to 9,000 words, 18 tables, 10 figures, 20 labeled code blocks, about 14 footnoted sources).
- Interactivity: https://sujeet.pro/design-url-redirection-service/ and its `interactive-lab/`.

From the depth post, keep:

- The mental model first, then a core-decisions table (Decision, Choice, Why) and "trade-offs you are explicitly accepting".
- Requirements with a "why this number" column, and scale estimates with the arithmetic shown.
- For each option: a figure, pros, cons and a verdict. Then a comparison table and an explicit decision.
- API design with error and status tables.
- Real schemas and a store selection matrix.
- Low-level design as labeled code files.
- Failure modes, each with its mechanism and mitigation.
- A monitoring table (Metric, Alert at, Action).
- Practical takeaways, then an appendix and footnotes.

From the interactive post, keep:

- An evolution ladder with a level picker and "show changes".
- Fault injection with a blast-radius and fallback inspector.
- A generic vs AWS toggle.
- A cost panel per level, with a Basis column and sources.
- "Defer until" and "move up when" conditions.
- Audio, PDF, and Copy AI Prompt.

Neither piece has these yet. Add them:

- The situation and the clarifying questions.
- Phase 1 in weeks, with its adopters.
- Rollout and rollback, with go/no-go metrics measured per minute.
- The migration path between levels.
- Ownership.
- An **arithmetic check of every derived number**. A review of the depth post found a Snowflake throughput figure about 1,000x too low, and a 100K RPS target that was never reconciled with a 12K peak estimate. One wrong number costs the whole post its credibility with this audience.

## 6. Depth bar

Include each of these, adapted to the archetype:

- A mental model in five lines.
- Precise definitions, each with a primary source.
- Numbered misconceptions.
- The option spectrum.
- A decision matrix.
- Real-world implementations, each with Problem, Approach, Implementation, Trade-off accepted, and When to use.
- Pitfalls, each with The mistake, Why, The consequence, and The fix.
- How to choose.
- Scale breakpoints.
- Day 2 operations.
- An appendix with glossary and references.

For evolution articles, every level has a concrete trigger, the minimum design, a deferred list with conditions, exit criteria, build vs buy, and a cost band. No component appears before the level that justifies it.

## 7. Design the lab

Every interaction must answer a question the prose raises.

| Pattern | Answers |
| --- | --- |
| Level or phase picker with "show changes" | What did this phase add, change, retire, and cost? |
| Fault injection (healthy, 10x latency, outage) | Blast radius and fallback |
| Parameter simulator | How does the outcome move with the input? |
| Sourced cost calculator | What does it cost per phase at 20K to 100K page views/min? |
| Pipeline step-through | What happens to one item at each stage? |
| View toggle | How do the crawler, the agent and the user each see the page? |
| Live playground | Does the real algorithm behave as claimed? |
| Rollout timeline | What does the canary watch, and when does rollback fire? |
| Find the bug | Can you spot the failure? |

Write a spec for each lab before building it: the question it answers, the inputs and their defaults, the outputs, the model behind it, and its data sources.

Every number comes from a cited data file. Labs are keyboard-accessible, work offline, and carry no decoration.

## 8. Evidence and credibility

Back every claim with data. The data may come from only three places:

1. **Generic design numbers derived from the baseline.** Show the arithmetic, and label each assumption `ASSUMPTION:`.
2. **Public data with a citation.** This covers vendor list prices and limits, papers, public engineering blogs, and public industry studies. Give each an as-of date.
3. **Reproducible numbers from the `northloom` repo.** Link the `article/<slug>` tag and the benchmark script.

Never use:

- numbers from the author's employer: production metrics, dashboards, or experiments;
- invented outcome metrics, such as "conversion rose 3%" or "cut cost 40%";
- results attributed to a named real company without a public source.

Describe outcomes by direction and mechanism instead.

Never present a POC result as a production result.
- Name the option you rejected, the organizational cost, and the metric that would prove you wrong.

## 9. Series rules

- Each post opens with its own brief.
- "What you need from earlier posts" is at most three bullets, restated in the post and linked.
- Each post owns its lab, its outcome lever, and its sources.

## 10. Voice

- Senior-engineer register. Lead with the decision.
- Prefer tables, bullets and diagrams to paragraphs.
- Banned words: in conclusion, it's worth noting, robust, seamless, leverage (as a verb), delve.
- The summary label is `Summary`.

## 11. Output

- **In the repo:** follow the `article` workflow. Run `npm run validate:junie`, `npx astro check` and `npm run build`, and report their output.
- **Outside the repo:** build one self-contained HTML file with an Article tab and a Lab tab, and publish it as a private artifact for comments.

## 12. Pre-handover checklist

- [ ] The situation starts vague, and the clarifying questions and the constraints they surfaced are shown.
- [ ] The pick is right-sized for the current state, and the more complex design is rejected with a reason and a trigger.
- [ ] No employer data and no invented metrics. Every number is derived, publicly sourced, or reproducible from `northloom`.
- [ ] The brief is at the design baseline, with per-minute units.
- [ ] Candidate solutions include cost and time to first value.
- [ ] Phase 1 ships in weeks, is useful alone, and names an adopter and an adoption signal.
- [ ] Every phase has scope, deferrals, cost, exit criteria and a rollback.
- [ ] The rollout has per-minute go/no-go metrics and a rollback trigger.
- [ ] Every depth-bar element is present.
- [ ] Every lab control maps to a question in the prose.
- [ ] Every number is sourced or labelled `ASSUMPTION:`.
- [ ] Every derived number is recomputed: units, orders of magnitude, consistency with the other numbers in the post.
- [ ] Pillar posts reach the depth of the reference pair; deep dives cover every depth-bar element their scope needs.
- [ ] The post stands alone.
- [ ] No banned words.
