---
title: "Comparing Models: Layer-Level, Model-Level & Random Tensors"
description: "How the four models are compared in practice: model-level versus layer-level, isolated versus propagated error, RRMSE, SQNR, cosine and max-error metrics and how each misleads, why outputs must be dequantized at the kernel boundary, random tensors from six distributions, and the ‘uniform in, Gaussian out’ check — with a buggy accumulator caught by it."
related:
  - { id: quant-eval, why: "Evaluating quantized models: metrics, sample sizes and what to trust." }
  - { id: quant-debug, why: "A systematic playbook for finding the layer that breaks." }
  - { id: metrics, why: "Tensor-comparison and numerical-debugging metrics in depth." }
---

[← Back to Contents](./README.md)

# Comparing Models: Layer-Level, Model-Level & Random Tensors

> **The one-sentence version:** Compare whole models to see what users will see and individual kernels to see where it went wrong; compare tensors only where they exist in both worlds — dequantized at a kernel boundary — and test the datapath with random tensors whose output statistics you can predict, because a central-limit Gaussian that is not Gaussian is a bug report.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“For the <b data-t="rrmse">layer-level</b> report, dequantize each OFM at the <b data-t="kernel-boundary">kernel boundary</b> and give RRMSE against FP32 — conv, bias and ReLU are one kernel, so there’s no tap after the conv. For the <b data-t="random-vectors">random-vector</b> suite, drive uniform inputs and weights and check the outputs come out Gaussian with σ ≈ √K. Then add the <b data-t="corner-case">corner cases</b>.”</p><span class="oh-who">— a DV engineer planning the numerics regression</span></div>

## Two levels of comparison

<div class="compare">
<div><h4>Model level</h4><ul><li>Run the whole network on a dataset in two models</li><li>Compare task metrics (top-1, mAP, perplexity) and final outputs</li><li>Answers: <i>is it good enough to ship?</i></li><li>Cannot tell you <i>where</i> a problem started</li></ul></div>
<div><h4>Layer level</h4><ul><li>Compare each kernel’s output tensors between two models</li><li>Per-layer RRMSE, SQNR, cosine, max error, bit-exact fraction</li><li>Answers: <i>which layer is responsible?</i></li><li>A single bad layer can look small and still matter downstream</li></ul></div>
</div>

You need both. Model-level numbers decide; layer-level numbers diagnose. A layer-level report is also how hardware and ML teams talk about a specific problem: “layer 34’s RRMSE is 4 % while every other layer is under 1 %” points at one kernel, one set of scales, one LUT.

### Isolated versus propagated

There are two ways to run a layer-level comparison, and they answer different questions:

- **Isolated:** feed each layer of the test model the *reference* model’s input for that layer. Errors do not accumulate; each number measures that layer alone.
- **Propagated:** run the test model end to end and compare each layer’s output with the reference. Errors from earlier layers flow forward and mix with this layer’s own.

```python
import numpy as np
rng = np.random.default_rng(3)
L, D, BITS = 8, 64, 6

def q(t, bits):                                   # symmetric per-tensor fake quantization
    s = np.abs(t).max() / (2 ** (bits - 1) - 1)
    return np.round(t / s) * s

def rrmse(ref, t): return np.sqrt(np.mean((t - ref) ** 2)) / np.sqrt(np.mean(ref ** 2))

Ws = [rng.normal(0, np.sqrt(2 / D), (D, D)) for _ in range(L)]
x = np.abs(rng.normal(size=(256, D)))
ref = prop = x
print("layer   isolated RRMSE   propagated RRMSE")
for i, W in enumerate(Ws, 1):
    nref = np.maximum(ref @ W, 0)                          # FP32 reference layer
    iso = np.maximum(q(ref, BITS) @ q(W, BITS), 0)         # quantized layer, reference input
    prop = np.maximum(q(prop, BITS) @ q(W, BITS), 0)       # quantized layer, quantized input
    print(f"{i:5d}   {rrmse(nref, iso):14.4f}   {rrmse(nref, prop):16.4f}")
    ref = nref
```

```text
layer   isolated RRMSE   propagated RRMSE
    1           0.0524             0.0524
    2           0.0500             0.0729
    3           0.0444             0.0783
    4           0.0501             0.0921
    5           0.0468             0.1018
    6           0.0491             0.1243
    7           0.0546             0.1363
    8           0.0561             0.1566
```

