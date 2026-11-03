import { tokenize, describe, runRegex, detectGotchas, previewReplace, PRESETS, encodeState, decodeState } from "./regex";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const patternEl = $("pattern") as HTMLInputElement;
const sampleEl = $("sample") as HTMLTextAreaElement;
const replacementEl = $("replacement") as HTMLInputElement;
const errorBox = $("error-box");
const summaryEl = $("summary");
const matchCountEl = $("match-count");
const highlightedEl = $("highlighted");
const matchesEl = $("matches");
const tokensEl = $("tokens");
const tokenDetailEl = $("token-detail");
const gotchasEl = $("gotchas-list");
const replaceOutEl = $("replace-out");
const toastEl = $("toast");

const FLAG_IDS = ["g", "i", "m", "s", "u"] as const;

function flags(): string {
  return FLAG_IDS.filter((f) => ($(`flag-${f}`) as HTMLInputElement).checked).join("");
}

function setFlags(f: string) {
  for (const id of FLAG_IDS) ($(`flag-${id}`) as HTMLInputElement).checked = f.includes(id);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const GROUP_COLOURS = ["#7C3AED", "#0E7490", "#B45309", "#15803D", "#BE185D", "#1D4ED8"];

function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  window.setTimeout(() => toastEl.classList.add("hidden"), 2200);
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${label} copied`);
  } catch {
    showToast("Copy failed — select the text manually");
  }
}

let activeToken = -1;

function render() {
  const pattern = patternEl.value;
  const sample = sampleEl.value;
  const fl = flags();
  const result = runRegex(pattern, fl, sample);

  // Error state
  if (result.error) {
    errorBox.textContent = result.error;
    errorBox.classList.remove("hidden");
  } else {
    errorBox.classList.add("hidden");
  }

  // Plain-English summary
  try {
    summaryEl.textContent = pattern ? describe(pattern) : "Type a pattern to see it explained.";
  } catch {
    summaryEl.textContent = "This pattern could not be explained — check the error above.";
  }

  // Match count + highlighted text
  matchCountEl.textContent = result.error
    ? "—"
    : `${result.matches.length} match${result.matches.length === 1 ? "" : "es"} · ${result.groupCount} group${result.groupCount === 1 ? "" : "s"}`;
  if (!result.error) {
    let html = "";
    let cursor = 0;
    for (const m of result.matches) {
      html += escapeHtml(sample.slice(cursor, m.index));
      const colour = GROUP_COLOURS[0] as string;
      html += `<mark style="--mc:${colour}">${escapeHtml(m.text) || "&nbsp;"}</mark>`;
      cursor = m.end;
    }
    html += escapeHtml(sample.slice(cursor));
    highlightedEl.innerHTML = html || "<span class='muted'>No test text yet.</span>";
  } else {
    highlightedEl.innerHTML = "<span class='muted'>Fix the pattern to see matches.</span>";
  }

  // Per-match group cards
  matchesEl.innerHTML = "";
  if (!result.error && result.matches.length > 0) {
    for (const m of result.matches.slice(0, 50)) {
      const card = document.createElement("div");
      card.className = "match-card";
      const groupsHtml =
        m.groups.length > 0
          ? m.groups
              .map(
                (g, gi) =>
                  `<span class="group-chip" style="--gc:${GROUP_COLOURS[gi % GROUP_COLOURS.length]}">$${gi + 1} = ${escapeHtml(g ?? "(did not participate)")}</span>`,
              )
              .join("")
          : "<span class='muted'>No capture groups in this match.</span>";
      card.innerHTML = `<div class="match-head"><strong>“${escapeHtml(m.text)}”</strong><span>at ${m.index}–${m.end}</span></div><div class="group-chips">${groupsHtml}</div>`;
      matchesEl.appendChild(card);
    }
  } else if (!result.error) {
    matchesEl.innerHTML = "<p class='muted'>No matches in this test text. Try a preset, or loosen the pattern.</p>";
  }

  // Token chips (click one: it morphs active and shows its explanation)
  tokensEl.innerHTML = "";
  try {
    const tokens = tokenize(pattern);
    tokens.forEach((t, idx) => {
      const chip = document.createElement("button");
      chip.className = `token-chip kind-${t.kind}${idx === activeToken ? " active" : ""}`;
      chip.textContent = t.raw;
      chip.title = t.label;
      chip.addEventListener("click", () => {
        activeToken = idx;
        renderTokensOnly(tokens);
      });
      tokensEl.appendChild(chip);
    });
    const active = activeToken >= 0 ? tokens[activeToken] : undefined;
    if (active) {
      tokenDetailEl.innerHTML = `<strong>${escapeHtml(active.raw)}</strong> — ${escapeHtml(active.label)}<br><span class="muted">${escapeHtml(active.detail)}</span>`;
    } else {
      tokenDetailEl.innerHTML = "<span class='muted'>Click any token above to read what it does.</span>";
    }
  } catch {
    tokensEl.innerHTML = "<span class='muted'>Tokens unavailable for this pattern.</span>";
  }

  // Gotchas
  const gotchas = detectGotchas(pattern, fl, sample);
  gotchasEl.innerHTML =
    gotchas.length > 0
      ? gotchas
          .map(
            (g) =>
              `<li class="gotcha ${g.severity}"><strong>${escapeHtml(g.title)}</strong><span>${escapeHtml(g.detail)}</span></li>`,
          )
          .join("")
      : "<li class='gotcha ok'><strong>No traps spotted</strong><span>None of the usual suspects showed up in this pattern.</span></li>";

  // Replace preview
  const repl = previewReplace(pattern, fl, sample, replacementEl.value);
  replaceOutEl.textContent = repl.error ? repl.error : repl.output;

  // Share link stays in sync in the address bar (no navigation).
  try {
    const url = new URL(window.location.href);
    url.search = encodeState(pattern, fl, sample);
    window.history.replaceState(null, "", url);
  } catch {
    // Non-browser contexts: ignore.
  }
}

function renderTokensOnly(tokens: ReturnType<typeof tokenize>) {
  // Re-render only the token row + detail so the active chip morphs in place.
  const chips = Array.from(tokensEl.children) as HTMLElement[];
  chips.forEach((c, idx) => c.classList.toggle("active", idx === activeToken));
  const t = activeToken >= 0 ? tokens[activeToken] : undefined;
  if (t) {
    tokenDetailEl.innerHTML = `<strong>${escapeHtml(t.raw)}</strong> — ${escapeHtml(t.label)}<br><span class="muted">${escapeHtml(t.detail)}</span>`;
  }
}

// Presets + traps
const presetsEl = $("presets");
for (const p of PRESETS) {
  const b = document.createElement("button");
  b.className = "preset";
  b.textContent = p.name;
  b.addEventListener("click", () => {
    patternEl.value = p.pattern;
    sampleEl.value = p.sample;
    replacementEl.value = p.replacement;
    setFlags(p.flags);
    activeToken = -1;
    render();
  });
  presetsEl.appendChild(b);
}

// Initial state: share URL wins, otherwise the greedy-trap demo.
const shared = decodeState(window.location.search);
if (shared) {
  patternEl.value = shared.pattern;
  sampleEl.value = shared.sample;
  setFlags(shared.flags);
} else {
  const trap = PRESETS[PRESETS.length - 1];
  if (trap) {
    patternEl.value = trap.pattern;
    sampleEl.value = trap.sample;
    replacementEl.value = trap.replacement;
    setFlags(trap.flags);
  }
}

for (const el of [patternEl, sampleEl, replacementEl]) el.addEventListener("input", () => { activeToken = -1; render(); });
for (const id of FLAG_IDS) $(`flag-${id}`).addEventListener("change", render);

$("copy-pattern").addEventListener("click", () => void copyText(patternEl.value, "Pattern"));
$("copy-summary").addEventListener("click", () => void copyText(summaryEl.textContent ?? "", "Summary"));
$("copy-link").addEventListener("click", () => void copyText(window.location.href, "Share link"));
$("copy-replace").addEventListener("click", () => void copyText(replaceOutEl.textContent ?? "", "Replacement output"));

render();
