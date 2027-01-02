---
title: The Default Heuristic
source: engineering/the-default-heuristic
sourceHash: 384980fd5af0bf42aac0a9937f158bf9cef197c2168a4f3c2bc9d1e8e5722e81
model: qwen4-deep:latest
locked: true
words: 1460
sections:
  stop-debating-every-choice-the-same-way: stop-debating-every-choice-the-same-way
  why-the-default-beats-the-optimal-choice: why-the-default-beats-the-optimal-choice
  where-the-default-heuristic-breaks: where-the-default-heuristic-breaks
  the-ai-era-twist-cheaper-code-same-ownership-cost: the-ai-era-twist-cheaper-code-same-ownership-cost
  governance-without-bureaucracy-default--exception: governance-without-bureaucracy-default--exception
  how-to-apply-this-next-week: how-to-apply-this-next-week
---

## Intro

Have you ever watched a team spend two weeks debating databases, queues, and R P C frameworks for a brand-new internal service? Two weeks. Senior engineers trade benchmarks, build toy prototypes, polish slides. Then they pick whatever the company already runs in production. It's a familiar pattern, and it made me wonder what rule would have saved all that debate time.

I landed on a line I wrote as a two-sentence note in my engineering journal: when the cost of learning more is high and the consequence of deviating from a default is low, stick with the default. That heuristic has shaped how I spend engineering attention more than almost anything else.

[curious] So here's what I want to walk through with you. The two axes that decide when to stop researching, where the heuristic breaks down, and why cheaper A I-generated code actually raises the bar for custom choices rather than lowering it.

## Stop debating every choice the same way

Here's the move. Before anyone books a meeting, place the decision on two axes. First, how expensive is it to know the optimal answer — the time, the prototyping, the production evidence? Second, how much would the outcome actually change if you picked something other than the default, and could you undo it later?

From there, the decision tree falls out almost mechanically. If deviating from the default doesn't change the outcome and is reversible, take the default when better information is expensive, or do a quick sanity check when it's cheap. If deviating changes the outcome or is hard to reverse, decide explicitly. Write it down when information is cheap. Invest deeply — a spike, an R F C, failure analysis — when information is expensive.

Teams fail in both directions. They run heavyweight R F Cs on low-stakes picks, then rush the irreversible ones because everyone is tired from the last three debates. Bezos described both failure modes in Amazon's twenty fifteen letter to shareholders. Growing organisations show a tendency to use the heavy-weight Type one decision-making process on most decisions, including many Type two decisions. Companies that habitually do the opposite, he wrote, go extinct before they get large.

Let me make this concrete with four examples. Message queue or frontend state library for a v one product before real traffic exists? High information cost, low consequence. Take the default. Lint config or a date-formatting library? Cheap to evaluate, low consequence. Quick sanity check, move on.

Now the ones that bite. Secure and H T T O N L Y flags on session cookies — low information cost, high consequence. Decide explicitly, write it down. Multi-region data residency, public A P I versioning, splitting a core datastore? High cost on both axes. Invest deeply. The goal isn't less analysis. It's freeing up the budget to go deep on the few decisions that lock you in.

## Why the default beats the "optimal" choice

On paper, a custom pick can look marginally faster or cheaper. But in a real organization, the hidden bill lands somewhere else entirely.

[serious] Picture this: something pages at three a.m. Your on-call engineer already knows the dashboards, the failover runbooks, and the failure modes of the default stack. They don't know them for the bespoke service built by someone who switched teams six months ago.

Then there's hiring and mobility. Shared tools let engineers move between teams without relearning basics. Every non-default choice adds a small silo.

And the security surface. One paved C I pipeline gets patched once. Four hand-rolled pipelines drift apart until an audit forces an emergency sprint.

Here's the deeper point. Before launch, you rarely know the real query shapes or failure patterns well enough to justify optimizing away from the default. Shipping on the default is how you buy that information.

