---
title: Example
layer: web
files: [web/src/example.ts, web/public/example/k9.json, scripts/study.ts, scripts/home.ts, web/src/home-week.json]
---
# Example

1,560 real Google Play reviews of K-9 Mail, with its release dates. It runs the real [workspace rules](workspace-rules.md) in the visitor's browser on an in-memory store. Nothing is faked for the demo: the same [detection](detection.md) runs here and on the server.

Its brief is checked against the reviews like any other. A test fails if one of its quotes isn't real.

`npm run study` uses the same reviews to measure false alarms.

## How it fails

- **The file doesn't load.** The page says so, and the next visit to a page tries again.
- **Changes are lost on reload.** That is intended, and the page says it.
