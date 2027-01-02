# LinkedIn article: The Best Status Update Is the One Nobody Asked For

**status: ready**

7,016 / 125,000 · [all pieces](README.md)

## Cover image

![Title card: Status Updates Before Anyone Asks, with a checked update card moving into an inbox ahead of a muted bell](../../_assets/social/landscape.jpg)

`_assets/social/landscape.jpg` · 1600×900

Alt text to paste:

```text
Title card: Status Updates Before Anyone Asks, with a checked update card moving into an inbox ahead of a muted bell
```

## Figures to upload

Each goes where the article shows it, with this alt text.

[`_assets/pull-vs-push-status.desktop.light.png`](../../_assets/pull-vs-push-status.desktop.light.png)

```text
Comparison of reactive status chasing versus proactive updates
```

[`_assets/anatomy-of-an-update.desktop.light.png`](../../_assets/anatomy-of-an-update.desktop.light.png)

```text
Three-step flow of a proactive status update: status and date, changes and risks, and explicit ask
```

## Paste this

<!-- sp:copy — the agent writes between these markers; `crosspost` rebuilds everything else -->

Headline:

```text
The Best Status Update Is the One Nobody Asked For
```

Picture a Tuesday afternoon. An engineer is forty minutes into tracing a flaky distributed lock when a direct message lands: *"Hey, quick check — how's the billing migration looking for Friday?"*

The reply takes two minutes to type. The real cost is what happens next: a follow-up question about rollback readiness, a quick call to clarify scope, and an afternoon fractured into pieces too small for hard work.

The best status update is the one nobody had to ask for. If a stakeholder, peer, or manager has to ping you to find out where a project stands, the communication loop has already failed. Good updates answer the obvious questions before anyone asks them, and they say clearly what you need from the reader.

## Every "quick check-in" is a tax on two calendars