Isolated error stays roughly flat — each layer contributes its own few percent — while propagated error grows through the network. **Debug with isolated comparisons** (they localize) and **sign off with propagated ones** (they are what the user gets).

<div class="lab" data-lab="chain" id="lab-chain"><noscript>Layer-level versus model-level lab: a chain of quantized layers with isolated and propagated RRMSE per layer.</noscript></div>

## Metrics and how each one lies

| Metric | Definition | Good for | Misleads when |
|---|---|---|---|
| **RRMSE** | ‖t − r‖₂ / ‖r‖₂ | a scale-free size of the error | dominated by the largest values; a few huge errors look like many small ones |
| **SQNR** (dB) | −20 log₁₀ RRMSE | the same, on a log scale; ≈ 6 dB per bit | same as RRMSE |
| **Cosine similarity** | r·t / (‖r‖‖t‖) | direction agreement | **blind to scale**: a 10 % scale bug keeps cosine at 1.0 |
| **Max abs error** | max \|t − r\| | outliers, overflow, saturation bugs | one bad element fails a whole tensor; needs a tolerance per format |
| **Bit-exact fraction** | share of identical codes | kernel ↔ RTL | meaningless across rungs that legitimately differ |
| **Task metric** | accuracy, mAP, perplexity | the final decision | noisy on small evaluation sets; says nothing about where |

```python
import numpy as np
rng = np.random.default_rng(0)
r = rng.normal(size=10_000)
cases = {
    "INT8-like noise":      r + rng.normal(0, 0.01, r.size),
    "10% scale bug":        r * 1.10,
    "one huge outlier":     np.where(np.arange(r.size) == 7, r + 40, r),
    "sign flip on 0.5%":    np.where(rng.random(r.size) < 0.005, -r, r),
}
print(f"{'case':20s} {'RRMSE':>8s} {'SQNR dB':>8s} {'cosine':>9s} {'max err':>8s}")
for name, t in cases.items():
    e = t - r
    rr = np.linalg.norm(e) / np.linalg.norm(r)
    cos = r @ t / (np.linalg.norm(r) * np.linalg.norm(t))
    print(f"{name:20s} {rr:8.4f} {-20 * np.log10(rr):8.1f} {cos:9.5f} {np.abs(e).max():8.2f}")
```

```text
case                    RRMSE  SQNR dB    cosine  max err
INT8-like noise        0.0100     40.0   0.99995     0.04
10% scale bug          0.1000     20.0   1.00000     0.39
one huge outlier       0.4008      7.9   0.92872    40.00
sign flip on 0.5%      0.1345     17.4   0.99096     5.59
```

The scale bug is the classic trap: cosine says 1.00000, RRMSE says 10 %. Always report at least one magnitude-sensitive metric (RRMSE or SQNR) alongside cosine, and max error alongside both.

## Compare at the kernel boundary

Hardware fuses operations. A convolution, its bias, the requantization and the ReLU usually run as **one kernel**; the 32-bit intermediate inside it never exists in memory and cannot be observed on silicon — and often not even in the RTL testbench without special probes.

<figure class="plate"><div class="fig" data-fig="boundary"><noscript>A fused kernel containing conv, bias, requantize and ReLU, with an INT8 input feature map and an INT8 output feature map; the comparison tap is after the kernel, where the output is dequantized as s·(q − z).</noscript></div><figcaption><b>Where tensors exist.</b> Inside a fused kernel the INT32 intermediates are private. Comparisons happen at kernel boundaries: dequantize the INT8 output with its scale and zero-point, and compare it with the FP32 model’s output at the same point.</figcaption></figure>

Two rules follow:

1. **Dequantize the hardware output:** $\hat{y} = s_y (q_y - z_y)$, using the output scale and zero-point of that kernel. Only then is it in the same units as the FP32 tensor.
2. **Tap the FP32 model at the same boundary.** If the hardware kernel includes the ReLU, compare against FP32 *after* the ReLU. Comparing against the pre-ReLU convolution would count every clipped negative value as an error.

This is why layer-level reports from hardware teams are organized by **kernel**, not by PyTorch module — and why the ML team needs the compiler’s fusion map to line the two up.

