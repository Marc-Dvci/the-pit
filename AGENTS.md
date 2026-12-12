# For coding agents

The Pit is a play-money prediction market inside Jira. Somebody has asked you to change it. Clive, the house quant, has
priced that at 64%, and he was being polite.

## Checks

```
npm ci
npm run typecheck
npm run lint
npm test                 # random order, so a lucky order will not save you
npm run test:browser     # the replay in a real browser, with axe
npm run build && npm run manifest
```

All of them pass on `main`. If one fails after your change, it was not failing before your change. Clive checked.

## Rules of the house

- **Sums live in `src/core`.** It is pure TypeScript: no Jira, no storage, no clock, no hunches. `src/app/pit.ts` calls it,
  `src/forge` does the plumbing, and the language models only phrase what comes out.
- **Chips are whole pence.** Never a float. The ledger balances to the penny and is insufferable about it.
- **Jira settles every bet.** Do not add a button for declaring a winner. You will want one in tests. Move the ticket.
- **No books on people.** Work, releases, sprints and counts. Clive has met a person once and did not price it.
- **Writes carry a version.** Two sessions must never spend the same chip. `commit` throws `Conflict`; `retry` reads again.
- **Jokes are tested.** Copy is picked from a seed (`src/core/copy.ts`), so a line you add can move a line somebody else
  asserted. This is also how it works on a stage.

## The voice

A British turf accountant: dry, unhurried, never cruel. Short sentences, no exclamation marks, and the joke goes at the end,
where the surprise is. The ticket may be mocked. The person holding it may not.

## Before you say it is done

You may bet that your change will land. You may not say it has landed until the tests agree. The Pit was built to study the
difference.
