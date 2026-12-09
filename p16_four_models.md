---
title: "Step 16 — The Four Models & Bit-Exactness"
description: "Pathway step 16. How a chip project proves the numbers: four implementations of the same network (FP32 reference, quantized model, bit-accurate C model, RTL) compared pairwise with the right rule — RRMSE and SQNR, then within one LSB, then bit-exact. What bit-exact means for approximated functions like a LUT sigmoid (simulated), comparing at kernel boundaries, and random and corner-case test vectors."
---

[← Back to Contents](./README.md)

# The Four Models & Bit-Exactness

> **The one-sentence version:** The same network is written four times: your FP32 reference, the quantized model, an integer-only C model, and the RTL. Each neighbouring pair is compared by the rule that fits it: statistically, then within one LSB, then bit for bit. "Bit-exact" means two implementations of the *same specified* integer recipe agree exactly, even when that recipe approximates a function like sigmoid.

{% include stepkit.html %}

Step 15 ended with a warning: three reasonable requantization recipes disagree by one <span class="term" data-t="lsb">LSB</span> on ties. A chip project has to catch every such disagreement before <span class="term" data-t="tapeout">tape-out</span>, because after it a mistake means a <span class="term" data-t="respin">re-spin</span>. This step explains how, and it is where the ML team's deliverables become the foundation of the hardware team's tests.

## Four models of one network

Any test needs a <dfn id="c-golden-model">golden model</dfn>: a reference implementation that defines the correct output for every input. The problem is that no single reference fits every comparison. Your FP32 model is the truth about *accuracy*, but it doesn't compute what the chip computes. So projects build a ladder of four implementations, each one step closer to the silicon:

1. **The reference**: your trained network in FP32 (or BF16). It defines task accuracy.
2. **The quantized model**: the same network with quantize/dequantize operations inserted ("fake quantization"). Values are restricted to the INT8 grid, but the arithmetic is still floating point. This is the <dfn id="c-qm">QM</dfn>. It predicts the accuracy the chip will get.
3. **The C model**: integer-only software (C, C++, or NumPy with int64) that reproduces *exactly* what the hardware computes: INT8 inputs, the 32-bit <span class="term" data-t="accumulator">accumulator</span>, the precise <span class="term" data-t="requant">requantization</span> multiplier and shift, the <span class="term" data-t="rounding-mode">rounding mode</span>, the <span class="term" data-t="saturation">saturation</span>, every lookup table. This bit-accurate <dfn id="c-c-model">C model</dfn>, also called the *fixed-point kernel*, is usually owned by the ML or architecture team, and it is the golden model for the hardware.
4. **The RTL**: the hardware itself, running in a <span class="term" data-t="simulator">simulator</span>.

<figure class="plate"><div class="fig" data-fig="four"><noscript>Four models — reference, QM, fixed-point kernel, RTL — with their comparisons: quantization error measured statistically, within one LSB, and bit for bit.</noscript></div><figcaption><b>The ladder and its three rules.</b> Each arrow is a comparison a team runs routinely. The tolerance tightens as you move toward silicon. Click a model.</figcaption></figure>

## Three comparisons, three rules

**Reference vs QM: statistical.** Quantization *should* change the numbers, so you measure by how much. The common metric is <dfn id="c-rrmse">RRMSE</dfn> (relative root-mean-square error): the root-mean-square difference between QM and reference outputs, divided by the root-mean-square of the reference. The same thing in decibels is <dfn id="c-sqnr">SQNR</dfn> (signal-to-quantization-noise ratio), SQNR = −20 log₁₀(RRMSE): an RRMSE of 1 % is 40 dB. And in the end, task accuracy: top-1, mAP, perplexity.

**QM vs C model: same integers, almost.** Both work on the same INT8 grid, so their outputs should be the same integer codes, except where the QM's float arithmetic rounds differently, as with Step 15's ties. Teams either accept "within one LSB, rarely", or make the QM use the hardware's rounding so the two match exactly.