## Random tensors

Real data tests what the model will see. **Random tensors** test what the hardware *can* see: every code, every sign combination, every rounding tie, every overflow corner, without a dataset. A numerics regression typically draws inputs and weights from several distributions, each with a purpose:

<div class="cards">
<div class="card c1"><span class="k">uniform</span><h4>Uniform over the full range</h4><p>Every INT8 code equally likely: exercises all rounding cases and both signs. The workhorse.</p></div>
<div class="card c2"><span class="k">gauss</span><h4>Gaussian</h4><p>Most values small, a few large — close to real weights and pre-activation values.</p></div>
<div class="card c3"><span class="k">laplace</span><h4>Laplace</h4><p>Peakier with heavier tails; mimics trained weights and transformer activations.</p></div>
<div class="card c4"><span class="k">sparse</span><h4>Mostly zeros</h4><p>Post-ReLU activations; exercises zero-skipping and zero-point logic.</p></div>
<div class="card c5"><span class="k">outliers</span><h4>Rare large values</h4><p>Drives saturation and accumulator extremes; LLM-style activation outliers.</p></div>
<div class="card c6"><span class="k">directed</span><h4>Corner cases</h4><p>All −128, all +127, alternating signs, a single non-zero, shapes that are not multiples of the tile size.</p></div>
</div>

### Uniform in, Gaussian out

Here is the check from the overheard plan. Each output is a K-term sum of products of independent inputs and weights. By the **central limit theorem**, for large K the sum is approximately Gaussian, with mean 0 and

$$\sigma_y = \sqrt{K}\,\sigma_x\,\sigma_w$$

whatever the input distributions were. For integers uniform on [−128, 127], σ ≈ 73.9, so the prediction is exact and cheap to check — and a datapath bug distorts it. Below, the same random INT8 vectors go through a correct 32-bit accumulator and through a buggy one that saturates at 16 bits:

```python
import numpy as np
rng = np.random.default_rng(42)
K, N = 256, 20_000
x = rng.integers(-128, 128, (N, K))           # uniform INT8 inputs
w = rng.integers(-128, 128, (N, K))           # uniform INT8 weights
sigma = np.sqrt((256 ** 2 - 1) / 12)          # std of a discrete uniform on [-128, 127]
pred = np.sqrt(K) * sigma * sigma

def describe(name, y):
    z = (y - y.mean()) / y.std()
    within = [np.mean(np.abs(z) < k) for k in (1, 2, 3)]
    print(f"{name:22s} std {y.std():9.0f} (pred {pred:.0f})  skew {np.mean(z**3):+.3f}  kurtosis {np.mean(z**4):.3f}  "
          f"within 1/2/3 sigma: {within[0]:.1%} {within[1]:.1%} {within[2]:.2%}")

good = (x * w).sum(axis=1)                    # 32-bit accumulator: exact
acc = np.zeros(N, dtype=np.int64)             # buggy: saturate the running sum to 16 bits
for k in range(K):
    acc = np.clip(acc + x[:, k] * w[:, k], -2 ** 15, 2 ** 15 - 1)
describe("correct accumulator", good)
describe("16-bit saturating bug", acc)
print("Gaussian reference:      skew +0.000  kurtosis 3.000  within 1/2/3 sigma: 68.3% 95.4% 99.73%")
```

```text
correct accumulator    std     87720 (pred 87380)  skew +0.010  kurtosis 3.025  within 1/2/3 sigma: 68.6% 95.4% 99.71%
16-bit saturating bug  std     20678 (pred 87380)  skew -0.019  kurtosis 1.768  within 1/2/3 sigma: 57.3% 100.0% 100.00%
Gaussian reference:      skew +0.000  kurtosis 3.000  within 1/2/3 sigma: 68.3% 95.4% 99.73%
```

The correct datapath matches the prediction: σ within a fraction of a percent of √K·σ², skew ≈ 0, kurtosis ≈ 3, and the 68/95/99.7 rule. The buggy accumulator fails every one of those checks — its histogram piles up against the clip limits, so its σ is far too small and its kurtosis collapses — **without a single reference output being computed**. That is why “drive uniform, expect Gaussian” is a standard first test for any new MAC datapath: it is cheap, needs no golden model, and catches overflow, sign and wiring bugs. It is a sanity check, not a replacement for bit-exact comparison against the kernel.

