/** RegexLens core: tokenize a JS regex pattern, explain it in plain English,
 *  run it against test text, spot common gotchas, and preview replacements.
 *  Pure functions, zero dependencies — everything here is unit-tested. */

export type TokenKind =
  | "anchor"
  | "literal"
  | "dot"
  | "escape"
  | "class"
  | "quantifier"
  | "group"
  | "alternation";

export interface Token {
  raw: string;
  kind: TokenKind;
  start: number;
  end: number;
  label: string;
  detail: string;
}

export interface Gotcha {
  severity: "warning" | "info";
  title: string;
  detail: string;
}

export interface MatchInfo {
  index: number;
  end: number;
  text: string;
  groups: (string | undefined)[];
}

export interface RunResult {
  error?: string;
  matches: MatchInfo[];
  groupCount: number;
}

const ESCAPES: Record<string, [string, string]> = {
  d: ["Any digit", "Matches 0–9 (with the u flag, other Unicode digits too)."],
  D: ["Any non-digit", "Matches anything except 0–9."],
  w: ["Any word character", "Matches letters, digits and underscore."],
  W: ["Any non-word character", "Matches anything except letters, digits and underscore."],
  s: ["Any whitespace", "Matches spaces, tabs and newlines."],
  S: ["Any non-whitespace", "Matches anything except whitespace."],
  b: ["Word boundary", "A zero-width assertion: the position between a word and a non-word character."],
  B: ["Not a word boundary", "A zero-width assertion: anywhere that is not a word boundary."],
  n: ["Newline", "Matches a line-feed character."],
  t: ["Tab", "Matches a tab character."],
  r: ["Carriage return", "Matches a carriage-return character."],
  "0": ["Null character", "Matches the NUL character."],
};

function quantifierLabel(q: string, lazy: boolean): [string, string] {
  const base =
    q === "*"
      ? "0 or more times"
      : q === "+"
        ? "1 or more times"
        : q === "?"
          ? "0 or 1 time (optional)"
          : `exactly the range ${q}`;
  const style = lazy ? " — lazy: as few as possible" : " — greedy: as many as possible";
  return [`Repeat previous ${base}`, `Quantifier ${q}${style}.`];
}

/** Tokenize a pattern. Throws on unterminated classes/groups (surfaced as a
 *  friendly error by the caller, which also validates via `new RegExp`). */
