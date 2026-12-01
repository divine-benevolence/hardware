---
title: "Co-Design: Your Quantizer Is a Hardware Spec"
description: "How each knob of a quantization framework — bit-width, granularity, symmetry, scale format, rounding, non-linear approximations, block-scaled formats — becomes RTL with a price in gates, SRAM and cycles; a computed accuracy-versus-cost table for those knobs, a SiLU lookup-table study, the co-design loop, and a checklist for the design review."
related:
  - { id: quant-gran, why: "Per-tensor, per-channel and per-group quantization from the accuracy side." }
  - { id: mo-formats, why: "INT, FP8, FP4 and block-scaled formats." }
  - { id: quant-hw, why: "What existing accelerators support natively." }
---

[← Back to Contents](./README.md)

# Co-Design: Your Quantizer Is a Hardware Spec

> **The one-sentence version:** Every option in your quantization framework is a circuit somebody has to build — so choose formats with their price in gates, SRAM and cycles next to their accuracy, freeze the chosen configuration into the hardware spec and the golden vectors, and only then call the quantizer done.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“Per-channel scales cost a scale table — 38 bits per channel — next to the 32-bit requant multipliers we already have. Asymmetric weights would add an activation-sum accumulator per output. A 256-entry <b data-t="lut-nonlinear">LUT</b> for SiLU is fine. Bring the accuracy deltas and we’ll bring the <b data-t="ppa">PPA</b> — then the quantizer config goes into the <b data-t="spec">spec</b>. That’s what <b data-t="codesign">co-design</b> means here.”</p><span class="oh-who">— an NPU architect to the quantization team</span></div>

## The loop

<figure class="plate"><div class="fig" data-fig="loop"><noscript>A loop of four steps: quantizer choice (bits, granularity, rounding) → bit-accurate model (accuracy at this configuration) → RTL cost estimate (gates, SRAM, cycles) → PPA plus accuracy decision → back to the quantizer choice.</noscript></div><figcaption><b>The co-design loop.</b> A quantizer option is evaluated twice — for accuracy in the bit-accurate model and for cost in the hardware model — and the two answers are weighed together before anything is frozen. Click a node.</figcaption></figure>

The loop runs early, while RTL is still cheap to change (Chapter 1). Each turn needs the two halves of the room: the ML team brings accuracy measured with the **bit-accurate** model on real data, the hardware team brings cost from a model or a synthesis run of the affected block. Neither number alone decides.

## Every knob is a circuit

| Quantizer knob | What the hardware must build | Main cost | Typical accuracy effect |
|---|---|---|---|
| **Bit-width** (W, A) | multipliers sized W×A; SRAM and DRAM per bit | multiplier ∝ W·A; memory ∝ bits (Ch 7, 8, 10) | the big lever; INT8 is near-lossless for most CNNs |
| **Mixed precision** (per layer) | datapaths that run several modes (e.g. 8×8 and 4×8 at 2× rate) | muxing, control, verification of every mode | recovers sensitive layers |
| **Per-channel scales** | a scale table and a requant multiplier per output lane | small SRAM + multipliers | large gain for conv weights |
| **Per-group scales** (along K) | rescale partial sums inside the reduction | a multiplier per group per lane, wider or FP accumulation | needed for 4-bit LLM weights |
| **Asymmetric weights** | an extra Σx accumulator per output (Ch 11) | adder + register per output | small; most specs forbid it |
| **Asymmetric activations** | zero-point constants folded into bias | almost free | helps post-ReLU and skewed tensors |
| **Power-of-two scales** | a shifter instead of a multiplier | saves the requant multiplier | measurable loss unless trained for |
| **Rounding mode** | the rounding circuit (Ch 11) | tiny | negligible — but must be specified |
| **Non-linear functions** | LUT (+ interpolation) or special units | LUT bits, interpolation multiplier | depends on LUT size (below) |
| **Block-scaled floats** (MX, NVFP4) | shared-exponent handling per block, FP accumulation | exponent logic per block | strong at 4–8 bits |

## Pricing the knobs

