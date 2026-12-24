---
title: "The Bench"
description: "All twenty-two live labs in one place: binary numbers and a clock you can tick, gates and LUTs, pipelines, MAC area, SRAM, line buffers, die cost and wafer maps, fixed point and requantization, the four-model ladder, random tensors, layer-versus-model error, simulation speed, packaging, tiling, architecture energy, shifts, a fixed-point MAC, valid/ready handshakes and HLS unrolling."
wide: true
---

[← Back to Contents](./README.md)

# The Bench

> **The one-sentence version:** {{ site.data.labs | size }} instruments you can play with, each embedded in the chapter that explains it — and all of them computed by the same functions the chapters quote, so the numbers agree.

Every lab runs in your browser with no server. The arithmetic lives in one small library (`assets/js/hw-core.js`) that is also tested against the numbers printed in the chapters.

<div class="bench">
{%- for l in site.data.labs -%}
{%- assign c0 = l.ch | slice: 0 %}
<a href="{{ l.ch }}.html#lab-{{ l.name }}"><span class="bk-k">{% if c0 == "p" %}Pathway step {{ l.ch | slice: 1, 2 | plus: 0 }}{% else %}Chapter {{ l.ch | slice: 0, 2 | plus: 0 }}{% endif %} · lab</span><b>{{ l.title }}</b>{{ l.desc }}</a>
{%- endfor %}
</div>

## How the labs are built

- Each lab is a `<div class="lab" data-lab="NAME">` in a chapter, built by `assets/js/hw-labs.js`.
- All arithmetic — gate counts, yield models, fixed-point rounding, requantization, error metrics, energy models — is in `assets/js/hw-core.js`, with no DOM, so `node tools/test_labs.js` can check it against the chapters’ printed numbers.
- Random experiments use a seeded generator, so a lab shows the same result for the same settings every time.