So when a team says they're choosing something because it's better for the workload, ask the sharper question. Is it better enough to pay for a second way of operating?

## Where the default heuristic breaks

That question has a clean answer when the stakes are low. But there are three places where the whole heuristic falls apart. The first is when a choice looks small on day one but turns into a multi-quarter migration a year later. Public U R L structures, external A P I contracts, tenant isolation boundaries, system-of-record ownership — these aren't defaults. They're one-way doors. High consequence overrides high information cost every single time. Don't take the boring answer just because the better one is hard to find. These belong in the invest-deeply quadrant.

Second failure mode: a default nobody remembers the reason for. A default written for a ten-engineer startup can quietly become a tax on a hundred-and-fifty-engineer org. If nobody alive remembers why it exists, or what would retire it, teams either follow a bad rule out of fear or build shadow workarounds. The fix is simple. Give every default an expiry trigger written next to it. For example: default to a single Postgres primary until write throughput, backup time, or tenant-isolation requirements cross an agreed threshold. Write the exit condition down while you still can.

Third: vendor lock-in. "Just use the managed default" is often right for speed. It can hurt unit economics or portability later. So take the default — but write down the honest exit cost and the signal that would make you revisit it.

## The AI-era twist: cheaper code, same ownership cost

Here's the twist nobody priced in. A I coding tools changed what it costs to build something. They did not touch what it costs to own it.

I hear a version of this all the time: we don't need the standard library, we can generate a tailored version in an afternoon. The afternoon estimate might be right. The next three years are what gets missed. Who reviews the edge cases when a subtle bug reaches production? Who owns upgrades, security patches, documentation? How fast can a new hire understand it without reading a bespoke design history?

[curious] Cheap generation means more variants get built, so the filter in front of them matters more, not less. Treat "A I made it fast to build" as no justification at all for leaving the paved road unless the ongoing ownership cost drops too. A I does move one axis. It lowers the information cost, because throwaway benchmarks and spikes are cheaper to produce. That can shift a choice from "take the default" to "quick check, then move on." It does not shift it to "adopt the custom thing."

## Governance without bureaucracy: default + exception

You don't need an architecture review board for any of this.

A two-line team contract does more than a twenty-page standards wiki. One line says: take the paved default freely — no meetings, no approvals, no R F C. The other says: write a one-page exception only when you step off it. That exception needs four bullets. Which default you're bypassing and why it can't handle the real constraint — evidence, not taste. What you gain in measurable upside. What gets harder: on-call, hiring, upgrades, cost. And who owns it, plus which signal would fold it back into the default.

## How to apply this next week

So here's the practical version. If you lead teams, try three moves in your next planning cycle. First, name your defaults. Write a boring one-page list covering language, datastore, queue, observability, deploy path — each with one line saying when to stop using it.

Second, open every design review with the quadrant check. Before anyone debates implementation details, ask: is this a default decision or an exception? If it's a default, close the discussion in five minutes.

Third, require a named owner for every exception. No non-default choice gets approved without someone accountable for upgrades, on-call, and exit criteria.

Good technical leadership isn't making every decision brilliantly. It's knowing which decisions don't deserve a brilliant answer — so the team has energy left for the ones that do.

## Wrapping up

[warm] Let me compress this into something you can act on tomorrow. Before any design debate, place the choice on two axes — the cost of getting better information, and how much deviating from the default would change the outcome. Low cost to learn, low impact? Take the default and ship. Hard to undo? That's where you earn the right to spend a week thinking.

The standard datastore, the C I template, the logging stack for a brand-new v1 — those don't deserve a committee. But authorization boundaries, public A P I contracts, and system-of-record ownership? Those are one-way doors. Decide them explicitly, every time.

And remember: A I made writing custom code cheaper, not owning it. The bar for non-default choices just went up.

One thing to try this week — pick a decision your team has been circling and plot it on those two axes. You might be surprised how many of them collapse into "just use the boring one." That's the default heuristic. Thanks for listening.
