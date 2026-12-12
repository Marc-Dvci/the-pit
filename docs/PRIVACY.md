# Privacy

The Pit keeps its records in the installing site's Forge app storage. For each person who opens it, it stores the
Atlassian account ID and display name on their wallet, their chips, bets, positions, accumulators and the time
they last saw their results. For the market it stores books on work items, releases, sprints and JQL counts, price
history, trades, insider filings, bounties, hot potatoes, sprint drafts and the house rules set in the back office.

The Pit reads work items, versions, sprints and changelogs through Jira's REST API as the person using it, so Jira
permissions apply. When someone presses **Flag it in Jira**, it raises the flag as that person. It writes to Jira as the app: insider filings and results as comments, the market price in its
Odds field, assignments that a person has asked for (taking a bounty, accepting a hot potato, a sprint draft pick)
and a release name chosen with naming rights. Forge Realtime carries book IDs and prices to open screens on the same
site. The Pit calls no service outside the Atlassian platform.

Uninstalling the app removes its storage. The public replay keeps its records in the visitor's browser.

For support, open an issue in the project's GitHub issue tracker.
