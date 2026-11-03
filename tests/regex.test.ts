import { describe, it, expect } from "vitest";
import {
  tokenize,
  describe as describePattern,
  runRegex,
  detectGotchas,
  previewReplace,
  PRESETS,
  encodeState,
  decodeState,
} from "../src/regex";

describe("tokenize", () => {
  it("explains a date pattern token by token", () => {
    const tokens = tokenize("\\d{4}-\\d{2}");
    expect(tokens.map((t) => t.raw)).toEqual(["\\d", "{4}", "-", "\\d", "{2}"]);
    expect(tokens[0]?.label).toBe("Any digit");
    expect(tokens[1]?.kind).toBe("quantifier");
  });

  it("distinguishes capturing, non-capturing and named groups", () => {
    const tokens = tokenize("(a)(?:b)(?<name>c)");
    const groups = tokens.filter((t) => t.kind === "group" && t.label !== "End of group");
    expect(groups.map((g) => g.label)).toEqual([
      "Capturing group",
      "Non-capturing group",
      "Named capturing group “name”",
    ]);
  });

  it("parses character classes including negation and a leading ]", () => {
    const tokens = tokenize("[^a-z]");
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.label).toBe("Character class (negated)");
    expect(tokenize("[]a]").map((t) => t.raw)).toEqual(["[]a]"]);
  });

  it("parses lookarounds and lazy quantifiers", () => {
    const tokens = tokenize("(?=a).*?(?<!b)");
    expect(tokens.map((t) => t.raw)).toEqual(["(?=", "a", ")", ".", "*?", "(?<!", "b", ")"]);
  });

  it("labels anchors, alternation and escapes", () => {
    const tokens = tokenize("^a|\\wb$");
    expect(tokens.map((t) => t.kind)).toEqual([
      "anchor",
      "literal",
      "alternation",
      "escape",
      "literal",
      "anchor",
    ]);
  });
});

describe("describe", () => {
  it("summarises a simple pattern", () => {
    expect(describePattern("\\d+")).toContain("Any digit");
  });
  it("handles the empty pattern", () => {
    expect(describePattern("")).toContain("empty pattern");
  });
});

describe("runRegex", () => {
  it("finds matches with capture groups and indices", () => {
    const r = runRegex("(\\d+)-(\\d+)", "g", "a 2026-11 b 1999-01");
    expect(r.matches).toHaveLength(2);
    expect(r.matches[0]?.groups).toEqual(["2026", "11"]);
    expect(r.matches[0]?.index).toBe(2);
    expect(r.groupCount).toBe(2);
  });

  it("does not loop forever on empty matches", () => {
    const r = runRegex("a*", "g", "baa");
    expect(r.matches.length).toBeGreaterThan(0);
    expect(r.matches.length).toBeLessThan(100);
  });

  it("reports invalid patterns instead of throwing", () => {
    const r = runRegex("(", "g", "test");
    expect(r.error).toBeTruthy();
    expect(r.matches).toHaveLength(0);
  });

  it("respects the global flag off (first match only)", () => {
    const r = runRegex("\\d+", "", "1 2 3");
    expect(r.matches).toHaveLength(1);
  });
});

describe("detectGotchas", () => {
  it("flags greedy dots", () => {
    const g = detectGotchas("<.*>", "g", "<div>hello</div>");
    expect(g.some((x) => x.title.includes("Greedy dot"))).toBe(true);
  });

  it("does not flag lazy dots", () => {
    const g = detectGotchas("<.*?>", "g", "<div>hello</div>");
    expect(g.some((x) => x.title.includes("Greedy dot"))).toBe(false);
  });

  it("flags anchors without m on multiline input", () => {
    const g = detectGotchas("^a", "g", "a\nb");
    expect(g.some((x) => x.title.includes("Anchors without"))).toBe(true);
  });

  it("flags nested quantifiers", () => {
    const g = detectGotchas("(a+)+", "g", "aaaa");
    expect(g.some((x) => x.title.includes("Nested quantifiers"))).toBe(true);
  });

  it("flags empty-string matches", () => {
    const g = detectGotchas("a*", "g", "baa");
    expect(g.some((x) => x.title.includes("empty string"))).toBe(true);
  });
});

describe("previewReplace", () => {
  it("expands $1 and $&", () => {
    expect(previewReplace("(\\d+)-(\\d+)", "g", "2026-11", "$2/$1").output).toBe("11/2026");
    expect(previewReplace("\\d+", "g", "a1b2", "[$&]").output).toBe("a[1]b[2]");
  });
});

describe("presets and share state", () => {
  it("every preset compiles and matches its own sample", () => {
    for (const p of PRESETS) {
      const r = runRegex(p.pattern, p.flags, p.sample);
      expect(r.error, `preset ${p.name}`).toBeUndefined();
      expect(r.matches.length, `preset ${p.name}`).toBeGreaterThan(0);
    }
  });

  it("round-trips state through a query string", () => {
    const q = encodeState("\\d+", "g", "a1");
    const back = decodeState(q);
    expect(back).toEqual({ pattern: "\\d+", flags: "g", sample: "a1" });
    expect(decodeState("")).toBeNull();
  });
});