export function tokenize(pattern: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const push = (raw: string, kind: TokenKind, start: number, end: number, label: string, detail: string) =>
    tokens.push({ raw, kind, start, end, label, detail });

  while (i < pattern.length) {
    const ch = pattern[i] as string;
    const start = i;

    if (ch === "\\") {
      const next = pattern[i + 1];
      if (next === undefined) {
        push("\\", "escape", start, start + 1, "Trailing backslash", "A lone backslash at the end of the pattern is invalid.");
        i += 1;
        continue;
      }
      if (next === "p" || next === "P") {
        // \p{...} / \P{...} Unicode property escape
        const brace = pattern.indexOf("}", i + 2);
        if (pattern[i + 2] === "{" && brace !== -1) {
          const raw = pattern.slice(i, brace + 1);
          push(raw, "escape", start, brace + 1, `Unicode property ${raw}`, "Matches characters with this Unicode property (needs the u flag).");
          i = brace + 1;
          continue;
        }
      }
      if (next === "u" && pattern[i + 2] === "{") {
        const brace = pattern.indexOf("}", i + 3);
        if (brace !== -1) {
          const raw = pattern.slice(i, brace + 1);
          push(raw, "escape", start, brace + 1, `Unicode code point ${raw}`, "Matches this exact Unicode character.");
          i = brace + 1;
          continue;
        }
      }
      const raw = pattern.slice(i, i + 2);
      const known = ESCAPES[next];
      if (known) push(raw, "escape", start, i + 2, known[0], known[1]);
      else if (next >= "1" && next <= "9")
        push(raw, "escape", start, i + 2, `Backreference to group ${next}`, "Matches whatever group " + next + " matched earlier.");
      else push(raw, "escape", start, i + 2, `Literal “${next}”`, "An escaped character: it matches itself, not its special meaning.");
      i += 2;
      continue;
    }

    if (ch === "[") {
      // Character class: consume until an unescaped closing bracket.
      let j = i + 1;
      if (pattern[j] === "^") j += 1;
      if (pattern[j] === "]") j += 1; // a ] first is literal
      while (j < pattern.length && pattern[j] !== "]") {
        if (pattern[j] === "\\") j += 1;
        j += 1;
      }
      const end = Math.min(j + 1, pattern.length);
      const raw = pattern.slice(i, end);
      const negated = raw.startsWith("[^");
      const inner = raw.replace(/^\[\^?/, "").replace(/\]$/, "");
      push(
        raw,
        "class",
        start,
        end,
        negated ? "Character class (negated)" : "Character class",
        negated
          ? `Matches any one character EXCEPT these: ${inner || "(empty)"}.`
          : `Matches any one of these characters: ${inner || "(empty)"}.`,
      );
      i = end;
      continue;
    }

    if (ch === "(") {
      const rest = pattern.slice(i);
      const named = rest.match(/^\(\?<([A-Za-z_][A-Za-z0-9_]*)>/);
      if (named) {
        push(named[0], "group", start, start + named[0].length, `Named capturing group “${named[1]}”`, "Captures its match so you can refer to it by name.");
        i += named[0].length;
        continue;
      }
      if (rest.startsWith("(?:"))
        push("(?:", "group", start, start + 3, "Non-capturing group", "Groups without capturing — use this when you only need precedence, not extraction."), (i += 3);
      else if (rest.startsWith("(?="))
        push("(?=", "group", start, start + 3, "Positive lookahead", "Asserts what follows matches, without consuming it."), (i += 3);
      else if (rest.startsWith("(?!"))
        push("(?!", "group", start, start + 3, "Negative lookahead", "Asserts what follows does NOT match, without consuming it."), (i += 3);
      else if (rest.startsWith("(?<="))
        push("(?<=", "group", start, start + 4, "Positive lookbehind", "Asserts what precedes matches, without consuming it."), (i += 4);
      else if (rest.startsWith("(?<!"))
        push("(?<!", "group", start, start + 4, "Negative lookbehind", "Asserts what precedes does NOT match, without consuming it."), (i += 4);
      else push("(", "group", start, start + 1, "Capturing group", "Captures its match as a numbered group ($1, $2, …)."), (i += 1);
      continue;
    }

    if (ch === ")") {
      push(")", "group", start, start + 1, "End of group", "Closes the most recent open group.");
      i += 1;
      continue;
    }

    if (ch === "*" || ch === "+" || ch === "?") {
      let raw = ch;
      let lazy = false;
      if (pattern[i + 1] === "?") {
        raw += "?";
        lazy = true;
      }
      const [label, detail] = quantifierLabel(ch, lazy);
      push(raw, "quantifier", start, start + raw.length, label, detail);
      i += raw.length;
      continue;
    }

    if (ch === "{") {
      const m = pattern.slice(i).match(/^\{(\d+(?:,\d*)?|\d*,\d+)\}(\?)?/);
      if (m) {
        const [label, detail] = quantifierLabel(m[1] as string, Boolean(m[2]));
        push(m[0], "quantifier", start, start + m[0].length, `${label} (${m[1]})`, detail);
        i += m[0].length;
        continue;
      }
      push("{", "literal", start, start + 1, "Literal “{”", "A brace that is not a valid quantifier matches itself.");
      i += 1;
      continue;
    }

    if (ch === "^") {
      push("^", "anchor", start, start + 1, "Start anchor", "Matches the start of the string — or of each line with the m flag.");
      i += 1;
      continue;
    }
    if (ch === "$") {
      push("$", "anchor", start, start + 1, "End anchor", "Matches the end of the string — or of each line with the m flag.");
      i += 1;
      continue;
    }
    if (ch === ".") {
      push(".", "dot", start, start + 1, "Any character", "Matches any character except a newline (with the s flag, newlines too).");
      i += 1;
      continue;
    }
    if (ch === "|") {
      push("|", "alternation", start, start + 1, "Alternation (OR)", "Tries the left side first; if it fails, tries the right side.");
      i += 1;
      continue;
    }

    push(ch, "literal", start, start + 1, `Literal “${ch}”`, "Matches this exact character.");
    i += 1;
  }
  return tokens;
}

/** One plain-English sentence summarising the whole pattern. */
export function describe(pattern: string): string {
  const tokens = tokenize(pattern);
  if (tokens.length === 0) return "An empty pattern — it matches the empty string everywhere.";
  const parts = tokens.map((t) => t.label.toLowerCase());
  // Capitalise the first part and join with commas for readability.
  const joined = parts.join(", ");
  return joined.charAt(0).toUpperCase() + joined.slice(1) + ".";
}

export function runRegex(pattern: string, flags: string, input: string): RunResult {
  let re: RegExp;
  try {
    re = new RegExp(pattern, flags);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid regular expression.", matches: [], groupCount: 0 };
  }
  // Count capturing groups via the token stream (named + plain capturing).
  const groupCount = tokenize(pattern).filter(
    (t) => t.kind === "group" && (t.raw === "(" || t.raw.startsWith("(?<")),
  ).length;
  const global = flags.includes("g");
  const matches: MatchInfo[] = [];
  if (global) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    let guard = 0;
    while ((m = re.exec(input)) !== null && guard < 10000) {
      guard += 1;
      matches.push({
        index: m.index,
        end: m.index + m[0].length,
        text: m[0],
        groups: Array.from(m.slice(1)),
      });
      if (m[0].length === 0) re.lastIndex += 1; // avoid an infinite loop on empty matches
    }
  } else {
    const m = re.exec(input);
    if (m) matches.push({ index: m.index, end: m.index + m[0].length, text: m[0], groups: Array.from(m.slice(1)) });
  }
  return { matches, groupCount };
}

