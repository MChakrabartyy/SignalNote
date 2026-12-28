# SignalNote

SignalNote finds the complaint that is new this week in your app reviews, support tickets or GitHub issues, and shows every message behind it.

**[Try it](https://signalnote-app.maniishaachakraborty.workers.dev)**, or [open the example](https://signalnote-app.maniishaachakraborty.workers.dev/example). Neither needs an account.

![Did the fix work? 149 reviews drawn as cards in a stand, with the 13 about one bug turned to yellow](docs/home.png)

The example runs on 1,560 real Google Play reviews of K-9 Mail. For the week ending 7 January 2017, just after version 5.200, SignalNote finds four themes. K-9 Mail's own changelog names three of them:

| Found in reviews | In the changelog |
| --- | --- |
| Upgrading database | 5.201: "Fixed crash during database upgrade" |
| Mark all as read | 5.200: "Ask for confirmation on 'mark all as read'" |
| Zooming | 5.203: "Fixed bug with pinch to zoom gesture" |
| Authentication failed | Nothing that names it |

![Upgrading database, a signal found in K-9 Mail's reviews](docs/signal.png)

## What makes it different

- **It knows what normal looks like.** A phrase has to come more often than in the 12 weeks before and make up a larger share of all messages, and the bar rises with the number of phrases checked. With the review dates shuffled, so that nothing really changes, it raises an alarm on 6.9% of days. The rule "at least 5, and twice the usual" does so on 22.8%. `npm run study` repeats the measurement.
- **AI can't make up evidence.** Every claim in a brief needs a word-for-word quote from a named message. The server looks each one up, and removes claims it can't find. This holds for briefs from the website, the API and MCP.
- **It follows up.** Log a fix, and SignalNote compares the messages before and after. It says they fell only if the pace and the share of all messages both dropped.
- **It costs its owner nothing in AI.** Finding signals uses no AI. Briefs run on the visitor's own assistant, by copy and paste, over MCP, or with their own Claude or OpenAI key, which goes from their browser straight to that company.

## What it doesn't do

It can't tell you why something broke. It groups messages by words, so two people who describe one bug differently can end up apart. It needs at least two weeks and 20 messages of history, works best in English, and sends no alerts.

## Architecture

<a href="docs/architecture/README.md">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture/map-dark.svg">
    <img alt="Map of SignalNote's parts and the decisions behind them" src="docs/architecture/map-light.svg">
  </picture>
</a>

Each dot is a note in [`docs/architecture`](docs/architecture/README.md), which also opens as an Obsidian vault. Good places to start: [the requests that matter most](docs/architecture/flows.md), [security](docs/architecture/security.md), and [why finding signals uses no AI](docs/architecture/decisions/no-ai-to-detect.md).

```
core/      Detection, statistics, quote checking and the workspace rules. Plain TypeScript with no I/O.
server/    Cloudflare Worker: keys, limits, REST API and MCP server.
web/       React site. The example runs core/ in the browser, so it needs no server.
test/      Unit tests, and tests against the real Worker runtime.
scripts/   The false alarm study and the architecture map.
```

## Run it

Needs Node 22.13 or newer.

```bash
npm install
npm run dev      # http://localhost:8787
npm test
```

To put it online on your own free Cloudflare account, run `npm run build` and then `npx wrangler deploy`. It needs no secrets.

## The example data

The reviews are from [Android Apps and User Feedback](https://github.com/sealuzh/user_quality) by Giovanni Grano, Andrea Di Sorbo, Sebastiano Panichella and colleagues at the University of Zurich and the University of Sannio. They contain no reviewer names. Release dates and changelog lines are from the [K-9 Mail repository](https://github.com/k9mail/k-9). SignalNote is not connected to either project. The MIT licence covers the code, not these reviews.

## History

The first version was built in January 2026 for a Cloudflare product manager internship assignment. It counted messages in four fixed categories, using made-up sample feedback. This is a new application with the same goal.
