---
title: "Anatomy of an ML Accelerator: MAC Array, Buffers & Line Buffers"
description: "The blocks of an NPU and how a tile travels through them: DMA, weight and activation buffers, the MAC array and its shape, weight-, output- and row-stationary dataflows, line buffers for streaming convolution (simulated and checked), accumulators, the post-processing unit and double buffering."
related:
  - { id: chips-npu, why: "Edge NPUs and their constraints from the chip side." }
  - { id: chips-tpu, why: "Systolic arrays and the TPU lineage in depth." }
  - { id: mo-dataflow, why: "How dataflow and NPU designs change which model optimizations pay off." }
---

[← Back to Contents](./README.md)

# Anatomy of an ML Accelerator: MAC Array, Buffers & Line Buffers

> **The one-sentence version:** An NPU is a MAC array surrounded by memories that exist to feed it — weight and activation buffers, a line buffer for streaming images, wide accumulators and a post-processing unit — and its efficiency depends on how well a layer’s shape and data reuse match that arrangement.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The 3×3 depthwise needs a two-row <b data-t="line-buffer">line buffer</b> at 1920 wide and 16 channels — 60 KB per instance. If we keep the array <b data-t="stationary">output-stationary</b> we read each <b data-t="ofm">IFM</b> pixel once; otherwise it comes out of <b data-t="sram">SRAM</b> nine times. And <b data-t="double-buffer">ping-pong</b> the weight buffer so the <b data-t="dma">DMA</b> hides behind compute.”</p><span class="oh-who">— an NPU micro-architect</span></div>

## The blocks

<figure class="plate"><div class="fig" data-fig="accel"><noscript>Block diagram: DRAM → DMA → weight buffer and activation buffer → line buffer → MAC array → accumulators → post-processing (bias, requant, activation) → output buffer → back to DRAM or to the next layer, under a controller.</noscript></div><figcaption><b>An NPU, block by block.</b> Follow one tile: DMA copies weights and input activations from DRAM into SRAM buffers; the MAC array consumes them; wide accumulators collect partial sums; the post-processing unit turns 32-bit sums into 8-bit outputs. Click any block.</figcaption></figure>

Every block exists to keep the MAC array busy without touching DRAM more than necessary:

| Block | Holds / does | Sized by |
|---|---|---|
| **DMA** | copies tiles between DRAM and SRAM, often with layout changes | DRAM bandwidth |
| **Weight buffer** | the weights of the current tile or layer | largest weight tile the compiler wants resident |
| **Activation (IFM) buffer** | input feature maps for the current tile | tile size × channels |
| **Line buffer** | the last K−1 rows of a streaming image | (K−1) × width × channels |
| **MAC array** | the multiplies and adds | target TOPS |
| **Accumulators** | 32-bit partial sums | array outputs × accumulation depth |
| **Post-processing (PPU)** | bias, requantize, activation, pooling, residual add | per-channel parameters, LUTs |
| **Output (OFM) buffer** | results awaiting write-back or the next layer | output tile size |
| **Controller / sequencer** | steps through the command stream | — |

## The MAC array and its shape

A MAC array is usually a 2-D grid — 16×16, 32×32, 128×128 — or several smaller grids. The shape decides *which loops of a layer run in parallel*. A common mapping for a convolution puts input channels along the rows and output channels along the columns; every cycle the array then computes a slice of the dot products for one output pixel. Peak TOPS assumes every cell is busy every cycle, which only happens when the layer’s dimensions fill the array:

