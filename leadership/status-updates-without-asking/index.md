---
title: The Best Status Update Is the One Nobody Asked For
description: "Unprompted status updates eliminate chasing, protect deep work, and turn routine check-ins into decisions. Here is how to write updates that answer the next three questions upfront and state clearly what you need."
subtitle: Answer the obvious questions before anyone pings you, and end with a clear ask.
status: published
date: 2027-01-02
updated: 2027-01-02
tags:
  - engineering-leadership
  - communication
  - management
  - async-work
tldr: "When someone has to ping you for a status update, the cost is rarely the two-minute reply — it is the broken focus and the follow-up thread that follows. A good update arrives before anyone asks, puts the commitment date, changes, and risks at the top, and ends with what you need from the reader (even if that is nothing)."
keyTakeaways:
  - "Every reactive status ping interrupts deep work and forces the team to reconstruct context on demand."
  - "People chase updates when a note arrives late, hides the target date, or omits what is at risk."
  - "Lead with four things in plain view: current status against the date, what changed, what is at risk, and what you need from the reader."
  - "End every update with a specific ask and owner — or explicitly write 'No action needed' so stakeholders know they can move on."
  - "Match update cadence to uncertainty and blast radius, not org-chart habit, and stop before reporting turns into status theatre."
media:
  cover:
    desktop:
      light: ./_assets/cover.desktop.light.jpg
      dark: ./_assets/cover.desktop.dark.jpg
    mobile:
      light: ./_assets/cover.mobile.light.jpg
      dark: ./_assets/cover.mobile.dark.jpg
    alt: A four-bar update card with a check mark moves into a shared inbox ahead of a muted notification bell
    caption: A clear update closes the loop before the chasing starts
    description: The four bars on the update card stand for status and date, changes, risks and the reader's next action. Its check mark and direct path into the shared inbox show a complete update arriving proactively. The crossed bell behind it represents the follow-up ping that is no longer needed.
  thumbnail:
    light: ./_assets/thumbnail.light.jpg
    dark: ./_assets/thumbnail.dark.jpg
    alt: A bold four-bar update card points into an inbox while a crossed notification bell sits behind it
  social:
    og: ./_assets/social/og.jpg
    portrait: ./_assets/social/portrait.jpg
    square: ./_assets/social/square.jpg
    landscape: ./_assets/social/landscape.jpg
    alt: "Title card: Status Updates Before Anyone Asks, with a checked update card moving into an inbox ahead of a muted bell"
  audio:
    src: ./_assets/audio/episode.mp3
    chapters: ./_assets/audio/chapters.json
    durationSec: 429.75
---

# The Best Status Update Is the One Nobody Asked For

Picture a Tuesday afternoon. An engineer is forty minutes into tracing a flaky distributed lock when a direct message lands: *"Hey, quick check — how's the billing migration looking for Friday?"*

The reply takes two minutes to type. The real cost is what happens next: a follow-up question about rollback readiness, a quick call to clarify scope, and an afternoon fractured into pieces too small for hard work.

The best status update is the one nobody had to ask for. In my view, if a stakeholder, peer, or manager has to ping you to find out where a project stands, the communication loop has already failed. Good updates do two things at once: they answer the obvious questions before anyone asks them, and they say clearly what you need from the reader.

## Every "quick check-in" is a tax on two calendars

