---
title: Briefs
layer: core
files: [core/brief.ts, web/src/ai.ts]
---
# Briefs

A short, written summary of a signal, produced by the visitor's own AI. This part writes the prompt, defines the shape of the answer, and checks it.

`check` looks for every quote in the message it names. Quote marks and capitals may differ, but the words may not. A claim with no real quote is removed.

[Why visitors bring their own AI](decisions/bring-your-own-ai.md) · [Why every claim needs a quote](decisions/quotes-or-nothing.md)

## How it fails

- **No quote is real.** Nothing is saved, and the person is told why.
- **A real quote doesn't support the claim.** This check can't tell. The quote is shown under the claim so that a person can judge.
- **The provider refuses the key.** Its reason is shown in plain words.
