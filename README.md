<p align="center">
  <a href="https://youtu.be/pkfTuw-hJTk"><img src="docs/film.jpg" width="860" alt="The Pit film, 2:58: a betting shop inside Jira, recorded live on the production install. Click to watch on YouTube."></a>
</p>

<p align="center"><a href="https://youtu.be/pkfTuw-hJTk">Watch the 2:58 film on YouTube</a></p>

<h1 align="center">The Pit</h1>

<p align="center">
  <a href="https://github.com/Marc-Dvci/the-pit/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Marc-Dvci/the-pit/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/Marc-Dvci/the-pit/actions/workflows/codeql.yml"><img alt="CodeQL" src="https://github.com/Marc-Dvci/the-pit/actions/workflows/codeql.yml/badge.svg"></a>
  <img alt="Tests" src="https://img.shields.io/badge/tests-718%20unit%20%2B%2029%20browser-1f7a45">
  <img alt="Engine coverage" src="https://img.shields.io/badge/engine%20coverage-99.5%25%20lines-1f7a45">
  <img alt="axe" src="https://img.shields.io/badge/axe%20WCAG%202.1%20AA-0%20violations-1f7a45">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-blue"></a>
</p>

**The Pit is a play-money prediction market inside Jira: the team bets free chips on its own work, Jira settles every bet, and the tickets nobody believes in make the morning paper.**

I tested change-management controls in IT audits at a bank's technology practice. Audits run on status fields. I have questions about status fields.

