---
title: "The Four Models: Reference → QM → Fixed-Point Kernel → RTL"
description: "The verification ladder every ML-ASIC team builds: the FP32 reference, the quantized model, the bit-accurate fixed-point kernel and the RTL — what each is for, what tolerance each comparison has, a complete run with a real Verilog MAC-and-requantizer simulated against a Python fixed-point kernel, and a catalogue of where mismatches come from."
related:
  - { id: quant-debug, why: "Finding the layer that breaks, from the quantization side." }
  - { id: quant-qdq, why: "How Q/DQ graphs map to integer kernels." }
  - { id: chips-verif, why: "Testbenches, reference models and coverage from the verification side." }
---

[← Back to Contents](./README.md)

# The Four Models: Reference → QM → Fixed-Point Kernel → RTL

> **The one-sentence version:** Four implementations of the same network form a ladder — FP32 reference, quantized model, bit-accurate fixed-point kernel, RTL — and each adjacent pair is compared with a different tolerance: statistically for quantization error, within one LSB for the integer implementation, and bit for bit for the hardware.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="qm">QM</b> gives 76.1 top-1 and the <b data-t="c-model">fixed-point kernel</b> 76.0, so the quantizer is fine. But <b data-t="rtl">RTL</b> mismatches the kernel on 0.4 % of outputs in layer 12. That’s not quantization error, that’s a bug — it doesn’t matter that the <b data-t="rrmse">RRMSE</b> looks fine. Until it’s <b data-t="bit-exact">bit-exact</b> again, the kernel isn’t our <b data-t="golden-model">golden model</b>.”</p><span class="oh-who">— a verification lead</span></div>

## Four models, four jobs

<figure class="plate"><div class="fig" data-fig="four"><noscript>Four boxes left to right: Reference (FP32, PyTorch), QM (fake-quant, float math), Fixed-point kernel (C/C++, integer only), RTL (Verilog, simulated). Arrows: reference to QM compared by RRMSE, cosine and accuracy; QM to fixed-point within 1 LSB; fixed-point to RTL bit for bit; and end-to-end RTL against FP32.</noscript></div><figcaption><b>The ladder of models.</b> Each comparison answers a different question, so each has a different tolerance. Mixing them up — judging RTL by accuracy, or the quantizer by bit-exactness — is the most common source of wasted weeks. Click a model.</figcaption></figure>

| Model | Arithmetic | Usually owned by | Compared with | Tolerance | The question it answers |
|---|---|---|---|---|---|
| **Reference** | FP32 / BF16 | ML team | — | — | Is the network right? |
| **QM** (quantized model) | float, values on an INT grid | ML / quantization team | Reference | statistical: accuracy, RRMSE, cosine | How much does quantization cost? |
| **Fixed-point kernel** | integers only, exact widths and rounding | algorithm + architecture | QM | ≤ 1 LSB on rare outputs | Is the integer recipe a faithful implementation of the quantizer? |
| **RTL** | hardware, simulated | RTL designers, checked by DV | Fixed-point kernel | **0 differences** | Does the hardware implement the recipe? |

<div class="callout ml"><span class="ct">ML brain</span>It is the same ladder you use when porting a model: PyTorch eager → your quantized export → the runtime’s reference kernels → the vendor’s optimized kernels. Each step is checked against the previous one, never against the top of the ladder alone, because errors from different steps mix and become impossible to attribute.</div>

## Why the tolerances differ

**Reference ↔ QM** differ by design: quantization *is* error. Here you want aggregate statistics — task accuracy for the whole model, RRMSE or SQNR per layer — and a budget (“within 0.5 % top-1”).

**QM ↔ fixed-point kernel** should agree closely but not exactly. The QM computes in float; the kernel uses a 31-bit approximation of each scale, integer rounding at specific points and saturating arithmetic. Chapter 11 showed the result: identical outputs except a small fraction that differ by one LSB. Larger differences mean the kernel implements a different recipe than the QM — a different rounding rule, a missing clamp, a misplaced zero-point.

**Fixed-point kernel ↔ RTL** must agree **exactly**. Both are supposed to implement the same integer specification; there is no legitimate source of difference. A single mismatching bit means one of them has a bug — and, crucially, every accuracy number measured with the kernel stops being a statement about the silicon.

## The ladder, run for real

Here is the whole ladder for one output channel of a quantized linear layer (K = 64 inputs, 256 test vectors). The first three models are Python; the fourth is a clocked Verilog MAC with the gemmlowp requantizer from Chapter 11, written as an RTL engineer would and simulated with Icarus Verilog. The script also builds a second RTL variant with a one-line “harmless” change — rounding half *up* instead of half *away from zero* — to see who notices.

