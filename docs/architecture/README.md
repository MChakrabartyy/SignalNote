# Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="map-dark.svg">
  <img alt="Map of SignalNote's parts and the decisions behind them" src="map-light.svg">
</picture>

Each dot is a note in this folder, and each line is a link between two notes. Bigger dots have more links. `npm run map` draws the map from the notes, and the build fails if the two don't match.

To explore it in Obsidian, choose "Open folder as vault", pick `docs/architecture` and open the graph view.

## Parts

| Part | What it is for |
| --- | --- |
| [Website](website.md) | The pages, imports and the visitor's own AI key |
| [Example](example.md) | Real reviews, run in the browser |
| [Entrance](entrance.md) | Decides whether a request may come in |
| [Limits](limits.md) | Exact counts, so the free plan lasts |
| [Workspace](workspace.md) | One customer's database, and the work on it |
| [REST API](rest-api.md) | The routes under `/api/v1` |
| [MCP server](mcp-server.md) | The same workspace, for AI assistants |
| [Workspace rules](workspace-rules.md) | What a workspace can do, with no I/O |
| [Detection](detection.md) | Finds what is new, and checks fixes |
| [Statistics](statistics.md) | The tests behind it |
| [Reading text](reading-text.md) | Cleaning, and splitting into words |
| [Briefs](briefs.md) | The prompt, and the check on every quote |

## How it works together

- [Flows](flows.md): the three requests that matter most, step by step.
- [Security](security.md): who is trusted with what, and why visitors can't spend the owner's money.

## Decisions

- [Visitors bring their own AI](decisions/bring-your-own-ai.md)
- [Every claim needs a real quote](decisions/quotes-or-nothing.md)
- [Finding signals uses no AI](decisions/no-ai-to-detect.md)
- [Each workspace has its own database](decisions/one-database-each.md)
- [One core runs in two places](decisions/one-core-two-places.md)
- [Requests are counted exactly](decisions/count-requests-exactly.md)
