---
title: "The Room: Who Builds a Chip, and the Words They Use"
description: "Who sits in an ML-ASIC design review, what each team owns, the milestones from spec to silicon, a map that places every piece of chip jargon on one of seven layers, and the four things the hardware team needs from the ML team."
related:
  - { id: chips-flow, why: "The RTL-to-GDSII flow stage by stage, with synthesis scripts and timing reports." }
  - { id: chips-asic, why: "Why companies build ASICs at all: NRE, volume and the AI-ASIC landscape." }
---

[← Back to Contents](./README.md)

# The Room: Who Builds a Chip, and the Words They Use

> **The one-sentence version:** An ML chip is built by half a dozen specialist teams who share one contract with you — the numbers your model computes — and almost every word you hear in their meetings belongs to one of seven layers, from the model down to the package.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“If the quant team wants per-channel scales in the post-processor, we need it in the <b data-t="spec">micro-arch spec</b> this week — <b data-t="rtl-freeze">RTL freeze</b> is in six weeks. And the <b data-t="c-model">C model</b> has to stay <b data-t="bit-exact">bit-exact</b>, because DV is already running <b data-t="random-vectors">random vectors</b> against it and our <b data-t="emulator">emulator</b> slot is the week after.”</p><span class="oh-who">— an NPU architect, to the room</span></div>

That sentence is dense, but nothing in it is hard. By the end of this chapter you will know who said it, why the deadline is real, and which of those words is a request aimed at you. By the end of the guide you will be able to answer it with numbers.

## Why you are in the room

A chip team can build a multiplier without you. What it cannot do without you is decide **what the multiplier should compute**. Every ML accelerator embeds a set of numeric decisions — bit-widths, how scales are represented, how results are rounded and clipped, how non-linear functions are approximated — and those decisions come from the model side. Once the chip is manufactured they cannot change.

So the hardware team needs three things from the ML team, and they need them early:

1. **A number-format contract.** Which tensors are INT8, INT4, FP8; per-tensor or per-channel scales; symmetric or with zero-points; the rounding mode; what saturates.
2. **A golden reference.** Software that computes, for any input, exactly what the hardware should output — the *bit-exact* model in the quote.
3. **Evidence it works.** Accuracy of real networks under that contract, and test vectors that exercise it.

In return, you need from them the **price** of each numeric choice — in gates, in SRAM, in cycles — so that you choose formats with the cost on the table. That exchange is what Chapter 19 calls co-design.

<div class="callout ml"><span class="ct">ML brain</span>Think of the chip as a model you can never fine-tune after release. Tape-out is the moment the weights are frozen — except the “weights” are the circuits, and a “hotfix” is a new set of masks costing millions and months.</div>

## Who is who

<figure class="plate"><div class="fig" data-fig="room"><noscript>Swim-lane diagram: the ML lane (model and QM, C/fixed-point model, compiler, firmware), the front-end lane (architecture, RTL design, verification, emulation), and the back-end lane (synthesis, DFT, physical design, sign-off and tape-out).</noscript></div><figcaption><b>Three lanes, one flow.</b> Work moves left to right; the two copper arrows are where the ML team hands something to the hardware team — a bit-exact reference and test vectors. Click a box.</figcaption></figure>

| Role | What they own | What they will ask you |
|---|---|---|
| **Architect** | Block diagram, MAC count, SRAM sizes, datatypes, the PPA targets | “Can we drop per-channel scales?” “Is INT4 weight-only enough?” |
| **RTL designer** | The Verilog/SystemVerilog of each block | “Exactly which rounding — half up or half away from zero?” |
| **Design verification (DV)** | Testbenches, reference models, coverage; usually the largest front-end team | “Which distributions should random tensors come from?” |
| **Emulation / prototyping** | Running real networks on emulators and FPGA boards before silicon | “Which networks prove the chip works end to end?” |
| **Physical design (PD)** | Floorplan, placement, routing, timing closure | Rarely asks you directly — but their area and timing numbers drive the architect’s questions |
| **DFT** | Scan chains and built-in self-test for manufacturing test | Nothing — but they add a few percent of area you should not be surprised by |
| **Compiler / runtime** | Turning your graph into commands for the chip | “Which ops must be supported? What layouts?” |
| **Firmware** | Code on the chip’s own CPU (the AP) that boots and drives the NPU | “What has to be configurable at run time?” |
| **You (algorithm / quantization)** | The reference model, the quantized model (QM), the number-format spec | — |

<aside class="side"><span class="sk">front end, back end</span>“Front end” is everything up to a verified RTL; “back end” turns RTL into geometry. ML people mostly meet the front end.</aside>

The split between **front end** (what the logic does) and **back end** (where the transistors go) matters because it is also a split in time: back-end work can only start once the RTL is stable. That is why the architect in the quote cares so much about a freeze date.

## The flow and its milestones

