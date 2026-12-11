<p align="center">
  <img src="docs/hero.png" width="860" alt="The Pit's floor inside Jira: an odds board of work items with back and lay prices, Clive the house quant's base-rate line, the inside view in points, and a docked bet slip.">
</p>

<h1 align="center">The Pit</h1>

<p align="center">
  <a href="https://github.com/Marc-Dvci/the-pit/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Marc-Dvci/the-pit/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/Marc-Dvci/the-pit/actions/workflows/codeql.yml"><img alt="CodeQL" src="https://github.com/Marc-Dvci/the-pit/actions/workflows/codeql.yml/badge.svg"></a>
  <img alt="Tests" src="https://img.shields.io/badge/tests-586%20unit%20%2B%2022%20browser-1f7a45">
  <img alt="Engine coverage" src="https://img.shields.io/badge/engine%20coverage-99.5%25%20lines-1f7a45">
  <img alt="axe" src="https://img.shields.io/badge/axe%20WCAG%202.1%20AA-0%20violations-1f7a45">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-blue"></a>
</p>

**The Pit is a play-money prediction market inside Jira: the team bets on its own work, Jira settles every bet, and the winnings buy first pick of the work.**

The ticket says In Progress. The market says 19%. One of them was written by the person with the least reason to say "late".

[See it work](#see-it-work) · [How it works](#how-it-works) · [For judges](#for-judges) · [Evidence](#evidence) · [Run it](#run-it)

| | |
|---|---|
| Try it now, nothing to install | [The public replay](https://marc-dvci.github.io/the-pit/#/floor): the same engine and screens, with Jira played by your browser |
| Track | Apps for Software Teams, with the Best Agents bonus |
| Built with | Forge (Custom UI, KVS custom entities, Realtime, product triggers, a scheduled trigger, a Jira custom field), Jira, Rovo (an agent, a skill and four actions), MCP |
| Headline | In the demo company the room priced the payment bug below evens **6.1 days before Jira flagged it** |

> [!TIP]
> **Three minutes on a Jira site:** install, open **Apps → The Pit → Back office**, type a Scrum project key and press **Load the demo company** (13 to 18 s). On **The floor**, tap a price, place the bet, then move that work item to Done in Jira. The book settles, the payout lands, and the winner's screen arrives a few seconds later. Then ask **The Bookie** in Rovo why BRL-1 fell.

## See it work

<p align="center">
  <img src="docs/bet.gif" width="860" alt="Tapping a back price adds it to the slip; placing the bet prints a slip stamped PLACED, a demo trader answers the bet in character, and the price on the board flashes as it moves.">
</p>

| | |
|---|---|
| <img src="docs/panel.png" width="420" alt="The Pit's panel on the payment-retries bug in Jira: the room at 9/2 (19%) against Clive's 73%, an inside view of minus 54 points, and a banner saying the room fell below evens 6.1 days before Jira flagged it."> | <img src="docs/slip.png" width="420" alt="The bet slip in accumulator mode: a back on BRL-8 and a lay on BRL-4 combined into a double at 11/10, with quick stakes and the potential return."> |
| **The book on a work item.** The room against Clive's base rate, and the day the room knew. | **The slip.** Singles, or an accumulator against the house. |
| <img src="docs/win.png" width="420" alt="The winner's screen after the work item reached Done in Jira: a WINNER stamp, plus 66.67 chips paid to the wallet, and Clive's original price."> | <img src="docs/rovo.png" width="420" alt="The Bookie in Rovo chat on BRL-1, explaining that the price fell after two insider filings, which it quotes word for word, and that the room fell below evens 6.1 days before Jira flagged the work."> |
| **Settled by Jira.** Move it to Done; the winner's screen arrives in seconds. | **The Bookie in Rovo.** Quotes the filings word for word. |

## The problem

A status field changes last. It is written by the person closest to the work, who has every reason to stay hopeful in the stand-up and none to type "late" into Jira. Release managers find out at the end of the sprint what the team knew a week earlier.

Prediction markets surface that knowledge early. Siemens ran one inside a software project in 1997, and the market called the delay before the official plan did.[^1] Google ran markets internally for years; they forecast well and leaned optimistic, an effect that shrank as traders learned.[^2] Neither lived where the work does. The Pit does: every book is a Jira question, every bet settles from Jira, and the market's price is written back onto the work item.

## How it works

<p align="center">
  <img src="docs/architecture.png" width="760" alt="Architecture: Jira events and the hourly sweep, the screens and The Bookie with MCP clients all call one service. The service uses a pure engine (LMSR market maker, Clive's base rates, the oracle, the ledger), stores everything in Forge KVS with version-checked transactions, writes the Odds field, filings and results back to Jira, and pushes every change to open screens through Forge Realtime.">
</p>

Every number comes from code: the price from the market maker, the line from past Jira data, the verdict from Jira itself. The Bookie only phrases what its tools return.

**The market maker.** Each book is a logarithmic market scoring rule (Hanson's LMSR) with a closed-form "how many shares does this stake buy". The house is always the other side, so one judge alone can trade, and a thin market still moves sensibly: 50 chips on an evens book with 100 of liquidity takes it to about 70%. Prices show on the traditional fractional ladder (9/2, 4/6, evens), or as decimals or percentages for anyone who prefers to be wrong in a different notation.

**Clive, the house quant.** Clive opens every book from base rates only: how long past work items of the same type took in this project, given how old this one is and how many days are left. He knows nothing the team knows, which is his entire purpose.

**The inside view.** The gap between the room's price and Clive's line, in points. Clive's price is what your data knows; the room's is what your people know. The difference is what your team knows that your data does not.

**Settled by Jira.** Nobody marks a bet as won.

| Book | Jira settles it when |
|---|---|
| Will BRL-1 be done by Sun 13 Dec? | the work item reaches Done before the end of its due date, in the site's time zone |
| Will Brolly 2.8 ship by Fri 18 Dec? | the version is released |
| How much of Sprint 12 gets done? (ranges) | the sprint closes: done items over committed items |
| How many Highest-priority bugs this week? (ranges) | a JQL count over the window |
| Incident resolved within 60 minutes? | the incident's own timestamps; the responders cannot bet on it |
| Will anyone ever finish BRL-9? | the zombie sweep: a book on work untouched for 60 days |
| Anything else | any JQL, a threshold and a date |

A due date that moves voids the book and refunds every stake: the goalposts moved.

**Insider filings.** When the assignee bets on their own work, The Pit posts the trade on the work item as a comment within seconds. That is allowed. It is the early warning.

**What chips buy.** Chips cannot be bought and never turn into money. They buy control over work: a **bounty** on a ticket nobody wants (the house tops it up 5% a day until someone takes it), a **hot potato** (pass a ticket to a colleague with a fee; they accept it, or send it back at double, three rounds at most, and Jira reassigns only on acceptance), the **sprint draft** (sealed bids for pick order, one paid ban each, snake picks assigned in Jira), and **naming rights** to the next release for the best forecaster.

**The shop floor.** A docked slip takes singles or an **accumulator** (two to six legs at fixed odds against the house, less Clive's 10% cut, paid out to 1,000 chips). Prices flash when they move. Books show a countdown and turn to **Last call** inside 24 hours. On the demo company, one of the demo team **answers your bet** in character, so a lone judge still trades into a live room. **My bets** carries a live cash-out price. When a slip lands, the **winner's screen** arrives with the payout and Clive's original price; the wallet remembers what you have seen. The form guide ranks traders by **Brier score**, so the best forecaster wins, not the richest. And there is **Take a break**: an hour, a day or until the retro, and a break cannot be cut short.

More detail: [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

## How Atlassian is used

| Product or capability | What The Pit does with it |
|---|---|
| Forge Custom UI | The floor (global page), the book (issue panel on every work item), the back office (admin pages) |
| Jira custom field **Odds** | The market price on every work item with a book: sortable and searchable, so `project = BRL AND Odds < 50` lists what the room does not believe |
| Jira REST | Reads work items, versions, sprints and changelogs as the user; posts filings and results as the app; assigns bounties, potatoes and draft picks; renames a release for naming rights |
| Forge product triggers | Work item created and updated, version released and updated, sprint closed: each settles its books within seconds |
| Forge scheduled trigger | The hourly sweep: deadlines, bounty top-ups, expired potatoes, zombies, accumulators |
| Forge KVS custom entities | 9 entities with indexes; every chip movement commits in one version-checked transaction, so two sessions can never spend the same chip |
| Forge Realtime | Every open floor and panel moves when anyone trades or a book settles |
| Rovo agent, skill and actions | **The Bookie** quotes odds, explains moves from the filings, takes bets after Rovo's confirmation, opens books and reads the form guide |
| MCP | The same four actions as tools for any MCP client |

## The Bookie and MCP

The Bookie is a British turf accountant: dry, unhurried, never cruel. Its four actions are the service's own methods:

| Action | Verb | What it does |
|---|---|---|
| Get the odds | GET | Price, Clive's line, inside view, early warning and filings for a work item, or the open books ranked by inside view |
| Place a bet | CREATE | Bets from the agent's own wallet for the person using it; Rovo asks that person to confirm first, and an insider's agent is filed like the insider |
| Open a book | CREATE | Opens a due-date book on a work item |
| Read the form guide | GET | The calibration table |

Agents trade from wallets of their own and race on the same form guide as people, so an overconfident agent shows up as a losing trader.

## What it will not do

It takes no real money, and chips buy nothing outside the work. It opens no market on a person, only on work items, releases, sprints and counts. It never assigns work without consent: a hot potato moves only when the colleague accepts. Responders cannot bet on their own incident. Insiders may have at most 150 chips at risk on their own work, and their trades are always filed. Your own work never goes into an accumulator. A break cannot be cut short. An agent's bet waits for a person's confirmation.

## Evidence

| What | Result | How to reproduce |
|---|---|---|
| Unit and integration tests, random order | 586 pass: 231 engine, 236 adapters and views, 119 service | `npm test` |
| Browser tests on the replay, with axe-core WCAG 2.1 A and AA | 22 pass, 0 violations on the floor, slip, receipt, winner's screen, panel and back office | `npm run test:browser` |
| Coverage | engine (`src/core`) 99.5% lines, 91.6% branches; engine and service 95.0% lines, 84.0% branches | `npm run coverage` |
| Ledger | every flow in the service tests ends with the books balanced to the penny | `npm test -- service engagement` |
| Property tests | LMSR prices stay positive and sum to one; a stake buys exactly what it is charged for; selling straight back returns what was paid | `npm test -- lmsr` |

Measured live on the demo site with Rovo, 11 December 2026:

| Moment | Time |
|---|---|
| Load the demo company: release, 2 sprints, 18 work items, 10 days of trading, odds on every item | 13 to 18 s over two runs |
| Place a bet, receipt printed, the demo team answers | 3.2 s |
| The same price moving in a second open window | 0.3 s after the receipt |
| Work item moved to Done, book settled and commented on in Jira | 2.3 s |
| Work item moved to Done, winner's screen on the open floor | 4.7 to 8.1 s |
| The Bookie in Rovo: odds and filings for a work item | 21.5 s |
| The Bookie: bet requested, Rovo's confirmation card shown | 5.4 s |

## Claims and where they are tested

| Claim | Code | Test |
|---|---|---|
| A stake buys exactly the shares it is charged for | [src/core/lmsr.ts](src/core/lmsr.ts) | [tests/lmsr.test.ts](tests/lmsr.test.ts) "charges exactly the stake for the shares it quotes" |
| Clive prices from past Jira work only | [src/core/house.ts](src/core/house.ts), [src/app/lines.ts](src/app/lines.ts) | [tests/house.test.ts](tests/house.test.ts), [tests/lines.test.ts](tests/lines.test.ts) |
| Jira settles every book; a moved due date voids it | [src/core/oracle.ts](src/core/oracle.ts), [src/app/pit.ts](src/app/pit.ts) | [tests/service.test.ts](tests/service.test.ts) "settlement by Jira" |
| An insider's trade is filed on the work item | [src/core/copy.ts](src/core/copy.ts) `filingText` | [tests/service.test.ts](tests/service.test.ts) |
| The books balance to the penny | [src/core/ledger.ts](src/core/ledger.ts) | [tests/ledger.test.ts](tests/ledger.test.ts), `audit()` in every service flow |
| Accumulators: fixed odds, a lost leg loses, a void leg drops out | [src/core/acca.ts](src/core/acca.ts) | [tests/acca.test.ts](tests/acca.test.ts), [tests/engagement.test.ts](tests/engagement.test.ts) |
| A break blocks bets and cannot be cut short | [src/app/pit.ts](src/app/pit.ts) `coolOff` | [tests/engagement.test.ts](tests/engagement.test.ts) "taking a break" |
| The demo team answers only on demo books, never for agents | [src/app/pit.ts](src/app/pit.ts) `roomAnswers` | [tests/engagement.test.ts](tests/engagement.test.ts) "the room answers" |
| Two sessions cannot spend the same chip | [src/forge/store.ts](src/forge/store.ts) | [tests/forge-store.test.ts](tests/forge-store.test.ts) |
| Every screen passes axe WCAG 2.1 AA | [src/frontend](src/frontend) | [e2e/a11y.spec.ts](e2e/a11y.spec.ts) |

> [!IMPORTANT]
> What is real: the Forge app, its Jira triggers, the KVS ledger, Realtime, the Odds field and The Bookie run on a live Jira site with Rovo. Brolly, the umbrella company, its work items and its four traders are the demo company the back office loads.

## Run it

**The replay, no keys:** open the [public replay](https://marc-dvci.github.io/the-pit/#/floor), or run it locally with Node 24:

```
npm ci
npm run dev          # http://127.0.0.1:4190/#/floor
```

**The replay in Docker:**

```
docker compose up --build      # http://127.0.0.1:8080/#/floor
```

**The Forge app on your own site** (Forge CLI, a Jira Software site, a Scrum project):

```
npm ci
npm run build
forge register
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira -e development
```

Then open **Apps → The Pit → Back office** and load the demo company into the Scrum project.

**Checks:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run coverage`, `npm run test:browser`, `npm run manifest`.

## Layout

| Path | What |
|---|---|
| `src/core` | The engine, pure TypeScript: LMSR, odds, ledger, Clive, oracle, trades, accumulators, rewards, draft, scoring, copy |
| `src/app` | The service, the ports to Jira and storage, views, the demo company, the in-memory Jira and store |
| `src/forge` | Forge adapters: KVS store, Jira REST, the demo loader |
| `src/index.ts` | Resolver, triggers, the hourly sweep, Rovo and MCP actions |
| `src/frontend` | React screens: the floor, the book, the slip, the back office, the replay |
| `manifest.yml`, `prompts/` | Forge modules, The Bookie's prompt and skill |
| `tests`, `e2e` | Vitest suites; Playwright and axe on the replay |

## Licence

[MIT](LICENSE). Fonts are from Fontsource under the SIL Open Font Licence.

[^1]: Ortner, *Forecasting Markets: An Industrial Application*, Siemens, 1997–98. https://typeset.io/pdf/forecasting-markets-an-industrial-application-prmncmh6lp.pdf
[^2]: Cowgill and Zitzewitz, *Corporate Prediction Markets: Evidence from Google, Ford, and Firm X*, Review of Economic Studies, 2015. https://business.columbia.edu/sites/default/files-efs/pubfiles/25925/CowgillCorporatePredictionMarkets.pdf
