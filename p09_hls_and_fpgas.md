---
title: "Step 9 — Other Routes: HLS, Generators & FPGAs"
description: "Pathway step 9. Three ways to produce RTL — by hand, from C++ with high-level synthesis (pragmas, initiation interval), or from a program (Chisel generators, compiler-generated RTL) — and the FPGA, a chip of lookup tables, flip-flops and DSP slices that is rewired by loading a bitstream instead of being manufactured."
---

[← Back to Contents](./README.md)

# Other Routes: HLS, Generators & FPGAs

> **The one-sentence version:** RTL doesn't have to be written line by line. It can be generated from C++ by high-level synthesis, or emitted by a program from a few parameters or from a whole network description. And it doesn't have to become a manufactured chip at all: an FPGA can be *rewired* to become the circuit, in seconds, by loading a file.

{% include stepkit.html %}

So far there has been one route: an engineer writes <span class="term" data-t="rtl">RTL</span> in <span class="term" data-t="verilog">Verilog</span>, and <span class="term" data-t="synthesis">synthesis</span> turns it into gates. This step shows the faster routes into RTL, then a different kind of chip to run it on.

## Route 1 — by hand

Everything up to now. An engineer decides every register and every mux, cycle by cycle. This gives the most control over area and timing, and takes the most effort to write and to change. It's still the norm for MAC arrays, interfaces and anything whose critical path matters.

## Route 2 — high-level synthesis from C++

<dfn id="c-hls">High-level synthesis</dfn> (HLS, also called "C-to-RTL") starts from an ordinary C++ function. The HLS tool decides which operation happens in which clock cycle (*scheduling*) and how much hardware to build for them (*allocation*), then writes the RTL itself. Here's a dot product written for an HLS tool:

```cpp
// no-run — needs a commercial HLS tool such as AMD Vitis HLS or Siemens Catapult
int32_t dot(const int8_t w[64], const int8_t x[64]) {
    int32_t acc = 0;
    for (int i = 0; i < 64; i++) {
        #pragma HLS PIPELINE II=1        // start a new loop iteration every clock cycle
        acc += w[i] * x[i];              // the tool builds the multiplier, adder and accumulator
    }
    return acc;
}
```

The C++ has no clock and no registers. The tool infers them. You steer it with a <dfn id="c-pragma">pragma</dfn>: a directive written next to the code that says how to turn it into hardware without changing what it computes. Typical pragmas say *pipeline this loop*, *unroll it four times* (build four MACs and run them in parallel), or *split this array across several memories so it can be read faster*.

The pragma above asks for an initiation interval of 1. The <dfn id="c-ii">initiation interval</dfn> (II) is the number of cycles between starting one loop iteration and starting the next. II = 1 means a new iteration starts every cycle, so the loop's <span class="term" data-t="throughput">throughput</span> is one MAC per cycle, the pipelined MAC of Step 8. If the tool can only achieve II = 2, perhaps because two iterations would need the same memory port in the same cycle, the loop runs at half speed, and the tool's report tells you why.

HLS makes changes cheap: altering the algorithm means editing C++ instead of rewriting RTL. The price is control. The RTL quality depends on how the C++ is written and how well the tool understands it.

## Route 3 — programs that write RTL

The third route treats RTL as the *output* of a program.

<dfn id="c-chisel">Chisel</dfn> is a hardware construction language embedded in the programming language Scala. A Chisel program describes hardware with ordinary loops, functions and parameters, and running it *generates* Verilog. Change one parameter and you get a 16×16 MAC array instead of an 8×8, or INT4 instead of INT8. Gemmini, a systolic-array accelerator from UC Berkeley that Step 12 will explain, is a Chisel generator: one source, many possible chips.

Go one step further and the input stops being a hardware description at all. <dfn id="c-compiler-rtl">Compiler-generated RTL</dfn> comes from a compiler that takes a *neural-network description*, such as a quantized ONNX or Keras model, and emits RTL or HLS C++ specialised to that network. Its layer sizes, bit-widths and parallelism are baked in. hls4ml and FINN are open-source examples. Many accelerator companies have in-house versions of all three routes.

