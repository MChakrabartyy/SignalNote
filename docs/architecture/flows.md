---
title: Flows
---
# The requests that matter most

## Finding this week's signals

```mermaid
sequenceDiagram
    participant B as Website
    participant E as Entrance
    participant G as Gate
    participant W as Workspace
    participant D as Detection
    B->>E: GET /api/v1/overview, with the cookie
    E->>G: One more read from this network?
    G-->>E: Yes
    E->>W: The request, without its cookie
    W->>W: Check the key's hash
    W->>D: All messages, and the last day of the week
    D-->>W: Signals
    W-->>B: Signals, releases and fixes
```

Parts: [website](website.md), [entrance](entrance.md), [limits](limits.md), [workspace](workspace.md), [detection](detection.md).

## Writing a brief with your own key

```mermaid
sequenceDiagram
    participant B as Website
    participant A as Claude or OpenAI
    participant W as Workspace
    B->>A: Prompt and messages, with the visitor's key
    A-->>B: Claims, each with a quote
    B->>W: The claims. The key is not sent
    W->>W: Look up every quote in the message it names
    alt No quote is real
        W-->>B: 422, not saved
    else
        W-->>B: The brief, and what was removed
    end
```

Parts: [briefs](briefs.md), [workspace rules](workspace-rules.md).

## Importing a file

```mermaid
sequenceDiagram
    participant B as Website
    participant W as Workspace
    participant L as Ledger
    B->>B: Read the CSV, skip rows with no text or date
    loop Each batch of up to 500
        B->>W: POST /api/v1/messages
        W->>W: Clean, skip repeats
        W->>L: Add the new ones to today's count?
        L-->>W: Yes
        W->>W: Store
        W-->>B: Added, already here, empty
    end
```

Parts: [website](website.md), [limits](limits.md), [reading text](reading-text.md).
