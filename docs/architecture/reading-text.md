---
title: Reading text
layer: core
files: [core/text.ts]
---
# Reading text

Does two jobs. `clean` runs once, before a message is stored, and takes out email addresses, phone numbers, links and code. `read` splits a message into words and neighbouring pairs, and joins forms such as "crash" and "crashed".

## How it fails

- **It misses something personal.** It knows patterns, not names. A person's name in a message is stored as written.
- **The language isn't English.** Words are still counted, but the endings and the list of filler words are English, so results are weaker.