<figure class="plate"><div class="fig" data-fig="routes"><noscript>Three routes to RTL: hand-written Verilog; C++ with pragmas through an HLS tool; and parameters or a model graph through a generator or compiler.</noscript></div><figcaption><b>Three roads, one destination.</b> All three produce RTL, which then goes through the same synthesis and the same checks. Real ML chips mix them: hand-written MAC arrays, HLS for post-processing, generators for whole configurable blocks. Click a route.</figcaption></figure>

<div class="callout ml"><span class="ct">ML brain</span>These routes mirror how you write GPU code. Hand-written RTL is a hand-tuned CUDA kernel. HLS is Triton or <code>torch.compile</code>: you describe the computation, a compiler schedules it, and you nudge it with hints. Compiler-generated RTL is exporting a model to TensorRT, where the network itself becomes the program. The trade-off is also the same: more automation, faster iteration, less control over the last 20 %.</div>

## The FPGA: a chip you can rewire

Every chip so far has been manufactured for one design. An <dfn id="c-fpga">FPGA</dfn> (field-programmable gate array) is manufactured *once* as a generic grid of programmable parts, and becomes your circuit when you load a configuration into it. You can reload it the next day with a different design. Inside are thousands to millions of:

- **lookup tables** to implement logic,
- **flip-flops** to build registers,
- **hardened arithmetic blocks** for multiplication,
- **blocks of on-chip memory**,
- and a **programmable network of wires** that connects any of these to any other.

The logic element is the key idea, and you have already met it. In Step 2 we noticed that a <span class="term" data-t="truth-table">truth table</span> *is* the function: store the output column in a tiny memory, use the inputs as the row number, and you have built any gate. That's exactly what an FPGA does. A <dfn id="c-lut">lookup table</dfn> (LUT) with k inputs is a 2ᵏ-bit memory; loading its contents chooses which function of k inputs it computes. Modern FPGAs use 6-input LUTs, which can compute any function of 6 bits from 64 stored bits.

<div class="lab" data-lab="lut" id="lab-lut"><noscript>Interactive 4-input LUT: choose a function and see the 16 stored bits that implement it.</noscript></div>

Multipliers built from LUTs would be large and slow, so FPGAs also contain columns of fixed multiply-add circuits. Each one is a <dfn id="c-dsp-slice">DSP slice</dfn>, typically a 27 × 18-bit multiplier with an adder and accumulator register in recent AMD parts. In other words, it's a hardened <span class="term" data-t="mac">MAC</span>. How many DSP slices an FPGA has is usually what limits an ML design on it.

<figure class="plate"><div class="fig" data-fig="fpga"><noscript>An FPGA fabric: a grid of logic blocks, with columns of DSP slices and block RAM, and IO around the edge.</noscript></div><figcaption><b>An FPGA fabric.</b> Mostly logic blocks (LUTs and flip-flops), with columns of DSP slices and memory, wired together by programmable routing. Click a tile.</figcaption></figure>

The FPGA flow looks like the one you know: RTL → synthesis (onto LUTs, flip-flops and DSP slices instead of standard cells) → placement and routing onto the grid. The result is a <dfn id="c-bitstream">bitstream</dfn>, the file of configuration bits that sets every LUT's contents and every programmable wire. Loading the bitstream at power-up turns the generic FPGA into your circuit.

Flexibility costs a lot. Kuon and Rose measured the same RTL on an FPGA against a manufactured chip in the same process: about **35× more area** for pure logic (about 18× when the hard multipliers and memories are used), **3–4× slower** critical paths, and about **14× more dynamic power**. An FPGA is therefore ideal when you need the circuit *now*, in small numbers, or changeable later, and a poor choice when you need it fast, cheap per unit and in the millions.