Asking for status feels free to the person sending the message, because they are already operating in short coordination blocks. Paul Graham described this divide in [Maker's Schedule, Manager's Schedule](https://www.paulgraham.com/makersschedule.html): managers slice the day into hourly intervals, while engineers and writers need half-day blocks to hold a complex problem in their heads. A single interruption in the middle of the afternoon splits the block into two halves, neither long enough to finish the work.

Empirical research backs up the hidden toll. In an observational study of information workers, [Gloria Mark, Victor M. Gonzalez, and Justin Harris](https://ics.uci.edu/~gmark/CHI2005.pdf) found that people averaged 2.3 intervening tasks before returning to the work that was interrupted. In a follow-up lab study, [Mark, Daniela Gudith, and Ulrich Klocke](https://ics.uci.edu/~gmark/chi08-mark.pdf) observed that interrupted workers compensated by working faster with no drop in quality, but paid for it with significantly higher stress, frustration, and time pressure.

The person asking for the update pays a tax too. They have to remember to check in, wait for an answer, translate a terse Slack reply into a timeline, and figure out whether they need to step in. Multiply that across four dependent teams and a director's week turns into a game of human polling.

![Comparison of reactive status chasing versus proactive updates](./_assets/pull-vs-push-status.desktop.dark.png "Proactive updates replace ad-hoc interruptions with one predictable read")

> [!NOTE]
> **Image description**
>
> Two columns side by side. Left column, "Reactive chasing": 1. Stakeholder pings mid-afternoon; 2. Engineer loses deep focus and reconstructs context; 3. Follow-up thread or ad-hoc call to clarify risks. Right column, "Proactive update": 1. Scheduled note lands in the shared channel; 2. Status, changes, and risks answered upfront; 3. Clear ask or "no action needed" closes the loop.

## Why people chase you in the first place

Most "just checking in" messages are not micromanagement. They are a symptom of missing information.

When a stakeholder pings you, they are usually trying to resolve one of three doubts:

1. **Commitment drift:** Is the date we agreed on still real, or did it quietly move?
2. **Hidden risk:** Are we about to discover a blocker two days before launch?
3. **Unclear ownership:** Is something waiting on me, or on another team, and nobody said so?

If your last update said *"Making good progress on the migration, wrapping up testing this week,"* it answered none of those three. "Good progress" is the corporate equivalent of "almost there" on a road trip: comforting for five seconds, useless for planning dinner. So the reader asks a follow-up question, and you are right back in a synchronous thread.

## Answer the questions before anyone asks

A proactive update treats the reader's attention as scarce. In [GitLab's Sync vs. Async Culture guide](https://handbook.gitlab.com/handbook/communication/sync-vs-async-culture/), the rule for written updates is blunt: write as if the reader has none of your context, because they do.

Put the whole picture into four short lines at the top of the message, before any detail:

| Part | What it answers | Example |
| :--- | :--- | :--- |
| **Status + date** | Are we on track for the commitment? | **At risk** for Friday, Jan 16 (slipping ~3 days to Wed, Jan 21) |
| **What changed** | What moved since the last update? | Staging shadow traffic hit 100%; dual-write backfill finished |
| **What is at risk** | What could still break the plan? | Legacy webhook consumer drops retries under 2x load |
| **What I need** | What should the reader do next? | **Ask:** @alex-ops — approve 48-hour freeze window by Thu 3 PM |

Notice what is missing from that table. There is no list of every pull request merged since Monday, no Jira ticket numbers without context, and no hedging. Anyone scanning the update in twenty seconds knows whether the date holds, why it moved, where the sharp edge is, and whether they need to act.

If you want to include deeper context — benchmark numbers, rollout steps, or a link to the runbook — put it below a divider or link to the design doc. The summary at the top should stand on its own.

![Three-step flow of a proactive status update: status and date, changes and risks, and explicit ask](./_assets/anatomy-of-an-update.desktop.dark.png "Three parts turn a status note into a decision tool")

> [!NOTE]
> **Image description**
>
> Three steps, left to right. 1. "Where we stand": current status and target date. 2. "What changed and risks": progress since last note plus active blockers. 3. "What I need": named ask with deadline, or "no action needed".

## Say what you need, or say nothing at all

The most common flaw in otherwise decent status updates is a silent ending. You read four paragraphs of well-written engineering context, reach the bottom, and wonder: *Am I supposed to approve something here, or just nod?*

Every update should end with one of two things:

- **A concrete ask, with a name and a deadline.** *"Need @sara-product to confirm whether we can defer CSV export to v1.1 by Wednesday noon so we can lock the schema."*
- **An explicit clearance.** *"No action needed from leadership or partner teams this week."*

Both endings save time. A named ask turns a passive update into a fast decision without booking a meeting. An explicit "no action needed" lets busy readers close the tab with confidence instead of replying *"Got it, let me know if you need anything!"* — the polite ping that still forces you to decide whether to respond.

When you do have an ask, pair it with your recommendation. Don't hand a VP two raw options and ask them to pick blind; state what you recommend, what it costs, and what happens if they disagree.

## Match the cadence to the risk, not the org chart

Not every project needs a weekly essay, and not every team needs the same rhythm. Update cadence should follow uncertainty and blast radius, not habit.

| Project state | Cadence | Format |
| :--- | :--- | :--- |
| **Steady, low-risk execution** | Biweekly or milestone-based | Two-line note in the shared project tracker |
| **Active cross-team dependency** | Weekly on a fixed day | Short structured post in the shared channel |
| **High-risk launch or slipping date** | Twice weekly or daily until green | Four-part summary with explicit asks and owners |

There is a failure mode on the other side too: **status theatre**. When teams are forced to write long weekly updates for work that has zero uncertainty, people start padding routine maintenance to look busy. Worse, if leaders never read the updates and still ask for live readouts in the Monday staff meeting, the team learns quickly that writing them down is wasted effort.

The rule works in both directions. If an engineer writes a clear, scheduled update on Thursday afternoon, managers and directors have to read it before they schedule a Friday check-in. Nothing kills proactive communication faster than asking for a verbal summary of a document you didn't open.

## Make it a team habit on Monday

You don't need a new tool or a company-wide memo to fix this. Start with one active project this week:

1. **Pick a fixed day and channel** where stakeholders already look, and announce that updates will land there every week at the same time.
2. **Use the four-part frame** — status and date, what changed, what is at risk, and what you need (or "no action needed").
3. **Track every reactive ping for two weeks.** Whenever someone asks you for status, treat it as a bug report on your last update: what question did they ask, and where should that answer have lived?

Over time, the pings dry up. Engineers keep their afternoons, managers stop polling, and meetings shrink to the decisions that genuinely need a room. The best status update still won't win any literary prizes — it will just buy everyone's focus back.
