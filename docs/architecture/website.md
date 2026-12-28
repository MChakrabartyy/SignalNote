---
title: Website
layer: web
files: [web/src/main.tsx, web/src/client.ts, web/src/import.ts, web/src/ui.tsx, web/src/pages/signal.tsx, web/public/_headers]
---
# Website

A React site served as static files, so opening a page costs no server time.

Every page is written against one interface, `Client`. The same screens run on two versions of it: one that calls the [REST API](rest-api.md) through the [entrance](entrance.md), and one that runs the [example](example.md) inside the browser.

The home page shows one real week of the example. `npm run home` works it out ahead of time, so it appears at once and the browser need not read all 1,560 reviews first. A test fails if it no longer matches. How the site should look is written down in `DESIGN.md`.

CSV files and GitHub issues are read in the browser too. The page sends messages in batches of at most 500, measured by the bytes they take up once sent.

[Briefs](briefs.md) written with a visitor's own Claude or OpenAI key go from this page straight to that company. The key lives in the page's memory and is gone after a reload.

Search waits for a pause in typing, so a word costs one request.

## How it fails

- **A date can't be read, or doesn't exist.** The row is skipped and counted, so the person sees how many were left out.
- **An import stops halfway.** Messages already sent stay. Each has an ID made from its content, so importing the file again adds only the rest.
- **The security policy blocks a request.** The page may connect only to itself, GitHub, Anthropic and OpenAI. A new service has to be added to `_headers` first.
