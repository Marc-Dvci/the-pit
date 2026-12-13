# How The Pit works

The engine is pure TypeScript in `src/core`. The service in `src/app/pit.ts` reads Jira and the store through
ports and does every sum in the engine. Forge implements the ports with Jira REST and the Forge KVS; the public
replay and the tests implement them in memory, so the replay runs the code a Jira site runs.

## The market maker

Each book is a logarithmic market scoring rule (Hanson, 2003). For quantities `q` of each outcome and liquidity
`b`:

```math
C(q) = b \ln \sum_i e^{q_i / b} \qquad p_i = \frac{e^{q_i / b}}{\sum_j e^{q_j / b}}
```

A stake buys shares in closed form: only `q_i` moves, so `exp(q_i' / b) = exp((C + spend) / b) − Σ_{j≠i} exp(q_j / b)`
(`sharesFor` in `src/core/lmsr.ts`). The house is always the other side, so one trader can always trade, and the
most it can lose on a book is `b · ln(1 / min p)`.

| Book | Liquidity `b` |
|---|---|
| Release | 150 |
| Sprint | 120 |
| Due date, count, custom JQL | 100 |
| Zombie watch | 80 |
| Incident | 60 |

Each winning share pays one chip at settlement. Cashing out sells every share back to the market maker at the
current price.

## Clive's lines

Clive opens every book from Jira history only (`src/core/house.ts`, `src/app/lines.ts`):

| Book | Clive's line |
|---|---|
| Due date | Two records on finished work of the same type (or of every type, when there are fewer than eight). One part: of the items that were still open at this one's age, the share that finished in the days left, Laplace-smoothed; an item older than almost all its peers is shaded down 30%. Four parts: the share of the past year's due dates that were kept, smoothed by two kept and two broken. |
| Release | The product of the due-date lines of the open items on the release |
| Sprint | How past sprints on the board ended, by share done, smoothed |
| Count | A Poisson rate from past windows of the same JQL |
| Incident | Past resolution times of incidents in the project |
| Zombie watch | How often long-untouched items in the project were ever finished |

No line ever goes below 3% or above 97% while the question is open.

The one-to-four weight comes from the Public Jira Dataset (2.7 million work items with their change histories, 16 public
Jiras). `scripts/backtest.mjs` opens a book on every ticket when its first due date is set, between a day and six months
ahead, and gives Clive only what he could have read that day. Projects are split in two by a hash of their name: the
weight was chosen on one half, and [backtest.json](backtest.json) reports the other. There, on 4,109 tickets, his Brier
score is 0.219, against 0.268 from cycle times alone, 0.250 for a coin and 0.233 for the average of all of them, known with
hindsight and given to every ticket. `tests/heldout.csv` holds what he read on each
ticket and what happened, and the tests re-score him from it.

The **inside view** is the gap, in points,
between the room's price and Clive's line, on the outcome where they disagree most.

## Settlement

The oracle (`src/core/oracle.ts`) turns Jira facts into a winner. Triggers settle books within seconds of the
event; the hourly sweep settles anything whose deadline has passed and repays an interrupted payout. Payouts commit
in batches of six positions, each batch all or nothing.

| Event | What happens |
|---|---|
| Work item reaches Done before the end of its due date | Due-date book settles Yes, bounties on it pay the assignee |
| Due date moves | A stewards' enquiry: the book is void, every stake still at risk is refunded |
| Version released | Release book settles |
| Sprint closed | Sprint book settles on the share of committed items done |
| Count window ends | Count book settles on the JQL count |
| Incident raised (an Incident work item, or the label `incident`) | A 60-minute incident book opens; its responders are locked out |

## Opening the books on a project

**Open the books** takes any project the person can see (`openShop` in `src/app/pit.ts`). It opens, nearest deadline first:

| Book | On |
|---|---|
| Due date | Every open work item with a due date ahead of it, 60 at most |
| Due date, at the end of the sprint | Open work in the running sprint with no date of its own |
| Release | The next three dated releases |
| Sprint | Each running sprint |

One call works for up to 11 seconds and says whether it finished; the screen calls again until it has. The project then stays
on the house rules: new work joins when it gets a date, and work untouched for 60 days gets a zombie watch, five a project.
On a live site, the shop opened on an ordinary project of ten tickets in 10.1 s.

**Shut the shop** takes the odds off every work item, then clears every book, wallet and house rule. Both that and the
demo loader are kept for Jira admins.

## Wallets and the ledger

Every trader starts with 1,000 chips and gets 500 more each week from Monday, up to a ceiling of 2,500. Every chip movement
is one double-entry journal line between two accounts (treasury, house, a wallet, an escrow), in whole pence. The
books audit rebuilds every wallet from the journal and checks the trial balance is zero.

