const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";
const random = (length: number) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => alphabet[byte & 31]).join("");

/** sn_<workspace id>_<secret>. The id finds the workspace, and only a hash of the secret is kept there. */
export const newKey = (id = random(16)) => ({ id, key: `sn_${id}_${random(32)}` });
export const newId = () => random(12);

const KEY = /^sn_([0-9a-hjkmnp-tv-z]{16})_[0-9a-hjkmnp-tv-z]{32}$/;
export const workspaceOf = (key: string) => KEY.exec(key)?.[1];

export async function hash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** One home usually holds a whole IPv6 /64, so its addresses count as one caller. */
export function network(address: string): string {
  if (!address.includes(":")) return address;
  const [head = "", tail = ""] = address.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  if (end.at(-1)?.includes(".")) return end.at(-1)!;
  return [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end].slice(0, 4).join(":");
}
