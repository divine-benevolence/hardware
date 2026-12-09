---
title: "The Pathway: Route & Concept Map"
description: "The map of the pathway: eighteen steps in six legs, the must-know ideas everything rests on, and an interactive concept map of all 171 ideas in the guide — click any idea to see every idea it depends on and every idea it unlocks."
wide: true
---

[← Back to Contents](./README.md)

# The Pathway

> **The one-sentence version:** One continuous route from a single switch to a whole ML chip, in eighteen steps. Every idea in the guide is introduced exactly once, and only after everything it depends on, so nothing arrives out of nowhere.

{%- assign steps = site.data.pathway.steps -%}
{%- assign n_concepts = 0 -%}{%- assign n_core = 0 -%}
{%- for s in steps -%}{%- assign n_concepts = n_concepts | plus: s.concepts.size -%}{%- for c in s.concepts -%}{%- if c.core -%}{%- assign n_core = n_core | plus: 1 -%}{%- endif -%}{%- endfor -%}{%- endfor %}

<div class="hh-stats">
<div class="hh-stat"><b>{{ steps.size | minus: 1 }}</b><span>steps</span></div>
<div class="hh-stat"><b>{{ n_concepts }}</b><span>ideas, each introduced once</span></div>
<div class="hh-stat"><b>{{ n_core }}</b><span>marked must-know</span></div>
<div class="hh-stat"><b>0</b><span>used before they're explained</span></div>
</div>

## How to walk it

1. **See it whole first.** [The Big Picture](big_picture.md) is a scroll-through picture of the entire process, from one PyTorch layer down to a transistor and back out to a packaged, verified chip. Read it once without trying to remember anything.
2. **Then walk the steps in order.** Each step opens with two panels: *Built on* lists the earlier ideas it uses, each linking back to where it was explained; *New in this step* lists what it introduces. A new idea is highlighted where it is defined. Each step ends with an overheard sentence you can now decode, check-yourself questions, and a bridge to the next step.
3. **Then use the field guide for depth and revision.** The twenty-five chapters after the pathway go deeper, with more code, numbers and labs. Each one names the steps it builds on, and every dotted term in them opens a card that links back to the step where it was introduced.

## The spine: ideas everything else hangs on

If you remember only these, in this order, every other idea in the guide has a place to attach. Each one is built from the ones before it.

<div class="chain">
{%- for id in site.data.pathway.spine -%}
{%- for s in steps -%}{%- for c in s.concepts -%}{%- if c.id == id -%}{%- assign t = site.data.phrasebook.terms | where: "id", id | first -%}
{%- unless id == site.data.pathway.spine.first %}<i>→</i>{% endunless %}<a href="{{ s.file }}.html#c-{{ id }}"><span>step {{ s.n }}</span>{{ t.term | split: " (" | first }}</a>
{%- endif -%}{%- endfor -%}{%- endfor -%}
{%- endfor %}
</div>

In one breath: a **bit** is a voltage; **transistors** switch it; a few make a **logic gate**; gates without memory are **combinational logic**; with **binary numbers** they build adders and multipliers and so the **MAC**; a **clock** tells **registers** when to remember; describing registers and the logic between them is **RTL**, written in **Verilog**; **synthesis** turns it into gates; the **critical path** sets the clock; **tape-out** sends it to be made; **SRAM** feeds the **MAC array**; numbers are **fixed point**; and the chip must be **bit-exact** with its reference.

## The route

<div class="route">
{%- for leg in site.data.pathway.legs %}
<div class="leg"><div class="leg-h"><b>{% if leg.id == "0" %}Start{% else %}Leg {{ leg.id }}{% endif %}</b><span>{{ leg.name }}</span><p>{{ leg.blurb }}</p></div><div class="leg-steps">
{%- for s in steps -%}{%- if s.leg == leg.id %}
<a class="rt-step" href="{{ s.file }}.html" data-path="/{{ s.file }}"><span class="rt-n">{% if s.n == 0 %}scroll-through{% else %}step {{ s.n }}{% endif %}</span><b>{{ s.short }}</b><span class="rt-q">{{ s.q }}</span>{% if s.concepts.size > 0 %}<span class="rt-c">{% for c in s.concepts %}{% assign t = site.data.phrasebook.terms | where: "id", c.id | first %}<span{% if c.core %} class="core"{% endif %}>{{ t.term | split: " (" | first }}</span>{% endfor %}</span>{% endif %}</a>
{%- endif -%}{%- endfor %}
</div></div>
{%- endfor %}
</div>

## The concept map

Every idea in the guide, row by row in the order the pathway introduces them. **Click an idea** to light up everything it depends on (blue, all the way back to Step 1) and everything that depends on it (amber). Ideas with a dot are must-know. Search to find a word you heard in a meeting and see exactly what you need to learn first.

<div class="cmap-wrap">
<div class="cmap-tools"><label class="sr" for="cmQ">Find an idea</label><input type="search" id="cmQ" placeholder="find an idea: “RTL”, “slack”, “CoWoS”, “bit-exact”…" autocomplete="off"><label><input type="checkbox" id="cmCore"> must-know only</label></div>
<div class="cmap-info" id="cmInfo" aria-live="polite">Click any idea below.</div>
<div class="fig" data-fig="cmap"><noscript>The concept map needs JavaScript. The route above lists every idea by step.</noscript></div>
</div>
<script type="application/json" id="pwData">{"steps": {{ steps | jsonify }}, "terms": {{ site.data.phrasebook.terms | jsonify }}}</script>

## From the pathway to the field guide

Each field-guide chapter revisits one or more steps at reference depth. Read a step, then its chapter, for the full treatment.

| Field-guide chapter | Builds on pathway steps |
|---|---|
{%- for item in site.navigation -%}{%- assign inum = item.n | plus: 0 -%}{%- if inum > 0 -%}{%- assign f = item.url | remove_first: "/" %}
| [U{{ item.n }} · {{ item.title }}]({{ f }}.html) | {% for s in steps %}{% if s.revise contains f %}[{% if s.n == 0 %}Big Picture{% else %}{{ s.n }} · {{ s.short }}{% endif %}]({{ s.file }}.html) {% endif %}{% endfor %} |
{%- endif -%}{%- endfor %}
