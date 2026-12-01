#!/usr/bin/env python3
"""Structural checks for the Hardware Engineering site. Run after a Jekyll build.

- `sources` is the LAST navigation entry (owner's standing rule; see CLAUDE.md)
- every chapter has Key Takeaways, Check Yourself and References sections and an Overheard quote
- every data-fig, data-lab and data-t id used in content exists
- no inline style="" in content files
- every internal link in the built site resolves to a file
"""
import glob
import os
import re
import sys

import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
errors = []


def err(msg):
    errors.append(msg)


cfg = yaml.safe_load(open(os.path.join(ROOT, "_config.yml")))
nav = [i for i in cfg["navigation"] if i["url"]]
if nav[-1]["url"] != "/sources":
    err(f"the last navigation entry must be /sources (Sources & Further Reading), found {nav[-1]['url']}")

terms = {t["id"] for t in yaml.safe_load(open(os.path.join(ROOT, "_data", "phrasebook.yml")))["terms"]}
labs_yml = {l["name"] for l in yaml.safe_load(open(os.path.join(ROOT, "_data", "labs.yml")))}
figs_js = open(os.path.join(ROOT, "assets", "js", "hw-figs.js")).read()
labs_js = open(os.path.join(ROOT, "assets", "js", "hw-labs.js")).read()
figs = set(re.findall(r"^\s*F\.(\w+) = function", figs_js, re.M))
labs = set(re.findall(r"^\s*LABS\.(\w+) = function", labs_js, re.M))
for name in labs_yml - labs:
    err(f"_data/labs.yml lists lab '{name}' that hw-labs.js does not define")

content = sorted(glob.glob(os.path.join(ROOT, "[0-9]*.md"))) + [os.path.join(ROOT, f) for f in ("README.md", "phrasebook.md", "labs.md", "sources.md")]
for path in content:
    fn = os.path.basename(path)
    src = open(path, encoding="utf-8").read()
    src = re.sub(r"`[^`\n]*`", "", src)                 # ignore markup quoted in inline code
    if 'style="' in src:
        err(f"{fn}: inline style attribute in content")
    for f in re.findall(r'data-fig="([^"]+)"', src):
        if f not in figs:
            err(f"{fn}: unknown figure '{f}'")
    for l in re.findall(r'data-lab="([^"]+)"', src):
        if l not in labs:
            err(f"{fn}: unknown lab '{l}'")
    for t in re.findall(r'data-t="([^"]+)"', src):
        if t not in terms:
            err(f"{fn}: unknown phrasebook term '{t}'")
    if re.match(r"\d\d_", fn):
        for h in ("## Key Takeaways", "## Check Yourself", "## References"):
            if h not in src:
                err(f"{fn}: missing '{h}'")
        if 'class="overheard"' not in src:
            err(f"{fn}: missing the Overheard quote")
        # raw HTML blocks must not contain blank lines (kramdown would end the block)
        for m in re.finditer(r"^<(div|figure|aside)[^>]*>(?:(?!^</\1>).)*?^\s*$", src, re.M | re.S):
            block = m.group(0)
            if "\n\n" in block and not block.rstrip().endswith(">"):
                err(f"{fn}: blank line inside a raw HTML block near: {block[:60]!r}")
                break

site = os.path.join(ROOT, "_site")
if os.path.isdir(site):
    base = cfg["baseurl"]
    for page in glob.glob(os.path.join(site, "*.html")):
        doc = open(page, encoding="utf-8").read()
        for href in re.findall(r'href="([^"#?]+)(?:#[^"]*)?"', doc):
            if href.startswith(("http", "mailto:", "data:")) or not href:
                continue
            p = href[len(base):] if href.startswith(base) else href
            if p.startswith("/"):
                target = os.path.join(site, p.lstrip("/"))
            else:
                target = os.path.join(os.path.dirname(page), p)
            if p.endswith("/") or p == "":
                target = os.path.join(target, "index.html")
            if not (os.path.exists(target) or os.path.exists(target + ".html")):   # Pages serves /x as /x.html
                err(f"{os.path.basename(page)}: broken link {href}")
else:
    err("_site not found: build the site first")

if errors:
    print("\n".join(errors), file=sys.stderr)
    print(f"{len(errors)} problem(s)", file=sys.stderr)
    sys.exit(1)
print(f"site checks passed: {len(nav)} pages, {len(terms)} terms, {len(figs)} figures, {len(labs)} labs; sources is the last page")
