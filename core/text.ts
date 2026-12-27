/** A message, wherever it came from. `at` is milliseconds since 1970, UTC. */
export interface Message {
  id: string;
  source: string;
  text: string;
  at: number;
  /** One to five stars, when the source has them. */
  rating: number | null;
  url: string | null;
}

const STOP = new Set(
  `a about above after again against all also although always am an and another any anyone anything are aren as at
  be because been before being below between both but by can cannot cant could couldn did didn do does doesn doing don dont down
  during each either else etc even ever every everything few for from further get gets getting give go goes going gonna got had hadn has
  hasn have haven having he her here hers him his how however i if im in into is isn it its itself ive just keep keeps let lets like
  ll lot lots made make makes many maybe me might mine more most much must my myself need needs never no nor not nothing now of off
  often on once one only onto or other others otherwise our ours out over own per pls please put rather re really s same say
  says see seem seems she should shouldn since so some someone something soon still such sure t take than thank thanks that the
  their them then there these they thing things think this those though through till to too try trying two under until up upon us use used
  user using ve very via want wants was wasn way we well were weren what when where whether which while who whole why will with
  within without won wont would wouldn yes yet you your yours`.split(/\s+/),
);

/**
 * Words that rise with any bad week. They say that people are unhappy or that a release happened,
 * not what is wrong, so they can add to a theme but can't be one.
 */
const WEAK = new Set(
  `amazing android app application awesome awful bad best better big bug bugfix bugs change changed changes cool day days developer developers dev devs
  excellent fantastic favorite favourite feature features fine fix fixed fixes fixing free good great happy hate hope horrible idea issue issues
  last late lately latest long longer love loved month months nice new newest old older perfect phone poor previous previously
  problem problems recent recently reinstall release released revert star stars start stop stupid suck sucks suddenly terrible time times today uninstall
  uninstalled uninstalling update updated updates updating useless version versions week weeks work worked working works worse worst
  year years yesterday broke broken break ruined restore back anymore unusable crap disappointed disappointing garbage switch switching
  won worst right wrong able unable hard easy pretty bit look looks looking know known go come came tried went people anyway actually
  first second five four three far little real reason simple simply absolutely point part next left turn kind`.split(/\s+/),
);

/** Joins the forms of a word: upgrade, upgraded and upgrading all become "upgrad". */
export function stem(word: string): string {
  if (word.length < 4 || /\d/.test(word)) return word;
  let w = word;
  if (w.endsWith("ies") && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (/(ss|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (/[^su]s$/.test(w)) w = w.slice(0, -1);
  const cut = /^(.*[aeiouy].*?)(ation|ing|ed|er)$/.exec(w);
  if (cut && !cut[1]!.endsWith("e") && cut[1]!.length >= (cut[2] === "er" ? 5 : 3)) w = cut[1]!.replace(/([bdgmnprt])\1$/, "$1");
  return w.length > 3 ? w.replace(/e$/, "") : w;
}

const weakStems = new Set([...WEAK].map(stem));
export const isVersion = (term: string) => /^v?\d+(\.\d+)+$/.test(term);
const isWeak = (part: string) => part.length < 3 || weakStems.has(part) || /^\d+$/.test(part) || isVersion(part);

/** True when a term names a subject on its own. */
export const isTopic = (term: string) => term.split(" ").some((part) => !isWeak(part));

export interface Reading {
  /** Each distinct term, with the first words in the message that produced it. */
  terms: Map<string, string>;
}

const WORD = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*|v?\d+(?:\.\d+)*/gu;

/** Splits a message into single words and neighbouring pairs, skipping filler between them. */
export function read(text: string): Reading {
  const terms = new Map<string, string>();
  for (const sentence of text.normalize("NFKC").split(/[!?;\n]+|\.(?=\s|$)|\s[-–—]\s/)) {
    let before: { stem: string; at: number } | undefined;
    for (const match of sentence.matchAll(WORD)) {
      const word = match[0].toLowerCase().replace(/’/g, "'").replace(/'(s|t|re|ve|ll|d|m)$/, "").replace(/^v(?=\d)/, "");
      if (STOP.has(word) || STOP.has(word.replace(/n$/, "")) || word.length < 2) continue;
      const root = stem(word);
      const end = match.index + match[0].length;
      if (!terms.has(root)) terms.set(root, match[0]);
      if (before && before.stem !== root && match.index - before.at < 40) {
        const pair = `${before.stem} ${root}`;
        const from = sentence.lastIndexOf(" ", before.at) + 1;
        if (!terms.has(pair)) terms.set(pair, sentence.slice(from, end).replace(/^[^\p{L}\p{N}]+/u, ""));
      }
      before = { stem: root, at: match.index };
    }
  }
  return { terms };
}

/** Removes what isn't a person talking: code, links, form headings, addresses and phone numbers. */
export function clean(raw: string, limit = 2000): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/<[^>\n]{1,200}>/g, " ")
    .replace(/^#{1,6}\s.*$/gm, " ")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/(?<![\w.])\+?\d[\d ()-]{8,}\d(?![\w])/g, (digits) => (/^\d{4}-\d{2}-\d{2}( \d{1,2})?$/.test(digits) ? digits : "[number]"))
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

/** Whether text that starts with YYYY-MM-DD names a day that exists. `Date.parse` turns 31 February into 3 March. */
export function realDay(value: string): boolean {
  const at = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().startsWith(value.slice(0, 10));
}
