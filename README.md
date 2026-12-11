<p align="center">
  <img src="docs/hero.png" width="860" alt="The Pit's floor inside Jira: Clive's nap on BRL-1 with the commentator's call, an odds board of work items with back and lay prices, Clive the house quant's base-rate line, the inside view in points, and a docked bet slip.">
</p>

<h1 align="center">The Pit</h1>

<p align="center">
  <a href="https://github.com/Marc-Dvci/the-pit/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Marc-Dvci/the-pit/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/Marc-Dvci/the-pit/actions/workflows/codeql.yml"><img alt="CodeQL" src="https://github.com/Marc-Dvci/the-pit/actions/workflows/codeql.yml/badge.svg"></a>
  <img alt="Tests" src="https://img.shields.io/badge/tests-601%20unit%20%2B%2022%20browser-1f7a45">
  <img alt="Engine coverage" src="https://img.shields.io/badge/engine%20coverage-99.5%25%20lines-1f7a45">
  <img alt="axe" src="https://img.shields.io/badge/axe%20WCAG%202.1%20AA-0%20violations-1f7a45">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-blue"></a>
</p>

**The Pit is a play-money prediction market inside Jira: the team bets on its own work, Jira settles every bet, and the winnings buy first pick of the work.**

The ticket says In Progress. The market says 19%. One of them was written by the person with the least reason to say "late".

