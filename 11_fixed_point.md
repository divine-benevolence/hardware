---
title: "Fixed-Point the Way Silicon Does It"
description: "Q formats, five rounding modes and what each costs in gates, wrap versus saturate, how wide the accumulator must be, requantization as an integer multiply and rounding shift (gemmlowp semantics, implemented and checked against the float formula), zero-point correction terms, per-channel scales and a note on hardware floats."
related:
  - { id: quant-formula, why: "The quantization formula derived from the model side, including integer-only inference." }
  - { id: quant-qdq, why: "What accelerators execute and how requantization chains layers together." }
  - { id: quant-gran, why: "Per-tensor, per-channel and per-group scales and their costs." }
---

[← Back to Contents](./README.md)

# Fixed-Point the Way Silicon Does It

> **The one-sentence version:** Hardware has no real numbers — only integers with an agreed binary point — so every scale, every rounding and every overflow in your quantized model must be spelled out as an integer operation, and two implementations that disagree about a single tie-breaking rule will disagree in their output bits.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“Scales are <b data-t="q-format">Q1.15</b>, the <b data-t="accumulator">accumulator</b> is 32-bit <b data-t="saturation">saturating</b>, and <b data-t="requant">requant</b> is a 32-bit multiply with a rounding right shift — <b data-t="rounding-mode">round half away from zero</b>, not half-to-even like NumPy. That’s why the C model was off by one <b data-t="lsb">LSB</b>.”</p><span class="oh-who">— an RTL engineer, after a mismatch hunt</span></div>

## Integers with a binary point

A **fixed-point** number is an integer `q` plus an agreement that it means `q × 2⁻ⁿ`. In **Q m.n** notation, m bits sit before the binary point and n after (plus a sign bit in the most common convention). A 16-bit signed number with 15 fraction bits has range [−1, 1) and step 2⁻¹⁵ ≈ 3 × 10⁻⁵: that is Q0.15 here, and Q1.15 to the teams that count the sign bit in m, like the engineer above. Always ask which convention a spec uses.

This is exactly what symmetric quantization with a power-of-two scale is — and general quantization with any scale `s` is the same idea with an arbitrary step. The hardware stores only the integer; **the binary point and the rules for crossing it are a contract** that the RTL and the C model must both obey.

<div class="lab" data-lab="fixedpt" id="lab-fixedpt"><noscript>Fixed-point explorer: choose a value, integer and fraction bits, signedness, rounding and overflow mode; see the bits, the stored integer and the error.</noscript></div>

## Five ways to round

Dropping fraction bits requires a rounding rule, and the rules differ exactly on **ties** (values halfway between two integers) and on negative numbers:

```python
import math
import numpy as np

modes = {
    "truncate (floor, >>)":      lambda x: math.floor(x),
    "toward zero":               lambda x: math.trunc(x),
    "half up (floor(x+0.5))":    lambda x: math.floor(x + 0.5),
    "half away from zero":       lambda x: math.copysign(math.floor(abs(x) + 0.5), x),
    "half to even (banker's)":   lambda x: float(np.round(x)),
}
xs = [2.5, 3.5, -2.5, -1.5, 0.5, 1.3, -1.7]
print(f"{'mode':26s}" + "".join(f"{x:>6}" for x in xs))
for name, f in modes.items():
    print(f"{name:26s}" + "".join(f"{int(f(x)):6d}" for x in xs))
print("\nPython round(2.5) =", round(2.5), "| numpy.round(2.5) =", np.round(2.5), "| C round(2.5) = 3 (half away from zero)")
print("arithmetic shift: -5 >> 1 =", -5 >> 1, "(floor), not -2")
```

```text
mode                         2.5   3.5  -2.5  -1.5   0.5   1.3  -1.7
truncate (floor, >>)           2     3    -3    -2     0     1    -2
toward zero                    2     3    -2    -1     0     1    -1
half up (floor(x+0.5))         3     4    -2    -1     1     1    -2
half away from zero            3     4    -3    -2     1     1    -2
half to even (banker's)        2     4    -2    -2     0     1    -2

Python round(2.5) = 2 | numpy.round(2.5) = 2.0 | C round(2.5) = 3 (half away from zero)
arithmetic shift: -5 >> 1 = -3 (floor), not -2
```

Every row is a different circuit. **Truncation** is free — just drop the wires — but biased downward by half an LSB on average. **Half up** adds 2ⁿ⁻¹ before shifting: one adder. **Half away from zero** needs the sign as well. **Half to even** also needs a “sticky” check that all dropped bits below the half are zero. None is wrong; each is a decision that must be written into the spec and implemented identically in the C model.