<div class="recap"><span class="rk">So far</span>
<ol>
<li>RTL can be hand-written, generated by <b>HLS</b> from C++ (steered by <b>pragmas</b>, measured by the <b>initiation interval</b>), or generated by a program (<b>Chisel</b>, <b>compiler-generated RTL</b>).</li>
<li>An <b>FPGA</b> is a generic grid of <b>LUTs</b>, flip-flops, <b>DSP slices</b> and memory, configured by a <b>bitstream</b>.</li>
<li>The same RTL on an FPGA is roughly 18–35× larger, 3–4× slower and much hungrier for power than on a manufactured chip.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The post-processor is <b data-t="hls">HLS</b> — one <b data-t="pragma">pragma</b> got us <b data-t="ii">II</b> = 1. The MAC array is a <b data-t="chisel">Chisel</b> generator, and the demo network is <b data-t="compiler-rtl">compiler-generated RTL</b>. For next month’s demo it all goes on the <b data-t="fpga">FPGA</b>: we’re out of <b data-t="dsp-slice">DSP slices</b>, so the requantizer will spill into <b data-t="lut">LUTs</b>, and the <b data-t="bitstream">bitstream</b> takes four hours to build.”</p><span class="oh-who">— an accelerator lead, at the weekly sync</span></div>

## Key Takeaways

- Hand-written RTL gives maximum control; HLS generates RTL from C++ and is steered by pragmas; generators (Chisel) and compilers produce RTL from parameters or a whole network.
- The initiation interval (II) is the number of cycles between starting successive loop iterations; II = 1 means one iteration per cycle.
- An FPGA is a generic chip of LUTs, flip-flops, DSP slices and memory, joined by programmable wiring and configured by loading a bitstream.
- A LUT is a small memory holding a truth table, so it can compute any function of its inputs. A DSP slice is a hardened MAC.
- Programmability costs roughly an order of magnitude in area and power and 3–4× in speed. FPGAs win on time, flexibility and low volume.

## Check Yourself

<details class="check"><summary>An HLS report says a loop achieved II = 4. What does that mean for throughput?</summary><p>A new iteration starts every 4 cycles, so the loop completes one iteration per 4 cycles once full: a quarter of the throughput of II = 1.</p></details>
<details class="check"><summary>What does a pragma change, and what does it not change?</summary><p>It changes how the hardware is built (pipelining, unrolling, memory partitioning) and therefore speed and area. It does not change what the function computes.</p></details>
<details class="check"><summary>How many bits configure a 6-input LUT, and why?</summary><p>2⁶ = 64: one stored output bit for each of the 64 rows of the truth table.</p></details>
<details class="check"><summary>Why do ML designs on FPGAs usually run out of DSP slices before LUTs?</summary><p>Each MAC wants a hardened multiplier, and there are far fewer DSP slices than LUTs. Multipliers built from LUTs work but cost many LUTs each.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>An FPGA is a chip someone else manufactured generically. Step 10 follows our own design all the way to manufacture: placing every gate, wiring it, sending the geometry to a factory, and getting wafers of dies back. It also covers what all of that costs.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Measuring the Gap Between FPGAs and ASICs | Kuon & Rose, IEEE TCAD 2007 | doi:10.1109/TCAD.2006.884574 | The ~35× (18× with hard blocks) area, 3–4× delay and ~14× power gap |
| FPGA Architecture: Principles and Progression | Boutros & Betz, IEEE CAS Magazine 2021 | doi:10.1109/MCAS.2021.3071607 | LUTs, DSP slices, block RAM and routing |
| AMD Vitis HLS User Guide (UG1399) | AMD, 2024 | [docs.amd.com](https://docs.amd.com/r/en-US/ug1399-vitis-hls) | PIPELINE, UNROLL and ARRAY_PARTITION pragmas; initiation interval |
| Chisel: Constructing Hardware in a Scala Embedded Language | Bachrach et al., DAC 2012 | doi:10.1145/2228360.2228584 | Hardware generators |
| Gemmini | Genc et al., DAC 2021 | arXiv:1911.09925 | A generator of systolic-array accelerators |
| hls4ml · FINN | Duarte et al., 2018 · Umuroglu et al., 2017 | arXiv:1804.06913 · arXiv:1612.07119 | Compiling neural networks to hardware |
| Three ways to write RTL; FPGAs (this guide, Chapters 5 and 6) | divine-benevolence, 2026 | [05_hand_hls_generators](05_hand_hls_generators.md) · [06_fpgas](06_fpgas.md) | The reference treatment of both topics |