**C model vs RTL: bit-exact.** Here the rule is absolute. The two are <dfn id="c-bit-exact">bit-exact</dfn> when they produce identical bits for identical inputs, on every test. "Close" is not a word in this comparison. Any difference at all is a bug in one of the two, because both claim to implement the same written recipe.

Try breaking it. Pick something the RTL does slightly differently, and see which comparison catches it:

<div class="lab" data-lab="ladder" id="lab-ladder"><noscript>Interactive four-model ladder: inject an RTL difference and see which comparison catches it.</noscript></div>

## From C model to RTL: two routes

The ladder is more than a test plan. It is also the order in which a hardware block gets designed, and that raises a practical question: how does the C model turn into RTL? There are two routes.

**The direct route: generate the RTL from C.** Step 9's <span class="term" data-t="hls">HLS</span> compiles a C++ function into RTL, and for the right code it works well. "The right code" is the catch. HLS needs C written for it: fixed-width integer and fixed-point types instead of `int64` and NumPy, loops with fixed bounds, no dynamic memory, and pragmas that say how to pipeline. A bit-accurate C model written for clarity and speed on a CPU is rarely that code.

**The indirect, general route: refinement.** <dfn id="c-refinement">Refinement</dfn> takes the design down the ladder one level of detail at a time. The C model is written first and becomes the spec. Engineers then choose an architecture (pipeline stages, widths, interfaces), sometimes try it out in a faster timed model, and write the RTL by hand or generate parts of it. At every level they check that the more detailed version is bit-exact with the one above, replaying the same test vectors. The C model never *becomes* the RTL. It becomes the RTL's answer key.

<figure class="plate"><div class="fig" data-fig="c2rtl"><noscript>Two routes from a C model to RTL: directly through HLS, which needs synthesizable fixed-width C; or by refinement, where engineers write RTL by hand and check it against the C model with the same test vectors.</noscript></div><figcaption><b>Two ways down.</b> HLS turns suitable C straight into RTL. Refinement keeps the C model as the spec and answer key while people design and check each more detailed level. Click a route.</figcaption></figure>

Refinement is the general method because it works for any block, including control-heavy ones that HLS handles poorly, and because hand-written RTL gives designers full control over area and timing. HLS is popular on FPGAs and for regular datapaths, and the two mix freely: a team may generate a filter with HLS and still check it against the same C model and vectors. Either way, the bit-exact comparison between the C model and the RTL is what makes the result trustworthy.

## Approximate is not the opposite of bit-exact

A natural objection: sigmoid, softmax and GELU are implemented with lookup tables (Step 15). They are *approximations*, so how can anything involving them be bit-exact?

The answer is to keep the two comparisons separate:

- **Accuracy** asks how far the approximation is from the true function. You measure that statistically when you *choose* the table: its size, its interpolation, its rounding. A tolerance is fine there.
- **Conformance** asks whether two implementations of the *chosen* table agree. Once chosen, the table is part of the spec: its entries, how an input becomes an index, the interpolation formula, its rounding and its saturation. The C model and the RTL each implement that integer recipe, so for every input they must give the same output code.

Here is a sigmoid built the way hardware often builds one: a compact 17-entry table with integer linear interpolation between entries. It's written as Verilog, simulated for **every** possible INT8 input, and compared both with the integer C model and with the true sigmoid:

```python
# Is an approximated sigmoid "bit-exact"? Build a compact table, run it as RTL, compare three ways.
import math, os, subprocess, tempfile

s_in, s_out = 1 / 16, 1 / 256                     # INT8 input code -> x = code/16 in [-8, 8); UINT8 output
sig = lambda x: 1 / (1 + math.exp(-x))
K = [min(255, round(sig(-8 + k) / s_out)) for k in range(17)]   # THE SPEC: 17 entries, at x = -8, -7, ..., 8

def c_model(code):                                # integer only: index, fraction, interpolate, round half up
    u = code + 128                                # 0 .. 255
    i, f = u >> 4, u & 15
    return K[i] + (((K[i + 1] - K[i]) * f + 8) >> 4)

def exact_maths(code):                            # what a "golden model" that calls exp() would produce
    return min(255, round(sig(code * s_in) / s_out))

RTL = """module sig_lut(input signed [7:0] code, output [7:0] y);
  reg  [7:0] K [0:16];
  initial begin %s end
  wire [7:0]  u = code + 8'd128;                  // 0 .. 255
  wire [3:0]  i = u[7:4], f = u[3:0];
  wire [8:0]  d = K[i + 1] - K[i];
  wire [12:0] t = d * f + 13'd8;                  // interpolate, add half ...
  assign y = K[i] + t[12:4];                      // ... and shift right by 4
endmodule
module tb; reg signed [7:0] code; wire [7:0] y; integer c;
  sig_lut dut(.code(code), .y(y));
  initial begin for (c = -128; c < 128; c = c + 1) begin code = c; #1 $display("%%0d %%0d", c, y); end end
endmodule""" % " ".join(f"K[{k}]={v};" for k, v in enumerate(K))

with tempfile.TemporaryDirectory() as d:
    open(os.path.join(d, "t.v"), "w").write(RTL)
    subprocess.run(["iverilog", "-g2012", "-o", "sim", "t.v"], cwd=d, check=True)
    out = subprocess.run(["vvp", "-n", "sim"], cwd=d, capture_output=True, text=True, check=True).stdout
rtl = {int(a): int(b) for a, b in (line.split() for line in out.split("\n") if line.strip() and not line.startswith("VCD"))}

codes = range(-128, 128)                          # every possible INT8 input: the test is exhaustive
print("table entries (the spec):", K)
print("RTL vs C model      :", sum(rtl[c] != c_model(c) for c in codes), "of 256 inputs differ")
diffs = [abs(rtl[c] - exact_maths(c)) for c in codes]
print("RTL vs exact sigmoid:", sum(x > 0 for x in diffs), "of 256 inputs differ, by up to", max(diffs), "LSB")
```

```text
table entries (the spec): [0, 0, 1, 2, 5, 12, 31, 69, 128, 187, 225, 244, 251, 254, 255, 255, 255]
RTL vs C model      : 0 of 256 inputs differ
RTL vs exact sigmoid: 140 of 256 inputs differ, by up to 4 LSB
```

Both facts hold at once. The hardware sigmoid is an approximation, off by up to 4 LSB on more than half the inputs, and it is perfectly bit-exact with its C model on all 256. The first number is an *accuracy* question, answered when the table was chosen (is 4 LSB acceptable for this network?). The second is a *correctness* question, and its answer must always be zero. With an 8-bit input there are only 256 cases, so the proof is exhaustive.

Two practical consequences:

- **A golden model must not "cheat".** If the C model called `exp()` instead of using the table, it would be checking the hardware against the true sigmoid. It would report 140 mismatches that aren't bugs, and hide real bugs among them. The C model has to implement the hardware's recipe exactly, table included.
- **Softmax works the same way**: exp from a table, a sum in a fixed-width accumulator, a reciprocal from a table or a fixed number of Newton steps, a defined rounding. Every step is integer and deterministic, so bit-exactness applies. The partial exception is floating-point transcendental circuits (an FP16 `exp` unit). There, teams either specify the algorithm exactly or explicitly agree on a tolerance such as "within one ULP" (one unit in the last place, the floating-point LSB). That tolerance is written into the spec, never assumed.

## Compare where both worlds can see

On silicon, and even in RTL, you can't observe every intermediate value. Hardware fuses several operations into one kernel (convolution + bias + requantization + activation), and the 32-bit values inside are never written anywhere you can read them. Comparisons therefore happen at a <dfn id="c-kernel-boundary">kernel boundary</dfn>: a point where a tensor, such as an <span class="term" data-t="ofm">OFM</span>, is written to memory in both the hardware and the software models. To compare it with the FP32 reference, *dequantize* it first (scale × (code − zero-point)), then compare at that same point.

