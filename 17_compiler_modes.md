---
title: "Compiler Mode vs Non-Compiler Mode: How a Model Reaches the Chip"
description: "Two ways to run a network on an NPU: compiler mode, where a graph compiler partitions, tiles, schedules, allocates memory and emits a command stream, and non-compiler mode, where firmware programs each layer’s registers by hand or a fixed pipeline runs one network — with a toy compiler that emits descriptors, the equivalent hand-written register table, and what each mode demands from hardware and from the ML team."
related:
  - { id: mo-graph, why: "Graph optimization and compilers from the model side: fusion, layout, lowering." }
  - { id: quant-hw, why: "Which precisions and accumulators each accelerator and toolchain supports." }
---

[← Back to Contents](./README.md)

# Compiler Mode vs Non-Compiler Mode: How a Model Reaches the Chip

> **The one-sentence version:** In compiler mode, software takes any supported network and decides tiling, scheduling and memory placement automatically, emitting a command stream the NPU executes; in non-compiler mode, engineers configure the hardware layer by layer — or the hardware runs one fixed network — trading generality for control, speed of bring-up, or certifiability.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“First silicon will demo in <b data-t="non-compiler-mode">non-compiler mode</b> — <b data-t="firmware">firmware</b> with a hand-tuned <b data-t="csr">register table</b> for the detector. <b data-t="compiler-mode">Compiler mode</b> lands next quarter: it emits <b data-t="command-stream">descriptors</b> for any ONNX graph, but it <b data-t="tiling">tiles</b> depthwise layers badly, so the flagship model may stay hand-scheduled.”</p><span class="oh-who">— an NPU software lead</span></div>

<figure class="plate"><div class="fig" data-fig="modes"><noscript>Compiler mode: ONNX graph → graph compiler (partition, tile, schedule, allocate) → command stream → runtime and driver → NPU. Non-compiler mode: fixed network → hand-written firmware or register table → NPU.</noscript></div><figcaption><b>Two roads onto the same NPU.</b> Both end in the same thing — the hardware reading configurations and commands — but in compiler mode a program writes them, and in non-compiler mode a person does.</figcaption></figure>

## What the hardware actually executes

Whichever mode is used, an NPU does not run Python, ONNX or a graph. It runs a sequence of low-level **commands** or **descriptors**, each telling one engine what to do with which memory: “DMA 48 KB from DRAM address X to SRAM bank 2”, “run the MAC array on the tile at SRAM offset Y with these shapes”, “requantize with m₀ and shift from table entry 5”, “wait until the DMA finishes”. Alternatively the hardware exposes **control/status registers** (CSRs) that firmware writes before pressing “go” for each layer. The two modes differ only in *who* produces those commands.

## Compiler mode

A graph compiler turns a framework model into that command stream. The stages are the same across vendors:

<div class="flow">
<div class="fn c1"><span class="k">1</span><b>Import</b>ONNX, TFLite, torch.export</div><div class="fa">→</div>
<div class="fn c1"><span class="k">2</span><b>Graph passes</b>fuse conv+bias+act, fold constants, fix layouts</div><div class="fa">→</div>
<div class="fn c6"><span class="k">3</span><b>Partition</b>NPU ops vs CPU/DSP fallback</div><div class="fa">→</div>
<div class="fn c6"><span class="k">4</span><b>Quant lowering</b>scales → m₀/shift tables, LUTs</div>
</div>
<div class="flow">
<div class="fn c4"><span class="k">5</span><b>Tile</b>split each layer to fit SRAM</div><div class="fa">→</div>
<div class="fn c4"><span class="k">6</span><b>Schedule</b>order tiles, overlap DMA and compute</div><div class="fa">→</div>
<div class="fn c4"><span class="k">7</span><b>Allocate</b>place every tensor in SRAM or DRAM</div><div class="fa">→</div>
<div class="fn c3"><span class="k">8</span><b>Emit</b>command stream / microcode + weights blob</div>
</div>

