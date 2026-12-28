---
title: Security
---
# Security

## Who is trusted with what

| From | Trusted with | Checked by |
| --- | --- | --- |
| Anyone | Opening pages, and making a workspace within the limits | [Limits](limits.md) |
| Holder of an API key | Reading and changing one workspace's content | [Workspace](workspace.md), by the key's hash |
| Holder of the main key | The same, plus keys and deletion | [REST API](rest-api.md) |
| Text inside a message | Nothing | Shown as text, never as HTML |
| An AI's answer | Nothing until its quotes are found | [Briefs](briefs.md) |

## Why a visitor can't spend the owner's money

- There is no AI key, payment card or paid service in the code or the settings.
- It is meant for Cloudflare's free plan, which stops at its limits and doesn't bill.
- Limits for each network and for the whole site keep one visitor from using up the day's allowance for everyone.

## Keys

- A key is `sn_<workspace>_<secret>`, with 160 random bits in the secret. Only a SHA-256 hash is stored.
- The browser keeps it in a `__Host-` cookie that scripts can't read. A change made with the cookie must come from this site.
- A visitor's AI key stays in the page's memory and goes only to the company that issued it.

## What this doesn't protect against

- Someone who has the main key can read and delete everything. There is no second step.
- Personal details that don't look like an email address or a phone number are stored as written.
- Many networks working together can use up the site's daily limits. The site then pauses until midnight UTC.