Asking for status feels free to the person sending the message, because they are already operating in short coordination blocks. Paul Graham described this divide in [Maker's Schedule, Manager's Schedule](https://www.paulgraham.com/makersschedule.html): managers slice the day into hourly intervals, while engineers and writers need half-day blocks to hold a complex problem in their heads.

Empirical research backs up the hidden toll. In an observational study of information workers, [Gloria Mark, Victor M. Gonzalez, and Justin Harris](https://ics.uci.edu/~gmark/CHI2005.pdf) found that people averaged 2.3 intervening tasks before returning to interrupted work. In a follow-up lab study, [Mark, Daniela Gudith, and Ulrich Klocke](https://ics.uci.edu/~gmark/chi08-mark.pdf) observed that interrupted workers compensated by working faster with no drop in quality, but paid for it with significantly higher stress, frustration, and time pressure.

The person asking pays a tax too. They remember to check in, wait for an answer, translate a terse reply into a timeline, and figure out whether they need to step in. Multiply that across four dependent teams and a director's week turns into a game of human polling.

![Comparison of reactive status chasing versus proactive updates](../../_assets/pull-vs-push-status.desktop.light.png)
*Proactive updates replace ad-hoc interruptions with one predictable read*

## Why people chase you in the first place

Most "just checking in" messages are not micromanagement. They are a symptom of missing information.

When a stakeholder pings you, they are usually trying to resolve one of three doubts:

1. **Commitment drift:** Is the date we agreed on still real, or did it quietly move?
2. **Hidden risk:** Are we about to discover a blocker two days before launch?
3. **Unclear ownership:** Is something waiting on me, or on another team, and nobody said so?

If your last update said *"Making good progress on the migration, wrapping up testing this week,"* it answered none of those three. "Good progress" is the corporate equivalent of "almost there" on a road trip: comforting for five seconds, useless for planning dinner.

## Answer the questions before anyone asks

A proactive update treats the reader's attention as scarce. In [GitLab's Sync vs. Async Culture guide](https://handbook.gitlab.com/handbook/communication/sync-vs-async-culture/), the rule for written updates is blunt: write as if the reader has none of your context, because they do.

Put the whole picture into four short lines at the top of the message, before any detail:

- **Status + date:** Are we on track for the commitment? For example: **At risk** for Friday, Jan 16, slipping about three days to Wed, Jan 21.
- **What changed:** What moved since the last update? For example: staging shadow traffic hit 100%; dual-write backfill finished.
- **What is at risk:** What could still break the plan? For example: the legacy webhook consumer drops retries under twice the load.
- **What I need:** What should the reader do next? For example: the operations owner should approve a 48-hour freeze window by Thursday at 3 PM.

Anyone scanning that update in twenty seconds knows whether the date holds, why it moved, where the sharp edge is, and whether they need to act. There is no list of every pull request merged since Monday and no ticket numbers without context.

If you want to include deeper context — benchmark numbers, rollout steps, or a link to the runbook — put it below a divider or link to the design doc. The summary at the top should stand on its own.

![Three-step flow of a proactive status update: status and date, changes and risks, and explicit ask](../../_assets/anatomy-of-an-update.desktop.light.png)
*Three parts turn a status note into a decision tool*

## Say what you need, or say nothing at all

The most common flaw in otherwise decent status updates is a silent ending. You read four paragraphs of well-written engineering context, reach the bottom, and wonder: *Am I supposed to approve something here, or just nod?*

Every update should end with one of two things:

- **A concrete ask, with a name and a deadline.** "Need the product owner to confirm whether we can defer CSV export to v1.1 by Wednesday noon so we can lock the schema."
- **An explicit clearance.** "No action needed from leadership or partner teams this week."

Both endings save time. A named ask turns a passive update into a fast decision without booking a meeting. An explicit "no action needed" lets busy readers close the tab with confidence.

When you do have an ask, pair it with your recommendation. Don't hand a VP two raw options and ask them to pick blind; state what you recommend, what it costs, and what happens if they disagree.

## Match the cadence to the risk, not the org chart

Not every project needs a weekly essay, and not every team needs the same rhythm. Update cadence should follow uncertainty and blast radius, not habit.

- **Steady, low-risk execution:** Use a two-line note in the shared project tracker every two weeks or at milestones.
- **Active cross-team dependency:** Post a short structured update in the shared channel weekly, on a fixed day.
- **High-risk launch or slipping date:** Use the four-part summary with explicit asks and owners twice weekly or daily until the work is back on track.

There is a failure mode on the other side too: **status theatre**. When teams are forced to write long weekly updates for work that has zero uncertainty, people start padding routine maintenance to look busy.

Worse, if leaders never read the updates and still ask for live readouts in the Monday staff meeting, the team learns that writing them down is wasted effort. If an engineer writes a clear, scheduled update on Thursday afternoon, managers and directors have to read it before scheduling a Friday check-in.

## Make it a team habit on Monday

You don't need a new tool or a company-wide memo to fix this. Start with one active project this week:

1. **Pick a fixed day and channel** where stakeholders already look, and announce that updates will land there every week at the same time.
2. **Use the four-part frame** — status and date, what changed, what is at risk, and what you need or "no action needed".
3. **Track every reactive ping for two weeks.** Whenever someone asks you for status, treat it as a bug report on your last update: what question did they ask, and where should that answer have lived?

Over time, the pings dry up. Engineers keep their afternoons, managers stop polling, and meetings shrink to the decisions that genuinely need a room. The best status update still won't win any literary prizes — it will just buy everyone's focus back.

Originally published at https://sujeet.pro/leadership/status-updates-without-asking/

<!-- /sp:copy -->

## Link

Last line of the article (already counted in the body):

```text
Originally published at https://sujeet.pro/leadership/status-updates-without-asking/
```

## Checks

| Measure | Now | Limit |
| :--- | ---: | ---: |
| characters | 7,016 | 125,000 |

**How to post:** Write article → upload the cover → paste the headline → copy the body from the rendered view → upload each figure where it appears → Publish. Then add the URL to [log.md](log.md).
