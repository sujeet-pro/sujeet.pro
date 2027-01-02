---
title: The Best Status Update Is the One Nobody Asked For
source: leadership/status-updates-without-asking
sourceHash: 809cbfe8dafb185b594e9baa06c642ba9abda841a5ebdad5808dbde6e3d32e2f
locked: true
sections:
  every-quick-check-in-is-a-tax-on-two-calendars: every-quick-check-in-is-a-tax-on-two-calendars
  why-people-chase-you-in-the-first-place: why-people-chase-you-in-the-first-place
  answer-the-questions-before-anyone-asks: answer-the-questions-before-anyone-asks
  say-what-you-need-or-say-nothing-at-all: say-what-you-need-or-say-nothing-at-all
  match-the-cadence-to-the-risk-not-the-org-chart: match-the-cadence-to-the-risk-not-the-org-chart
  make-it-a-team-habit-on-monday: make-it-a-team-habit-on-monday
---

## Intro

[curious] Picture an engineer forty minutes into tracing a flaky distributed lock. A message lands: how is the billing migration looking for Friday?

The reply takes two minutes. Then comes a question about rollback readiness, a call to clarify scope, and an afternoon broken into pieces too small for hard work. The typing was cheap. Reconstructing the problem, and then getting back into it, is where the afternoon goes.

I think the best status update is the one nobody had to ask for. It answers the obvious questions early and tells the reader exactly what you need, even when the answer is nothing.

## Every "quick check-in" is a tax on two calendars

Asking for status feels free to the person asking. They are already switching between short coordination blocks, so a quick message seems harmless.

Paul Graham's essay on maker and manager schedules explains the mismatch: managers can slice a day into hourly meetings, while engineers and writers often need a half-day block just to hold the whole problem in their heads. One interruption can split that block into two unusable halves.

The research points to a real cost beyond the interruption itself. Gloria Mark and her collaborators observed information workers handling an average of two point three intervening tasks before returning to interrupted work. In a later lab study, interrupted people worked faster without losing quality, but reported more stress, frustration and time pressure.

The requester pays too. They remember to check, wait, interpret a terse reply and decide whether to step in. Across four dependent teams, that becomes human polling.

## Why people chase you in the first place

Most just-checking-in messages are not micromanagement; they are attempts to fill an information gap. Three doubts usually sit underneath them. First, commitment drift: is the agreed date still real? Second, hidden risk: will a blocker appear just before launch? Third, unclear ownership: is the work waiting on me or another team?

An update like making good progress and wrapping up testing this week answers none of them. It sounds reassuring, but it gives the reader nothing they can plan around.

That is why I treat a status ping as useful feedback. The reader has shown me which question my last update failed to answer. Instead of only replying in the thread, I can fix the next update so the same doubt does not return.

## Answer the questions before anyone asks

GitLab's guidance on asynchronous work makes a useful assumption: write as if the reader has none of your context, because they usually do not. They should not need to reconstruct the project from an older thread before understanding your note.

A proactive update puts four things at the top. Where do we stand against the commitment date? What changed since the last note? What is still at risk? And what do I need from the reader?

For example, say the work is at risk for Friday and likely to slip about three days. Then name the concrete change, such as staging traffic reaching one hundred percent. Name the sharp edge too, such as a legacy consumer dropping retries under twice the load.

Finally, make the ask specific: the operations owner should approve a forty-eight-hour freeze window by Thursday at three p.m. In twenty seconds, the reader knows the date, the delta, the danger and the decision.

Put benchmarks, rollout steps and runbook links below that summary. The opening lines should stand on their own without a list of every ticket touched since Monday.

## Say what you need, or say nothing at all

A silent ending wastes an otherwise clear update. The reader reaches the bottom and still cannot tell whether to approve something or simply move on.

Every update should end in one of two ways. Make a concrete ask with an owner and deadline, or explicitly say no action is needed from leadership or partner teams this week.

A named ask turns the note into a decision without another meeting. An explicit clearance lets everyone close the tab without composing a polite but unnecessary reply.

A concrete ask sounds like this: the product owner should confirm by Wednesday noon whether C S V export can move to version one point one, so the team can lock the schema. There is a name, a decision and a time. Nobody has to interpret a vague request for thoughts.

When there is a decision to make, include your recommendation. Do not hand a leader two raw options and ask them to choose blind. Say which option you prefer, what it costs and what happens if they disagree.

## Match the cadence to the risk, not the org chart

More updates are not automatically better. The right rhythm follows uncertainty and blast radius. Steady, low-risk execution can use a two-line note every two weeks or at milestones. An active cross-team dependency usually deserves a short structured post each week on a fixed day. A high-risk launch or slipping date may need the four-part summary twice a week, or daily until it is under control.

[thoughtful] The opposite failure is status theatre: teams pad routine work into long weekly essays, while leaders still request live readouts without reading what was written.

That teaches people the document does not matter; if a clear update lands on Thursday, leaders need to read it before booking a Friday check-in. Proactive communication is a two-way habit: the team promises useful information before it is requested, and leaders promise not to request the same information again in a meeting.

## Make it a team habit on Monday

You do not need a new tool or a company-wide memo. Start with one active project this week.

Pick a fixed day and a channel stakeholders already read. Use the same four-part frame each time: status and date, changes, risks, and what you need or an explicit no-action-needed line.

Then track every reactive status ping for two weeks. Treat each one like a bug report on your last update. What did the reader ask, and where should that answer have appeared? If they asked whether the date moved, make the date more prominent next time. If they asked who owns the next action, repair the ending.

Over time, the pings should dry up. Engineers keep their afternoons, managers stop polling, and meetings shrink to decisions that genuinely need a room. The update will not win any literary prizes. It will buy everyone's focus back.

## Wrapping up

[confident] Write the update before anyone has to chase it. Lead with the commitment date, what changed and what could still break the plan.

End with a named ask and deadline, or say no action is needed. Match the cadence to risk, and read the updates your team already writes.

Try it on one project for two weeks. Keep one fixed channel and count every reactive ping as evidence of a missing answer.

The full post and its sources are on sujeet dot pro. Thanks for listening.