<div class="timeline">
<div class="tl c6"><span class="y">months 0–6</span><b>Architecture and spec.</b> Workload analysis, performance models in Python or SystemC, PPA targets, datatypes. Your accuracy studies decide formats here.</div>
<div class="tl c1"><span class="y">months 3–15</span><b>RTL design and verification</b>, in parallel. DV builds testbenches against reference models; coverage climbs.</div>
<div class="tl c1"><span class="y">milestone</span><b>RTL freeze.</b> After this, only bug fixes — each one a negotiation with physical design.</div>
<div class="tl c3"><span class="y">months 12–20</span><b>Synthesis, DFT, place-and-route, timing closure</b>, plus emulation and FPGA runs of real networks and firmware.</div>
<div class="tl c3"><span class="y">milestone</span><b>Tape-out.</b> The layout goes to the foundry. Masks are made; wafers take months to fabricate.</div>
<div class="tl c5"><span class="y">after fab</span><b>Silicon bring-up.</b> First chips are powered, booted, and compared against pre-silicon results — including your test vectors.</div>
</div>

The months are illustrative, not a schedule — real projects range from under a year for a derivative chip to several years for a new architecture. The *order* is the part that does not change, and it explains two habits that surprise ML engineers:

- **Everything is decided early.** A number format chosen after RTL freeze is a re-spin risk. Accuracy studies on the formats belong in the first months.
- **Testing never stops.** Verification runs from the first line of RTL until tape-out, then continues on silicon. Your golden model is used on every one of those days.

<div class="callout pitfall"><span class="ct">Pitfall</span>“We’ll fix it in the compiler” works for scheduling and tiling. It does not work for arithmetic that is wrong in silicon: if the requantizer rounds the wrong way, every network on every chip rounds the wrong way, forever.</div>

## A map of the words

Most jargon in a chip review belongs to one of seven layers. When you hear a new word, first ask *which layer* — the meaning usually follows.

<div class="stack">
<div class="c6"><b>Model &amp; numerics</b><span>reference, QM, fixed-point kernel, bit-exact, Q format, rounding, saturation, requantization, RRMSE — Chapters 11–13</span></div>
<div class="c1"><b>Hardware description</b><span>Verilog, RTL, module, flop, register, mux, FSM, HLS, C-to-RTL, generator, FPGA, LUT — Chapters 3–6</span></div>
<div class="c4"><b>Timing</b><span>clock, cycle, critical path, pipeline, latency, slack, timing closure — Chapter 4</span></div>
<div class="c3"><b>Physical budget</b><span>gate count, area, standard cell, SRAM, OTP, MAC array, line buffer, PPA, yield, reticle — Chapters 7–10</span></div>
<div class="c2"><b>Verification</b><span>simulator, Verilator, SystemC, emulator, testbench, scoreboard, coverage, UVM, cocotb — Chapters 14–15</span></div>
<div class="c5"><b>Package &amp; system</b><span>SoC, SiP, AP, NoC, PHY, HBM, interposer, CoWoS, chiplet, UCIe — Chapter 16</span></div>
<div class="c6"><b>Software &amp; architecture</b><span>compiler mode, command stream, tiling, firmware, dataflow, von Neumann, systolic — Chapters 17–18</span></div>
</div>

Every term above has an entry in [the Phrasebook](phrasebook.md), and every dotted word in this guide opens that entry when you tap it — try <span class="term" data-t="line-buffer">line buffer</span> or <span class="term" data-t="cowos">CoWoS</span>.

## A rosetta stone

Many hardware ideas have an exact twin in ML engineering. Keep this table in mind; later chapters fill in the details.

<div class="rosetta">
<div class="ro-h"><span>In your world</span><span></span><span>In theirs</span></div>
<div class="ro"><div><b>Freezing weights for release</b>no more changes after the release branch</div><i>⇄</i><div><b>Tape-out</b>the layout goes to the foundry; changes now cost a re-spin</div></div>
<div class="ro"><div><b>CI test suite</b>runs on every commit</div><i>⇄</i><div><b>Regression</b>tens of thousands of simulations, nightly</div></div>
<div class="ro"><div><b>FP32 baseline</b>what a quantized model is compared to</div><i>⇄</i><div><b>Golden model</b>what the RTL is compared to — bit for bit</div></div>
<div class="ro"><div><b>Parameter count</b>a size that ignores the hardware</div><i>⇄</i><div><b>Gate count</b>a size that ignores the process node</div></div>
<div class="ro"><div><b>torch.compile / TensorRT</b>graph in, optimized kernels out</div><i>⇄</i><div><b>Compiler mode</b>graph in, NPU command stream out</div></div>
<div class="ro"><div><b>Shared memory tiling in a CUDA kernel</b>the fast memory you schedule by hand</div><i>⇄</i><div><b>On-chip SRAM buffers</b>sized, in mm², by the architect</div></div>
<div class="ro"><div><b>MFU</b>fraction of peak FLOPs actually used</div><i>⇄</i><div><b>Utilization</b>fraction of peak TOPS actually used</div></div>
</div>

