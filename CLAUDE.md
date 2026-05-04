# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

This is a **design handoff bundle** from Claude Design (claude.ai/design), not a running application. There is no build system, package manager, test suite, or lint config — the deliverable is a self-contained HTML/CSS/JS prototype meant to be re-implemented in a real codebase.

Per `README.md`, before changing anything design-related you must:

1. Read `chats/chat1.md` end-to-end. It contains the iteration history and explains the design decisions (palette, logo, sections) the user explicitly approved.
2. Read `project/Southeastern Homepage.html` top-to-bottom. The README names this as the primary file the user had open at handoff, even though `index.html` at the repo root mirrors the same prototype.
3. Do **not** open the HTML in a browser or take screenshots unless the user asks — everything (dimensions, colors, layout) is in the source.

When implementing for a real target stack, recreate the visuals pixel-perfectly but do **not** copy the prototype's internal structure unless it happens to fit.

## File layout (and which file to edit)

- `index.html` — root prototype, the latest version with all iterations applied. Edits to the live design go here.
- `project/Southeastern Homepage.html` — the canonical handoff copy referenced by `README.md`. Keep in sync with `index.html` when making design changes (they are intentional duplicates).
- `project/Southeastern Homepage v1.html` — earlier draft kept for reference. Do not edit.
- `project/tweaks-panel.jsx` — shared React component loaded by the prototypes via `<script type="text/babel" src="project/tweaks-panel.jsx">`. Provides `useTweaks`, `TweaksPanel`, `TweakSection`, `TweakColor`, `TweakSlider`, `TweakRadio`, `TweakToggle`. See the file header for the full API.
- `project/assets/spsg-logo.jpg`, `project/uploads/Southeastern-Public-Safety-Logo-1-e1551709564533.jpg` — the real client logo. Both copies exist; the prototypes reference `project/assets/spsg-logo.jpg`.
- `chats/chat1.md` — iteration transcript. Source of truth for user intent.

## Brand decisions already locked in (do not reverse)

The chat went through several iterations. These outcomes are settled — do not silently undo them:

- **Palette is navy + gold/amber, not red.** The first draft used red; the user said "the colors don't seem to match the logo" and the palette was shifted to `--navy-1: #0A1A38` + `--gold: #D9B24A`. Red references survive only as alias variables; all visual usage is gold.
- **Use the real logo image** (`project/assets/spsg-logo.jpg`) in both nav and footer. An earlier SVG shield was rejected.
- **Logo sizing**: 48px in the nav, 56px in the footer (last user request bumped it ~40%).
- **Aesthetic is "Apple-style"**: glass pill nav, layered hero with floating photo + glass ops card + dark stat stack, large rounded radii, generous whitespace, big editorial type with italic Newsreader accents.
- **Nav consolidates "Insights" into "News & Insights"** — do not add both as separate links unless asked.

## Architecture of the prototype

- **Fixed-width desktop mockup.** Everything renders inside `.stage { width: 1600px }` — this is a high-fidelity design comp, not responsive.
- **CSS custom properties on `:root`** drive the palette (`--navy-1/2/3`, `--gold`, `--gold-soft`, `--ink`, `--text`, `--muted`, `--paper`) and the radius scale (`--radius-lg/md/sm`). Change these instead of hardcoding values.
- **Typography**: Inter (UI/headlines), Newsreader italic (editorial accent inside `<em>`), JetBrains Mono (labels, ticker, photo captions). All loaded from Google Fonts CDN at the top of the file.
- **Section order** (top to bottom): sticky glass nav → hero → News & Insights → trust strip → services → stats → expertise → testimonials → dark CTA band → footer.

## Tweaks panel protocol (important when editing `index.html`)

The host harness (Claude Design / preview) toggles edit mode via `postMessage` and reads tweak defaults out of the HTML by string-matching the `EDITMODE-BEGIN` / `EDITMODE-END` sentinel comments. **Preserve those exact comment markers** around the `TWEAK_DEFAULTS` object literal — removing or reformatting them breaks the tooling.

Pattern in `index.html`:

```js
const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{ ...defaults... }/*EDITMODE-END*/;
function App(){
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  React.useEffect(() => { /* apply t.* to CSS vars and DOM */ }, [t]);
  return <TweaksPanel>{/* Tweak* controls */}</TweaksPanel>;
}
```

The effect maps tweak values onto `:root` CSS variables (`--gold`, `--navy-1`, `--radius-lg`, `--radius-md`) and direct DOM mutations on `.hero h1`, `.nav`, `.hero-photo`, `.ops-card`, `.section`. When adding a new tweak, prefer setting CSS variables over mutating elements directly.

## News & Insights — RSS integration hook

The section under the hero (`<section class="news">`) is intentionally rendered with static `<article>` placeholders. A comment block immediately above the section spells out the wiring plan. When wiring real data, swap the static markup for elements rendered from `fetch('/api/news')` (server-side proxy, since browser CORS will block most news sites directly) and preserve the `data-source` and `data-time` attributes — they drive the source pill and timestamp display.

## Common operations

There are no commands to run — no `npm install`, no test runner, no linter. To preview the design, open `index.html` directly in a browser (only when the user asks). React 18 + Babel Standalone are loaded from `unpkg` at runtime to support the tweaks panel; nothing is bundled.
