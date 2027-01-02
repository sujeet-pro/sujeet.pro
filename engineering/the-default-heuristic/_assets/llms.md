# The Default Heuristic

> When acquiring better information is expensive and deviating from a known default changes little, take the default and move on. A two-axis decision framework covering paved roads, one-way doors, defaults that outlive their reasons, and why cheaper AI-generated code raises the bar for custom choices instead of lowering it.

- Canonical: https://sujeet.pro/engineering/the-default-heuristic/
- Author: Sujeet Jaiswal
- Published: 2027-01-02
- Updated: 2027-01-02
- Tags: engineering-leadership, decision-making, architecture, paved-roads, tradeoffs

## Summary

When the cost of acquiring better information is high and deviating from a known default changes little, take the default and move on. The post maps technical decisions onto two axes — information cost and consequence of deviating — and argues that AI has lowered the cost of writing code but not the cost of owning it, so the bar for non-default choices should stay high rather than drop.

## Key facts

- The core rule: when the cost of acquiring new information is high and the consequence of deviating from a default choice is low, sticking with the default will likely be the optimal choice.
- 'Consequence of deviating' means how much the outcome would change if a non-default option were chosen, including whether the choice can be reversed later — it does not mean the effort of switching tools.
- The four quadrants: high info cost + low consequence → take the default; low + low → quick sanity check and move on; low info cost + high consequence → decide explicitly and write it down; high + high → invest deeply with a spike, RFC, and failure analysis.
- One-way doors named as never-default: public URL structures and external API contracts, tenant isolation and authorization boundaries, and system-of-record (write-path) ownership.
- Every default should carry an expiry trigger — the observable condition that would retire it — and vendor defaults should also record an honest exit cost.
- AI lowers the cost of writing custom code but not the cost of owning it, so the bar for non-default choices should stay high; AI can lower the information-cost axis, which moves some decisions to 'quick check', not to 'build custom'.
- The governance model is 'default + exception': paved-road choices need no approval, but stepping off requires a one-page exception covering the default bypassed with evidence, the measurable gain, what gets harder, and a named owner with a fold-back signal.
- The hidden costs of non-default choices include operational muscle memory for on-call engineers, hiring and mobility friction, security and upgrade surface drift, and the fact that real traffic patterns are unknown before launch.
- The only external source cited is Jeff Bezos's 2015 Amazon letter to shareholders (SEC Form 8-K Exhibit 8-K Exhibit 99.1, filed 2016-04-05), quoted for Type 1 vs. Type 2 decisions.

## Questions this post answers

**What does 'consequence of deviating' actually mean in this framework?**

It means how much the outcome would change if a non-default option were chosen, including whether the choice can be reversed later. A small or reversible gap means the default costs you little. It does not mean the effort of switching tools.

**Which decisions are named as one-way doors that should never be defaults?**

Public URL structures and external API contracts, tenant isolation and authorization boundaries, and system-of-record (write-path) ownership. These belong in the 'invest deeply' quadrant because high consequence overrides high information cost.

**Does AI change the recommendation to take the default?**

AI lowers the cost of writing custom code but not the cost of owning it, so the bar for non-default choices should stay high. AI can lower the information-cost axis — making throwaway benchmarks and spikes cheaper — which shifts some decisions from 'take the default' to 'quick check', but not to 'adopt the custom thing'.

**What does the 'default + exception' governance model require?**

Paved-road choices need no meetings, approvals, or RFCs. Stepping off the paved road requires a one-page exception with four bullets: which default is being bypassed and why (with evidence), the measurable gain, what gets harder (on-call, hiring, upgrades, cost), and a named owner with a fold-back signal.

**What is an expiry trigger and why should every default have one?**

An expiry trigger is the observable condition that would retire a default. Without one, teams either follow a bad rule out of fear or build shadow workarounds. The post gives an example: 'Default to a single Postgres primary until write throughput, backup and restore time, or tenant-isolation requirements cross an agreed threshold.'

**What are the three failure modes where the default heuristic breaks?**