<div class="callout pitfall"><span class="ct">Pitfall</span>Your QM probably uses `torch.round` or `np.round` — half to even. Many hardware requantizers round half away from zero (the TFLite/gemmlowp reference does). Python’s `>>` on negatives is floor, C’s integer division truncates toward zero. Each mismatch is rare — only ties or negative values — which is exactly why it survives into silicon unless someone checks bits, not averages (Chapter 12).</div>

## Overflow: wrap or saturate

When a result does not fit, hardware either **wraps** (keeps the low bits — the natural behaviour of two’s-complement adders, free) or **saturates** (clamps to the largest representable value — needs a comparator and a mux). For activations, wrapping is catastrophic: 130 stored in INT8 becomes −126. Quantized inference specs saturate at every narrowing point; the accumulator is made wide enough that it never needs to.

## How wide must the accumulator be?

An INT8 × INT8 product fits in 16 bits; the largest magnitude is (−128)·(−128) = 16,384 = 2¹⁴. Summing K products adds up to ⌈log₂K⌉ bits:

```python
from math import ceil, log2

worst = 128 * 128                                   # |(-128) * (-128)| = 2^14
for acc_bits in (16, 20, 24, 32):
    k_max = (2 ** (acc_bits - 1) - 1) // worst      # how many worst-case products fit
    print(f"INT{acc_bits:<2d} accumulator: safe for K <= {k_max:>7,d} worst-case terms")
print()
for k in (9, 576, 4608, 16384):                     # 3x3x1, 3x3x64, 3x3x512, a wide FC/attention row
    exact = ceil(log2(k * worst + 1)) + 1           # magnitude bits + sign bit for the worst-case sum
    print(f"K = {k:6,d}: needs {exact} bits worst case   (rule of thumb 16 + ceil(log2 K) = {16 + ceil(log2(k))})")
```

```text
INT16 accumulator: safe for K <=       1 worst-case terms
INT20 accumulator: safe for K <=      31 worst-case terms
INT24 accumulator: safe for K <=     511 worst-case terms
INT32 accumulator: safe for K <= 131,071 worst-case terms

K =      9: needs 19 bits worst case   (rule of thumb 16 + ceil(log2 K) = 20)
K =    576: needs 25 bits worst case   (rule of thumb 16 + ceil(log2 K) = 26)
K =  4,608: needs 28 bits worst case   (rule of thumb 16 + ceil(log2 K) = 29)
K = 16,384: needs 30 bits worst case   (rule of thumb 16 + ceil(log2 K) = 30)
```

That is why 32-bit accumulators are the default for INT8: a 3×3×512 convolution (K = 4,608) needs 28 bits in the worst case, and the quick rule of thumb 16 + ⌈log₂K⌉ (one bit conservative here) says 29. Typical data is far from worst case — a dot product of random values grows like √K, not K (Chapter 13) — so designers sometimes use narrower accumulators with saturation to save area. That is a numerical decision the ML team must sign off, because rare large sums then clip.

<figure class="plate"><div class="fig" data-fig="bitriver"><noscript>Bit-width through a MAC and requantization: 8-bit inputs, 16-bit product, 26 bits after summing 1024 terms, a 32-bit accumulator, a 32-bit multiply and shift, and an 8-bit rounded, saturated output.</noscript></div><figcaption><b>The bit-width river.</b> Widths grow through multiplication and accumulation, then shrink back through requantization. Every narrowing step needs a rounding rule and an overflow rule.</figcaption></figure>

## Requantization in integers

After accumulation, a layer must convert its 32-bit sum (in units of s<sub>x</sub>·s<sub>w</sub>) into an 8-bit output (in units of s<sub>y</sub>):

$$y_q = \text{clamp}\!\left(\text{round}\!\left(\frac{s_x s_w}{s_y}\,\text{acc}\right) + z_y\right)$$

The factor $M = s_x s_w / s_y$ is a real number, usually well below 1. Hardware cannot multiply by a real number, so M is stored as a 31-bit integer **m₀** in [2³⁰, 2³¹) and a power-of-two **shift**, with $M \approx m_0 \cdot 2^{-31} \cdot 2^{\text{shift}}$. The multiply is then an integer multiply, a rounding “high-half” and a rounding right shift. This is the scheme from Jacob et al. (2018), implemented in Google’s gemmlowp and used as the TFLite reference — and the most common requantization contract in NPUs:

```python
import numpy as np

def quantize_multiplier(M):
    """Real M in (0, 1) -> (m0, shift) with M ~= m0 * 2^-31 * 2^shift, m0 in [2^30, 2^31)."""
    e = int(np.floor(np.log2(M))) + 1
    m0 = int(round(M / 2.0 ** e * 2 ** 31))
    if m0 == 2 ** 31: m0, e = m0 // 2, e + 1
    return m0, e

def srdhm(a, b):        # SaturatingRoundingDoublingHighMul: round(a*b / 2^31), ties away from zero
    if a == b == -2 ** 31: return 2 ** 31 - 1
    ab = a * b
    nudge = (1 << 30) if ab >= 0 else 1 - (1 << 30)
    q = ab + nudge
    return q // (1 << 31) if q >= 0 else -((-q) // (1 << 31))   # C-style truncation toward zero

def rdbpot(x, exp):     # RoundingDivideByPOT: x / 2^exp, rounding half away from zero
    mask = (1 << exp) - 1
    rem, thr = x & mask, (mask >> 1) + (1 if x < 0 else 0)
    return (x >> exp) + (1 if rem > thr else 0)

def requant(acc, m0, shift):
    return max(-128, min(127, rdbpot(srdhm(acc, m0), -shift)))

sx, sw, sy = 0.02, 0.004, 0.05
M = sx * sw / sy
m0, shift = quantize_multiplier(M)
print(f"M = {M:.10f}  ->  m0 = {m0}, shift = {shift}   (m0 * 2^-31 * 2^shift = {m0 * 2.0**(shift - 31):.10f})")

rng = np.random.default_rng(0)
accs = rng.integers(-60_000, 60_000, 200_000)
hw = np.array([requant(int(a), m0, shift) for a in accs])
half_away = np.clip(np.sign(accs * M) * np.floor(np.abs(accs * M) + 0.5), -128, 127)
half_even = np.clip(np.round(accs * M), -128, 127)
print(f"integer pipeline vs float, round half away from zero: {np.mean(hw != half_away):.4%} of outputs differ")
print(f"integer pipeline vs float, round half to even (NumPy): {np.mean(hw != half_even):.4%} of outputs differ")
print(f"max difference in either case: {int(max(np.abs(hw - half_away).max(), np.abs(hw - half_even).max()))} LSB")
```

```text
M = 0.0016000000  ->  m0 = 1759218604, shift = -9   (m0 * 2^-31 * 2^shift = 0.0016000000)
integer pipeline vs float, round half away from zero: 0.1540% of outputs differ
integer pipeline vs float, round half to even (NumPy): 0.1540% of outputs differ
max difference in either case: 1 LSB
```

Three facts fall out of this run, and they are the whole bit-exactness story in miniature:

1. **The integer pipeline is not the float formula.** Rounding M to 31 bits and rounding twice (once in the high-half multiply, once in the shift) occasionally moves a result across a rounding boundary.
2. **The differences are rare and tiny** — a fraction of a percent of outputs, never more than 1 LSB — so statistical comparisons (RRMSE, accuracy) cannot see them.
3. **Therefore the C model must implement the integer pipeline**, not the float formula. A C model that computes `round(acc * M)` in double precision will disagree with correct RTL on exactly these outputs, and someone will spend a week deciding which side has the bug.

<div class="lab" data-lab="requant" id="lab-requant"><noscript>Requantization lab: choose M and an accumulator value; see m₀, the shift, the integer and float results, and the mismatch rate over random accumulators.</noscript></div>

## Zero-points cost arithmetic

Asymmetric quantization uses a zero-point z so that the integer range covers [min, max] rather than [−max, max]. In integers, a dot product with zero-points expands into four terms:

$$\sum_k (x_k - z_x)(w_k - z_w) = \sum_k x_k w_k \;-\; z_w \sum_k x_k \;-\; z_x \sum_k w_k \;+\; K z_x z_w$$

```python
import numpy as np
rng = np.random.default_rng(1)
K = 576
x = rng.integers(0, 256, K)            # uint8 activations, zero-point 128
w = rng.integers(-127, 128, K)         # int8 weights
zx, zw = 128, 3                        # an asymmetric weight zero-point, for illustration
direct = int(((x - zx) * (w - zw)).sum())
expanded = int((x * w).sum() - zw * x.sum() - zx * w.sum() + K * zx * zw)
print("direct:", direct, "| expanded:", expanded, "| equal:", direct == expanded)
print("terms the hardware must add per output: sum(x*w) [MAC array], zw*sum(x) [extra accumulator],")
print("zx*sum(w) and K*zx*zw [constants per channel, folded into the bias offline]")
```

```text
direct: 19571 | expanded: 19571 | equal: True
terms the hardware must add per output: sum(x*w) [MAC array], zw*sum(x) [extra accumulator],
zx*sum(w) and K*zx*zw [constants per channel, folded into the bias offline]
```