export function detectGotchas(pattern: string, flags: string, input: string): Gotcha[] {
  const tokens = tokenize(pattern);
  const gotchas: Gotcha[] = [];
  const has = (kind: TokenKind, raw?: string) =>
    tokens.some((t) => t.kind === kind && (raw === undefined || t.raw === raw));

  // Greedy dot: a "." followed by a greedy * or +.
  for (let k = 0; k < tokens.length - 1; k += 1) {
    const a = tokens[k] as Token;
    const b = tokens[k + 1] as Token;
    if (a.kind === "dot" && b.kind === "quantifier" && (b.raw === "*" || b.raw === "+")) {
      gotchas.push({
        severity: "warning",
        title: "Greedy dot swallows too much",
        detail: `“${a.raw}${b.raw}” grabs everything up to the LAST possible match — e.g. <.*> on “<div>hello</div>” takes the whole string. Use “${a.raw}${b.raw}?” (lazy) to stop at the first match.`,
      });
      break;
    }
  }

  // Nested quantifier: a group whose content ends in a quantifier, itself quantified.
  if (/\([^)]*[+*?][^)]*\)[+*?]/.test(pattern)) {
    gotchas.push({
      severity: "warning",
      title: "Nested quantifiers — backtracking risk",
      detail: "A quantified group containing another quantifier can make the engine try exponentially many paths on long inputs (catastrophic backtracking). Tighten the inner pattern or use an atomic-style rewrite.",
    });
  }

  // Anchors without multiline on multiline input.
  if ((has("anchor", "^") || has("anchor", "$")) && !flags.includes("m") && input.includes("\n")) {
    gotchas.push({
      severity: "warning",
      title: "Anchors without the m flag",
      detail: "Your test text has multiple lines, but ^ and $ only match the very start/end without the m flag. Turn m on if you meant per-line anchors.",
    });
  }

  // Dot that cannot cross newlines.
  if (has("dot") && !flags.includes("s") && input.includes("\n")) {
    gotchas.push({
      severity: "info",
      title: "Dot does not cross newlines",
      detail: "“.” matches any character except a newline. Turn the s flag on if your match should span lines.",
    });
  }

  // No anchors at all: substring matching.
  if (!has("anchor", "^") && !has("anchor", "$")) {
    gotchas.push({
      severity: "info",
      title: "No anchors — substring matches count",
      detail: "Without ^ … $ this pattern matches anywhere inside the text. If you meant to validate the whole string, anchor both ends.",
    });
  }

  // Pattern that can match the empty string.
  try {
    if (new RegExp(pattern, flags.replace("g", "").replace("y", "")).test("")) {
      gotchas.push({
        severity: "info",
        title: "This pattern can match the empty string",
        detail: "It matches “” — so with the g flag it will also report empty matches between characters. Check whether that is intended.",
      });
    }
  } catch {
    // Invalid patterns are reported by runRegex; no gotcha needed.
  }

  // Capturing groups that may only be there for precedence.
  const capturing = tokens.filter((t) => t.kind === "group" && (t.raw === "(" || t.raw.startsWith("(?<"))).length;
  if (capturing > 0) {
    gotchas.push({
      severity: "info",
      title: `${capturing} capturing group${capturing > 1 ? "s" : ""}`,
      detail: "Every (…) creates a group. If you only need grouping for precedence, use (?:…) instead — it keeps $1, $2 numbering clean.",
    });
  }

  return gotchas;
}