Examples you may meet: Arm’s open-source **Vela** compiler for Ethos-U NPUs (TFLite in, optimized command stream out), NVIDIA **TensorRT**, Qualcomm’s **QNN** toolchain, Apache **TVM** and MLIR-based compilers such as **IREE**, and most NPU vendors’ in-house compilers built on MLIR.

Here is a toy compiler that does stages 5–8 for a small network on a hypothetical NPU with 256 KiB of SRAM: it tiles each layer, allocates SRAM, and emits descriptors.

```python
from math import ceil

SRAM = 256 * 1024                                        # bytes of on-chip buffer
net = [("fc1", 512, 1024, 2048), ("fc2", 512, 2048, 2048), ("fc3", 512, 2048, 1000)]   # name, M, K, N (INT8)

def pick_tile(M, K, N, sram):
    """Largest power-of-two output tile T x T whose A panel (T x K), B panel (K x T) and INT32 C tile fit."""
    T = 1
    while 2 * T <= max(M, N) and (2 * T * K * 2 + (2 * T) ** 2 * 4) <= sram:
        T *= 2
    return T

program, dram_bytes = [], 0
for name, M, K, N in net:
    T = pick_tile(M, K, N, SRAM)
    a_off, b_off, c_off = 0, T * K, 2 * T * K           # SRAM allocation for this layer
    for i in range(ceil(M / T)):
        program.append(("DMA_LOAD", name, f"A[{i*T}:{min(M,(i+1)*T)},:] -> sram@{a_off:#07x}", T * K))
        for j in range(ceil(N / T)):
            program.append(("DMA_LOAD", name, f"B[:,{j*T}:{min(N,(j+1)*T)}] -> sram@{b_off:#07x}", K * T))
            program.append(("MAC_TILE", name, f"C[{i},{j}] = A x B  (K={K}) -> acc@{c_off:#07x}", 0))
            program.append(("PPU", name, f"requant table[{name}] relu -> int8", 0))
            program.append(("DMA_STORE", name, f"C tile ({T}x{T}) -> dram", T * T))
    print(f"{name}: tile {T}x{T}, {ceil(M / T) * ceil(N / T)} output tiles")
dram_bytes = sum(c[3] for c in program)
print(f"\n{len(program)} descriptors, {dram_bytes / 2**20:.1f} MiB of DMA traffic; first 6:")
for c in program[:6]:
    print(f"  {c[0]:9s} {c[1]:4s} {c[2]}")
```

```text
fc1: tile 64x64, 256 output tiles
fc2: tile 32x32, 1024 output tiles
fc3: tile 32x32, 512 output tiles

7208 descriptors, 117.0 MiB of DMA traffic; first 6:
  DMA_LOAD  fc1  A[0:64,:] -> sram@0x00000
  DMA_LOAD  fc1  B[:,0:64] -> sram@0x10000
  MAC_TILE  fc1  C[0,0] = A x B  (K=1024) -> acc@0x20000
  PPU       fc1  requant table[fc1] relu -> int8
  DMA_STORE fc1  C tile (64x64) -> dram
  DMA_LOAD  fc1  B[:,64:128] -> sram@0x10000
```

Real compilers make the same decisions with far better heuristics — choosing loop orders that reuse weights across output rows, keeping activations on chip between layers, splitting K when panels do not fit, double-buffering every load — and they do it for every layer of every network, automatically. Try the trade-off yourself:

<div class="lab" data-lab="tiling" id="lab-tiling"><noscript>Tiling lab: matrix sizes, SRAM size and element width give the tile size, number of tiles and DRAM traffic compared with the ideal and with no tiling.</noscript></div>

## Non-compiler mode

In **non-compiler mode** there is no general compiler. Three variants go by that name:

<div class="cards">
<div class="card c4"><span class="k">register tables</span><h4>Firmware programs each layer</h4><p>Engineers write, for each layer, the CSR values — buffer addresses, shapes, strides, requant multipliers, activation type — and firmware on the AP or the NPU’s controller writes them and starts the engine.</p></div>
<div class="card c4"><span class="k">hand-scheduled</span><h4>Hand-written command streams</h4><p>The same descriptors a compiler would emit, written (or generated by a one-off script) for one network and hand-tuned.</p></div>
<div class="card c5"><span class="k">fixed-function</span><h4>One network in hardware</h4><p>A pipeline built for one model or model family, configured by a handful of registers; no notion of a general graph at all.</p></div>
</div>

The same first layer as a register table — the artefact non-compiler mode is built from:

```python
import numpy as np

def quantize_multiplier(M):
    e = int(np.floor(np.log2(M))) + 1
    return int(round(M / 2.0 ** e * 2 ** 31)), e

layers = [("fc1", 512, 1024, 2048, 0.0021), ("fc2", 512, 2048, 2048, 0.0013), ("fc3", 512, 2048, 1000, 0.0009)]
csr_map = ["IFM_BASE", "WGT_BASE", "OFM_BASE", "DIM_M", "DIM_K", "DIM_N", "REQ_M0", "REQ_SHIFT", "ACT"]
addr = {"ifm": 0x8000_0000, "wgt": 0x9000_0000}
print("layer " + " ".join(f"{c:>10s}" for c in csr_map))
for name, M, K, N, scale in layers:
    m0, sh = quantize_multiplier(scale)
    ofm = addr["ifm"] + M * K                                   # next buffer after this layer's input
    vals = [addr["ifm"], addr["wgt"], ofm, M, K, N, m0, sh & 0x3F, 1]
    print(f"{name:5s} " + " ".join(f"{v:#10x}" if i < 3 or i == 6 else f"{v:10d}" for i, v in enumerate(vals)))
    addr["ifm"], addr["wgt"] = ofm, addr["wgt"] + K * N
```

```text
layer   IFM_BASE   WGT_BASE   OFM_BASE      DIM_M      DIM_K      DIM_N     REQ_M0  REQ_SHIFT        ACT
fc1   0x80000000 0x90000000 0x80080000        512       1024       2048 0x44d013a9         56          1
fc2   0x80080000 0x90200000 0x80180000        512       2048       2048 0x5532617c         55          1
fc3   0x80180000 0x90600000 0x80280000        512       2048       1000 0x75f6fd22         54          1
```

Every number in that table — addresses, shapes, the 31-bit multiplier, the shift written as a 6-bit field — is something a compiler would otherwise compute. In non-compiler mode, a person or a one-off script computes it, and getting any field wrong produces exactly the kind of “wrong output after layer 7” bug that Chapter 12’s ladder is designed to localize.

## Which mode, when

| | **Compiler mode** | **Non-compiler mode** |
|---|---|---|
| Networks supported | any graph whose ops are supported | the ones someone configured |
| Time to run a new model | minutes | days to weeks |
| Peak performance on one model | good; depends on heuristics | can be better: hand-tuned for that model |
| Needs from hardware | stable, documented command format; enough generality | documented CSR map; can be more fixed-function |
| Typical use | products running customer models; development | first-silicon bring-up; a flagship network; fixed-function and safety-certified products |
| Debuggability | needs compiler debug tools and dumps | every value is visible in the table |

Most programmes use both: non-compiler mode to bring up first silicon (it depends on nothing but the hardware and firmware), compiler mode for everything after, and hand-scheduling for one or two networks where the last 20 % of performance matters.

<div class="callout pitfall"><span class="ct">Pitfall</span>Do not confuse <b>compiler mode</b> (software generating <i>instructions</i> for fixed hardware) with <b>compiler-generated RTL</b> (a tool generating the <i>hardware itself</i>, Chapter 5). Both come up in ML-ASIC meetings, sometimes in the same sentence.</div>