[For judges](#for-judges) · [See it work](#see-it-work) · [How it works](#how-it-works) · [Evidence](#evidence) · [Run it](#run-it)

| | |
|---|---|
| Try it now, nothing to install | [The public replay](https://marc-dvci.github.io/the-pit/#/floor): the same engine and screens, with Jira played by your browser |
| Track | Apps for Software Teams, with the Best Agents bonus |
| Built with | Forge (Custom UI, KVS custom entities, Realtime, product triggers, a scheduled trigger, a Jira custom field), Jira, Rovo (an agent, a skill and four actions), MCP |
| Headline | In the demo company, the room priced the payment bug below evens **6.1 days before the work was flagged in Jira**; on your own project the same measure reads your Jira changelog |
| Install on your own site | [Install The Pit on a Jira site](https://developer.atlassian.com/console/install/9c430418-abc4-4ba7-8c93-002d450448de?signature=AYABeGp9oLXrYulUKUPkF0W8PRMAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBH0karYAEbg2dckiRx77iIgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDG8Y%2FmHyemlzy0H6RgIBEIA7IpgVDQtYSFXxC10F6Uc62mCXVGXzFT9s1vR42hLozpmymrdsp1id7skm7qVOWafSJu4B5HCt3T2imlcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF5AJQyHTdhar7HaY%2F9IYGJAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMfo%2FDkgBPxC1xExrjAgEQgDtUmMtQpDm5DrbTBVDQj3G02uSzfX0nYF9DZAqqF6O0tFABugnyx937pjwXDfj8T3Uaq2iv%2BZevq%2FI0XgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAcPRvIp4wOLxkfaIahgw2EIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwozAImCN%2F0hIswaAMCARCAO20yq8yIsFN6TCdFMSEWyVdhJkzkHQbgTmtlGLp6tGJIuD5QyHbQlsAsPulRqQ1EEpAsnbbQ%2FNUVJLN6AgAAAAAMAAAQAAAAAAAAAAAAAAAAAIspoWAqyIKuTG1NquGHFp3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKYA99AS8amYOlO7PgsQ9BEI0M9Mg5Rqgk%2F3qQvkLvMkiyXoaudT0UKT2uqzs%2BMNNsbvaSWjJ4yT9ZmfAvgm%2ByoY2A%3D&product=jira), then load the demo company from the back office |

> [!TIP]
> **Three minutes on a Jira site:** install, open **Apps → The Pit → Back office**, type a Scrum project key and press **Load the demo company** (14 to 20 s). On **The floor**, tap a price, place the bet, then move that work item to Done in Jira. The book settles, the payout lands, and the winner's screen arrives a few seconds later. Then ask **The Bookie** in Rovo why BRL-1 fell.

## For judges

<!-- judges:start -->
| Criterion | Where to look |
|---|---|
| Technological implementation | Forge modules in [manifest.yml](https://github.com/Marc-Dvci/the-pit/blob/main/manifest.yml) (Custom UI page, issue panel, admin pages, the Odds custom field, product and scheduled triggers, nine KVS entities, Rovo agent, skill, four actions, `rovo:mcp`). The market maker [`sharesFor`](https://github.com/Marc-Dvci/the-pit/blob/main/src/core/lmsr.ts#L54-L64); version-checked commits [`commit`](https://github.com/Marc-Dvci/the-pit/blob/main/src/forge/store.ts#L239-L256); settlement from Jira events [`onIssueChanged`](https://github.com/Marc-Dvci/the-pit/blob/main/src/app/pit.ts#L1071-L1111); the Rovo and MCP actions [src/index.ts](https://github.com/Marc-Dvci/the-pit/blob/main/src/index.ts). |
| Design | The floor [`Floor`](https://github.com/Marc-Dvci/the-pit/blob/main/src/frontend/components/Floor.tsx#L46-L405), the docked slip [SlipDock.tsx](https://github.com/Marc-Dvci/the-pit/blob/main/src/frontend/components/SlipDock.tsx), the winner's screen [Celebrate.tsx](https://github.com/Marc-Dvci/the-pit/blob/main/src/frontend/components/Celebrate.tsx); 22 Playwright tests with axe in [e2e/](https://github.com/Marc-Dvci/the-pit/blob/main/e2e); the voice in [copy.ts](https://github.com/Marc-Dvci/the-pit/blob/main/src/core/copy.ts), including the commentator [`raceCall`](https://github.com/Marc-Dvci/the-pit/blob/main/src/core/copy.ts#L95-L106). |
| Potential impact | [The problem](#the-problem) with its sources; the early warning against Jira's flag [`earlyWarning`](https://github.com/Marc-Dvci/the-pit/blob/main/src/app/pit.ts#L433-L445); the Odds field written back to every work item with a book [`setOdds`](https://github.com/Marc-Dvci/the-pit/blob/main/src/forge/jira.ts#L258-L267), so JQL can sort by what the room believes. |
| Innovation | Clive's base-rate line [`dueLine`](https://github.com/Marc-Dvci/the-pit/blob/main/src/core/house.ts#L22-L71) against the room's price; the inside view [`insideView`](https://github.com/Marc-Dvci/the-pit/blob/main/src/core/house.ts#L205-L216); insider filings posted on the work item [`filingText`](https://github.com/Marc-Dvci/the-pit/blob/main/src/core/copy.ts#L27-L49); chips that buy work, never money, in [rewards.ts](https://github.com/Marc-Dvci/the-pit/blob/main/src/core/rewards.ts). |
| Presentation | [See it work](#see-it-work), [Evidence](#evidence) with the command behind every figure, the [public replay](https://marc-dvci.github.io/the-pit/#/floor), and a recorded MCP session in [docs/MCP.md](docs/MCP.md). |
<!-- judges:end -->

The demo company's numbers on BRL-1, the payment bug, after a fresh load: the room at **9/2 (19%)**, Clive at **73%**, an inside view of **−54 points**, and the room below evens **6.1 days** before Jira's flag. `project = BRL AND Odds < 50` lists it. BRL-1 and BRL-7 are assigned to you, so your trades on them are filed.

## See it work

<p align="center">
  <img src="docs/bet.gif" width="860" alt="Tapping a back price adds it to the slip; placing the bet prints a slip stamped PLACED, a demo trader answers the bet in character, and the price on the board flashes as it moves.">
</p>

| | |
|---|---|
| <img src="docs/panel.png" width="420" alt="The Pit's panel on the payment-retries bug in Jira: the room at 9/2 (19%) against Clive's 73%, an inside view of minus 54 points, the commentator calling it drifting like a shopping trolley, and a banner saying the room fell below evens 6.1 days before Jira flagged it."> | <img src="docs/slip.png" width="420" alt="The bet slip in accumulator mode: a back on BRL-8 and a lay on BRL-4 combined into a double at 11/10, with quick stakes and the potential return."> |
| **The book on a work item.** The room against Clive's base rate, the commentator's call, and the day the room knew. | **The slip.** Singles, or an accumulator against the house. |
| <img src="docs/win.png" width="420" alt="The winner's screen after the work item reached Done in Jira: a WINNER stamp, plus 65.71 chips paid to the wallet, and Clive's original price."> | <img src="docs/rovo.png" width="420" alt="The Bookie in Rovo chat on BRL-1, explaining that the price fell after Priya's insider filing, which it quotes word for word, and that the room fell below evens 6.1 days before Jira flagged the work."> |
| **Settled by Jira.** Move it to Done; the winner's screen arrives in seconds. | **The Bookie in Rovo.** Quotes the filing word for word. |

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

**The inside view.** The gap, in points, between the room's price and Clive's line, on the outcome where they disagree most. Clive's price is what your data knows; the room's is what your people say with their chips. The difference is what your team knows that your data does not.

**Settled by Jira.** Nobody marks a bet as won.

| Book | Jira settles it when |
|---|---|
| Will BRL-1 be done by Sun 13 Dec? | the work item reaches Done before the end of its due date, in the site's time zone |
| Will Brolly 2.8 ship by Fri 18 Dec? | the version is released |
| How much of Sprint 12 gets done? (ranges) | the sprint closes: done items over committed items |
| How many Highest-priority bugs this week? (ranges) | a JQL count over the window |
| Incident resolved within 60 minutes? (an Incident work item, or the label `incident`) | the incident's own timestamps; the responders cannot bet on it |
| Will anyone ever finish BRL-9? | the zombie sweep opens a book on work untouched for 60 days (the demo company opens one on BRL-9) |
| Anything else | any JQL, a threshold and a date |

A due date that moves voids the book and refunds every stake: a stewards' enquiry, because the goalposts moved.

**Insider filings.** When an insider (the current or a former assignee) bets on the work, The Pit posts the trade on the work item as a comment within seconds. That is allowed. It is the early warning.

**What chips buy.** Chips cannot be bought and never turn into money. They buy control over work: a **bounty** on a ticket nobody wants (the house tops it up 5% of the stake a day, up to the stake again), a **hot potato** (pass a ticket to a colleague with a fee; they accept it, or send it back at double, three rounds at most, and Jira reassigns only on acceptance), the **sprint draft** (sealed bids for pick order, one paid ban each, snake picks assigned in Jira), and **naming rights** to the next release for the best forecaster with at least three settled books.

**The shop floor.** A docked slip takes singles or an **accumulator** (two to six legs at fixed odds against the house, less Clive's 10% cut, paid out to 1,000 chips). Prices flash when they move. Books show a countdown and turn to **Last call** inside 24 hours. Every two-way book carries **the call**, a line of racing commentary on how far its price has travelled since it opened: BRL-1 "is drifting like a shopping trolley, out from 4/11 to 9/2. The ticket still says In Progress." On the demo company, one of the demo team **answers your bet** in character, so a lone judge still trades into a live room. **My bets** carries a live cash-out price. When a slip lands, the **winner's screen** arrives with the payout and Clive's original price; the wallet remembers what you have seen. The form guide ranks traders by **Brier score**, so the best forecaster wins, not the richest. And there is **Take a break**: an hour, a day or until the retro, and a break cannot be cut short.

More detail: [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

## How Atlassian is used

| Product or capability | What The Pit does with it |
|---|---|
| Forge Custom UI | The floor (global page), the book (issue panel on every work item), the back office (admin pages) |
| Jira custom field **Odds** | The market price on every work item with a book: sortable and searchable, so `project = BRL AND Odds < 50` lists what the room does not believe |
| Jira REST | Reads work items, versions, sprints and changelogs as the user; posts filings and results as the app; assigns bounties, potatoes and draft picks; renames a release for naming rights |
| Forge product triggers | Work item created and updated, version released and updated, sprint closed: each settles its books within seconds |
| Forge scheduled trigger | The hourly sweep: deadlines, bounty top-ups, expired potatoes, zombies, accumulators |
| Forge KVS custom entities | 9 entities with indexes; wallet, position and book writes commit together under version checks, so two sessions cannot spend the same chip |
| Forge Realtime | Every open floor and panel moves when anyone trades or a book settles |
| Rovo agent, skill and actions | **The Bookie** quotes odds, explains moves from the filings, takes bets after Rovo's confirmation, opens books and reads the form guide |
| MCP | The same four actions as tools for any MCP client, through `rovo:mcp`: [docs/MCP.md](docs/MCP.md) |

## The Bookie and MCP

The Bookie is a British turf accountant: dry, unhurried, never cruel. Its four actions are the service's own methods:

| Action | Verb | What it does |
|---|---|---|
| Get the odds | GET | Price, Clive's line, inside view, early warning and filings for a work item, or the open books ranked by inside view |
| Place a bet | CREATE | Bets from the agent's own wallet for the person using it; Rovo asks that person to confirm first, and an insider's agent is filed like the insider |
| Open a book | CREATE | Opens a due-date book on a work item |
| Read the form guide | GET | The calibration table |

Agents trade from wallets of their own and sit on the same form guide as people, ranked by the same Brier score. The MCP endpoint, how to connect and a recorded session are in [docs/MCP.md](docs/MCP.md).

## What it will not do

It takes no real money, and chips buy nothing outside the work. It opens no market on a person, only on work items, releases, sprints and counts. It never assigns work without consent: a hot potato moves only when the colleague accepts. Responders cannot bet on their own incident. Insiders may have at most 150 chips at risk on their own work, and their trades are always filed. Your own work never goes into an accumulator. A break cannot be cut short. An agent's bet waits for a person's confirmation.

## Evidence

| What | Result | How to reproduce |
|---|---|---|
| Unit and integration tests, random order | 601 pass: 239 engine, 241 adapters and views, 121 service | `npm test` |
| Browser tests on the replay, with axe-core WCAG 2.1 A and AA | 22 pass; six screens (floor, slip, receipt, winner's screen, panel, back office) with 0 violations | `npm run test:browser` |
| Coverage | engine (`src/core`) 99.5% lines, 91.7% branches; engine and service 95.0% lines, 84.1% branches | `npm run coverage` |
| Ledger | every service test flow ends with the books balanced to the penny | `npm test -- service engagement` |
| Property tests | LMSR prices stay positive and sum to one; a stake buys exactly what it is charged for; selling straight back returns what was paid | `npm test -- lmsr` |

Measured live on the production install, on a Jira site with Rovo, 11 December 2026, each run on a fresh demo load:

| Moment | Time |
|---|---|
| Load the demo company: release, 2 sprints, 18 work items, 10 days of trading, odds on every item | 14.3 to 20.4 s over 11 runs |
| Open the floor | 3.4 to 4.3 s |
| Place a bet: receipt printed, the demo team's answer on it | 1.9 to 2.4 s |
| The same price moving in a second open window | 0.0 to 0.3 s after the receipt |
| Work item moved to Done: book settled and the result commented in Jira | 2.6 to 3.2 s |
| Work item moved to Done: winner's screen on the open floor | 4.7 to 6.0 s over six runs |
| The Bookie in Rovo: odds, Clive's line, early warning and the filing for BRL-1 | 21.4 s |
| The Bookie: bet requested, Rovo's confirmation card shown | 5.3 s; bet placed and filed after the confirmation |
| MCP client over the Atlassian MCP server: `initialize`, `tools/list` (4 tools), `pit-quote` on BRL-1 | 133 to 145 ms, 450 to 573 ms, 3.6 to 4.6 s |

## Claims and where they are tested

| Claim | Code | Test |
|---|---|---|
| A stake buys exactly the shares it is charged for | [src/core/lmsr.ts](src/core/lmsr.ts) | [tests/lmsr.test.ts](tests/lmsr.test.ts) "charges exactly the stake for the shares it quotes" |
| Clive prices from past Jira work only | [src/core/house.ts](src/core/house.ts), [src/app/lines.ts](src/app/lines.ts) | [tests/house.test.ts](tests/house.test.ts), [tests/lines.test.ts](tests/lines.test.ts) |
| Jira settles every book; a moved due date voids it | [src/core/oracle.ts](src/core/oracle.ts), [src/app/pit.ts](src/app/pit.ts) | [tests/service.test.ts](tests/service.test.ts) "settlement by Jira" |
| An insider's trade is filed on the work item | [src/core/copy.ts](src/core/copy.ts) `filingText` | [tests/service.test.ts](tests/service.test.ts) |
| The books balance to the penny | [src/core/ledger.ts](src/core/ledger.ts) | [tests/ledger.test.ts](tests/ledger.test.ts), `audit()` at the end of every service test flow |
| Accumulators: fixed odds, a lost leg loses, a void leg drops out | [src/core/acca.ts](src/core/acca.ts) | [tests/acca.test.ts](tests/acca.test.ts), [tests/engagement.test.ts](tests/engagement.test.ts) |
| A break blocks bets and cannot be cut short | [src/app/pit.ts](src/app/pit.ts) `coolOff` | [tests/engagement.test.ts](tests/engagement.test.ts) "taking a break" |
| The demo team answers only on demo books, never for agents | [src/app/pit.ts](src/app/pit.ts) `roomAnswers` | [tests/engagement.test.ts](tests/engagement.test.ts) "the room answers" |
| Two sessions cannot spend the same chip | [src/forge/store.ts](src/forge/store.ts) | [tests/forge-store.test.ts](tests/forge-store.test.ts) |
| The commentator calls each two-way book from its first price, quoting the Jira status when the price runs away | [src/core/copy.ts](src/core/copy.ts) `raceCall` | [tests/misc.test.ts](tests/misc.test.ts), [tests/service.test.ts](tests/service.test.ts) "has the commentator call Clive's nap" |
| Jira's flag dates from its latest spell, so a reload measures the same early warning | [src/forge/jira.ts](src/forge/jira.ts) `flaggedAt` | [tests/forge-jira.test.ts](tests/forge-jira.test.ts) "dates a flag that was cleared and raised again" |
| Six screens of the replay pass axe WCAG 2.1 A and AA | [src/frontend](src/frontend) | [e2e/a11y.spec.ts](e2e/a11y.spec.ts) |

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
| `docs/` | How it works, the MCP session, privacy and terms, the README images |
| `tests`, `e2e` | Vitest suites; Playwright and axe on the replay |

## Licence

[MIT](LICENSE). Fonts are from Fontsource under the SIL Open Font Licence.

[^1]: Ortner, *Forecasting Markets: An Industrial Application*, Siemens, 1997–98. https://typeset.io/pdf/forecasting-markets-an-industrial-application-prmncmh6lp.pdf
[^2]: Cowgill and Zitzewitz, *Corporate Prediction Markets: Evidence from Google, Ford, and Firm X*, Review of Economic Studies, 2015. https://business.columbia.edu/sites/default/files-efs/pubfiles/25925/CowgillCorporatePredictionMarkets.pdf
