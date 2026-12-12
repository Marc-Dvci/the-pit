# The Pit over MCP

The Pit's `rovo:mcp` module exposes The Bookie's six actions as tools on the Atlassian MCP server, so any MCP client
can read the odds on the ticket it is about to touch. The server runs every call as the person who connected, with that
person's Jira permissions.

| Tool | Verb | What it returns or does |
|---|---|---|
| `pit-paper` | GET | The Late Edition: the work the room doubts that Jira has no flag on, who to ask about each, the lead story, the release odds, and the page as plain text for stand-up |
| `pit-flag` | UPDATE | Raises Jira's own flag on a work item, as the person connected, with the odds and who laid it in a comment |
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

On the production install, 12 December 2026, after a fresh load of the demo company: read the paper, flag a ticket, read
the paper again.

```
initialize             HTTP 200    157 ms    server: integrations-service, tools capability
tools/list             HTTP 200    479 ms    6 tools: pit-quote, pit-bet, pit-open, pit-paper, pit-flag, pit-form
tools/call pit-paper   HTTP 200   4517 ms    {}
tools/call pit-flag    HTTP 200   3983 ms    {"issueKey": "BRL-4"}
tools/call pit-quote   HTTP 200   3605 ms    {"issueKey": "BRL-1"}
tools/call pit-paper   HTTP 200   1840 ms    {}
```

The first `pit-paper` (structured content, abridged):

```json
{
  "headline": "‘In Progress’, claims ticket",
  "notFlaggedInJira": [
    { "workItem": "BRL-4", "percent": 33, "clive": 47, "whoToAsk": "Ask Dev, who laid 35 and has worked on it." },
    { "workItem": "BRL-5", "percent": 53, "clive": 70, "whoToAsk": "Ask Priya, who laid 35." }
  ],
  "justFlagged": [],
  "release": { "name": "Brolly 2.8", "percent": 28, "text": "Outbreaks of scope, some of it heavy. Take a coat to the demo." }
}
```

`pit-flag` on BRL-4 raised Jira's flag and returned the comment it posted:

```json
{
  "issueKey": "BRL-4",
  "percent": 33,
  "text": "FLAG RAISED by Marc Donovici's agent, from The Pit. The room has this at 33%, against Clive's 47%. Dev, who has worked on it, laid 35 chips against it. Jira says To Do. It was never going to bring this up itself."
}
```

The second `pit-paper` had one ticket left to chase, and a stop press:

```json
{
  "notFlaggedInJira": [{ "workItem": "BRL-5", "percent": 53, "whoToAsk": "Ask Priya, who laid 35." }],
  "justFlagged": ["BRL-4 has been flagged. The paper takes full credit."]
}
```

Each call opened its own connection: over the four, `initialize` took 122 to 157 ms and `tools/list` 121 to 479 ms.

These are the same numbers the floor, the issue panel, the dashboard gadget and The Bookie in Rovo show on that load.