The constant terms fold into the bias for free, but **$z_w \sum x_k$ depends on the input**: a non-zero weight zero-point requires an extra running sum of activations per output, every cycle. That is why most NPUs mandate **symmetric weights** (z<sub>w</sub> = 0) and allow zero-points only on activations — a quantizer design choice made for hardware reasons, now standard in TFLite and PyTorch backends.

## Per-channel scales

With per-tensor scales, one (m₀, shift) pair serves a whole layer. With **per-output-channel** weight scales, every output channel has its own pair: the post-processor needs a small table of them and must index it per output — cheap if outputs leave the array one channel per lane, more expensive if a lane handles many channels. It is usually worth it (per-channel weights are the default for convolutions), but it is a hardware feature, priced in Chapter 19.

## A note on floating point in hardware

FP8, FP4 and BF16 units are built from integer logic plus exponent handling: align exponents (a shifter), multiply mantissas (a small integer multiplier), add, normalize (another shifter and a leading-zero counter), round. Bit-exactness with floats is achievable but stricter than with integers: the spec must fix the **accumulation order** (floating-point addition is not associative), the **accumulator precision**, whether multiply-add is **fused** (one rounding) or not (two), and how subnormals and NaNs behave. When a team says “FP8 is bit-exact”, ask about all four.

## Key Takeaways

- Fixed point = integer + agreed binary point (Q m.n); the RTL and the C model must agree on every narrowing rule.
- Five common rounding modes differ on ties and negatives; each is a different circuit; NumPy and PyTorch round half to even, many requantizers half away from zero.
- Saturate at narrowing points; wrap only where overflow is impossible. INT8 dot products need up to 16 + ⌈log₂K⌉ bits — hence 32-bit accumulators.
- Requantization is m₀ (31-bit) × acc with a rounding high-half and a rounding shift; it differs from the float formula by 1 LSB on a small fraction of outputs, so the C model must implement the integer version.
- Weight zero-points add an input-dependent correction term per output; symmetric weights avoid it.
- Per-channel scales need a scale table in the post-processor; float units need specified order, precision and fusing to be bit-exact.

## Check Yourself

<details class="check"><summary>What does 2.5 round to under truncation, half up, half away from zero and half to even? And −2.5?</summary><p>2.5 → 2, 3, 3, 2. −2.5 → −3, −2, −3, −2. Truncation here is floor (two’s-complement shift).</p></details>
<details class="check"><summary>Is a 24-bit accumulator safe for a 3×3×256 INT8 convolution?</summary><p>Worst case needs 27 bits (2,304 × 2¹⁴ ≈ 3.8 × 10⁷ < 2²⁶, plus a sign bit), so not in the worst case: 24 bits hold only 511 worst-case terms. It may be acceptable with saturation if the ML team verifies that real data never gets close.</p></details>
<details class="check"><summary>A C model computes round(acc · M) in double precision. The RTL implements gemmlowp requantization. What will the comparison show?</summary><p>Rare 1-LSB mismatches on a small fraction of outputs, from M’s 31-bit approximation and double rounding. Both sides are “reasonable”; the C model is the one to change, so that it implements the specified integer pipeline.</p></details>
<details class="check"><summary>Why do most NPUs require symmetric (zero-point-free) weights?</summary><p>A weight zero-point makes each output need z<sub>w</sub>·Σx, an input-dependent term that requires an extra accumulator per output every cycle. Activation zero-points only create per-channel constants that fold into the bias.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | Integer-only requantization with m₀ and shift; zero-point expansion |
| gemmlowp: a small self-contained low-precision GEMM library | Google | [github.com/google/gemmlowp](https://github.com/google/gemmlowp) | SaturatingRoundingDoublingHighMul and RoundingDivideByPOT semantics |
| LiteRT (TensorFlow Lite) 8-bit quantization specification | Google | [ai.google.dev/edge/litert/models/quantization_spec](https://ai.google.dev/edge/litert/models/quantization_spec) | Symmetric weights, asymmetric activations, per-channel scales |
| Fixed-Point Arithmetic: An Introduction | Yates, Digital Signal Labs, 2009 | [digitalsignallabs.com/fp.pdf](http://www.digitalsignallabs.com/fp.pdf) | Q notation and fixed-point rules |
| IEEE 754-2019 Standard for Floating-Point Arithmetic | IEEE, 2019 | doi:10.1109/IEEESTD.2019.8766229 | Rounding to nearest even; fused multiply-add semantics |
| Algorithmic C (AC) Datatypes | Siemens / hlslibs | [github.com/hlslibs/ac_types](https://github.com/hlslibs/ac_types) | Rounding and saturation modes as hardware types |
