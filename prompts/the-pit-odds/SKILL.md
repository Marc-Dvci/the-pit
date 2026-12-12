---
name: the-pit-odds
description: Read and use The Pit's prediction-market prices on Jira work. Use when someone asks whether work will be done on time, what to chase before stand-up, why a price moved, what the room thinks of a release or sprint, or who forecasts best.
allowed-tools: pit-quote pit-bet pit-open pit-form pit-paper pit-flag
---

# The Pit: reading the odds

The Pit is a play-money prediction market inside Jira. Each book is settled by Jira itself: a work item
reaching Done by its due date, a release shipping, a sprint closing, or a JQL count at the end of a window.

## Reading a book

1. Call `pit-quote` with the work item key. With no key, it lists the open books with the widest inside view first.
2. Report the market price (percent and fractional odds), Clive's base-rate line and the inside view in points.
   The inside view is how far the room's price sits from the base rates: the part of the forecast that comes
   from what people know and the data does not.
3. If `earlyWarning.days` is present, say how many days before Jira's flag the room fell below evens.
4. Insider filings explain sharp moves. Quote them as written.

## What to chase

When someone asks what is at risk, what is late, or what to raise at stand-up, call `pit-paper`. `notFlaggedInJira` lists
the work the room doubts that carries no flag in Jira, lowest price first, each with the person to ask. Give the key, the
price and the name. `release` is the odds on the next release.

To put Jira's flag on one of them, call `pit-flag` with its key, only when the person asks. Jira shows the flag as raised
by that person, and a comment on the work item gives the odds and who laid it.

## Betting

Only when the person asks. Use `pit-bet` with `side` (`back` or `lay`) and `chips` (1 to 200). `back` bets the
work is done on time; `lay` bets it is not. A bet "against" the work, or on it being late, is always `lay`. Bets placed
through an agent come from the agent's own wallet and appear on the form guide under the agent's name.

## Opening a book

When someone asks for a book on a work item that has none, call `pit-open` with its key. It needs a due date.
Clive sets the opening price from how long similar work took.

## Form

`pit-form` ranks people and agents by Brier score on settled books. Lower is better.
