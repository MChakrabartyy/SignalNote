import { z } from "zod";

const words = (max: number) => z.string().trim().min(1).max(max);
/** Accepts a date or a date and time. Dates mean midday UTC, so they stay on the same day almost everywhere. */
export const when = z.string().max(40).transform((value, context) => {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const at = Date.parse(day ? `${value}T12:00:00Z` : value);
  const valid = Number.isFinite(at) && at > Date.UTC(1995, 0) && at < Date.now() + 2 * 86_400_000 && (!day || new Date(at).toISOString().startsWith(value));
  if (!valid) context.addIssue({ code: "custom", message: "Use a real past date such as 2026-12-24 or 2026-12-24T09:30:00Z." });
  return at;
});
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date such as 2026-12-24.").refine((v) => Number.isFinite(Date.parse(v)), "That date doesn't exist.");

export const MAX_BATCH = 500;
export const newMessage = z.object({
  text: z.string().min(1).max(20_000),
  at: when,
  source: words(220).default("api"),
  /** Your own id for it. Sending the same one again changes nothing. */
  ref: words(200).optional(),
  rating: z.number().min(1).max(5).nullish(),
  url: z.url({ protocol: /^https?$/ }).max(500).nullish(),
});
export const newMessages = z.object({ messages: z.array(newMessage).min(1).max(MAX_BATCH) });
export const newRelease = z.object({ name: words(60), at: when });
export const newDecision = z.object({ signal_id: words(120), as_of: day, note: words(500), fixed_on: day });
export const draft = z.object({
  claims: z.array(z.object({ text: words(600), quotes: z.array(z.object({ message_id: words(40), quote: words(600) })).max(6) })).min(1).max(8),
  cannot_tell: words(600),
  next_step: words(600),
});
export const newBrief = z.object({ signal_id: words(120), as_of: day, written_by: words(60), draft });
export const newSource = z.object({ repo: z.string().regex(/^[\w.-]{1,100}\/[\w.-]{1,100}$/, "Use the form owner/name.") });

export type NewMessage = z.input<typeof newMessage>;
export type NewDecision = z.infer<typeof newDecision>;
export type NewBrief = z.infer<typeof newBrief>;
