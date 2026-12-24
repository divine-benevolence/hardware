# Authoring Spec — Hardware Engineering, A Field Guide for ML Engineers

How this site is written and built, so new chapters and edits stay consistent. Not published (`_config.yml` excludes it).

## Audience and promise

- Readers: ML engineers — people who train, quantize and deploy models — who sit in meetings with chip designers
  working on ML ASICs and want to understand, and contribute to, those conversations.
- Every chapter translates one region of hardware jargon into the reader’s world, shows the mechanism, computes the
  numbers, and ends with what the ML team should bring to the table.
- Plain, direct prose. Numbers over adjectives. Name the node, tool, version and date whenever a figure is quoted;
  mark vendor and press figures as such.

## Structure: the pathway first, the field guide second

Readers start with **The Big Picture** (`big_picture.md`): a scroll-driven stage that zooms from a PyTorch layer down
to a transistor and back out to a packaged chip, then through how it is made and how its numbers are proven. Each
card explains its labels in plain words and links to the step that teaches them. Then **the Pathway**: eighteen steps
in six legs (switch to circuit; describing hardware; making it real; building an ML chip; getting the numbers right;
the whole picture). Every concept is introduced exactly once, only after the concepts it needs (`_data/pathway.yml`).
The twenty-five field-guide chapters follow for depth and revision.

### Step skeleton

```
---
title: "Step N — Title"
description: "Pathway step N. …"
---

[← Back to Contents](./README.md)

# Title

> **The one-sentence version:** …

{% include stepkit.html %}

Opening that connects to the previous step, using <span class="term" data-t="earlier-term">earlier terms</span>.

## Sections — each new idea defined once: <dfn id="c-ID">name</dfn>
(figure plate · ML brain callout · lab or runnable code where it helps · a "So far" recap box)

## Checkpoint: now you can decode this        (the Overheard quote, using only introduced terms)
## Key Takeaways
## Check Yourself
<div class="bridge">…why the next step is needed…</div>
## References
```

## Accuracy rules

1. **Compute, do not recall.** Gate counts come from Yosys runs, simulation outputs from Icarus Verilog or Verilator,
   arithmetic from Python. A ```` ```python ```` or ```` ```verilog ```` block (first line `// run: iverilog`)
   followed by a ```` ```text ```` block is executed by `tools/run_snippets.py`, which writes the real output.
   Blocks that need unavailable tools start with `# no-run` / `// no-run`.
2. **Prose follows the output.** If a run contradicts the draft, change the text.
3. **Primary sources, dated.** Every chapter ends with `## References`
   (`| Source | Author / Org, Year | Link | What this chapter takes from it |`).
4. **The last page is the references page.** Every source a chapter uses also appears in `sources.md`, which is always
   the final navigation entry (see CLAUDE.md).
5. **Labs and text agree.** Lab arithmetic lives in `assets/js/hw-core.js`; `tools/test_labs.js` checks it against the
   numbers printed in chapters.

## Field-guide chapter skeleton

```
---
title: "Title"
description: "One or two sentences for search, llms.txt and link previews."
related:
  - { id: <key in _data/related.yml>, why: "What the reader finds there." }
---

[← Back to Contents](./README.md)

# Title

> **The one-sentence version:** …                                   rendered as the dek

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“… <b data-t="term-id">jargon</b> …”</p><span class="oh-who">— who</span></div>

## Sections (h2s are numbered §01 … with a clock-wave glyph)
<figure class="plate"><div class="fig" data-fig="NAME"></div><figcaption>…</figcaption></figure>
<figure class="wave-plate"><div class="wave" data-wave='{"signal":[…]}'></div><figcaption>…</figcaption></figure>
<div class="lab" data-lab="NAME" id="lab-NAME"><noscript>…</noscript></div>
<div class="callout ml|note|pitfall|practice|hw|ponder|story"><span class="ct">Label</span>…</div>

## Key Takeaways
## Check Yourself            (4–6 <details class="check">)
## References
```

## Components

| Component | Markup |
|---|---|
| Overheard quote | `.overheard` > `.oh-k`, `p.oh-q` with `<b data-t="id">`, `.oh-who` — ids from `_data/phrasebook.yml` |
| Inline term | `<span class="term" data-t="id">word</span>` — opens the phrasebook popover |
| Rosetta (ML ⇄ HW) | `.rosetta` > `.ro-h` + `.ro` rows of `<div><b>…</b>…</div><i>⇄</i><div>…</div>` |
| Figure plate | `figure.plate` > `.fig[data-fig]` — figures in `assets/js/hw-figs.js` |
| Waveform | `figure.wave-plate` > `.wave[data-wave]` — WaveDrom-like JSON: `p` clock, `0 1 x z`, `=` and `2–9` bus with `data` labels, `.` extend; `marks` |
| Lab | `.lab[data-lab]` — registered in `_data/labs.yml`, built in `assets/js/hw-labs.js` |
| Cards / flow / facts / compare / stack / timeline | `.cards > .card.c1..c6`, `.flow > .fn + .fa`, `.facts`, `.compare`, `.stack > .cN`, `.timeline > .tl` |
| Sidenote | `<aside class="side"><span class="sk">label</span>…</aside>` |
| Check | `<details class="check"><summary>Q</summary><p>A</p></details>` |

No inline `style=""` in content. Raw HTML blocks must not contain blank lines. Use `.html` links inside raw HTML.

## Design system — “Floorplan”

- **Themes:** eight — sepia (default), light, dark, blueprint (cyanotype with a drafting grid), phosphor (green CRT with scanlines), amber (warm terminal), solder (PCB green with gold pads) and neon (synthwave glow). Background effects come from `--bgfx`. Seven fixed accents plus **Auto** (the default), which takes the theme’s own signature accent (`--theme-acc-d`). **Sepia warmth:** while Sepia is on, a Night Shift–style slider under the theme row (`assets/js/warmth.js`, shared with every sepia site) shifts the paper, surfaces, ink and rules from near-neutral (Less Warm) through the theme as designed (centre detent) to 3000 K black-body amber (More Warm); accents are untouched and luminance is kept, so contrast holds. Stored in `localStorage['hw-warmth']` and applied before first paint.
  Eight code themes. Three text sizes; serif or sans prose. Stored in `localStorage['hw-prefs']`.
- **The appearance menu opens from an icon-only paint-palette button** (no text label) whose four paint dots take the current accent and palette.
- **Type:** Source Serif 4 (prose), IBM Plex Sans (headings, UI), IBM Plex Mono (code, labels).
- **Signature pieces:** reading progress is a 16-cycle clock waveform under the bar; chapter numbers are drawn as an IC
  package whose top pins spell the number in binary (designator U01…U25); the contents is a “pin-out” with a 4-LED meter
  per chapter; section numbers carry a square-wave glyph; figures sit on schematic plates with corner ticks; the home page
  is an interactive die floorplan.
- **Read tracking:** a section counts as read when its end scrolls into view; stored in `localStorage['hw-progress']`.

## Checks before pushing

```bash
python3 tools/run_snippets.py --check [0-9]*.md p[0-9]*.md
bundle exec jekyll build --baseurl /hardware
python3 tools/build_index.py --check
node tools/test_labs.js
python3 tools/check_site.py
```

Open a few pages in all four themes and at phone width (no horizontal page scroll).
