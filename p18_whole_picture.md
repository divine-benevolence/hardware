---
title: "Step 18 — Architectures, Co-design & the Room"
description: "Pathway step 18, the last. The question behind every compute architecture — what moves, and how far — and the zoo of answers: SIMD, VLIW, spatial dataflow, CGRAs, processing- and compute-in-memory, neuromorphic and wafer-scale chips. Then co-design, the loop through which the ML team shapes the chip, and the people in the room. Ends by decoding Chapter 1's opening quote word by word."
---

[← Back to Contents](./README.md)

# Architectures, Co-design & the Room

> **The one-sentence version:** Every compute architecture answers one question, *what moves, instructions or data, and how far?*, and each answer trades flexibility for efficiency. The ML team takes part in that trade through co-design: every choice in your quantizer is a circuit someone has to build, so formats are chosen with their hardware price on the table.

{% include stepkit.html %}

This is the last step. It adds a few final terms, but mostly it steps back and puts the pathway together: first by placing the <span class="term" data-t="npu">NPU</span> among the other kinds of chips, then by showing how the ML team shapes one, and finally by returning to the meeting room where this guide started.

## The question behind every architecture

Step 11 showed that moving a number costs far more energy than computing with it, and Step 12 that a <span class="term" data-t="von-neumann">von Neumann</span> CPU spends most of its energy on fetching instructions and shuttling data. Every architecture is a different answer to the same trade-off. How much do you pay to stay general, and how much do you save by fixing the computation's shape in hardware?

<figure class="plate"><div class="fig" data-fig="zoo"><noscript>A map of architectures by flexibility (up) and ML efficiency (right): von Neumann CPU, Harvard/DSP, SIMD, VLIW, GPU, systolic array, spatial dataflow, CGRA, near-memory, analog compute-in-memory, neuromorphic, photonic, wafer-scale and hardwired ASIC.</noscript></div><figcaption><b>The architecture zoo.</b> Up is more flexible; right is more efficient for ML. Nothing sits in the top-right corner. Click any animal.</figcaption></figure>

## Making the von Neumann machine wider

The first family keeps instructions but makes each one do more work.

- <dfn id="c-simd">SIMD</dfn> (single instruction, multiple data): one instruction operates on a whole vector of numbers at once. Examples are a CPU's AVX or Arm's NEON instructions, adding 16 or 64 INT8 values per instruction. The instruction overhead is shared across many operations.
- <dfn id="c-vliw">VLIW</dfn> (very long instruction word): the compiler packs several independent operations (a load, two multiplies, an add) into one wide instruction that issues in a single cycle. The hardware stays simple, and the compiler does the scheduling. Many DSPs work this way.
- GPUs take SIMD further: thousands of threads run the same instruction in lockstep groups. NVIDIA calls this SIMT. Tensor cores are small MAC arrays inside each processor.

## Laying the computation out in space

The second family removes instructions from the inner loop altogether. In a <dfn id="c-dataflow">dataflow architecture</dfn>, the computation is laid out *in space*: each operation gets its own hardware, wired to the operations that feed it. Data streams through the arrangement, and each unit fires when its inputs arrive. The <span class="term" data-t="systolic">systolic array</span> of Step 12 is a dataflow design for one operation, matrix multiply. Whole-network dataflow chips map many layers at once, sometimes across many chips, so weights never leave on-chip memory.

Between an FPGA's bit-level flexibility and a fixed dataflow chip sits the <dfn id="c-cgra">CGRA</dfn> (coarse-grained reconfigurable array): a grid of word-wide arithmetic units and switches, reconfigured for each kernel in microseconds rather than seconds. It's far more efficient than LUTs for arithmetic, and more flexible than fixed hardware.

The most literal answer to the <span class="term" data-t="reticle">reticle limit</span> is <dfn id="c-wafer-scale">wafer-scale integration</dfn>: one chip made from an entire wafer, with neighbouring fields stitched together. Cerebras builds processors this way. Defects are certain on something that large, so the design includes spare cores and routes around bad ones instead of discarding the wafer.

## Moving the compute to the data

The third family attacks data movement at its source.

