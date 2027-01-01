# CLAUDE.md — Hardware Engineering field guide

Instructions for any assistant (or person) editing this repository. Read PROMPT.md for the full authoring spec.

## Standing rules from the owner

1. **The last page is always the references page.** `sources.md` (“Sources & Further Reading”) must stay the
   **final entry** in `_config.yml` → `navigation`, and must list every GitHub repository, open-source tool,
   book, paper, standard, vendor document and article used to write the site. Whenever a change relies on a
   new source, add it to that chapter’s `## References` table **and** to `sources.md` in the same commit.
   `tools/check_site.py` fails if `sources` is not the last navigation entry.
   The owner wants this for every guide site they build: when creating a new site, give it a final
   “Sources & Further Reading” page built the same way.
2. **The appearance/theme selector is a paint-palette icon, icon only** — no text label beside it, and never “Aa”. It lives in `_layouts/default.html` (`#prefsOpen`, class `palette-ic`).
3. Be creative and visual: every chapter has an “Overheard in the design review” quote with tappable jargon,
   at least one figure plate, an “ML brain” callout, and — where it helps — a live lab.
4. **Nothing appears out of nowhere.** The site opens with a learning path that precedes the reference chapters:
   **The Big Picture** (`big_picture.md`, a scroll-driven picture of the whole process — the first page to read),
   **the Pathway map** (`pathway.md`), and **eighteen pathway steps** (`p01_…md` … `p18_…md`) that introduce every
   concept exactly once, in prerequisite order. `_data/pathway.yml` is the source of truth: each step lists the
   concepts it introduces and what each one `needs`. Every phrasebook term must be introduced on some step.
   In a step, define each new concept with `<dfn id="c-ID">…</dfn>` and only use a tappable term (`data-t`) once it
   has been introduced (on an earlier step, or earlier on the same page). A step's Overheard quote comes at the end
   as a “Checkpoint” and uses only terms already introduced. `tools/check_site.py` enforces all of this.
   The field-guide chapters stay reference/revision material; each one shows a “learn it first” banner built from the
   steps whose `revise` list names it. When adding a new term: add it to `_data/phrasebook.yml`, add it to the step
   where it first belongs in `_data/pathway.yml` (with its `needs`), and define it there with a `<dfn>`.

## Build and check

```bash
export LC_ALL=C.UTF-8
bundle exec jekyll build --baseurl /hardware
python3 tools/run_snippets.py [0-9]*.md p[0-9]*.md   # runs Python and `// run: iverilog` Verilog blocks; needs iverilog, yosys, verilator, cocotb, pyuvm, gcc and libsystemc-dev
python3 tools/build_index.py                      # regenerates assets/data/search.json and llms.txt from _site
node tools/test_labs.js                           # lab arithmetic agrees with the chapters
python3 tools/check_site.py                       # structure, links, figure/lab/term ids, pathway order, sources-last rule
```

## Layout of the repository

- Start here: `big_picture.md` (scroll-driven stage, scenes in `assets/js/hw-scrolly.js`) and `pathway.md` (route,
  spine and interactive concept map, `F.cmap` in `hw-figs.js`).
- Pathway steps `p01_…md` to `p18_…md`, driven by `_data/pathway.yml`; each includes `{% include stepkit.html %}` after
  the dek (built-on / new-here panels); the layout adds the step trace header and `_includes/stepend.html`.
- Field-guide chapters `01_…md` to `25_…md` (the layout adds `_includes/prereq.html`); instruments `phrasebook.md`,
  `labs.md`, `sources.md`; home is `README.md`.
- `_data/phrasebook.yml` — every jargon term (drives the Phrasebook page and the `data-t` popovers; popovers link to
  the pathway step that first explains each term).
- `_data/labs.yml` — the Bench; `_data/related.yml` — companion-guide links.
- `assets/js/hw-core.js` — pure functions (tested); `hw-labs.js` — labs; `hw-figs.js` — figure plates and
  waveforms; `hw-ui.js` — chrome; `warmth.js` — the Sepia warmth slider (Night Shift–style; the same file is used
  by every sepia site, so change it everywhere at once); `assets/css/hw.css` — the “Floorplan” design system.

## Footer bar and search tags

- `assets/js/footbar.js` adds Star, Bookmark, Share, Cite and the visitor count after the feedback link. The file is the same
  in every guide: change it everywhere at once.
- `_includes/seo.html` writes the canonical address, preview card and citation tags. The preview picture is
  `assets/social.png` (1200 × 630, a screenshot of the home page): retake it after a redesign.

## Languages

- The chapters are written in English only. `assets/js/i18n.js` shows them in Chinese, block by block, from the generated dictionaries in
  `i18n/zh/`. It is the same file in every guide: change it everywhere at once. Never edit a dictionary by hand.
- After an edit the changed paragraph shows in English until the dictionaries are made again. How:
  `scripts/guides-i18n/README.md` in `divine-benevolence.github.io`.
- `translate="no"` on an element keeps it, and all inside it, in English.
