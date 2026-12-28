---
title: Statistics
layer: core
files: [core/stats.ts, test/core.test.ts]
---
# Statistics

Four functions with no dependencies:

- an exact binomial test, for the pace of messages;
- Fisher's exact test, for the share of all messages;
- the Benjamini-Hochberg cutoff, for testing many phrases at once;
- a range around a ratio of two rates.

The tests compare them with published examples: Fisher's tea tasting, and the example in Benjamini and Hochberg's 1995 paper.

## How it fails

- **Nothing came before.** There is nothing to divide by, so the page gives the counts and no ratio.