<div class="lab" data-lab="randtensor" id="lab-randtensor"><noscript>Random tensor lab: choose input and weight distributions and K; the output histogram, its σ against √K and its kurtosis show the central limit theorem at work.</noscript></div>

<div class="callout practice"><span class="ct">In practice</span>Use the predicted σ<sub>y</sub> to choose the output scale for random-vector tests (for example, ±4σ maps to ±127), so that requantization, rounding and saturation are all exercised. A random test whose outputs all quantize to 0 or ±127 tests almost nothing.</div>

## A numerics test plan

| Level | Inputs | Comparison | Pass criterion |
|---|---|---|---|
| Per op, kernel ↔ RTL | random tensors (all six families), several shapes | equality | 0 mismatches |
| Per op, sanity | uniform inputs and weights | output statistics | σ ≈ √K·σₓσ_w, kurtosis ≈ 3 |
| Per op, corners | directed: extremes, ties, borders, odd shapes | equality | 0 mismatches |
| Per layer, QM ↔ kernel | real calibration data | RRMSE / SQNR / max error, isolated | within budget per layer |
| Per model, propagated | real evaluation set | task metric + final-output RRMSE | within accuracy budget |
| Silicon bring-up | the same golden vectors | equality | 0 mismatches |

## Key Takeaways

- Model-level comparison decides; layer-level comparison diagnoses. Use isolated layer-level runs to localize and propagated runs to sign off.
- RRMSE/SQNR measure magnitude, cosine measures direction only, max error catches outliers — report several.
- Compare only at kernel boundaries: dequantize the hardware OFM with its scale and zero-point, and tap the FP32 model after the same fused operations.
- Random tensors from several distributions plus directed corners exercise the datapath without a dataset.
- Uniform inputs and weights give Gaussian outputs with σ = √K·σₓσ_w; deviations in σ, skew or kurtosis expose datapath bugs cheaply.

## Check Yourself

<details class="check"><summary>A layer’s cosine similarity to FP32 is 0.99998 but the model’s accuracy dropped 8 %. What would you check first?</summary><p>A scale error: cosine ignores magnitude. Compute RRMSE and the ratio of output norms for that layer; a wrong requantization scale or a missing dequantization keeps cosine near 1.</p></details>
<details class="check"><summary>The hardware kernel is conv + bias + ReLU. Someone compares its dequantized output against the FP32 conv output. What goes wrong?</summary><p>Every negative pre-activation that the ReLU clipped counts as error, inflating RRMSE. The FP32 tap must be after the ReLU, at the same boundary as the hardware kernel.</p></details>
<details class="check"><summary>K = 1,024, inputs and weights uniform INT8. What output standard deviation should a correct accumulator produce?</summary><p>σ ≈ √1024 × 73.9 × 73.9 ≈ 32 × 5,461 ≈ 174,800.</p></details>
<details class="check"><summary>Why are isolated layer-level errors flat while propagated ones grow?</summary><p>Isolated runs give each quantized layer the exact reference input, so only its own error appears. Propagated runs feed each layer the previous quantized output, so earlier errors pass through and combine with new ones.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| PyTorch Numeric Suite (torch.ao.ns) | PyTorch | [pytorch.org/tutorials/prototype/numeric_suite_tutorial.html](https://pytorch.org/tutorials/prototype/numeric_suite_tutorial.html) | Layer-level comparison of float and quantized models |
| Polygraphy: comparing layer outputs across backends | NVIDIA | [github.com/NVIDIA/TensorRT/tree/main/tools/Polygraphy](https://github.com/NVIDIA/TensorRT/tree/main/tools/Polygraphy) | Practical per-layer comparison tooling |
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | Dequantization ŷ = s(q − z) and fused kernels |
| All of Statistics | Wasserman, 2004 | ISBN 978-0387402727 | Central limit theorem; moments of sums |
| A White Paper on Neural Network Quantization | Nagel et al., 2021 | arXiv:2106.08295 | SQNR and per-layer sensitivity analysis |
| Writing Testbenches using SystemVerilog | Bergeron, 2006 | ISBN 978-0387292212 | Random and directed stimulus, coverage of corner cases |