Here is a small version of the table the two teams build together, for a single convolution layer with 64 output channels: accuracy measured with integer arithmetic on synthetic data whose per-channel weight ranges vary (as trained conv weights do), and cost estimated with the cell-array models of Chapter 7.

```python
import numpy as np
rng = np.random.default_rng(0)

# --- a synthetic conv layer: 64 output channels whose weight ranges differ by ~10x, post-ReLU inputs
K, C_OUT, N = 576, 64, 2048
W = rng.normal(0, 1, (C_OUT, K)) * np.exp(rng.uniform(-1.2, 1.2, (C_OUT, 1)))
X = np.maximum(rng.normal(0.3, 1, (N, K)), 0)
Y = X @ W.T

def rrmse(ref, t): return np.sqrt(np.mean((t - ref) ** 2)) / np.sqrt(np.mean(ref ** 2))

def run(w_bits=8, per_channel=True, pow2=False, act_asym=True):
    qm = 2 ** (w_bits - 1) - 1
    sw = (np.abs(W).max(axis=1, keepdims=True) if per_channel else np.abs(W).max()) / qm
    if pow2: sw = 2.0 ** np.ceil(np.log2(sw))                       # scales restricted to powers of two
    Wq = np.clip(np.round(W / sw), -qm - 1, qm) * sw
    if act_asym:                                                     # uint8 range for non-negative inputs
        sx = X.max() / 255; Xq = np.clip(np.round(X / sx), 0, 255) * sx
    else:                                                            # symmetric int8 wastes the negative half
        sx = X.max() / 127; Xq = np.clip(np.round(X / sx), -128, 127) * sx
    return rrmse(Y, Xq @ Wq.T)

def mul_ge(a, b): return 1.333 * a * b + 5.333 * min(a, b) * (max(a, b) - 1)
LANES = 64                                                           # output lanes in the post-processor
REQ_MUL = mul_ge(32, 32)                                             # 32x32 requant multiplier
SHIFTER = 5 * 32 * 3                                                 # 32-bit barrel shifter: 5 levels of 2:1 muxes
SCALE_TABLE_BITS = C_OUT * (32 + 6)                                  # m0 + shift per channel

options = [
    ("per-tensor, float scale (baseline)",  dict(per_channel=False),           LANES * REQ_MUL),
    ("per-channel, float scale",            dict(per_channel=True),            LANES * REQ_MUL + SCALE_TABLE_BITS * 5.67),
    ("per-channel, power-of-two scale",     dict(per_channel=True, pow2=True), LANES * SHIFTER + C_OUT * 6 * 5.67),
    ("per-channel, symmetric activations",  dict(per_channel=True, act_asym=False), LANES * REQ_MUL + SCALE_TABLE_BITS * 5.67),
    ("per-channel, INT4 weights",           dict(per_channel=True, w_bits=4),  LANES * REQ_MUL + SCALE_TABLE_BITS * 5.67),
]
print(f"{'quantizer option':38s} {'layer RRMSE':>12s} {'post-proc cost':>15s}")
for name, kw, ge in options:
    print(f"{name:38s} {run(**kw):12.4f} {ge / 1000:12.1f} kGE")
print(f"\n(cost covers the requantization path only: {LANES} lanes; flip-flops at 5.67 GE/bit for the scale table)")
```

```text
quantizer option                        layer RRMSE  post-proc cost
per-tensor, float scale (baseline)           0.0143        425.9 kGE
per-channel, float scale                     0.0083        439.7 kGE
per-channel, power-of-two scale              0.0108         32.9 kGE
per-channel, symmetric activations           0.0117        439.7 kGE
per-channel, INT4 weights                    0.1183        439.7 kGE

(cost covers the requantization path only: 64 lanes; flip-flops at 5.67 GE/bit for the scale table)
```

The table reads the way real ones do:

- **Per-channel scales** cut this layer’s error by about 40 % for about 3 % more post-processor logic — an easy yes, and why per-channel weights are standard. (With trained weights whose channel ranges differ more than this synthetic layer’s, the gain is larger.)
- **Power-of-two scales** remove more than 90 % of the requantization logic, but raise the error by about 30 % unless the network is trained with them — a classic trade for very small edge NPUs.
- **Symmetric activations** on post-ReLU data waste half the INT8 range and add about 40 % error, for no hardware saving — a quantizer choice with no hardware upside.
- **INT4 weights** cost accuracy here and save nothing in this table — their savings are in the MAC array, SRAM and DRAM (Chapters 7 and 10), which is why the whole-chip PPA table, not one block’s, must make that call.

