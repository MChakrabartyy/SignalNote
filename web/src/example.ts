import type { NewBrief } from "../../core/schemas.ts";
import type { Message } from "../../core/text.ts";
import { clean } from "../../core/text.ts";
import { contentId } from "../../core/workspace.ts";

/** Date, stars, text. */
export type Row = [string, number, string];

export const asMessages = (rows: Row[]): Message[] =>
  rows.map(([day, stars, text], i) => ({ id: contentId(`Google Play\n${i}`), source: "Google Play", text: clean(text), at: Date.parse(`${day}T12:00:00Z`), rating: stars, url: null }));

const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** Tag dates in the K-9 Mail repository. */
export const RELEASES = [
  { name: "5.200", at: noon("2016-12-26") },
  { name: "5.201", at: noon("2016-12-30") },
  { name: "5.202", at: noon("2017-01-05") },
  { name: "5.203", at: noon("2017-01-17") },
  { name: "5.204", at: noon("2017-02-24") },
];
/** Both lines are from the changelog for 5.203. */
export const FIXES = [
  { signal_id: "databas", as_of: "2017-01-07", fixed_on: "2016-12-30", note: "5.201: Fixed crash during database upgrade" },
  { signal_id: "zoom", as_of: "2017-01-11", fixed_on: "2017-01-17", note: "5.203: Fixed bug with pinch to zoom gesture" },
  { signal_id: "mark-read", as_of: "2017-01-07", fixed_on: "2017-01-17", note: "5.203: Added setting for disabling 'mark all as read' confirmation dialog" },
];

/** A brief written in advance, so the page has one to show without a key. It goes through the same check as any other. */
export function BRIEF(messages: Message[]): NewBrief {
  const quote = (text: string) => ({ message_id: messages.find((m) => m.text.includes(text))?.id ?? "missing", quote: text });
  return {
    signal_id: "databas", as_of: "2017-01-07", written_by: "Claude, in advance for this example",
    draft: {
      claims: [
        { text: "After the update, the app gets stuck on its “upgrading database” screen and never finishes.", quotes: [quote("Current update has it locked up in"), quote("the database update did not finish even overnight"), quote("App gets stuck trying to upgrade database")] },
        { text: "People can't reach their email while it is stuck, and some fear it is lost.", quotes: [quote("Can't access any emails or make backups thanks to latest update"), quote("I've lost (at least for now) all of my email")] },
        { text: "It was still happening after 5.201, whose changelog says it fixed a crash during the database upgrade.", quotes: [quote("v5.201: can't use it"), quote("Permanently stuck \"upgrading database\"")] },
      ],
      cannot_tell: "Which phones or mailbox sizes are affected. None of these reviews give both.",
      next_step: "Reproduce the upgrade from 5.010 with a large mailbox, and tell people how to get back to their mail until it's fixed.",
    },
  };
}
