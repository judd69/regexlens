# RegexLens

**Your regex, decoded before you ship it.**

A regular expression is a sentence written in punctuation. RegexLens translates it
back into English — live matches, capture groups broken out per match, a
token-by-token plain-English explanation, a replace preview, and the gotchas that
silently break patterns — before you ship it and find out in production.

Runs entirely in your browser. No server, no signup, nothing leaves the page.
JavaScript (ECMAScript) regex semantics.

## The problem

Regexes fail silently and confusingly. The same traps recur everywhere:

- Greedy `.*` swallowing across delimiters (`<.*>` on `<div>hello</div>` takes
  the whole string, not the first tag)
- Unescaped `.` matching anything, misplaced `^`/`$` anchors, and `^`/`$`
  without the `m` flag on multiline input
- Capturing groups used only for precedence, where `(?:…)` was meant
- Nested quantifiers (`(a+)+`) risking catastrophic backtracking

The usual fix — paste into an ad-heavy tester, stare, repeat — still leaves you
guessing what each token does. RegexLens explains the pattern itself.

## What it does

- **Live matches** — highlighted in your test text, with start/end positions
- **Capture groups** — every group of every match, broken out (`$1`, `$2`, …)
- **Token-by-token explanation** — click any token chip; it morphs active and
  explains itself (literals, classes, escapes, quantifiers, groups, lookarounds,
  anchors, alternation)
- **Gotcha detector** — greedy dots, nested quantifiers, anchors without `m`,
  dots that can't cross newlines, unanchored validators, empty-string matches,
  capturing-group hygiene
- **Replace preview** — `$&`, `$1`, `$2` … exactly like JavaScript's `replace`
- **Flags** — `g i m s u` toggles, live
- **Presets** — email, IPv4, date, hex colour, and the greedy trap, as starting
  points
- **Shareable URLs** — the pattern, flags and test text live in `?p=&f=&t=`,
  so a link reproduces the exact dissection

## Try it

Live demo (after the Pages switch): https://judd69.github.io/regexlens/

Or run it locally:

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 19 Vitest tests
npm run build      # production build into docs/
```

## Example

Pattern `<.*>` on `<div>hello</div> and <span>world</span>`:

- 1 match — the whole `<div>hello</div> and <span>world</span>` — because `.*`
  is greedy
- Gotcha flagged: **"Greedy dot swallows too much"** — use `<.*?>` (lazy) to
  stop at the first `</div>`
- With `<.*?>` (lazy): 4 matches — `<div>`, `</div>`, `<span>`, `</span>`.
  Try both and watch the highlight change — that's the point.

## Stack

TypeScript + Vite + vanilla DOM. Zero runtime dependencies.

## License

MIT — see the repository for details.