<figure class="plate"><div class="fig" data-fig="boundary"><noscript>A fused hardware kernel takes an INT8 input feature map and produces an INT8 output feature map; internal INT32 values cannot be tapped; comparison with FP32 happens after dequantizing the output.</noscript></div><figcaption><b>Compare at the boundary.</b> The INT32 values inside a fused kernel are invisible; the INT8 output feature map is the first point where hardware and models can be compared.</figcaption></figure>

## What to test with

Real images exercise only typical values. The datapath also needs inputs that reach every situation the spec describes, and lots of them. Teams generate <dfn id="c-random-vectors">random test vectors</dfn>: tensors drawn from many distributions (uniform, Gaussian, sparse, heavy-tailed), with the expected outputs computed by the C model. They also give a statistical sanity check. A dot product of K independent unit-variance terms is approximately Gaussian with standard deviation √K (the central limit theorem), so "uniform in, Gaussian out" is something you can test for.

Random inputs rarely hit the extremes, so they are paired with deliberate <dfn id="c-corner-case">corner cases</dfn>: all inputs at −128, sums that saturate in both directions, exact rounding ties, all zeros, the largest and smallest scales. Bugs live disproportionately in the corners.

<div class="lab" data-lab="randtensor" id="lab-randtensor"><noscript>Interactive random tensors: six input distributions, the central limit theorem and accumulator sizing.</noscript></div>

<div class="callout ml"><span class="ct">ML brain</span>You already run the first comparison every time you evaluate a quantized model against FP32. The new part is the bottom of the ladder. Think of the C model as the reference implementation you would write for a custom CUDA kernel, but held to equality instead of <code>allclose</code>. For the hardware team, your C model and your test vectors are not documentation. They *are* the definition of correct, and every simulation, emulation run and silicon test is checked against them.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li>A <b>golden model</b> defines correct outputs; projects use four: reference, <b>QM</b>, <b>C model</b>, RTL.</li>
<li>Reference vs QM: statistical (<b>RRMSE</b>, <b>SQNR</b>, accuracy). QM vs C model: within one LSB, or exact. C model vs RTL: <b>bit-exact</b>.</li>
<li>Approximations such as LUT sigmoids are bit-exact when both sides implement the same specified table; the golden model must not use the true function.</li>
<li>RTL comes from the C model either directly, by HLS, or by <b>refinement</b>: hand-written, more detailed levels, each checked bit-exactly against the one above.</li>
<li>Compare at a <b>kernel boundary</b>, after dequantizing.</li>
<li>Test with <b>random vectors</b> from many distributions plus deliberate <b>corner cases</b>.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="qm">QM</b> is 38 dB <b data-t="sqnr">SQNR</b> against FP32 — about 1.3 % <b data-t="rrmse">RRMSE</b> — fine for accuracy. But the <b data-t="c-model">C model</b> is the <b data-t="golden-model">golden model</b> for DV, and it must be <b data-t="bit-exact">bit-exact</b> with the RTL, SiLU <b data-t="lut-nonlinear">LUT</b> included. We’re not pushing it through <b data-t="hls">HLS</b>: the datapath is hand RTL, by <b data-t="refinement">refinement</b>, against the same vectors. Compare at the <b data-t="kernel-boundary">kernel boundary</b>, and add <b data-t="corner-case">corner cases</b> to the <b data-t="random-vectors">random vectors</b> — nobody has tested a saturating tie yet.”</p><span class="oh-who">— an ML numerics lead, at the verification sync</span></div>

## Key Takeaways

