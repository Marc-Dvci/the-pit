# The Pit over MCP

The Pit's `rovo:mcp` module exposes The Bookie's four actions as tools on the Atlassian MCP server, so any MCP client
can read the odds on the ticket it is about to touch. The server runs every call as the person who connected, with that
person's Jira permissions.

| Tool | Verb | What it returns or does |
|---|---|---|
| `pit-quote` | GET | The room's price, Clive's base-rate line, the inside view, the early warning and the insider filings for a work item, or the open books ranked by inside view |
| `pit-bet` | CREATE | A play-money bet from the agent's own wallet, acting for the person using it; filed on the work item when that person is an insider |
| `pit-open` | CREATE | Opens a due-date book on a work item |
| `pit-form` | GET | The form guide, people and agents ranked together by Brier score |

## Connecting

The endpoint is `https://mcp.atlassian.com/forge/9c430418-abc4-4ba7-8c93-002d450448de` (Streamable HTTP). A client
discovers the authorisation server from the endpoint's `401` answer (`WWW-Authenticate: Bearer resource_metadata=...`),
registers itself, and signs in with OAuth 2.1 and PKCE; the person picks the site on Atlassian's consent page. A site
admin enables the tools once, under admin.atlassian.com, **Connected apps → The Pit → Expose tools to MCP-compatible
apps**. The site needs Rovo.

## A recorded session

On the production install, 11 December 2026, after a fresh load of the demo company. Two sessions, one before and one
after a reload; each line gives both times.

```
initialize                 HTTP 200   133 ms | 145 ms   server: integrations-service, tools capability
tools/list                 HTTP 200   573 ms | 450 ms   4 tools: pit-quote, pit-bet, pit-open, pit-form
tools/call pit-quote       HTTP 200  4580 ms | 3635 ms  {"issueKey": "BRL-1"}
```

The `pit-quote` result on BRL-1 (structured content, abridged to the fields the screens show):

```json
{
  "question": "Will BRL-1 be done by Sun 13 Dec?",
  "odds": [
    { "outcome": "Yes", "percent": 19, "fractional": "9/2", "clive": 73 },
    { "outcome": "No", "percent": 81, "fractional": "2/9", "clive": 27 }
  ],
  "insideView": { "outcome": 0, "points": -54, "line": "The room is far gloomier on \"Yes\" than the base rates. Somebody knows something." },
  "earlyWarning": { "days": 6.1 },
  "filings": [
    { "text": "INSIDER FILING. Priya, then the assignee, laid 70 chips against it. The market's view of it happening went from 87% to 43%. Nobody is in trouble. Somebody may be in a meeting." }
  ]
}
```

These are the same numbers the floor, the issue panel and The Bookie in Rovo show for BRL-1 on that load. Priya's lay
took the room from 87% to 43%; later trades by the demo team took it on to 19%.