```python
import numpy as np, subprocess, tempfile, os

K, N = 64, 256
rng = np.random.default_rng(0)
x = rng.uniform(-1, 1, (N, K)).astype(np.float32)          # activations
w = rng.normal(0, 0.5, K).astype(np.float32)               # one output channel's weights

def q8(t, s): return np.clip(np.round(t / s), -128, 127).astype(np.int64)
sx, sw = 1 / 127, float(np.abs(w).max()) / 127             # symmetric per-tensor scales
y_ref = x @ w                                              # 1. reference, FP32
so = float(np.abs(y_ref).max()) / 127                      # output scale from calibration
xq, wq = q8(x, sx), q8(w, sw)
y_qm = q8((xq * sx).astype(np.float32) @ (wq * sw).astype(np.float32), so) * so   # 2. QM: fake-quant, float math

# 3. fixed-point kernel: int32 accumulate, integer requantization (gemmlowp semantics)
M = sx * sw / so
e = int(np.floor(np.log2(M))) + 1
m0, shift = int(round(M / 2.0 ** e * 2 ** 31)), e          # M ~= m0 * 2^-31 * 2^shift
def srdhm(a, b):
    q = a * b + ((1 << 30) if a * b >= 0 else 1 - (1 << 30))
    return q // (1 << 31) if q >= 0 else -((-q) // (1 << 31))
def rdbpot(v, ex):
    mask = (1 << ex) - 1
    return (v >> ex) + (1 if (v & mask) > (mask >> 1) + (1 if v < 0 else 0) else 0)
acc = xq @ wq
y_fx = np.array([max(-128, min(127, rdbpot(srdhm(int(a), m0), -shift))) for a in acc])

# 4. RTL: a clocked MAC plus the same requantizer in Verilog, simulated with Icarus Verilog
RTL = r"""
module dot_requant(input clk, input clr, input en, input signed [7:0] x, input signed [7:0] w,
                   input signed [31:0] m0, input [5:0] rsh, output reg signed [31:0] acc, output signed [7:0] y);
  always @(posedge clk) if (clr) acc <= 0; else if (en) acc <= acc + x * w;
  wire signed [63:0] ab = acc * m0;
  wire signed [63:0] nudged = ab + (ab >= 0 ? 64'sd1073741824 : -64'sd1073741823);
  wire signed [63:0] hi = (nudged < 0) ? -((-nudged) >>> 31) : (nudged >>> 31);   // high half, toward zero
  wire signed [31:0] h = hi[31:0];
  wire signed [31:0] mask = (32'sd1 <<< rsh) - 1;
  wire signed [31:0] rem = h & mask;
  wire signed [31:0] thr = (mask >>> 1) + (h < 0 ? 1 : 0);
`ifdef ROUND_HALF_UP
  wire signed [31:0] q = (h + (32'sd1 <<< (rsh - 1))) >>> rsh;               // "same thing", one line shorter
`else
  wire signed [31:0] q = (h >>> rsh) + (rem > thr ? 1 : 0);                   // round half away from zero
`endif
  assign y = (q > 127) ? 8'sd127 : (q < -128) ? -8'sd128 : q[7:0];          // saturate to INT8
endmodule
module tb;
  reg clk = 0, clr = 1, en = 0; reg signed [7:0] x, w; wire signed [31:0] acc; wire signed [7:0] y;
  reg [7:0] X [0:%(NK)d]; reg [7:0] W [0:%(K1)d]; integer n, k;
  dot_requant dut(clk, clr, en, x, w, %(M0)d, 6'd%(RSH)d, acc, y);
  always #5 clk = ~clk;
  initial begin
    $readmemh("x.hex", X); $readmemh("w.hex", W);
    for (n = 0; n < %(N)d; n = n + 1) begin
      clr = 1; en = 0; @(posedge clk); #1 clr = 0; en = 1;
      for (k = 0; k < %(K)d; k = k + 1) begin x = X[n*%(K)d+k]; w = W[k]; @(posedge clk); #1; end
      en = 0; #1 $display("%%0d %%0d", acc, y);
    end
    $finish;
  end
endmodule
"""
def run_rtl(defines=()):
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/x.hex", "w").write("\n".join(f"{v & 0xFF:02x}" for v in xq.ravel()))
        open(f"{d}/w.hex", "w").write("\n".join(f"{v & 0xFF:02x}" for v in wq))
        open(f"{d}/rtl.v", "w").write(RTL % dict(NK=N * K - 1, K1=K - 1, N=N, K=K, M0=m0, RSH=-shift))
        subprocess.run(["iverilog", "-g2012", *[f"-D{m}" for m in defines], "-o", f"{d}/sim", f"{d}/rtl.v"], check=True)
        out = subprocess.run(["vvp", "-n", f"{d}/sim"], cwd=d, capture_output=True, text=True, check=True).stdout
    rows = [l.split() for l in out.splitlines() if l and l[0] in "-0123456789"]
    return np.array([int(r[0]) for r in rows]), np.array([int(r[1]) for r in rows])

def rrmse(ref, t): return float(np.sqrt(np.mean((t - ref) ** 2)) / np.sqrt(np.mean(ref ** 2)))
acc_rtl, y_rtl = run_rtl()
_, y_bug = run_rtl(["ROUND_HALF_UP"])
print(f"requant multiplier: M = {M:.6e} -> m0 = {m0}, shift = {shift}")
print(f"reference  -> QM          RRMSE {rrmse(y_ref, y_qm):.4f}")
print(f"reference  -> fixed-point RRMSE {rrmse(y_ref, y_fx * so):.4f}")
print(f"reference  -> RTL         RRMSE {rrmse(y_ref, y_rtl * so):.4f}")
print(f"QM         -> fixed-point {int((np.round(y_qm / so).astype(int) != y_fx).sum())} of {N} codes differ (by at most 1 LSB: {int(np.abs(np.round(y_qm / so) - y_fx).max()) <= 1})")
print(f"fixed-pt   -> RTL         accumulators identical: {np.array_equal(acc_rtl, acc)}; outputs differ on {int((y_rtl != y_fx).sum())} of {N}")
print(f"fixed-pt   -> RTL 'half up' variant: outputs differ on {int((y_bug != y_fx).sum())} of {N}; RRMSE vs reference {rrmse(y_ref, y_bug * so):.4f}")
```

```text
requant multiplier: M = 1.522168e-03 -> m0 = 1673641729, shift = -9
reference  -> QM          RRMSE 0.0085
reference  -> fixed-point RRMSE 0.0084
reference  -> RTL         RRMSE 0.0084
QM         -> fixed-point 1 of 256 codes differ (by at most 1 LSB: True)
fixed-pt   -> RTL         accumulators identical: True; outputs differ on 0 of 256
fixed-pt   -> RTL 'half up' variant: outputs differ on 1 of 256; RRMSE vs reference 0.0085
```

Read it rung by rung:

- **Reference → QM.** About 1 % relative error — the cost of INT8 quantization for this layer. A statistical number, judged against a budget.
- **QM → fixed-point.** One output code differs, by one LSB: the integer requantizer is a faithful implementation of the quantizer, with the expected rare rounding difference.
- **Fixed-point → RTL.** Identical accumulators, identical outputs: the hardware is bit-exact with the kernel. The kernel’s accuracy *is* the silicon’s accuracy.
- **The “half up” variant.** Rounding half up instead of half away from zero differs only on negative ties — here one output in 256 — and leaves RRMSE against the reference essentially unchanged. Only the bit-exact comparison catches it. In a real chip that one-in-256 difference appears in every layer of every network, biasing negative activations, and nobody can tell whether a later accuracy problem comes from the quantizer or the bug.

That is the overheard lead’s point in one experiment: **statistical metrics are for the quantizer; equality is for the hardware.** Inject other hardware differences yourself:

<div class="lab" data-lab="ladder" id="lab-ladder"><noscript>Four-model ladder lab: random INT8 dot products through reference, QM, fixed-point kernel and RTL; choose a hardware difference (truncation, half-to-even, integer requant, narrow accumulator) and see RRMSE versus bit-exact mismatch counts.</noscript></div>

## Where mismatches come from

| Cause | Shows up between | Symptom | Fix |
|---|---|---|---|
| Rounding mode differs (half-even vs half-away vs half-up) | QM ↔ kernel, or kernel ↔ RTL | rare ±1 LSB, often only on negative values | write the mode in the spec; implement it identically |
| Float scale vs m₀/shift approximation | QM ↔ kernel | rare ±1 LSB | expected; the kernel must use the integer form |
| Accumulator too narrow, or wraps | kernel ↔ RTL | large errors on a few outputs with big sums | match widths; saturate; test worst-case vectors |
| Missing saturation at a narrowing point | kernel ↔ RTL | values flip sign (127 → −128) | clamp exactly where the spec says |
| Non-linear function LUT differs (size, interpolation, index rounding) | QM ↔ kernel ↔ RTL | small systematic error in SiLU/GELU/sigmoid layers | share the LUT file between kernel and RTL |
| Zero-point or padding at borders | kernel ↔ RTL | errors only on edge pixels | directed tests with edge-heavy tensors |
| Float accumulation order (FP16/FP8 paths) | any float rung | tiny run-to-run differences | fix the reduction order in the spec, or accept a tolerance for those ops |
| Tiling / addressing bug | kernel ↔ RTL | whole tiles wrong, or garbage after a tile boundary | layer shapes that are not multiples of the tile size |
| Stale or uninitialized buffer | kernel ↔ RTL | wrong only on the first run, or after a reset | tests that run back to back and after reset |

## Keeping the chain honest

<div class="cards">
<div class="card c6"><span class="k">one spec</span><h4>Write the numerics down</h4><p>Bit-widths, rounding, saturation, LUT contents, scale formats — in a versioned document that both the kernel and the RTL cite.</p></div>
<div class="card c4"><span class="k">one oracle</span><h4>The kernel is the oracle</h4><p>DV compares against the fixed-point kernel, never directly against the QM or FP32. If they disagree, change the kernel or the spec — explicitly.</p></div>
<div class="card c2"><span class="k">golden vectors</span><h4>Check in the vectors</h4><p>Inputs and expected outputs per op, versioned with the spec; the same files drive RTL simulation, emulation and silicon bring-up.</p></div>
<div class="card c3"><span class="k">regression</span><h4>Re-run on every change</h4><p>A quantizer change that alters the kernel must regenerate the vectors and re-run the RTL comparison — automatically.</p></div>
</div>

<div class="callout pitfall"><span class="ct">Pitfall</span>“Bit-exact” is sometimes used loosely to mean “within one LSB”. Ask which is meant. A design that is “bit-exact except for rounding” is not bit-exact, and its test vectors cannot be compared with equality — which removes the most powerful check verification has.</div>

## Key Takeaways

- Four models — reference, QM, fixed-point kernel, RTL — each compared with its neighbour, never all against FP32.
- Reference ↔ QM: statistical (accuracy, RRMSE). QM ↔ kernel: equal except rare ±1 LSB. Kernel ↔ RTL: exactly equal.
- In a real run, a one-line rounding change in RTL produced a 1-in-256 mismatch that RRMSE could not see; only the bit-exact comparison caught it.
- Mismatches come from rounding modes, scale approximations, accumulator width, saturation, LUTs, borders, float ordering, tiling and stale state.
- Keep one numeric spec, one oracle (the kernel), checked-in golden vectors and automatic regression.

## Check Yourself

<details class="check"><summary>The RTL and the fixed-point kernel differ on 0.4 % of outputs, but model accuracy with RTL outputs is identical. Ship it?</summary><p>No. Any difference between kernel and RTL is a bug in one of them; it may be harmless on this network and harmful on the next, and while it exists the kernel no longer predicts the silicon. Find and fix it (or change the spec and the kernel deliberately).</p></details>
<details class="check"><summary>The QM and the fixed-point kernel differ by 1 LSB on 0.2 % of outputs. Bug?</summary><p>Probably not: the kernel’s integer scale approximation and integer rounding legitimately differ from float math on rare boundary cases. Differences larger than 1 LSB, or frequent ones, would indicate a recipe mismatch.</p></details>
<details class="check"><summary>Why compare the RTL with the kernel and not directly with the QM?</summary><p>Because the QM legitimately differs from the hardware’s integer arithmetic, so the comparison would need a tolerance — and a tolerance hides exactly the rare bugs that matter. The kernel implements the same integer spec as the RTL, so equality is the right test.</p></details>
<details class="check"><summary>Which mismatch causes only show up on edge pixels or after tile boundaries, and how do you catch them?</summary><p>Padding/zero-point handling at borders and tiling/addressing bugs. Use directed tests with shapes that are not multiples of the tile size and inputs with large values at the borders.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | The integer requantization recipe the kernel and RTL implement |
| gemmlowp | Google | [github.com/google/gemmlowp](https://github.com/google/gemmlowp) | Reference fixed-point semantics |
| NVDLA C-model and verification documentation | NVIDIA, 2017 | [nvdla.org/hw/v1/hwarch.html](http://nvdla.org/hw/v1/hwarch.html) | An open NPU with a bit-accurate C model used as the verification reference |
| Icarus Verilog | Stephen Williams et al. | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Simulation of the RTL rung |
| ONNX QuantizeLinear / DequantizeLinear operators | ONNX | [onnx.ai/onnx/operators/onnx__QuantizeLinear.html](https://onnx.ai/onnx/operators/onnx__QuantizeLinear.html) | QM semantics (round half to even) |
| Writing Testbenches using SystemVerilog | Bergeron, 2006 | ISBN 978-0387292212 | Reference models and self-checking testbenches |