## Non-linear functions are lookup tables

SiLU, GELU, sigmoid, tanh, exp in softmax — none is a multiply-add. Small NPUs implement them as a **lookup table** indexed by the (quantized) input, sometimes with **linear interpolation** between entries. The quantizer and the hardware must agree on the table size, the input range, the index rounding and the interpolation — and the LUT contents become part of the golden data shared by the kernel and the RTL (Chapter 12).

```python
import numpy as np

silu = lambda x: x / (1 + np.exp(-x))
lo, hi = -8.0, 8.0
x = np.linspace(lo, hi, 200_001)
print(" entries  bits/entry  table bits   max error (nearest)   max error (linear interp)")
for n in (16, 32, 64, 128, 256):
    grid = np.linspace(lo, hi, n)
    table = silu(grid)
    idx = np.clip(np.round((x - lo) / (hi - lo) * (n - 1)).astype(int), 0, n - 1)
    nearest = np.abs(table[idx] - silu(x)).max()
    interp = np.abs(np.interp(x, grid, table) - silu(x)).max()
    print(f"{n:8d} {16:11d} {n * 16:11d} {nearest:21.4f} {interp:25.5f}")
print("\nINT8 output step for a [-0.3, 8] SiLU range: about", round(8.3 / 255, 4))
```

```text
 entries  bits/entry  table bits   max error (nearest)   max error (linear interp)
      16          16         256                0.5860                   0.06947
      32          16         512                0.2837                   0.01656
      64          16        1024                0.1396                   0.00403
     128          16        2048                0.0693                   0.00099
     256          16        4096                0.0345                   0.00025

INT8 output step for a [-0.3, 8] SiLU range: about 0.0325
```

Nearest-entry lookup needs about 256 entries just to reach one INT8 output step (0.0325); linear interpolation gets to half a step with 32 entries, at the price of one small multiplier per lane. Which one to build is exactly the kind of decision this chapter is about — and it is cheap to answer with twenty lines of NumPy before the RTL exists.

## Block-scaled formats: co-design, standardized

The newest number formats are themselves products of hardware–software co-design. The **OCP Microscaling (MX)** specification (2023) defines MXFP8, MXFP6, MXFP4 and MXINT8: blocks of 32 elements share one 8-bit power-of-two scale (E8M0). NVIDIA’s **NVFP4** uses 16-element blocks with an FP8 scale plus a per-tensor scale. Both choices are hardware-shaped: a power-of-two shared scale is an exponent add, not a multiply; a block of 16 or 32 matches the width of a hardware dot-product unit; and per-block scaling inside the reduction is designed into the tensor-core datapath rather than bolted on. When your quantizer adopts one of these formats, you inherit a co-design that has already been priced.

## Running the loop in practice

1. **Enumerate candidates** in the quantization framework: bit-widths, granularities, symmetry, scale formats, LUT sizes — only options the hardware team considers buildable.
2. **Measure accuracy with the bit-accurate model** on real data: per-layer (isolated) to find sensitive layers, per-model (propagated) to decide (Chapter 13).
3. **Get the cost** of each option from the hardware team: a spreadsheet model early, synthesis of generated variants later (Chapter 5).
4. **Plot accuracy against cost** and pick from the Pareto front, per product.
5. **Freeze it**: the chosen configuration goes into the micro-architecture spec, the fixed-point kernel and the golden vectors together, with a version number.

<div class="callout practice"><span class="ct">Design-review checklist</span>Bring these to any meeting where numeric formats are decided:<br>☐ Format per tensor class (weights, activations, accumulators, biases, scales) with bit-widths<br>☐ Granularity of every scale and how scales are stored (float, m₀/shift, power of two)<br>☐ Symmetry and zero-points; where zero-point terms are folded<br>☐ Rounding mode at every narrowing point; saturation versus wrap<br>☐ Non-linear functions: method, LUT size, range, interpolation, the LUT file itself<br>☐ Accuracy of the bit-accurate kernel on the target networks, per layer and per model<br>☐ The PPA delta of each option versus the baseline<br>☐ Golden vectors and their version, matching the spec version</div>