```python
from math import ceil

def util(rows_needed, cols_needed, R=32, C=32):
    """Fraction of a R x C array doing useful work when a layer needs rows x cols of it."""
    return (rows_needed / (ceil(rows_needed / R) * R)) * (cols_needed / (ceil(cols_needed / C) * C))

layers = [  # (layer, input channels -> rows, output channels -> cols)
    ("ResNet-50 3x3 conv, 64 -> 64",            64,     64),
    ("ResNet-50 1x1 conv, 256 -> 64",          256,     64),
    ("1x1 conv, 24 -> 40 (MobileNet-style)",    24,     40),
    ("first conv, 3 -> 64 (channels only)",      3,     64),
    ("first conv, 3x3x3=27 -> 64 (im2col)",     27,     64),
]
print("layer                                      utilization of a 32x32 array")
for name, r, c in layers:
    print(f"  {name:42s} {util(r, c):6.1%}")
print(f"  {'depthwise 3x3 (1 input per output ch.)':42s} {util(1, 1, 1, 1) / 32:6.1%}   <- diagonal mapping: 32 of 1024 cells busy")
```

```text
layer                                      utilization of a 32x32 array
  ResNet-50 3x3 conv, 64 -> 64               100.0%
  ResNet-50 1x1 conv, 256 -> 64              100.0%
  1x1 conv, 24 -> 40 (MobileNet-style)        46.9%
  first conv, 3 -> 64 (channels only)          9.4%
  first conv, 3x3x3=27 -> 64 (im2col)         84.4%
  depthwise 3x3 (1 input per output ch.)       3.1%   <- diagonal mapping: 32 of 1024 cells busy
```

The well-shaped ResNet layers fill the array; small channel counts, first layers and especially **depthwise convolutions** — where each output channel uses only one input channel — leave most of it idle. That is why NPUs add tricks (folding the kernel window into the channel dimension, as in the im2col row; separate vector units for depthwise), and why “peak TOPS” and delivered performance can differ by an order of magnitude on mobile-style networks.

<div class="callout ml"><span class="ct">ML brain</span>This is MFU at the scale of one layer. Choosing channel counts that are multiples of the array size (32, 64…) is the NPU equivalent of keeping matmul dimensions multiples of 8 or 16 for tensor cores.</div>

## Dataflow: who stays still

Every MAC needs a weight, an input and a partial sum. One of them can stay inside the processing element while the others move — and which one stays decides how often each is re-read from SRAM:

<figure class="plate"><div class="fig" data-fig="stationary"><noscript>Three 4×4 PE grids: weight-stationary (weights stay, inputs flow right, partial sums flow down), output-stationary (each PE owns an output; inputs and weights flow past), row-stationary (a row of filter and a row of input per PE).</noscript></div><figcaption><b>Three dataflows.</b> Weight-stationary reuses each loaded weight across many inputs; output-stationary keeps each partial sum in place until it is finished; row-stationary (Eyeriss) balances reuse of all three.</figcaption></figure>

| Dataflow | Stays in the PE | Reused most | Good for | Examples |
|---|---|---|---|---|
| **Weight-stationary** | weights | weights, across many pixels or tokens | large batch / large spatial size, big matmuls | TPU v1, NVDLA-style engines |
| **Output-stationary** | partial sums | outputs, accumulated in place | deep reductions, avoiding partial-sum traffic | many CNN NPUs |
| **Row-stationary** | a filter row + input row | all three, balanced | convolutions with varied shapes | Eyeriss |

The overheard “output-stationary so we read each IFM pixel once” is this choice, made for a depthwise layer.

## Line buffers

Cameras deliver images as a **raster stream** — one pixel after another, row by row. A K×K convolution needs pixels from K rows at once. Storing the whole frame would cost megabytes; re-reading each pixel K² times from memory would cost bandwidth. A **line buffer** stores just the last K−1 rows; together with the arriving row, that is enough to form every K×K window as the stream passes, so each pixel is read from memory exactly once.

Here is a streaming 3×3 convolution built that way, cycle by cycle, checked against a direct convolution:

```python
import numpy as np
rng = np.random.default_rng(0)
H, W, K = 6, 10, 3
img = rng.integers(0, 256, (H, W))                     # one 8-bit channel
ker = rng.integers(-8, 8, (K, K))
ref = np.array([[(img[r:r+K, c:c+K] * ker).sum() for c in range(W - K + 1)] for r in range(H - K + 1)])

lines = np.zeros((K - 1, W), dtype=np.int64)          # the line buffer: K-1 rows x W
win = np.zeros((K, K), dtype=np.int64)                # the K x K window registers
out, reads = [], 0
for r in range(H):
    for c in range(W):                                # one pixel arrives per cycle
        px = img[r, c]; reads += 1
        column = np.append(lines[:, c], px)           # rows r-K+1 .. r of column c
        lines[:, c] = column[1:]                      # age the column: drop the oldest row
        win = np.hstack([win[:, 1:], column[:, None]])# shift the window one column left
        if r >= K - 1 and c >= K - 1:
            out.append(int((win * ker).sum()))        # a full window: one output per cycle
out = np.array(out).reshape(ref.shape)
print("streaming output equals direct convolution:", np.array_equal(out, ref))
print(f"pixel reads: {reads} with the line buffer vs {ref.size * K * K} re-reading every window")
print(f"line buffer: {(K - 1) * W} pixels; whole frame: {H * W} pixels")
```

```text
streaming output equals direct convolution: True
pixel reads: 60 with the line buffer vs 288 re-reading every window
line buffer: 20 pixels; whole frame: 60 pixels
```

The size formula is simple and worth memorizing — width matters, height does not:

$$\text{line buffer bytes} = (K-1) \times W \times C \times \frac{\text{bits}}{8}$$

```python
for (name, W), C in [(("720p", 1280), 16), (("1080p", 1920), 16), (("4K", 3840), 16), (("1080p", 1920), 64)]:
    sizes = ", ".join(f"K={k}: {(k - 1) * W * C / 1024:6.0f} KiB" for k in (3, 5, 7))
    print(f"{name:6s} W={W:4d} C={C:2d} INT8 ->  {sizes}")
```

```text
720p   W=1280 C=16 INT8 ->  K=3:     40 KiB, K=5:     80 KiB, K=7:    120 KiB
1080p  W=1920 C=16 INT8 ->  K=3:     60 KiB, K=5:    120 KiB, K=7:    180 KiB
4K     W=3840 C=16 INT8 ->  K=3:    120 KiB, K=5:    240 KiB, K=7:    360 KiB
1080p  W=1920 C=64 INT8 ->  K=3:    240 KiB, K=5:    480 KiB, K=7:    720 KiB
```

The overheard 60 KB is the 1080p, K=3, 16-channel row. Watch the window travel:

<div class="lab" data-lab="linebuf" id="lab-linebuf"><noscript>Interactive line buffer: a K×K window streams over a raster image; the buffer size updates for width, kernel, channels and bits.</noscript></div>

<div class="callout ml"><span class="ct">ML brain</span>A line buffer is a sliding-window cache — the convolutional cousin of the KV cache. Both trade a small, fixed amount of fast memory for never recomputing or re-reading what the next step needs.</div>

## Accumulators and post-processing

The MAC array emits **32-bit partial sums** (for INT8 inputs). Before anything is written back, the **post-processing unit** turns them into 8-bit activations:

<div class="flow">
<div class="fn c4"><span class="k">in</span><b>INT32 accumulator</b>Σ x·w over K terms</div><div class="fa">→</div>
<div class="fn c4"><span class="k">bias</span><b>+ bias</b>INT32, per channel</div><div class="fa">→</div>
<div class="fn c6"><span class="k">requant</span><b>× m₀ ≫ shift</b>integer multiply, rounding shift</div><div class="fa">→</div>
<div class="fn c6"><span class="k">clamp</span><b>saturate</b>to [−128, 127] or ReLU range</div><div class="fa">→</div>
<div class="fn c3"><span class="k">act</span><b>activation</b>ReLU, clip, or a LUT for SiLU/GELU</div><div class="fa">→</div>
<div class="fn c1"><span class="k">out</span><b>INT8 OFM</b>to buffer or DRAM</div>
</div>

This chain is where your quantizer’s scales and zero-points become arithmetic — and where nearly every bit-exactness argument happens. Chapter 11 takes it apart.

## Double buffering and the DMA

