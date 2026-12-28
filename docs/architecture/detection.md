---
title: Detection
layer: core
files: [core/detect.ts, scripts/study.ts]
---
# Detection

Finds the phrases people use more this week than in the 12 weeks before. [Reading text](reading-text.md) turns each message into words and pairs, and [statistics](statistics.md) says how surprising each count is.

A phrase becomes a signal when all of these hold:

1. at least 5 messages use it;
2. it comes more often than its usual pace;
3. it makes up a larger share of all messages, so a busy week alone isn't news;
4. it is still surprising after allowing for how many phrases were tested.

Phrases that mostly occur in the same messages become one signal, as long as those messages taken together are still a surprising rise. A signal from the last few days stays until its chance rises above 3%, so it doesn't blink on and off.

The same file checks a fix. It says messages fell only when both the pace and the share dropped.

[Why this uses no AI](decisions/no-ai-to-detect.md)

## How it fails

- **There isn't enough history.** With under 14 days or 20 earlier messages it says so and reports nothing.
- **One bug is described in different words.** It can show up as two signals, or as none.
- **It raises a false alarm.** With shuffled dates, where nothing real is left to find, that happens on 6.9% of days.