<div class="callout ponder"><span class="ct">Open question</span>Formats are changing faster than silicon cycles: INT8 gave way to FP8, FP8 to block-scaled FP4 in three years. Should NPUs build programmable number formats — configurable exponent/mantissa splits, programmable LUTs, flexible block sizes — and accept the area and verification cost, or bet on one format per generation?</div>

## Key Takeaways

- Every quantizer option is a circuit: bit-widths size multipliers and memories; scales need tables and multipliers; zero-points add accumulators; LUTs add memory and interpolation.
- Price options in gates, SRAM and cycles, measure accuracy with the bit-accurate model, and decide on both together.
- Per-channel weight scales are cheap and valuable; power-of-two scales save a multiplier at an accuracy cost; symmetric activations on post-ReLU data waste range for nothing.
- Non-linear functions are usually LUTs; interpolation trades a multiplier for a much smaller table.
- Block-scaled formats (MX, NVFP4) are co-design results, built around hardware dot-product widths and cheap shared exponents.
- The loop ends by freezing the configuration into the spec, the fixed-point kernel and the golden vectors together.

## Check Yourself

<details class="check"><summary>Why are per-group scales (e.g. every 128 weights along K) much harder for hardware than per-channel scales?</summary><p>Per-channel scales apply once to the finished dot product. Per-group scales change in the middle of the reduction, so partial sums must be rescaled at each group boundary inside the MAC datapath — multipliers inside the accumulation, and often floating-point or wider accumulators.</p></details>
<details class="check"><summary>The hardware team offers to drop the requantization multiplier and use power-of-two scales. How do you evaluate it?</summary><p>Quantize the target networks with power-of-two scales in the bit-accurate model (with and without fine-tuning), compare accuracy per layer and per model with the float-scale baseline, and weigh the loss against the area and power saved from removing a 32×32 multiplier per lane.</p></details>
<details class="check"><summary>Why should the SiLU LUT file be shared between the fixed-point kernel and the RTL?</summary><p>Any difference in table contents, range or index rounding produces kernel ↔ RTL mismatches. One versioned file used by both guarantees they implement the same function.</p></details>
<details class="check"><summary>What makes MX’s E8M0 shared scale cheap in hardware?</summary><p>It is a pure power of two: applying it is an exponent addition (or a shift for integers), not a multiplication.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| OCP Microscaling Formats (MX) Specification v1.0 | Open Compute Project, 2023 | [opencompute.org — MX specification](https://www.opencompute.org/documents/ocp-microscaling-formats-mx-v1-0-spec-final-pdf) | MXFP8/6/4 and MXINT8 block formats with E8M0 scales |
| Microscaling Data Formats for Deep Learning | Rouhani et al., 2023 | arXiv:2310.10537 | Accuracy of MX formats |
| Introducing NVFP4 for Efficient and Accurate Low-Precision Inference | NVIDIA Technical Blog, 2025 | [developer.nvidia.com/blog](https://developer.nvidia.com/blog/introducing-nvfp4-for-efficient-and-accurate-low-precision-inference/) | 16-element blocks with FP8 scales |
| A White Paper on Neural Network Quantization | Nagel et al., 2021 | arXiv:2106.08295 | Per-channel scales, symmetric/asymmetric trade-offs, hardware-friendly choices |
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | Integer requantization and zero-point handling |
| HAQ: Hardware-Aware Automated Quantization with Mixed Precision | Wang et al., CVPR 2019 | arXiv:1811.08886 | Choosing bit-widths with hardware feedback in the loop |
| Computing’s Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | doi:10.1109/ISSCC.2014.6757323 | Relative costs of arithmetic and memory |
| Searching for Activation Functions (Swish/SiLU) | Ramachandran, Zoph & Le, 2017 | arXiv:1710.05941 | The SiLU function approximated by the LUT |