export function previewReplace(pattern: string, flags: string, input: string, replacement: string): { error?: string; output: string } {
  try {
    const re = new RegExp(pattern, flags);
    return { output: input.replace(re, replacement) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid regular expression.", output: input };
  }
}

export interface Preset {
  name: string;
  pattern: string;
  flags: string;
  sample: string;
  replacement: string;
}

export const PRESETS: Preset[] = [
  {
    name: "Email",
    pattern: "^[\\w.+-]+@[\\w-]+\\.[\\w.]+$",
    flags: "gm",
    sample: "jude@example.com\nnot-an-email\nada@domain.co.uk",
    replacement: "[$&]",
  },
  {
    name: "IPv4",
    pattern: "\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b",
    flags: "g",
    sample: "server at 192.168.1.42, backup 10.0.0.9, bad 999.1.1.1",
    replacement: "[$&]",
  },
  {
    name: "Date (YYYY-MM-DD)",
    pattern: "\\b\\d{4}-\\d{2}-\\d{2}\\b",
    flags: "g",
    sample: "Launched 2026-11-01, reviewed 2025-02-30 (not a real date).",
    replacement: "[$&]",
  },
  {
    name: "Hex colour",
    pattern: "#(?:[0-9a-fA-F]{3}){1,2}\\b",
    flags: "g",
    sample: "brand #7C3AED, paper #FAFAF7, ink #111111",
    replacement: "[$&]",
  },
  {
    name: "Greedy trap",
    pattern: "<.*>",
    flags: "g",
    sample: "<div>hello</div> and <span>world</span>",
    replacement: "[$&]",
  },
];

/** Encode the current state into a shareable query string (no server needed). */
export function encodeState(pattern: string, flags: string, sample: string): string {
  const params = new URLSearchParams({ p: pattern, f: flags, t: sample });
  return params.toString();
}

export function decodeState(query: string): { pattern: string; flags: string; sample: string } | null {
  try {
    const params = new URLSearchParams(query);
    const p = params.get("p");
    if (p === null) return null;
    return { pattern: p, flags: params.get("f") ?? "g", sample: params.get("t") ?? "" };
  } catch {
    return null;
  }
}
