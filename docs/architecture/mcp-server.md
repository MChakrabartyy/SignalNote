---
title: MCP server
layer: server
files: [server/mcp.ts]
---
# MCP server

Lets an AI assistant work in a workspace at `/mcp`, with the same key as the [REST API](rest-api.md). It has six tools: `list_signals`, `get_signal`, `search_messages`, `add_messages`, `save_brief` and `check_fixes`.

It uses the same [workspace rules](workspace-rules.md) as everything else, so an assistant can't save a [brief](briefs.md) that the website would refuse.

## How it fails

- **A message contains instructions for the assistant.** Messages are written by strangers. The tool descriptions say to treat them as data, but an assistant can still be fooled, so no tool here can delete anything or read a key.
- **A quote isn't real.** The claim is removed and listed in `dropped`, with the reason.
