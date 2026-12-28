# Design

Read this before changing the interface. The values live in `web/src/style.css`; change both together.

## Direction

A stand full of people, each holding one card. When the subject changes, the cards for it turn over to yellow. **One card is always one message, and yellow always means "this one counts".** A chosen button is yellow for the same reason.

- Aim for: loud on the home page, plain and exact in the tool.
- Avoid: a white page with a headline on the left and two buttons, feature lists, decoration that carries no data.
- Section headings on the home page are questions a doubtful visitor would ask.
- Lead with a real case and real reviews. Never invent quotes, users or numbers. `npm run home` works out the home page's week from the example data, and a test fails if they differ.
- Passed over: a white sheet marked with a highlighter. It was the first idea, and it looked like other sites.

## Type

| Role | Family | Size, weight |
| --- | --- | --- |
| Home headline | Sofia Sans Extra Condensed | 4.2 to 7.6rem, 900 |
| Home question | Sofia Sans Extra Condensed | 2.6 to 3.6rem, 850 |
| Page title | Sofia Sans Extra Condensed | 3.6rem (3rem on phones), 850 |
| Section and theme name | Sofia Sans Extra Condensed | 2.1rem and 2rem, 800 |
| Review being read | Reddit Sans | 1.5rem (1.25rem on phones), 400 |
| Text | Reddit Sans | 1.0625rem, 400 |
| Secondary | Reddit Sans | 0.94rem, 400, `--soft` |

The headline face is narrow and heavy like the letters on a shirt. Reddit Sans was drawn for reading what people write online.

## Colour

| Token | Light | Dark | For |
| --- | --- | --- | --- |
| `--pitch` | #0b5a3b | #0a4a31 | The stand and the header |
| `--seat` | #6db093 | same | A card nobody has turned over |
| `--mark` | #f3f03d | same | A card that counts, with `--on-mark` text |
| `--paper` | #ffffff | #0f1713 | Page |
| `--wash` | #edf4f0 | #1a2520 | Quiet panels |
| `--ink` | #0e1f17 | #e9f1ec | Text, main button |
| `--soft` | #4f6359 | #a5b6ad | Secondary text |
| `--field` | #7d9187 | #6d8077 | Edges of controls and squares |
| `--rise` | #b3261e | #ff8a7a | Errors and deleting |
| `--link` | #0b5a3b | #86d6b3 | Links and focus |

Yellow is too light to stand alone on white, so there a marked square has a dark edge. On the stand it is also larger than its neighbours, so colour isn't the only sign. In a message, highlighted words put it in the theme and underlined words are quoted in the brief.

## Shape and motion

Corners are 5px on controls and 2px on cards. The header is one rounded bar. No shadows, no gradients.

Cards turn over in a wave along the row, at most 170 ms from first to last. Buttons press in at once and spring back, and a newly opened review fades in. Nothing moves by itself. With reduced motion, cards change colour without turning.

## Squares

`Squares` in `web/src/ui.tsx` draws every chart. It shows the last three to five weeks, and the last two on phones so that a square is big enough to tap. Where a square opens its message, the chart is one tab stop and the arrow keys move inside it.
