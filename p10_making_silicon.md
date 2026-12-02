---
title: "Step 10 — Making Silicon: From Netlist to Wafer"
description: "Pathway step 10. What an ASIC is; the chip project from spec through RTL freeze; front end and back end; physical design — floorplan, place and route, GDSII; design for test; tape-out; wafers, the reticle limit, defect density and yield; NRE, re-spins and bring-up; and PPA, the three numbers every decision trades."
---

[← Back to Contents](./README.md)

# Making Silicon: From Netlist to Wafer

> **The one-sentence version:** A design becomes a chip by turning its netlist into geometry: every cell placed, every wire routed, test structures added, every check passed. That geometry is sent to a factory as one file (tape-out), and the factory prints hundreds of copies per wafer. Defects ruin some of them, so cost grows faster than area. After tape-out, a bug costs new masks and months.

{% include stepkit.html %}

Step 9 ended with the <span class="term" data-t="fpga">FPGA</span>, a chip manufactured generically and then configured. This step follows the other path: manufacturing silicon for *one* design. Each stage is introduced in the order the work actually happens.

## Chips made for one job

An <dfn id="c-asic">ASIC</dfn> (application-specific integrated circuit) is a chip designed and manufactured for one particular purpose, such as an ML accelerator, a phone processor or a network switch. Compared with running the same <span class="term" data-t="rtl">RTL</span> on an FPGA, it is an order of magnitude smaller, faster and more power-efficient (Step 9's numbers), and much cheaper per unit in volume. In exchange it is very expensive and slow to *start*, and it can never be changed once made. "ASIC" in a meeting usually just means "the real chip, not the FPGA build".

## The project: from spec to freeze

An ASIC project starts with a <dfn id="c-spec">spec</dfn> (specification): the document that says what to build and how well. It lists the functions, the interfaces, the number of MACs, the clock target, the number formats and their rounding, and the budgets for power and area. Architects write it, and the ML team's requirements land in it, which is why Chapter 1 of the field guide calls the number-format part "the contract".

RTL design and its testing run in parallel for most of a project. Then comes a date everyone plans around, <dfn id="c-rtl-freeze">RTL freeze</dfn>: after it, the RTL may only change to fix bugs, because the next teams have started building on it and every change ripples through their work.

The work before freeze and the work after it are done by different people with different tools. Turning a netlist into a physical layout is called <dfn id="c-physical-design">physical design</dfn> (PD). Everything up to a verified RTL (architecture, design, verification) is the <dfn id="c-front-end">front end</dfn>. Everything from RTL to manufacturable geometry (synthesis, physical design, final checks) is the **back end**. ML engineers mostly meet the front end.

<figure class="plate"><div class="fig" data-fig="flow"><noscript>A chip project: spec, RTL and verification, RTL freeze, synthesis, place and route, sign-off, tape-out, fabrication, bring-up. Front end above, back end below.</noscript></div><figcaption><b>A chip project, front to back.</b> The two copper milestones freeze decisions: RTL freeze stops design changes; tape-out stops all changes. Click a stage.</figcaption></figure>

## Physical design: from netlist to geometry

The netlist from <span class="term" data-t="synthesis">synthesis</span> says which <span class="term" data-t="stdcell">standard cells</span> exist and how they connect, but not *where* anything goes. Physical design decides that, in three moves.

**Floorplan.** First the big decisions: the die's outline and size; where large blocks such as the accelerator and the CPU sit; where the pins are; and how power is distributed. That plan is the <dfn id="c-floorplan">floorplan</dfn>. A bad floorplan puts blocks that talk a lot far apart, and no later step can fully fix that.

**Place and route.** Then every standard cell, millions of them, is given an exact location in rows, and every net is given an exact path through a stack of metal wiring layers. A *clock tree* is built so the clock reaches every flip-flop at nearly the same moment. Because real wires now have real lengths and delays, the <span class="term" data-t="timing-closure">timing closure</span> of Step 8 is repeated with true wire delays, and cells are moved or resized until every path meets the clock. This is <dfn id="c-pnr">place and route</dfn> (P&R).

**The geometry file.** The result is pure geometry: millions of polygons on dozens of layers, each layer later printed from its own mask. It is stored in <dfn id="c-gdsii">GDSII</dfn>, a decades-old file format for exactly this (its successor OASIS is also common).

## Design for test

Manufacturing is imperfect, so every die has to be *tested* before it's sold, and testing billions of transistors from a few pins needs help built into the design. <dfn id="c-dft">Design for test</dfn> (DFT) adds that help. The main structure is the *scan chain*: in a special test mode, all the chip's flip-flops are linked into long shift registers, so a tester can shift in any state, run one clock cycle, and shift the result out to check it. Memories get built-in self-test circuits too. DFT costs a few percent of area, and nobody ships a chip without it.

## Tape-out

When the layout passes every final check ("sign-off": timing in every corner of voltage and temperature, power, and thousands of manufacturing rules), the GDSII is sent to the foundry. This moment is <dfn id="c-tapeout">tape-out</dfn>, a name from the days when the file went on magnetic tape. From now on the design is fixed.

## Wafers, the reticle, and yield

The foundry turns each layer of the GDSII into a *mask*, a stencil for light. Then it builds the chip layer by layer on a <dfn id="c-wafer">wafer</dfn>: a polished silicon disc, 300 mm across, that holds hundreds of copies of the die side by side. Each layer is printed by shining light through a mask onto the wafer, one rectangular field at a time.

That printing field has a maximum size, 26 mm × 33 mm ≈ 858 mm², called the <dfn id="c-reticle">reticle limit</dfn>. No single die can be bigger than one exposure field. The largest GPUs are built right up against it, and anything bigger has to be split into several dies (Step 13).

Wafers are not perfect. Tiny defects (a speck of dust, a flaw in a layer) land at random, and a die hit by one is usually dead. The average number of killer defects per cm² is the <dfn id="c-defect-density">defect density</dfn>, and the fraction of dies that come out working is the <dfn id="c-yield">yield</dfn>. A bigger die is a bigger target, so it is more likely to catch a defect:

- At 5 nm-class wafer prices (about $17,000 per wafer, CSET's 2020 estimate) and 0.1 defects per cm², a 150 mm² die gives **416 dies per wafer**, **86 % yield**, and about **$47 per good die**.
- Double the die to 300 mm² and each good die costs **2.44×** as much, not 2×: fewer dies fit on the round wafer, *and* a larger fraction of them are dead.

Try it, and watch the wafer map:

<div class="lab" data-lab="diecost" id="lab-diecost"><noscript>Interactive die cost: die area, wafer price and defect density give dies per wafer, yield and cost per good die.</noscript></div>

## The money and the risk

All the engineering before the first wafer is a one-time cost: the design team for a year or more, tool licences, licensed blocks, and a full set of masks for an advanced node. That is <dfn id="c-nre">NRE</dfn> (non-recurring engineering) cost, and for a large chip at an advanced node it is commonly reported in the tens to hundreds of millions of dollars. After that, each extra chip costs only its share of a wafer, plus packaging and test. ASICs pay off when volume is large enough to spread the NRE thin.

Months after tape-out, the first dies arrive. The team powers them up, boots them, uses the DFT structures to check them, and runs the same tests that were run before silicon. This is <dfn id="c-bring-up">bring-up</dfn>. If it reveals a design bug, the fix means changing the RTL, redoing the back end and making new masks. That is a <dfn id="c-respin">re-spin</dfn>, which costs months and millions. It is common: Siemens EDA's 2024 Wilson Research Group study found that only **14 % of ASIC projects achieved first-silicon success**. That one number explains why so much of a chip project is spent proving the design correct (Steps 16–17).

<div class="callout ml"><span class="ct">ML brain</span>NRE is like the cost of pre-training a foundation model: enormous, paid once, and only worth it if the result is used at scale. The per-chip cost is like the cost per query. Tape-out is releasing the weights with no possibility of fine-tuning: a mistake found after release means paying for another full training run (a re-spin), so teams spend most of the project checking before they press the button.</div>

## PPA: the three numbers every decision trades

You have now met all three numbers that every hardware decision is judged on:

- **Power**: watts, and energy per operation (Step 8);
- **Performance**: clock speed × work per cycle, limited by the critical path (Step 8);
- **Area**: mm² of silicon (Step 7), which this step turned into money.

Together they are <dfn id="c-ppa">PPA</dfn>. More MACs buy performance with area and power. A faster clock buys performance with power and pipeline registers. Fewer bits save area and power and may cost accuracy. Every question the hardware team asks the ML team ("can we drop this?", "is INT4 enough?") is really a question about PPA.

<div class="recap"><span class="rk">So far</span>
<ol>
<li>An <b>ASIC</b> is manufactured for one job; it starts from a <b>spec</b>, and <b>RTL freeze</b> ends design changes.</li>
<li><b>Front end</b> = up to verified RTL; <b>physical design</b> (back end) = <b>floorplan</b>, <b>place and route</b>, <b>GDSII</b>.</li>
<li><b>DFT</b> adds scan chains so every die can be tested.</li>
<li><b>Tape-out</b> sends the geometry to the foundry; dies are printed on <b>wafers</b>, at most one <b>reticle</b> in size.</li>
<li><b>Defect density</b> sets <b>yield</b>; bigger dies cost more than proportionally.</li>
<li><b>NRE</b> is paid once; <b>bring-up</b> tests first silicon; a design bug means a <b>re-spin</b>.</li>
<li><b>PPA</b> — power, performance, area — is how every decision is priced.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“If it isn’t in the <b data-t="spec">spec</b> by <b data-t="rtl-freeze">RTL freeze</b>, it isn’t in this <b data-t="asic">ASIC</b>. <b data-t="physical-design">PD</b> needs the netlist for the <b data-t="floorplan">floorplan</b>; <b data-t="pnr">P&amp;R</b> and <b data-t="dft">DFT</b> insertion take eight weeks; <b data-t="gdsii">GDSII</b> goes out at <b data-t="tapeout">tape-out</b> in Q3. We’re near the <b data-t="reticle">reticle</b> limit, so at this <b data-t="defect-density">defect density</b> the <b data-t="yield">yield</b> hurts, and every <b data-t="wafer">wafer</b> counts. The <b data-t="nre">NRE</b> is already spent; a <b data-t="respin">re-spin</b> after <b data-t="bring-up">bring-up</b> would wreck the <b data-t="ppa">PPA</b> and the schedule. That’s the <b data-t="front-end">back end</b>’s view, anyway.”</p><span class="oh-who">— a program manager, at the tape-out planning meeting</span></div>

## Key Takeaways

- An ASIC is manufactured for one purpose: efficient and cheap in volume, expensive to start, impossible to change.
- A project runs spec → RTL + verification → RTL freeze → synthesis → place and route → sign-off → tape-out → fab → bring-up.
- Physical design turns the netlist into geometry: floorplan, cell placement, routing, clock tree, timing closure with real wires, ending in a GDSII file.
- DFT scan chains let every manufactured die be tested; tape-out sends the GDSII to the foundry.
- Dies are printed on 300 mm wafers and can't exceed the ~858 mm² reticle; random defects make yield fall as die area grows, so 2× area costs about 2.4× per good die.
- NRE is the one-time cost; a design bug found at bring-up means a re-spin, and only 14 % of projects get first silicon right.
- PPA (power, performance, area) is the currency every hardware decision is priced in.

## Check Yourself

<details class="check"><summary>Why can't the ML team change the rounding mode a month after RTL freeze without a fight?</summary><p>After freeze the back end is building on the RTL. Any change has to be re-verified, re-synthesized and re-closed for timing, which risks the tape-out date.</p></details>
<details class="check"><summary>What does a scan chain let a tester do?</summary><p>Shift any chosen state into every flip-flop, run the clock once, and shift the resulting state out to compare with the expected answer. This tests the logic of every manufactured die from a few pins.</p></details>
<details class="check"><summary>Why does doubling die area more than double the cost of each good die?</summary><p>Fewer large dies fit on a round wafer, and each large die is more likely to be hit by a defect, so yield drops. Both effects compound.</p></details>
<details class="check"><summary>A design would need a 1,000 mm² die. What is the problem?</summary><p>It exceeds the ~858 mm² reticle limit, so it can't be printed as one die. It has to be split across several dies (Step 13) or shrunk.</p></details>
<details class="check"><summary>What is the difference between NRE and unit cost?</summary><p>NRE is paid once to design and tape out the chip; unit cost is paid for every chip made (wafer share, packaging, test). Volume spreads the NRE.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>Step 7 hinted that a MAC array is a small part of an ML chip. The rest is <i>memory</i>, and moving numbers in and out of memory costs more energy than computing with them. Step 11 shows where the numbers live, on the die and off it.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | The design flow; floorplanning, placement, routing; design for test |
| Computer Architecture: A Quantitative Approach, 6th ed. | Hennessy & Patterson, 2017 | ISBN 978-0128119051 | Dies per wafer and die-cost formulas; NRE |
| Yield of Integrated Circuits | Murphy, Proc. IEEE 1964 | doi:10.1109/PROC.1964.3442 | The yield model used for the numbers above |
| AI Chips: What They Are and Why They Matter | Khan & Mann (CSET), 2020 | [cset.georgetown.edu](https://cset.georgetown.edu/publication/ai-chips-what-they-are-and-why-they-matter/) | Modelled 5 nm wafer price (~$17,000) |
| 2024 Wilson Research Group IC/ASIC Functional Verification Trend Report | Foster / Siemens EDA, 2024 | [resources.sw.siemens.com](https://resources.sw.siemens.com/en-US/white-paper-2024-wilson-research-group-ic-asic-functional-verification-trend-report/) | 14 % first-silicon success |
| PPA & die economics (this guide, Chapter 10) | divine-benevolence, 2026 | [10_ppa_and_die_economics](10_ppa_and_die_economics.md) | Dies per wafer, yield and cost ratios (computed in `hw-core.js`) |
