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
2. **The appearance/theme selector is a paint-palette icon** (with “Appearance” beside it on wide screens),
   never “Aa”. It lives in `_layouts/default.html` (`#prefsOpen`, class `palette-ic`).
3. Be creative and visual: every chapter has an “Overheard in the design review” quote with tappable jargon,
   at least one figure plate, an “ML brain” callout, and — where it helps — a live lab.

## Build and check

```bash
export LC_ALL=C.UTF-8
bundle exec jekyll build --baseurl /hardware
python3 tools/run_snippets.py [0-9]*.md          # runs Python and `// run: iverilog` Verilog blocks; needs iverilog, yosys, verilator, cocotb
python3 tools/build_index.py                      # regenerates assets/data/search.json and llms.txt from _site
node tools/test_labs.js                           # lab arithmetic agrees with the chapters
python3 tools/check_site.py                       # structure, links, figure/lab/term ids, sources-last rule
```

## Layout of the repository

- Chapters `01_…md` to `19_…md`; instruments `phrasebook.md`, `labs.md`, `sources.md`; home is `README.md`.
- `_data/phrasebook.yml` — every jargon term (drives the Phrasebook page and the `data-t` popovers).
- `_data/labs.yml` — the Bench; `_data/related.yml` — companion-guide links.
- `assets/js/hw-core.js` — pure functions (tested); `hw-labs.js` — labs; `hw-figs.js` — figure plates and
  waveforms; `hw-ui.js` — chrome; `assets/css/hw.css` — the “Floorplan” design system.