First, treating one-way doors as defaults — choices that look small on day one but become multi-quarter migrations. Second, defaults nobody remembers the reason for, which become a tax as the org grows. Third, ignoring vendor lock-in by taking a managed default without writing down the honest exit cost.

## Caveats

- Team sizes (10 vs. 150 engineers), 'two weeks', and 'five minutes' are illustrative, not measured data.
- The only external source is Jeff Bezos's 2015 Amazon letter to shareholders; all other claims come from the author's own engineering notes and experience.
- The post does not cover specific technology comparisons, benchmark results, or quantitative evidence for any of the quadrant placements.
- The post does not address how to determine the information-cost axis in advance for novel or unprecedented decisions.

## Full text

Many architecture debates don't stall because the problem is hard. They stall because nobody has agreed on **whether the decision deserves the room's attention**.

A familiar pattern: a team spins up a new internal service and spends two weeks debating databases, queues, and RPC frameworks. Senior engineers trade benchmarks, build toy prototypes, and polish slides. Then they pick the stack the company already runs in production.

A sharper rule decides when to stop researching:

> When the cost of acquiring new information is high and the consequence of deviating from a default choice is low, sticking with the default will likely be the optimal choice.

That line started as a two-sentence entry in my [engineering notes](https://notes.sujeet.pro/leadership-and-career/engineering-management/the-default-heuristic). It has since become one of the habits I value most in a technical organization, because **engineering attention is finite, and it is easy to spend it on the wrong decisions.**

---

## Stop debating every choice the same way

Place every technical decision on two axes before anyone books a meeting:

1. **Information cost:** How much time, prototyping, or production evidence would it take to know the optimal answer?
2. **Consequence of deviating:** How much would the outcome change if you picked something other than the default — and could you undo the choice later? A small or reversible gap means the default costs you little.

*[Figure: Decision tree. If deviating from the default does not change the outcome and is reversible: take the default when better information is expensive, or do a quick check when it is cheap. If deviating changes the outcome or is hard to reverse: decide explicitly and write it down when information is cheap, or invest deeply with a spike, RFC, and failure analysis when it is expensive.]*

Teams fail in both directions. They run heavyweight RFCs on low-stakes picks, then rush the irreversible ones because everyone is tired from the last three debates. Jeff Bezos described both halves in Amazon's [2015 letter to shareholders](https://www.sec.gov/Archives/edgar/data/1018724/000119312516530910/d168744dex991.htm): growing organizations show "a tendency to use the heavy-weight Type 1 decision-making process on most decisions, including many Type 2 decisions," while companies that habitually do the opposite "go extinct before they get large."

| Information cost | Consequence of deviating | Right move | Example |
| :--- | :--- | :--- | :--- |
| **High** | **Low** | **Take the default** | Message queue or frontend state library for a v1 product before real traffic exists |
| **Low** | **Low** | Quick sanity check, move on | Lint config, date-formatting library, internal dashboard layout |
| **Low** | **High** | Decide explicitly, write it down | `Secure` and `HttpOnly` flags on session cookies, idempotency keys on payment calls, tenant scoping on every query |
| **High** | **High** | **Invest deeply** (spike + RFC) | Multi-region data residency, public API versioning, splitting a core datastore |

The goal isn't less analysis. It is **freeing up the budget** to go deep on the few decisions that lock you in.

---

## Why the default beats the "optimal" choice

On paper, a custom pick can look marginally faster or cheaper. In a real organization, the hidden bill lands elsewhere:

- **Operational muscle memory:** When something pages at 3 AM, the on-call engineer already knows the dashboards, failover runbooks, and failure modes of the default stack. They don't know them for the one bespoke service built by someone who changed teams six months ago.
- **Hiring and mobility:** Shared tools let engineers move between teams without relearning the basics. Every non-default choice adds a small silo.
- **Security and upgrade surface:** One paved CI pipeline gets patched once. Four hand-rolled pipelines drift apart until an audit forces an emergency sprint.
- **Real traffic beats speculation:** Before launch, you rarely know the real query shapes or failure patterns well enough to justify optimizing away from the default. Shipping on the default is how you *buy* that information.

When a team says *"we're choosing X because it's better for this workload,"* ask the sharper question: **is it better enough to pay for a second way of operating?**

---

## Where the default heuristic breaks

The rule fails when familiarity gets mistaken for safety. Three failure modes show up repeatedly.

### 1. Treating one-way doors as defaults

Some choices look small on day one and turn into multi-quarter migrations a year later:

- **Public URL structures and external API contracts.** Once crawlers, customers, or partners depend on them, you own them for a long time.
- **Tenant isolation and authorization boundaries.** Retrofitting isolation after data has mixed is slow and risky.
- **System-of-record ownership.** Someone has to own the write path when two services disagree about the truth.

High consequence overrides high information cost. Don't pick a default just because the better answer is hard to find; these belong in the "invest deeply" quadrant.

### 2. Defaults nobody remembers the reason for

A default written for a 10-engineer startup can quietly become a tax on a 150-engineer org. If nobody remembers *why* a default exists — or what would retire it — teams either follow a bad rule out of fear or build shadow workarounds.

Give every default an **expiry trigger** written next to it. For example: *"Default to a single Postgres primary until write throughput, backup and restore time, or tenant-isolation requirements cross an agreed threshold."*

### 3. Ignoring vendor lock-in

"Just use the cloud provider's managed default" is often right for speed and can hurt unit economics or portability later. Take the default, *and* write down the honest exit cost and the signal that would make you revisit it.

---

## The AI-era twist: cheaper code, same ownership cost

AI coding tools changed the cost of *building*. They did not change the cost of *owning*.

A line I hear more often now: *"We don't need the standard library — we can generate a tailored version in an afternoon."* The afternoon estimate may well be right. The next three years are the part that gets missed.

The bottleneck was never typing the first draft:

- Who reviews the edge cases when a subtle bug reaches production?
- Who owns upgrades, security patches, and documentation?
- How fast can a new hire understand it without reading a bespoke design history?

Cheap generation means more bespoke variants get built, so the filter in front of them matters more, not less. Treat "AI made it fast to build" as no justification at all for leaving the paved road unless the ongoing ownership cost drops too.

AI does move one axis: it lowers the **information cost** of some decisions, because throwaway benchmarks and spikes are cheaper to produce. That can shift a choice from "take the default" to "quick check, then move on." It does not shift it to "adopt the custom thing."

---

## Governance without bureaucracy: default + exception

You don't need an architecture review board to run this. A two-line team contract does more than a 20-page standards wiki:

1. **Take the paved default freely.** No meetings, no approvals, no RFC.
2. **Write a one-page exception only when stepping off it.**

The exception needs four bullets:

- **Which default you're bypassing**, and why it can't handle the *actual* constraint (evidence, not taste).
- **What you gain:** the measurable upside, not theoretical purity.
- **What gets harder:** on-call, hiring, upgrades, cost.
- **Who owns it**, and which signal would fold it back into the default.

The intended effect: low-stakes debates lose their venue, and the few that remain become sharp conversations where everyone is looking at the same trade-offs.

---

## How to apply this next week

If you lead teams or review designs, try three moves in the next planning cycle:

1. **Name your defaults.** Write the boring one-page list (language, datastore, queue, observability, deploy path) with one line per item on *when to stop using it*.
2. **Open every design review with the quadrant check.** Before implementation details, ask: *"Is this a default decision or an exception?"* If it's a default, close the discussion in five minutes.
3. **Require an owner for every exception.** No non-default choice gets approved without a named owner for upgrades, on-call, and exit criteria.

Good technical leadership isn't making every decision brilliantly. It's knowing which decisions don't deserve a brilliant answer, so the team has energy left for the ones that do.

---

## Sources and further reading

- Source note: [The Default Heuristic — notes.sujeet.pro](https://notes.sujeet.pro/leadership-and-career/engineering-management/the-default-heuristic)
- Jeff Bezos, [2015 Letter to Shareholders](https://www.sec.gov/Archives/edgar/data/1018724/000119312516530910/d168744dex991.htm), Amazon.com, Inc. (Form 8-K Exhibit 99.1, filed 2016-04-05). Type 1 (one-way door) vs. Type 2 (two-way door) decisions, and why large organizations over-apply the heavyweight process.