## What to bring to the review

The most useful thing an ML engineer can bring is a **number-format spec with evidence**. A one-page version looks like this:

| Item | Example entry | Why the hardware team cares |
|---|---|---|
| Weight format | INT8, symmetric, per-output-channel scale | Per-channel needs a scale memory and a multiplier per channel (Ch 19) |
| Activation format | INT8, asymmetric, per-tensor scale + zero-point | Zero-points add correction terms to every dot product (Ch 11) |
| Accumulator | INT32, saturating | Sets adder and register widths in every MAC (Ch 7, 11) |
| Requantization | 32-bit multiplier, right shift, round half away from zero | The exact rounding circuit (Ch 11) |
| Non-linear ops | SiLU via 256-entry LUT, linear interpolation | LUT size and interpolation logic (Ch 19) |
| Accuracy | ResNet-50 −0.4 %, detector mAP −0.6 % with the fixed-point kernel | Proves the spec is good enough to freeze |
| Test vectors | 10k random + 500 directed tensors per op, with expected outputs | Becomes the DV regression and the bring-up suite (Ch 13, 15) |

And the questions worth asking back:

- *What does this format cost?* — in kGE, in KB of SRAM, in cycles per layer.
- *Is the C model bit-exact today, and who owns it?* — if nobody owns it, it will drift.
- *Where can we tap tensors?* — on silicon you can only observe kernel boundaries (Ch 13).
- *Which ops fall back to the CPU or DSP?* — fallbacks dominate latency more often than MACs do.

<div class="callout ponder"><span class="ct">Open question</span>Formats keep moving — FP8, block-scaled FP4, INT4 weights with INT8 activations. How much flexibility (configurable rounding, programmable LUTs, mixed precision) is worth building in, given that every configurable bit costs area and verification time? There is no general answer; Chapter 19 shows how to price it for your case.</div>

## Key Takeaways

- An ML chip is built by architects, RTL designers, verification, physical design, DFT, emulation, compiler and firmware teams — and the ML team owns the numbers.
- Front end decides what the logic does; back end decides where it goes. RTL freeze separates them in time, which is why numeric decisions must be early.
- Most jargon sits on one of seven layers: numerics, hardware description, timing, physical budget, verification, package/system, software/architecture.
- The ML team’s deliverables are a number-format spec, a bit-exact golden model, accuracy evidence, and test vectors.
- Ask for the price of every numeric choice in gates, SRAM and cycles.

## Check Yourself

<details class="check"><summary>Why does the architect care that RTL freeze is in six weeks when discussing per-channel scales?</summary><p>Per-channel scales change the post-processing datapath (a scale memory and per-channel multiplier). After freeze, physical design has started, so RTL changes become expensive and risky. The change has to land — in the spec, the C model and the RTL — before freeze.</p></details>
<details class="check"><summary>What is the difference between the QM and the C model in the quote?</summary><p>The QM (quantized model) is the network with fake quantization: it predicts accuracy but computes in floating point. The C model is the integer-only, bit-exact reference of what the hardware computes. DV compares RTL against the C model, not against the QM.</p></details>
<details class="check"><summary>Name the four things the hardware team needs from the ML team.</summary><p>A number-format contract, a bit-exact golden reference, accuracy evidence under that contract, and test vectors that exercise it.</p></details>
<details class="check"><summary>Which team is usually the largest in the front end, and why?</summary><p>Design verification. Proving that a design is correct for all relevant inputs is harder than writing it, and a bug found after tape-out costs a re-spin.</p></details>
<details class="check"><summary>Someone says “we’ll handle that in the compiler”. When is that a safe answer?</summary><p>When the issue is about scheduling, tiling, layout or which unit runs an op. It is not safe for arithmetic that silicon computes wrongly — rounding, saturation or overflow behaviour is fixed at tape-out.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| CMOS VLSI Design: A Circuits and Systems Perspective, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | The front-end/back-end flow and roles |
| Computer Architecture: A Quantitative Approach, 6th ed. | Hennessy & Patterson, 2017 | ISBN 978-0128119051 | Design-cost and NRE framing; domain-specific architectures chapter |
| Efficient Processing of Deep Neural Networks | Sze, Chen, Yang & Emer, 2020 | doi:10.2200/S01004ED1V01Y202004CAC050 | How ML workloads map to accelerator design decisions |
| Chips — The Design Flow (companion guide) | divine-benevolence, 2026 | [chips/31_chip_design_flow](https://divine-benevolence.github.io/chips/31_chip_design_flow.html) | Stage-by-stage flow this chapter summarizes |
| In-Datacenter Performance Analysis of a Tensor Processing Unit | Jouppi et al., 2017 | arXiv:1704.04760 | An ML accelerator built on a short schedule with numerics chosen up front |