## What this means for the ML team

- **Op coverage decides latency.** Any op the NPU or its compiler does not support falls back to the CPU or DSP, with a round trip through DRAM. One unsupported activation in a hot loop can cost more than every convolution around it. Ask for the supported-op list early and design models to it.
- **Shapes matter.** Channel counts that are multiples of the MAC array size and tile sizes the compiler handles well (Chapter 9) can be worth more than any quantization trick.
- **Quantization formats must match.** The compiler lowers your scales into m₀/shift tables and LUTs; formats it does not support (per-group scales, asymmetric weights, a new FP8 variant) either fail or fall back.
- **Ask for the dumps.** Compilers can emit per-layer tiling decisions, cycle estimates and the fusion map — which you need to line up layer-level comparisons at kernel boundaries (Chapter 13).

## Key Takeaways

- NPUs execute descriptors/commands or CSR configurations, never graphs.
- Compiler mode: import → graph passes → partition → quant lowering → tile → schedule → allocate → emit, for any supported network.
- Non-compiler mode: hand-written register tables or command streams, or fixed-function pipelines — fast to bring up, tunable, certifiable, but per network.
- Most teams use non-compiler mode for first silicon and flagship networks, compiler mode for everything else.
- Compiler mode generates instructions; compiler-generated RTL generates hardware.
- Op support, shapes and quantization formats decide how well a model compiles — design models with the compiler’s constraints in hand.

## Check Yourself

<details class="check"><summary>Why does first-silicon bring-up usually start in non-compiler mode?</summary><p>It depends only on the hardware and firmware, and every configuration value is visible and controllable. A compiler adds another large, possibly buggy, layer between the engineer and the silicon at the moment you most need to isolate problems.</p></details>
<details class="check"><summary>A model has one LayerNorm variant the NPU compiler doesn’t support. What happens at run time, and why can it be expensive?</summary><p>That op falls back to the CPU or DSP. Its inputs must be written to DRAM, read by the other processor, computed slowly, and written back — often costing more than the NPU layers around it.</p></details>
<details class="check"><summary>In the register table, why is REQ_SHIFT written as `sh & 0x3F`?</summary><p>The shift is negative (a right shift) and the CSR field is 6 bits wide; masking stores its two’s-complement encoding in the field width the hardware defines. Getting field widths and encodings right is exactly the work a compiler would otherwise do.</p></details>
<details class="check"><summary>What is the difference between “compiler mode” and “the RTL is compiler-generated”?</summary><p>Compiler mode: software turns networks into commands for fixed hardware. Compiler-generated RTL: a tool produced the hardware description itself from parameters or a network.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Vela compiler for Arm Ethos-U NPUs | Arm | [review.mlplatform.org/plugins/gitiles/ml/ethos-u/ethos-u-vela](https://review.mlplatform.org/plugins/gitiles/ml/ethos-u/ethos-u-vela) | An open NPU compiler: TFLite in, command stream out |
| TVM: An Automated End-to-End Optimizing Compiler for Deep Learning | Chen et al., OSDI 2018 | arXiv:1802.04799 | Graph passes, scheduling and code generation |
| MLIR: A Compiler Infrastructure for the End of Moore’s Law | Lattner et al., 2020 | arXiv:2002.11054 | The infrastructure most NPU compilers are built on |
| IREE | OpenXLA project | [iree.dev](https://iree.dev/) | An MLIR-based compiler and runtime |
| NVDLA software (compiler and runtime) | NVIDIA | [github.com/nvdla/sw](https://github.com/nvdla/sw) | An open NPU software stack with a compiler and a register-level runtime |
| NVIDIA TensorRT Developer Guide | NVIDIA | [docs.nvidia.com/deeplearning/tensorrt](https://docs.nvidia.com/deeplearning/tensorrt/) | Fusion, precision selection and engine building in a production compiler |