[For judges](#for-judges) · [See it work](#see-it-work) · [The problem](#the-problem) · [How it works](#how-it-works) · [Evidence](#evidence) · [Run it](#run-it)

| | |
|---|---|
| Film | [2:58 on YouTube](https://youtu.be/pkfTuw-hJTk), recorded live in Jira |
| Try it now, nothing to install | [This morning's front page](https://marc-dvci.github.io/the-pit/#/paper) and [the floor](https://marc-dvci.github.io/the-pit/#/floor): the same engine and screens, with Jira played by your browser |
| For | Release managers and engineering leads, who hear last |
| The stakes | Chips, which are free and worth nothing in money. They buy work: [what a chip is worth](#what-a-chip-is-worth) |
| Track | Apps for Software Teams, with the Best Agents bonus |
| Built with | Forge (Custom UI, KVS custom entities, Realtime, product triggers, a scheduled trigger, a Jira custom field, a dashboard gadget), Jira, Rovo (an agent, a skill and six actions), MCP |
| The problem, measured | On 16 public Jiras, **93%** of 6,228 tickets that did not meet their first due date showed no warning the day before |
| The house line, measured | On 4,109 real tickets he had not seen, Clive scores **0.22** where a coin scores 0.25 and the due date, taken at its word, 0.63 |
| Install on your own site | [Install The Pit on a Jira site](https://developer.atlassian.com/console/install/9c430418-abc4-4ba7-8c93-002d450448de?signature=AYABeGp9oLXrYulUKUPkF0W8PRMAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBH0karYAEbg2dckiRx77iIgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDG8Y%2FmHyemlzy0H6RgIBEIA7IpgVDQtYSFXxC10F6Uc62mCXVGXzFT9s1vR42hLozpmymrdsp1id7skm7qVOWafSJu4B5HCt3T2imlcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF5AJQyHTdhar7HaY%2F9IYGJAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMfo%2FDkgBPxC1xExrjAgEQgDtUmMtQpDm5DrbTBVDQj3G02uSzfX0nYF9DZAqqF6O0tFABugnyx937pjwXDfj8T3Uaq2iv%2BZevq%2FI0XgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAcPRvIp4wOLxkfaIahgw2EIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwozAImCN%2F0hIswaAMCARCAO20yq8yIsFN6TCdFMSEWyVdhJkzkHQbgTmtlGLp6tGJIuD5QyHbQlsAsPulRqQ1EEpAsnbbQ%2FNUVJLN6AgAAAAAMAAAQAAAAAAAAAAAAAAAAAIspoWAqyIKuTG1NquGHFp3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKYA99AS8amYOlO7PgsQ9BEI0M9Mg5Rqgk%2F3qQvkLvMkiyXoaudT0UKT2uqzs%2BMNNsbvaSWjJ4yT9ZmfAvgm%2ByoY2A%3D&product=jira), then load the demo company from the back office |

> [!TIP]
> **Three minutes on a Jira site:** install, open **Apps → The Pit → Back office**, type the key of an empty Scrum project, team-managed or company-managed, and press **Load the demo company** (14 to 28 s). Open **The Late Edition**, flag a ticket, and look at it in Jira. Then tap a price on **The floor**, place the bet and move that work item to Done. Jira settles it and the winner's screen arrives. Finally ask **The Bookie** in Rovo: "What should I chase before stand-up?" Then [open the books on your own project](#on-your-own-jira), where the tickets are less funny.

## For judges

<!-- judges:start -->
| Criterion | Where to look |
|---|---|
| Technological implementation | Forge modules in [manifest.yml](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/manifest.yml): global page, issue panel, dashboard gadget, admin pages, the Odds custom field, product and scheduled triggers, nine KVS entities, a Rovo agent, skill and six actions, `rovo:mcp`. The market maker [`sharesFor`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/lmsr.ts#L57-L67); version-checked commits [`commit`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/forge/store.ts#L239-L256); settlement from Jira events [`onIssueChanged`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/app/pit.ts#L1344-L1384); Jira's flag raised as the person asking [`raiseFlag`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/app/pit.ts#L589-L611); the Rovo and MCP actions [src/index.ts](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/index.ts). |
| Design | One loop, from doubt to flag to settlement: the front page [Paper.tsx](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/frontend/components/Paper.tsx), the floor [`Floor`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/frontend/components/Floor.tsx#L48-L456), the slip [SlipDock.tsx](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/frontend/components/SlipDock.tsx), the winner's screen [Celebrate.tsx](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/frontend/components/Celebrate.tsx); 29 Playwright tests with axe in [e2e/](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/e2e); the voice in [copy.ts](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/copy.ts) and [paper.ts](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/paper.ts). |
| Potential impact | [The problem](#the-problem), measured on 16 public Jiras; any project opens its books in one click [`openShop`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/app/pit.ts#L908-L996); [Clive on real tickets](#clive-on-real-tickets), with the method in [backtest.mjs](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/scripts/backtest.mjs); what to chase and who to ask [`frontPage`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/paper.ts#L253-L344); the Odds field written back to every work item with a book [`setOdds`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/forge/jira.ts#L361-L370), so JQL can sort by what the room believes. |
| Innovation | The gap between the room's price and Clive's base-rate line [`dueLine`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/house.ts#L44-L99), [`insideView`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/house.ts#L233-L244); insider trades filed on the work item as the early warning [`filingText`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/copy.ts#L30-L52); a newspaper written by rules from the live books [`headline`](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/paper.ts#L136-L148); chips that buy work, never money, in [rewards.ts](https://github.com/Marc-Dvci/the-pit/blob/v1.0.1/src/core/rewards.ts). |
| Presentation | The film at the top, [See it work](#see-it-work), [Evidence](#evidence) with the command behind every figure, the [public replay](https://marc-dvci.github.io/the-pit/#/paper), and a recorded MCP session in [docs/MCP.md](docs/MCP.md). |
<!-- judges:end -->

The demo company's numbers on BRL-1, the payment bug, after a fresh load: the room at **9/2 (19%)**, Clive at **73%**, an inside view of **−54 points**, and the room below evens **6.1 days** before Jira's flag. `project = BRL AND Odds < 50` lists it. BRL-1 and BRL-7 are assigned to you, so your trades on them are filed. Welcome to the other side of the insider filing.

## See it work

<p align="center">
  <img src="docs/flag.gif" width="860" alt="The Late Edition on a Jira dashboard. The cursor presses Flag it in Jira on BRL-4; the button says Telling Jira, then the ticket leaves the column and a line reads: Stop press. BRL-4 has been flagged. The paper takes full credit.">
</p>

<p align="center">
  <img src="docs/bet.gif" width="860" alt="Tapping a back price adds it to the slip; placing the bet prints a slip stamped PLACED, a demo trader answers the bet in character, and the price on the board flashes as it moves.">
</p>

| | |
|---|---|
| <img src="docs/flagged.png" width="420" alt="The comment on BRL-4 in Jira, from The Pit: FLAG RAISED by Marc Donovici. The room has this at 33%, against Clive's 47%. Dev, who has worked on it, laid 35 chips against it. Jira says To Do. It was never going to bring this up itself."> | <img src="docs/rovo.png" width="420" alt="The Bookie in Rovo chat, asked what to chase before stand-up: BRL-4 at 33%, ask Dev; BRL-5 at 53%, ask Priya; Brolly 2.8 at 28% to ship on time; and an offer to put a flag on either."> |
| **One click from the paper.** Jira's own flag goes up, with the odds and who laid it in a comment. | **The Bookie in Rovo.** Ask what to chase before stand-up. It reads you the paper. |
| <img src="docs/panel.png" width="420" alt="The Pit's panel on the payment-retries bug in Jira: the room at 9/2 (19%) against Clive's 73%, an inside view of minus 54 points, the commentator calling it drifting like a shopping trolley, and a banner saying the room fell below evens 6.1 days before Jira flagged it."> | <img src="docs/win.png" width="420" alt="The winner's screen after the work item reached Done in Jira: a WINNER stamp, the chips paid to the wallet, and Clive's original price."> |
| **The book on a work item.** The room against Clive, the commentator's call, and the day the room knew. | **Settled by Jira.** Move it to Done and collect. Clive is fine. He would like that known. |

## The problem

A status field is written by the person with the least reason to say late. So it changes last, and whoever runs the release finds out on Friday what the team knew on Monday.

I measured how last. The Public Jira Dataset holds the full change history of 2.7 million work items on 16 public Jiras.[^1] In it, 9,646 tickets were given a first due date between a day and six months ahead, and 3,418 were done by it. Of the other 6,228, **93% showed nothing in Jira the day before**: no flag, no blocked status, no moved date. A week out, among the 3,799 dated that far ahead, it was the same 93%.

<p align="center">
  <img src="docs/silence.png" width="760" alt="93% of 6,228 tickets that did not meet their first due date showed no warning in Jira the day before: no flag, no blocked status, no moved date. One mark per ticket; 430 in red said something.">
</p>

A market gives the people closest to the work an easy way to say it early. Nobody has to stand up and announce "late". They put ten chips on it. Siemens ran one inside a software project in 1997, and it called the delay before the official plan did.[^2] Google ran them internally for years; they forecast well and leaned optimistic.[^3] The Pit puts one where the work is, and hires a bookmaker who leans the other way.

## How it works

<p align="center">
  <img src="docs/architecture.png" width="760" alt="Architecture: Jira events and the hourly sweep, the screens with the Late Edition gadget, and The Bookie with MCP clients all call one service. The service uses a pure engine (LMSR market maker, Clive's base rates, the oracle, the ledger), stores everything in Forge KVS with version-checked transactions, writes the Odds field, flags, filings and results back to Jira, and pushes every change to open screens through Forge Realtime.">
</p>

Every number comes from code: the price from the market maker, the line from past Jira data, the verdict from Jira itself. The Bookie only phrases what its tools return, and the paper is written by rules.

**The market maker** is a logarithmic market scoring rule (Hanson's LMSR), solved for "how many shares does this stake buy". The house is always the other side, so a single judge can trade, and a thin market still moves sensibly: 50 chips on an evens book with 100 of liquidity takes it to about 70%. Prices show on the traditional fractional ladder with the percentage underneath, or as decimals for anyone who prefers to be wrong in a different notation.

**Clive, the house quant,** opens every book from two records in Jira: how long finished work of the same type took, and how often its past due dates were kept. He knows nothing the team knows, which is his entire purpose. [Evidence](#clive-on-real-tickets) has his results on real tickets. He is no longer invited to planning.

**The inside view** is the gap, in points, between the room and Clive. Clive's price is what your data knows; the room's is what your people will put chips behind. The difference is the part nobody has typed into Jira.

**The Late Edition** prints the floor as a tabloid front page, as a tab in the app and a gadget on any Jira dashboard. *Jira has not heard* lists the work the room doubts with no flag on it, and who to ask: the person who laid it. One button raises Jira's flag as you, with the reasons in a comment. The rest of the page covers release weather ("outbreaks of scope"), deaths in the backlog, and Clive's corrections.

**Insider filings.** When the current or a former assignee bets on the work, The Pit posts the trade on the work item within seconds. Elsewhere, that is a crime. In Jira, it is the first honest status update. Only Jira can settle a bet, and an insider can have 150 chips at risk at most.

**Settled by Jira.** Nobody marks a bet as won.

| Book | Jira settles it when |
|---|---|
| Will BRL-1 be done by its due date? | the work item reaches Done before the end of that day, in the site's time zone |
| Will Brolly 2.8 ship on time? | the version is released |
| How much of Sprint 12 gets done? (ranges) | the sprint closes: done items over committed items |
| How many Highest-priority bugs this week? (ranges) | a JQL count over the window |
| Incident resolved within 60 minutes? (an Incident work item, or the label `incident`) | the incident's own timestamps; its responders cannot bet on it |
| Will anyone ever finish BRL-9? | the zombie sweep opens a book on work untouched for 60 days |
| Anything else | any JQL, a threshold and a date |

A due date that moves voids the book and refunds every stake: a stewards' enquiry, because the goalposts moved.

### What a chip is worth

In money, nothing. Nobody can buy chips, sell them or get a pint with them. Everyone walks in to 1,000, gets 500 more each Monday, and holds 2,500 at most.

On a bet, the price is a probability: at 25%, ten chips come back as about 35 if it happens. Being right early pays best. Being right at the retro pays nothing.

At work, chips buy work:

| What you buy | What you get |
|---|---|
| A **bounty** | Your chips on the ticket nobody wants. The house adds 5% a day, until somebody gives in or the pot has doubled. |
| A **hot potato** | A colleague takes a ticket off your hands for a fee, if they accept. They can also send it back at double. |
| The **sprint draft** | Sealed bids for first pick of the next sprint, and a ban on the ticket you dread. Picks are assigned in Jira. |

One privilege is not for sale: the best forecaster by Brier score names the next release. It goes on the real release in Jira, so choose something your mother may see.

### On your own Jira

Press **Open the books** on the floor or in the back office and choose a project. Every open work item with a due date gets a book, with the next dated releases and the running sprint; work in the sprint with no date of its own closes when the sprint does. Clive sets the opening prices from what your team has finished before. He will try to be kind.

To see the book on a work item, press **View app actions** under its title, then **The Pit**. Jira keeps it there from then on. In the demo project it is already open on every one.

After that, new work joins as it is dated, triggers settle it, and the hourly sweep opens a watch on anything untouched for 60 days. **Open another book** takes any question JQL can answer. **Shut the shop** in the back office clears every book and chip, and leaves your tickets as they were.

More detail, including accumulators, the draft and the ledger: [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).

## How Atlassian is used

| Product or capability | What The Pit does with it |
|---|---|
| Forge Custom UI | The floor (global page), the book (issue panel on every work item), the Late Edition (dashboard gadget), the back office (admin pages) |
| Jira custom field **Odds** | The market price on every work item with a book: sortable and searchable, so `project = BRL AND Odds < 50` lists what the room does not believe |
| Jira REST | Reads work items, versions, sprints, changelogs and past due dates as the user; raises Jira's flag as the user; posts filings and results as the app; assigns bounties, potatoes and draft picks; renames a release |
| Forge product triggers | Work item created and updated, version released and updated, sprint closed: each settles its books within seconds |
| Forge scheduled trigger | The hourly sweep: deadlines, bounty top-ups, expired potatoes, zombies, accumulators |
| Forge KVS custom entities | 9 entities with indexes; wallet, position and book writes commit together under version checks, so two sessions cannot spend the same chip |
| Forge Realtime | Every open floor, panel and paper moves when anyone trades or a book settles |
| Rovo agent, skill and actions | **The Bookie**: the odds, the paper, the flag, the bet |
| MCP | The same six actions as tools for any MCP client, through `rovo:mcp`: [docs/MCP.md](docs/MCP.md) |

The app runs entirely on Forge with no external service, and Atlassian lists this version as eligible for Runs on Atlassian.

## The Bookie and MCP

The Bookie is a British turf accountant: dry, unhurried, never cruel. Its six actions are the service's own methods, and any other Rovo agent can call them.

| Action | Verb | What it does |
|---|---|---|
| Read the Late Edition | GET | What the room doubts that Jira has no flag on, who to ask about each, the lead story and the release odds |
| Flag it in Jira | UPDATE | Raises Jira's flag as the person asking, with the odds and who laid it in a comment; Rovo asks that person to confirm first |
| Get the odds | GET | Price, Clive's line, inside view, early warning and filings for a work item, or the open books ranked by inside view |
| Place a bet | CREATE | Bets from the agent's own wallet for the person using it, after Rovo's confirmation; an insider's agent is filed like the insider |
| Open a book | CREATE | Opens a due-date book on a work item |
| Read the form guide | GET | The calibration table, people and agents ranked together |

The MCP endpoint, how to connect and a recorded session are in [docs/MCP.md](docs/MCP.md). A coding agent can check the odds on a ticket before it promises anything.

## House rules

1. No real money. Chips cannot be bought, sold or turned into anything but first pick of the work.
2. No books on people. Only work items, releases, sprints and counts.
3. Insiders are welcome, capped at 150 chips, and filed in public.
4. Responders do not bet on their own incident. They fix it, for which there is no market.
5. Nobody is handed a ticket. A hot potato moves in Jira only when the colleague accepts it.
6. In Rovo, an agent's bet and an agent's flag wait for a person's confirmation.
7. When the sprint stops, stop. **Take a break** stops your bets for an hour, a day or until the retro, and cannot be cut short, not even by asking nicely.

## Evidence

### Clive on real tickets

[scripts/backtest.mjs](scripts/backtest.mjs) opens a book on every ticket in the Public Jira Dataset at the moment its first due date was set, prices it with the app's own `dueLine`, and settles it from what happened. Clive's one weight was chosen on half of the projects. These are his results on the other half: 4,109 tickets in 214 projects.

<p align="center">
  <img src="docs/clive.png" width="760" alt="Left: Clive's price when the due date was set against how often the work landed, in bands; the points follow the diagonal from 7% to 64%. Right: squared error, lower is better: the due date taken at its word 0.63, a coin 0.25, Clive 0.22.">
</p>

| Brier score, lower is better | All 4,109 tickets |
|---|---|
| The due date, taken at its word | 0.630 |
| A coin | 0.250 |
| The average of all 4,109, 37%, given to every ticket with hindsight | 0.233 |
| Clive from cycle times alone, as he first was | 0.268 |
| **Clive with the record of due dates kept** | **0.219** |

When he says about one in four, it lands one time in four: 659 tickets priced at 25% on average, 25% landed. The full report is [docs/backtest.json](docs/backtest.json), and CI re-scores him on the recorded tickets on every push.

### Tests and live timings

| What | Result | How to reproduce |
|---|---|---|
| Unit and integration tests, random order | 718 pass | `npm test` |
| Browser tests on the replay, with axe-core WCAG 2.1 A and AA | 29 pass; seven screens with 0 violations | `npm run test:browser` |
| Coverage | engine (`src/core`) 99.5% lines, 91.9% branches; engine and service 95.7% lines, 85.5% branches | `npm run coverage` |
| Ledger | every service test flow ends with the books balanced to the penny | `npm test -- service engagement` |
| Property tests | LMSR prices stay positive and sum to one; a stake buys exactly what it is charged for; selling straight back returns what was paid | `npm test -- lmsr` |

Measured on the production install, on a Jira site with Rovo, 12 December 2026, each run on a fresh demo load:

| Moment | Time |
|---|---|
| Load the demo company: release, 2 sprints, 18 work items, 10 days of trading, odds on every item | 14.3 to 22.5 s over 11 runs; 28.3 s the first time, into a new project on a second site |
| Open the floor | 3.0 to 5.4 s over 8 loads |
| Open the Late Edition | 1.4 s |
| Flag it in Jira: Jira's flag raised, reasons in a comment | 1.9 s; *Stop press* on the page after 2.7 to 3.2 s |
| Place a bet: receipt printed, the demo team's answer on it | 2.4 s on four runs |
| The same price moving in a second open window | 0.0 to 1.0 s after the receipt |
| Work item moved to Done: book settled and the result commented in Jira | 2.3 to 3.1 s |
| Work item moved to Done: winner's screen on the open floor | 3.4 to 6.4 s |
| The Bookie in Rovo, "What should I chase before stand-up?": the full answer | 12.6 s |
| The Bookie, "Yes, flag BRL-5.": Rovo's confirmation card | 4.7 to 5.3 s |
| MCP client over the Atlassian MCP server | `initialize` 122 to 157 ms, `tools/list` (6 tools) 121 to 479 ms, `pit-paper` 1.8 to 4.5 s, `pit-flag` 4.0 s, `pit-quote` 3.6 s |

## Claims and where they are tested

| Claim | Code | Test |
|---|---|---|
| Clive beats a coin, his old self and the due date on real tickets he had not seen | [src/core/house.ts](src/core/house.ts) `weighed` | [tests/backtest.test.ts](tests/backtest.test.ts) |
| 93% of the tickets that missed said nothing the day before | [scripts/backtest.mjs](scripts/backtest.mjs) | [tests/backtest.test.ts](tests/backtest.test.ts) "was nothing, the day before" |
| The paper lists doubted work with no flag, lowest price first, and who to ask | [src/core/paper.ts](src/core/paper.ts) | [tests/paper.test.ts](tests/paper.test.ts), [e2e/paper.spec.ts](e2e/paper.spec.ts) |
| The flag goes up in Jira as the person asking, with the odds in a comment | [src/forge/jira.ts](src/forge/jira.ts) `flag`, [src/app/pit.ts](src/app/pit.ts) `raiseFlag` | [tests/forge-jira.test.ts](tests/forge-jira.test.ts) "Jira's flag", [tests/paper.test.ts](tests/paper.test.ts) |
| The Rovo and MCP actions answer, refuse and file as described | [src/index.ts](src/index.ts) | [tests/actions.test.ts](tests/actions.test.ts) |
| A stake buys exactly the shares it is charged for | [src/core/lmsr.ts](src/core/lmsr.ts) | [tests/lmsr.test.ts](tests/lmsr.test.ts) "charges exactly the stake for the shares it quotes" |
| Jira settles every book; a moved due date voids it | [src/core/oracle.ts](src/core/oracle.ts), [src/app/pit.ts](src/app/pit.ts) | [tests/service.test.ts](tests/service.test.ts) "settlement by Jira" |
| The books open on any project: dated work, releases, the running sprint, nothing twice | [src/app/pit.ts](src/app/pit.ts) `openShop` | [tests/shop.test.ts](tests/shop.test.ts), [e2e/opener.spec.ts](e2e/opener.spec.ts) |
| The demo company moves only into sprints that are empty or its own | [src/forge/demoLoader.ts](src/forge/demoLoader.ts) | [tests/demo-loader.test.ts](tests/demo-loader.test.ts) |
| An insider's trade is filed on the work item | [src/core/copy.ts](src/core/copy.ts) `filingText` | [tests/service.test.ts](tests/service.test.ts) |
| The books balance to the penny | [src/core/ledger.ts](src/core/ledger.ts) | [tests/ledger.test.ts](tests/ledger.test.ts), `audit()` at the end of every service test flow |
| Accumulators: fixed odds, a lost leg loses, a void leg drops out | [src/core/acca.ts](src/core/acca.ts) | [tests/acca.test.ts](tests/acca.test.ts), [tests/engagement.test.ts](tests/engagement.test.ts) |
| A break blocks bets and cannot be cut short | [src/app/pit.ts](src/app/pit.ts) `coolOff` | [tests/engagement.test.ts](tests/engagement.test.ts) "taking a break" |
| Two sessions cannot spend the same chip | [src/forge/store.ts](src/forge/store.ts) | [tests/forge-store.test.ts](tests/forge-store.test.ts) |
| Seven screens of the replay pass axe WCAG 2.1 A and AA | [src/frontend](src/frontend) | [e2e/a11y.spec.ts](e2e/a11y.spec.ts) |

> [!IMPORTANT]
> What is real: the Forge app, its Jira triggers, the KVS ledger, Realtime, the Odds field, the gadget and The Bookie run on a live Jira site with Rovo, and Clive's results come from 16 public Jiras. Brolly, the umbrella company, its work items and its four traders are the demo company the back office loads.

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

**The Forge app on your own site** (Forge CLI 16, a Jira site):

```
npm ci
npm run build
forge register
forge deploy -e development
forge install --site <your-site>.atlassian.net --product jira -e development
```

Then open **Apps → The Pit** and open the books on a project of your own, or load the demo company from the **Back office** into an empty Scrum project. To put the paper on a dashboard, edit the dashboard and add the **The Late Edition** gadget.

**Checks:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run coverage`, `npm run test:browser`, and `npm run manifest` after a build.

## Layout

| Path | What |
|---|---|
| `src/core` | The engine, pure TypeScript: LMSR, odds, ledger, Clive, oracle, the paper, trades, accumulators, rewards, draft, scoring, copy |
| `src/app` | The service, the ports to Jira and storage, views, the demo company, the in-memory Jira and store |
| `src/forge` | Forge adapters: KVS store, Jira REST, the demo loader |
| `src/index.ts` | Resolver, triggers, the hourly sweep, Rovo and MCP actions |
| `src/frontend` | React screens: the floor, the paper, the book, the slip, the back office, the replay |
| `manifest.yml`, `prompts/` | Forge modules, The Bookie's prompt and skill |
| `scripts/` | The backtest, its figures, lint and the manifest check |
| `AGENTS.md` | House rules for coding agents. Clive has priced their chances |
| `docs/` | How it works, the MCP session, the backtest report, privacy and terms, the README images |
| `tests`, `e2e` | Vitest suites; Playwright and axe on the replay |

## Licence

[MIT](LICENSE). Fonts are from Fontsource under the SIL Open Font Licence. `tests/heldout.csv` and `docs/backtest.json` are derived from the Public Jira Dataset, CC BY 4.0.

[^1]: Montgomery, Lüders and Maalej, *An Alternative Issue Tracking Dataset of Public Jira Repositories*, MSR 2022. https://doi.org/10.5281/zenodo.15719919
[^2]: Ortner, *Forecasting Markets: An Industrial Application*, Siemens, 1997–98. https://typeset.io/pdf/forecasting-markets-an-industrial-application-prmncmh6lp.pdf
[^3]: Cowgill and Zitzewitz, *Corporate Prediction Markets: Evidence from Google, Ford, and Firm X*, Review of Economic Studies, 2015. https://business.columbia.edu/sites/default/files-efs/pubfiles/25925/CowgillCorporatePredictionMarkets.pdf