- <dfn id="c-pim">Processing-in-memory</dfn> (PIM) puts simple arithmetic units inside or right next to DRAM banks, so operations like matrix-vector products for LLM decoding happen where the weights already are (for example, Samsung's HBM-PIM).
- <dfn id="c-cim">Compute-in-memory</dfn> (CIM) goes further and does the MAC *inside* the memory array. In analog CIM, weights are stored as conductances, inputs are applied as voltages, and the currents add up on each column, so a whole dot product happens in one physical step. That's very efficient, but analog noise limits precision, which makes the numerics hard to pin down bit-exactly.

## Other paradigms

<dfn id="c-neuromorphic">Neuromorphic</dfn> chips (Intel's Loihi, for example) implement spiking neural networks: neurons communicate with sparse, timed events rather than dense tensors, and circuits work only when spikes arrive. They are very efficient for event-driven sensing, but they need different models from the ones you train today. Photonic chips compute matrix products with light, an active research area. A hardwired ASIC built for exactly one network sits at the far efficient end of the map, with almost no flexibility.

Try the core trade-off yourself. At batch 1, which design wastes the most energy on DRAM?

<div class="lab" data-lab="arch" id="lab-arch"><noscript>Interactive energy comparison of a von Neumann CPU, an NPU and a spatial dataflow design across batch sizes.</noscript></div>

## Co-design: your quantizer is a hardware spec

Every step since Step 3 has carried one lesson: numeric choices are circuits. INT4 instead of INT8 shrinks every <span class="term" data-t="multiplier">multiplier</span> about 4× (Step 3). A wider accumulator costs flip-flops in every MAC (Step 4). Per-channel scales need a small memory of m₀ and shift values and a multiplier per channel in the <span class="term" data-t="requant">requantizer</span> (Step 15). Zero-points add correction terms to every dot product. Every rounding mode is a different circuit, and every non-linear function is a table whose size is SRAM (Step 15).

So the formats can't be chosen by the ML team alone and handed over at the end, and they can't be chosen by the hardware team alone either. <dfn id="c-codesign">Co-design</dfn> is choosing them together, in a loop:

1. propose a quantizer configuration (bits, granularity, rounding, tables);
2. measure its accuracy with the bit-accurate C model, not just the QM;
3. estimate its hardware cost: gates, SRAM, cycles;
4. weigh accuracy against PPA, adjust, and repeat until the configuration is good enough and cheap enough;
5. freeze the winner into the spec, the C model and the test vectors, before RTL freeze.

<figure class="plate"><div class="fig" data-fig="loop"><noscript>The co-design loop: quantizer choice → bit-accurate model accuracy → RTL cost estimate in gates, SRAM and cycles → PPA plus accuracy → back to the quantizer.</noscript></div><figcaption><b>The co-design loop.</b> Formats are chosen with their price next to their accuracy, and only the winner is frozen into the spec. Click a stage.</figcaption></figure>

<div class="callout ml"><span class="ct">ML brain</span>Co-design is hardware-aware model design, run in both directions. You may know hardware-aware NAS or mixed-precision search (HAQ), where the search reads a latency or energy model of a fixed chip. In co-design the chip isn't fixed yet: your accuracy results change what gets built, and its costs change which formats you choose. Block-scaled formats like the OCP Microscaling (MX) family are this loop, run across an industry and published as a standard.</div>

## The room

You now know every role in a chip project, because each step introduced one:

| Role | What they own | Where you met it |
|---|---|---|
| **Architect** | the spec: MAC count, SRAM, formats, PPA targets | Steps 10, 12 |
| **RTL designer** | the Verilog of each block | Steps 5–6 |
| **Design verification (DV)** | testbenches, scoreboards, coverage, regressions | Step 17 |
| **Emulation / prototyping** | running real networks on emulators and FPGAs before silicon | Steps 9, 17 |
| **Physical design** | synthesis, floorplan, place and route, timing closure | Steps 7, 8, 10 |
| **DFT** | scan chains and self-test for manufacturing | Step 10 |
| **Compiler and firmware** | the command stream; booting and driving the NPU | Step 14 |
| **You (ML / quantization)** | the number formats, the bit-accurate C model, accuracy evidence, test vectors | Steps 15–16 |

## Checkpoint: Chapter 1, decoded

This is the sentence that opens Chapter 1 of the field guide, the one that arrives with no explanation. Every word in it is now yours:

<div class="overheard"><span class="oh-k">Overheard in the design review — Chapter 1, revisited</span><p class="oh-q">“If the quant team wants per-channel scales in the post-processor, we need it in the <b data-t="spec">micro-arch spec</b> this week — <b data-t="rtl-freeze">RTL freeze</b> is in six weeks. And the <b data-t="c-model">C model</b> has to stay <b data-t="bit-exact">bit-exact</b>, because <b data-t="dv">DV</b> is already running <b data-t="random-vectors">random vectors</b> against it and our <b data-t="emulator">emulator</b> slot is the week after. That's <b data-t="codesign">co-design</b> on a deadline.”</p><span class="oh-who">— an NPU architect, to the room</span></div>

Translated: per-channel scales need a scale memory and a multiplier per channel in the post-processing unit (Step 15). That's a change to the specification, and it must land before RTL designers stop accepting changes (Step 10). The integer C model must keep matching the RTL exactly (Step 16), because the verification team's random tests compare the RTL against it (Step 17), and the scarce emulator time to run real networks is booked (Step 17). In short: decide now, with the cost on the table.

## Key Takeaways

- Every architecture answers "what moves, and how far?", trading flexibility for efficiency.
- SIMD and VLIW widen the von Neumann machine; GPUs scale SIMD up; dataflow designs (systolic arrays, CGRAs, wafer-scale chips) lay computation out in space so instructions leave the inner loop.
- PIM moves arithmetic next to DRAM; CIM computes inside memory arrays, often in analog; neuromorphic chips compute with sparse spikes.
- Co-design chooses number formats with their hardware price: propose, measure with the bit-accurate model, cost in gates/SRAM/cycles, weigh against PPA, and freeze the winner into spec, C model and test vectors before RTL freeze.
- The ML team's deliverables are a number-format spec, a bit-exact C model, accuracy evidence and test vectors: the contract everyone else checks against.

## Check Yourself

<details class="check"><summary>What does SIMD amortise, and over what?</summary><p>The cost of fetching and decoding an instruction, over the many data elements that one instruction processes at once.</p></details>
<details class="check"><summary>Why is a systolic array a dataflow design?</summary><p>Its computation is laid out in space (one MAC per PE), and data streams through neighbouring PEs on every clock, with no instruction fetched per operation.</p></details>
<details class="check"><summary>Why is bit-exact verification hard for analog compute-in-memory?</summary><p>The dot product is computed by physical currents with noise and device variation, so the result isn't a deterministic integer recipe. Specifications use statistical tolerances instead.</p></details>
<details class="check"><summary>Your team wants per-channel scales and zero-points. What do you bring to the co-design meeting?</summary><p>Accuracy with and without each feature measured on the bit-accurate model, plus the hardware price of each: scale memory, per-channel multipliers, zero-point correction terms. Then the decision can trade accuracy against PPA explicitly.</p></details>
<details class="check"><summary>In the Chapter 1 quote, why does DV care that the C model stays bit-exact?</summary><p>Their random-vector tests use the C model as the golden reference in the scoreboard. If the C model changes or drifts from the agreed recipe, every comparison against the RTL becomes meaningless.</p></details>

<div class="bridge"><span class="bk">The pathway is complete</span>You've built a chip in your head from one switch upwards, and every idea arrived only after the ideas it needs. The twenty-five field-guide chapters cover the same ground at reference depth, with more numbers, more code and more labs. Each one now lists the pathway steps it builds on, and every dotted term links back to the step where it was introduced. Start with <a href="01_the_room.html">Chapter 1 — The Room</a>, or use <a href="pathway.html">the pathway map</a> to revisit any idea.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Computer Architecture: A Quantitative Approach, 6th ed. | Hennessy & Patterson, 2017 | ISBN 978-0128119051 | SIMD, VLIW, GPUs and domain-specific architectures |
| Data Flow Supercomputers | Dennis, IEEE Computer 1980 | doi:10.1109/MC.1980.1653418 | Dataflow execution |
| Plasticine: A Reconfigurable Architecture for Parallel Patterns | Prabhakar et al., ISCA 2017 | doi:10.1145/3079856.3080256 | Coarse-grained reconfigurable dataflow |
| Cerebras Architecture Deep Dive | Lie, IEEE Micro 2023 | doi:10.1109/MM.2023.3256384 | Wafer-scale integration with redundancy |
| Hardware Architecture and Software Stack for PIM Based on Commercial DRAM | Lee et al., ISCA 2021 | doi:10.1109/ISCA52012.2021.00013 | HBM-PIM |
| Memory devices and applications for in-memory computing | Sebastian et al., Nature Nanotechnology 2020 | doi:10.1038/s41565-020-0655-z | Analog compute-in-memory |
| Loihi: A Neuromorphic Manycore Processor | Davies et al., IEEE Micro 2018 | doi:10.1109/MM.2018.112130359 | Neuromorphic computing |
| HAQ: Hardware-Aware Automated Quantization with Mixed Precision | Wang et al., CVPR 2019 | arXiv:1811.08886 | Hardware in the loop of format choice |
| OCP Microscaling Formats (MX) v1.0 | Open Compute Project, 2023 | [opencompute.org](https://www.opencompute.org/) | Block-scaled formats as standardised co-design |
| Architecture zoo; Co-design; The room (this guide, Chapters 18, 19 and 1) | divine-benevolence, 2026 | [18_architecture_zoo](18_architecture_zoo.md) · [19_codesign](19_codesign.md) · [01_the_room](01_the_room.md) | The reference treatment, the energy lab and the opening quote |