| Limit | Value |
|---|---|
| One stake | 1 to 200 chips |
| At risk on one book | 300 chips |
| At risk on your own work (insider) | 150 chips |
| Price move between quote and bet | 3 points |
| Accumulator | 2 to 6 legs, 1 to 50 chips, 3 running at once, returns up to 1,000 chips, Clive's cut 10% |

## Insider filings

An insider is the current or a former assignee of a work item, or the assignee of any item on a release or in a
sprint. Their trades on that book post as a comment on the work item, by the app, within seconds:

> INSIDER FILING. Priya, then the assignee, laid 70 chips against it. The market's view of it happening went from
> 87% to 43%. Nobody is in trouble. Somebody may be in a meeting.

An agent acting for an insider is filed the same way.

## The Late Edition

The floor printed as a tabloid front page, for whoever has to run the stand-up (`src/core/paper.ts`). It is a tab on the
floor and a gadget for any Jira dashboard, and it is written by rules: every figure comes from a book or from Jira, and
the same books on the same day always print the same page.

| On the page | How it gets there |
|---|---|
| The splash | The open book where the room and Clive disagree most. The headline follows the price: 25 points down or more on a ticket with a status reads “‘In Progress’, claims ticket”. |
| Jira has not heard | Due-date books priced below evens, or 15 points or more under Clive, on work with no flag in Jira. Lowest price first, five at most. |
| Who to ask | The biggest lay on the book, an insider's before anyone else's. If that was you, it says so. |
| Stop press | Doubted work flagged in the last day, with the days between the room falling below evens and the flag. |
| Release weather | The room's price on the next release, as a forecast |
| Deaths, situations vacant, corrections | Zombie books under 25%, open bounties, and the settled books Clive got wrong |

**Flag it in Jira** sets Jira's own Flagged field as the person who pressed it, and posts a comment with the odds, Clive's
line and who laid it. The early warning on that book is then dated from that flag. **Copy for stand-up** puts the same news in
plain text on the clipboard.

## What chips buy

| Reward | Rule |
|---|---|
| Bounty | 10 to 300 chips on a work item. The house adds 5% of the stake each day, up to the stake again. Whoever is assigned when it reaches Done collects. |
| Hot potato | Pass your work item with a fee of 5 to 200 chips. The colleague accepts and keeps the fee, or sends it back paying double. Three rounds at most; an offer lapses after 24 hours. Jira reassigns only on acceptance. |
| Sprint draft | Sealed bids up to 100 chips set the pick order. Each entrant may pay 25 chips to ban one ticket, which goes to whoever opened the draft. Snake picks, assigned in Jira. |
| Naming rights | The best forecaster with at least three settled books names the next release. |

## The shop floor

The floor and the issue panel share one slip (`src/frontend/slip.tsx`). Tapping a price adds a selection; two or
more on different books can go as an accumulator, priced from the room's prices at fixed odds against the house.
Accumulators do not move the room's prices. A lost leg loses the slip; a void leg drops out and the rest are
repriced without it.

On the demo company, one of four demo traders answers each bet in character, with 5 to 20 chips: Tom backs
everything, Priya lays, Aoife follows you in, Dev takes the other side. Agents are never answered.

Every open two-way book carries **the call**, a line of racing commentary on how far the room's price has
travelled since the book opened, in whole points (`raceCall` in `src/core/copy.ts`): 25 points or more down is
"drifting like a shopping trolley", and when the price has run away from Jira, the call quotes the work item's
status ("The ticket still says In Progress."). The tape shows every trade as a move in the price of the work landing, so
a lay always reads as a fall. A void book reads as a stewards' enquiry.

The wallet records when its owner last saw their results. Results settled after that show once: a winner's screen
for a win, a quiet line for a loss.

A trader can take a break of an hour, a day or until the retro (a week). Bets and accumulators are refused until it ends; cashing
out, bounties, potatoes and the draft still work. A break cannot be shortened.

## Storage

Nine KVS custom entities: `market`, `wallet`, `position`, `bounty`, `potato`, `draft` and `acca` (accumulators),
each with a version attribute, and `trade` and `filing`, indexed by time and by book. Wallet, position and book
writes commit together in one transaction under version checks, so two sessions cannot spend the same chip; journal
lines that spill past Forge's 25 operations retry in later batches, and the books audit checks the trial balance. The demo loader works in steps of at most 14 seconds and resumes where it stopped, well inside Forge's
25-second limit. It takes any project with sprints, team-managed or company-managed, whose sprints are empty or already the
demo's: a project with real work in its sprints is turned away at the door. A reload deletes the comments The Pit posted on the demo work items last time and lowers the flags raised
from the paper, so the scene starts clean. It also pins the panel to the demo project: Jira keeps an app's panel off a work
item until somebody opens it there from **View app actions**, or an admin pins it.

## The replay

`npm run build:replay` builds the screens with an in-memory Jira holding the demo company and the store in
`localStorage`. The **Pretend Jira** panel plays Jira: move a work item to Done, push a due date, release the
version, close the sprint, raise an incident, skip a day.