- Four models of one network: FP32 reference (accuracy), QM (fake-quant, predicts accuracy), C model (integer-only, the golden model for hardware), RTL.
- Neighbours are compared by different rules: statistically (RRMSE, SQNR, task accuracy), within one LSB (or exactly), and bit-exactly.
- Bit-exact means identical bits for identical inputs; any difference between C model and RTL is a bug.
- Approximations are compatible with bit-exactness. A LUT sigmoid off by up to 4 LSB from the true function was bit-exact with its C model on all 256 inputs. The table is part of the spec, and the golden model must use it, not `exp()`.
- RTL comes from the C model by one of two routes: directly through HLS, which needs C written for it, or by refinement, the general method, where each more detailed level is written separately and checked bit-exactly against the level above.
- Hardware can only be observed at kernel boundaries; compare dequantized tensors there.
- Test vectors combine random tensors from many distributions (outputs ≈ Gaussian with σ ≈ √K) with deliberate corner cases.

## Check Yourself

<details class="check"><summary>Why isn't the FP32 reference used directly as the golden model for the RTL?</summary><p>The RTL computes quantized integer arithmetic, so it legitimately differs from FP32. Only a model implementing the same integer recipe (the C model) can be compared with equality, so that any difference really is a bug.</p></details>
<details class="check"><summary>A QM has an RRMSE of 1 % against FP32. What is its SQNR?</summary><p>−20 log₁₀(0.01) = 40 dB.</p></details>
<details class="check"><summary>The hardware uses a 17-entry interpolated sigmoid table. The C model calls exp() and rounds. Is the RTL buggy if 140 of 256 outputs differ?</summary><p>Not necessarily. The golden model is wrong: it checks the hardware against the true sigmoid rather than the specified table. Fix the C model to use the same table and interpolation; then the correct answer is 0 differences.</p></details>
<details class="check"><summary>Your C model uses NumPy and int64. Can an HLS tool turn it into RTL directly?</summary><p>Not as it stands. HLS needs C++ written in its style: fixed-width types, fixed loop bounds, no dynamic memory, and pipelining pragmas. Either rewrite the kernel in that style, keeping the original as the answer key, or take the refinement route and write the RTL by hand. Both end with the same bit-exact check against the C model.</p></details>
<details class="check"><summary>Why compare dequantized tensors at kernel boundaries rather than inside a fused kernel?</summary><p>Values inside a fused hardware kernel (such as INT32 accumulators) are never written to memory, so they can't be observed on silicon; the kernel's output is the first point visible in both worlds.</p></details>
<details class="check"><summary>Give three corner cases worth adding to random tests of a requantizer.</summary><p>An exact rounding tie (positive and negative), an accumulator that saturates above 127 and below −128, and all-zero or all-−128 inputs. Extreme scales are also worth testing.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>The C model and the test vectors define correct. Step 17 covers the machinery that applies them millions of times: testbenches with scoreboards and coverage, regressions, formal proofs, and the faster machines (compiled simulators, emulators, FPGA prototypes) that run RTL fast enough to boot software before silicon exists.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | Fake quantization vs integer-only inference |
| A White Paper on Neural Network Quantization | Nagel et al., 2021 | arXiv:2106.08295 | Quantization error metrics; SQNR |
| Writing Testbenches using SystemVerilog | Bergeron, 2006 | ISBN 978-0387292212 | Reference models and self-checking comparison |
| All of Statistics | Wasserman, 2004 | ISBN 978-0387402727 | The central limit theorem behind "uniform in, Gaussian out" |
| Icarus Verilog | Williams et al. | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Simulated the LUT sigmoid RTL for all 256 inputs |
| Vitis High-Level Synthesis User Guide (UG1399) | AMD, 2025 | [docs.amd.com/r/en-US/ug1399-vitis-hls](https://docs.amd.com/r/en-US/ug1399-vitis-hls) | What HLS needs from its input code: fixed-width types, static bounds, pragmas |
| C to RTL and SystemC (this guide, Chapter 25) | divine-benevolence, 2026 | [25_c_to_rtl_and_systemc](25_c_to_rtl_and_systemc.md) | The direct and indirect routes from C to RTL, run on a small kernel |
| The four models; Comparing models (this guide, Chapters 12 and 13) | divine-benevolence, 2026 | [12_the_four_models](12_the_four_models.md) · [13_comparing_models](13_comparing_models.md) | The reference treatment, the ladder lab and the random-tensor lab |