While the MAC array computes on one tile, the DMA should already be loading the next. With two copies of each buffer — **ping-pong** — compute reads one while the DMA fills the other, then they swap:

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"DMA","wave":"3.4.5.6.x.","data":["load A","load B","load C","load D"]},{"name":"MAC array","wave":"x.3.4.5.6.","data":["compute A","compute B","compute C","compute D"]},{"name":"buffer 0","wave":"3...5...x.","data":["A","C"]},{"name":"buffer 1","wave":"x.4...6...","data":["B","D"]}],"cw":34}'></div><figcaption><b>Ping-pong buffers.</b> Loading tile B overlaps computing tile A. If loading takes longer than computing, the array stalls — the layer is memory-bound and no amount of extra MACs helps.</figcaption></figure>

Whether the DMA keeps up is a ratio: bytes needed per tile ÷ DRAM bandwidth versus MACs per tile ÷ MACs per cycle. Convolutions reuse each weight across thousands of pixels and are usually compute-bound; fully connected layers and LLM decode at batch 1 use each weight once and are almost always memory-bound (Chapter 18).

## Key Takeaways

- An NPU is a MAC array plus the memories and movers that feed it: DMA, weight/activation buffers, line buffer, accumulators, post-processing, output buffer, controller.
- Array shape decides which loops run in parallel; layers that do not fill the array (small channels, first layers, depthwise) waste most of it.
- Weight-, output- and row-stationary dataflows choose which operand stays put, trading reuse of weights, outputs and inputs.
- A line buffer of (K−1) × W × C values lets a streaming K×K convolution read each pixel once.
- Post-processing turns INT32 sums into INT8 outputs via bias, integer requantization, saturation and activation — the bit-exactness hot spot.
- Double buffering overlaps DMA with compute; when loads take longer than compute, the layer is memory-bound.

## Check Yourself

<details class="check"><summary>A 5×5 convolution on a 3840-wide, 32-channel INT8 stream: how big is the line buffer?</summary><p>(5 − 1) × 3840 × 32 × 1 byte = 491,520 bytes = 480 KiB.</p></details>
<details class="check"><summary>Why do depthwise convolutions use a 32×32 weight-stationary array so poorly?</summary><p>Each output channel depends on only one input channel, so there is no reduction across the rows to parallelize. Mapping channels onto the diagonal keeps 32 of 1,024 cells busy (about 3 %).</p></details>
<details class="check"><summary>What does the overheard “otherwise it comes out of SRAM nine times” refer to?</summary><p>Without reuse inside the array or a line buffer, each input pixel is needed by nine overlapping 3×3 windows and would be re-read for each.</p></details>
<details class="check"><summary>When does double buffering fail to hide the DMA?</summary><p>When loading a tile takes longer than computing it — typically layers with little weight reuse, like fully connected layers or LLM decode at batch 1. The array then waits on memory.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Eyeriss: A Spatial Architecture for Energy-Efficient Dataflow for Convolutional Neural Networks | Chen, Emer & Sze, ISCA 2016 | doi:10.1109/ISCA.2016.40 | Weight/output/row-stationary taxonomy and reuse analysis |
| In-Datacenter Performance Analysis of a Tensor Processing Unit | Jouppi et al., ISCA 2017 | arXiv:1704.04760 | A weight-stationary systolic array with large on-chip buffers |
| NVDLA Hardware Architecture Documentation | NVIDIA, 2017 | [nvdla.org/hw/v1/hwarch.html](http://nvdla.org/hw/v1/hwarch.html) | Convolution buffer, accumulators and post-processing pipeline of an open NPU |
| Efficient Processing of Deep Neural Networks | Sze, Chen, Yang & Emer, 2020 | doi:10.2200/S01004ED1V01Y202004CAC050 | Dataflows, utilization and memory hierarchy |
| MobileNets: Efficient Convolutional Neural Networks for Mobile Vision Applications | Howard et al., 2017 | arXiv:1704.04861 | Depthwise separable convolutions |
| Deep Residual Learning for Image Recognition | He et al., 2015 | arXiv:1512.03385 | Layer shapes used in the utilization example |
