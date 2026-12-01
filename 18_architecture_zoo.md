---
title: "Beyond von Neumann: The Architecture Zoo"
description: "The answer to ‘von Neumann and dataflow — what else is there?’: Harvard, SIMD/vector, VLIW, SIMT GPUs, systolic arrays, spatial dataflow, CGRAs, wafer-scale, processing-in-memory, analog compute-in-memory, neuromorphic, photonic and hardwired designs — organized by what moves, with a cycle-accurate systolic array checked against NumPy and an energy model of CPU versus NPU versus dataflow by batch size."
related:
  - { id: mo-dataflow, why: "How dataflow versus NPU designs change which model optimizations pay off." }
  - { id: chips-tpu, why: "Systolic arrays and the TPU lineage." }
  - { id: langmod-asic, why: "TPUs, Trainium, Groq, Cerebras and other accelerators from the LLM side." }
  - { id: vectorization, why: "SIMD and vector ISAs, and the architect’s view of vector hardware." }
---

[← Back to Contents](./README.md)

# Beyond von Neumann: The Architecture Zoo

> **The one-sentence version:** Every compute architecture is an answer to one question — what moves, instructions or data, and how far — and between the von Neumann machine (fetch everything from memory) and dataflow (lay the computation out in space and stream data through it) sit a dozen other answers, each trading flexibility for efficiency.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“We’re a <b data-t="dataflow">dataflow</b> machine — no instruction fetch per op, the graph is laid out spatially and weights stay in SRAM next to the MACs. The GPU is <b data-t="simd">SIMT</b>, the TPU is a <b data-t="systolic">systolic array</b>, the DSP is <b data-t="vliw">VLIW</b>, and the analog <b data-t="cim">CIM</b> startup claims 50 TOPS/W. Classic <b data-t="von-neumann">von Neumann</b> would just starve on this workload.”</p><span class="oh-who">— an architect positioning the company’s chip</span></div>

## The question behind every architecture

A computation needs three things to meet at an ALU: an **instruction** (what to do), **operands** (what to do it to) and a place to put the **result**. Chapter 8 showed that fetching an operand from DRAM costs thousands of times more energy than the arithmetic. Architectures differ in how they avoid that cost:

- **Amortize instructions** — one instruction drives many ALUs (SIMD, SIMT, VLIW).
- **Reuse operands** — fetch once, use many times inside the compute fabric (systolic arrays, dataflow).
- **Move compute to the data** — compute inside or beside memory (PIM, compute-in-memory).
- **Compute only on events** — do nothing until something changes (neuromorphic).
- **Fix the computation** — hardwire one algorithm (fixed-function ASICs).

<figure class="plate"><div class="fig" data-fig="zoo"><noscript>A map with flexibility on the vertical axis and efficiency for ML on the horizontal axis: von Neumann CPU, Harvard/DSP, SIMD/vector, VLIW and GPU (SIMT) are flexible; CGRA, systolic arrays, spatial dataflow and wafer-scale are in the middle; near/in-memory, analog compute-in-memory, neuromorphic, photonic and hardwired ASICs are the most efficient and least flexible.</noscript></div><figcaption><b>The zoo, mapped.</b> Up is more flexible, right is more efficient on ML workloads (qualitative placement). Click any bubble for a one-paragraph description.</figcaption></figure>

## The von Neumann family

**von Neumann** (1945): one memory holds instructions and data; a processor repeatedly fetches an instruction, fetches its operands, computes, and writes back. It is universal and simple to program, and every operand crosses the processor–memory path — the **von Neumann bottleneck** that Backus named in 1978. Caches, prefetchers and out-of-order execution exist to hide it.

Variants that keep the model but attack its costs:

| Idea | What changes | Where you meet it |
|---|---|---|
| **Harvard** | separate instruction and data memories, fetched in parallel | DSPs, microcontrollers, every modern CPU’s split L1 caches |
| **SIMD / vector** | one instruction operates on 4–64 lanes | NEON, AVX-512, SVE, RISC-V V; NPU vector units |
| **VLIW** | the compiler packs several independent operations per instruction; no dynamic scheduling | Hexagon-style DSPs, many NPU control processors |
| **Multicore** | many von Neumann cores share memory | every CPU and SoC |
| **SIMT (GPU)** | thousands of threads in warps of 32 run one instruction stream; huge register files hide latency | NVIDIA, AMD, Intel GPUs; tensor cores add matrix units inside each core |

All of these still *fetch instructions and operands from memory structures* for every operation — they just amortize the fetch over more work.

## Spatial architectures

Spatial designs stop treating the chip as one processor executing a sequence; instead they **lay the computation out in space** and let data flow between processing elements.

### Systolic arrays

A **systolic array** (Kung and Leiserson, 1978) is a grid of simple PEs connected only to neighbours. Data pulses through the grid one hop per cycle, like blood through the heart — hence the name — so every operand loaded from memory is reused by a whole row or column of PEs. Here is a weight-stationary 3×3 array stepping through a matrix multiply:

<figure class="plate"><div class="fig" data-fig="systolic"><noscript>A 3×3 weight-stationary systolic array animation: weights stay in the PEs, rows of X enter skewed from the left, partial sums flow down; the full product is ready after 3N−2 = 7 cycles.</noscript></div><figcaption><b>A systolic array, cycle by cycle.</b> Weights stay in place; input values enter skewed by one cycle per row and march right; partial sums march down. Step it.</figcaption></figure>

And a cycle-accurate model of the same idea at a larger size, checked against NumPy:

```python
import numpy as np

def systolic_ws(X, W):
    """Weight-stationary systolic array: PE(k, j) holds W[k, j]; x values move right, partial sums move down.
    Row r of X enters row k of the array at cycle r + k (skewed). Returns Y = X @ W and the cycle count."""
    R, K = X.shape; _, N = W.shape
    x_reg = np.zeros((K, N), dtype=np.int64)          # value held in each PE's x register
    p_reg = np.zeros((K, N), dtype=np.int64)          # partial sum leaving each PE downward
    Y = np.zeros((R, N), dtype=np.int64)
    cycle = 0
    while True:
        new_x = np.zeros_like(x_reg); new_p = np.zeros_like(p_reg)
        for k in range(K):
            for j in range(N):
                r = cycle - k - j                     # which input row is at PE(k, j) this cycle
                xin = (X[r, k] if 0 <= r < R else 0) if j == 0 else x_reg[k, j - 1]
                pin = 0 if k == 0 else p_reg[k - 1, j]
                new_x[k, j], new_p[k, j] = xin, pin + xin * W[k, j]
                if k == K - 1 and 0 <= r < R:
                    Y[r, j] = new_p[k, j]             # finished dot product leaves the bottom row
        x_reg, p_reg, cycle = new_x, new_p, cycle + 1
        if cycle >= R + K + N - 2:
            return Y, cycle

rng = np.random.default_rng(0)
for R, K, N in [(3, 3, 3), (16, 8, 8), (64, 16, 16)]:
    X, W = rng.integers(-128, 128, (R, K)), rng.integers(-128, 128, (K, N))
    Y, cycles = systolic_ws(X, W)
    print(f"X {R}x{K} @ W {K}x{N} on a {K}x{N} array: equals NumPy = {np.array_equal(Y, X @ W)}, "
          f"{cycles} cycles for {R*K*N:,} MACs ({R*K*N / (cycles * K * N):.0%} utilization)")
```

```text
X 3x3 @ W 3x3 on a 3x3 array: equals NumPy = True, 7 cycles for 27 MACs (43% utilization)
X 16x8 @ W 8x8 on a 8x8 array: equals NumPy = True, 30 cycles for 1,024 MACs (53% utilization)
X 64x16 @ W 16x16 on a 16x16 array: equals NumPy = True, 94 cycles for 16,384 MACs (68% utilization)
```

Each weight is loaded once and used R times; each input is fetched once and used N times. The cost is the pipeline fill and drain — R + K + N − 2 cycles — which is why systolic arrays shine on large matrices (big R) and waste cycles on small ones. Google’s TPU is the canonical example; the matrix units inside GPU tensor cores and most NPUs are systolic or close to it.

### Spatial dataflow

In a **dataflow** architecture, an operation fires when its inputs arrive, not when a program counter reaches it. Modern **spatial dataflow** ML chips take this to the network level: the compiler maps layers (or pieces of them) onto regions of a large fabric of PEs and SRAM, **weights stay resident next to the compute that uses them**, and activations stream from one layer’s region to the next without a round trip to DRAM. There is no per-operation instruction fetch, and no global memory in the inner loop.

Examples span a range of designs: wafer-scale engines (Cerebras) that hold a whole model’s weights in on-wafer SRAM; reconfigurable dataflow units (SambaNova); deterministic, compiler-scheduled streaming processors (Groq); grids of small cores with explicit on-chip networks (Tenstorrent); and per-network FPGA dataflow accelerators (FINN, hls4ml).

### CGRAs

A **coarse-grained reconfigurable array** is a grid of word-level ALUs and switches whose configuration changes per kernel — an FPGA whose primitives are adders and multipliers instead of LUTs. CGRAs sit between programmable processors and fixed datapaths and are a common substrate for dataflow designs.

<div class="callout ml"><span class="ct">ML brain</span>Von Neumann is eager mode: every op reads inputs from memory and writes outputs back. Spatial dataflow is a fully fused, pipeline-parallel graph pinned to devices, where activations pass point-to-point and never touch global memory — the end point of every fusion and pipelining trick you know from software.</div>

## Why dataflow wins — and when it doesn’t

Using Eyeriss’s normalized access costs (register file 1×, PE-to-PE 2×, global buffer 6×, DRAM 200× the energy of a MAC), here is the energy per MAC of an 8-layer, 1024-wide MLP on three machine styles as the batch grows:

```python
E = dict(mac=1, rf=1, noc=2, buf=6, dram=200)        # Chen et al., Eyeriss (ISCA 2016), normalized

def arch_energy(L, D, B, arch):
    macs, W, A = L * D * D * B, L * D * D, L * D * B
    if arch == "cpu":        # von Neumann: operands through the cache for every MAC; weights from DRAM once per batch
        on, dram = macs * (2 * E["buf"] + E["rf"]) + A * 2 * E["buf"], W * E["dram"]
    elif arch == "npu":      # layer-by-layer NPU: systolic core, global buffer, weights streamed from DRAM per batch
        on, dram = macs * (E["rf"] + E["noc"]) + W * E["buf"] + A * 2 * E["buf"], W * E["dram"]
    else:                    # spatial dataflow: weights pinned beside their MACs, activations flow layer to layer
        on, dram = macs * (E["rf"] + E["noc"] / 2) + A * E["noc"], 2 * D * B * E["dram"]
    return (macs * E["mac"] + on + dram) / macs

L, D = 8, 1024
print(f"{'batch':>6s} {'von Neumann CPU':>16s} {'layer-by-layer NPU':>19s} {'spatial dataflow':>17s}   (energy per MAC, MAC = 1)")
for B in (1, 4, 16, 64, 256):
    print(f"{B:6d} {arch_energy(L, D, B, 'cpu'):16.1f} {arch_energy(L, D, B, 'npu'):19.1f} {arch_energy(L, D, B, 'dataflow'):17.1f}")
print(f"\nweights that must stay on chip for the dataflow column: {L * D * D / 2**20:.0f} MiB at INT8")
```

```text
 batch  von Neumann CPU  layer-by-layer NPU  spatial dataflow   (energy per MAC, MAC = 1)
     1            214.0               210.0               3.1
     4             64.0                55.5               3.1
    16             26.5                16.9               3.1
    64             17.1                 7.2               3.1
   256             14.8                 4.8               3.1

weights that must stay on chip for the dataflow column: 8 MiB at INT8
```

At batch 1, every weight fetched from DRAM is used once, so both the CPU and the NPU spend ~200× a MAC per MAC on DRAM traffic; the dataflow machine, with weights resident, spends ~3×. As the batch grows, the NPU amortizes each weight fetch and closes most of the gap. That is the honest summary of the dataflow argument: **it wins big on small-batch, latency-bound inference — exactly LLM decode and real-time vision — provided the weights fit on chip**, which for large models means many chips’ worth of SRAM. (This is a model of data movement only; real designs differ in control overhead, utilization and SRAM cost.)

<div class="lab" data-lab="arch" id="lab-arch"><noscript>Architecture energy lab: layers, width and batch give the energy per MAC, split into compute, on-chip movement and DRAM, for a von Neumann CPU, a layer-by-layer NPU and a spatial dataflow machine.</noscript></div>

## Moving compute to the data

<div class="cards">
<div class="card c2"><span class="k">PIM</span><h4>Processing-in-memory</h4><p>Simple ALUs placed inside DRAM banks or HBM stacks (Samsung HBM-PIM, UPMEM). Bandwidth-bound operations — embedding lookups, elementwise ops, parts of attention decode — never leave the memory.</p></div>
<div class="card c2"><span class="k">digital CIM</span><h4>Compute in SRAM</h4><p>Bit-serial or adder-tree logic woven into SRAM arrays so a dot product happens where the weights are stored, digitally and exactly.</p></div>
<div class="card c2"><span class="k">analog CIM</span><h4>Physics does the dot product</h4><p>Weights stored as conductances (in flash, RRAM, PCM or SRAM cells); inputs applied as voltages; Ohm’s law multiplies, Kirchhoff’s law sums the currents on a bit line. Very efficient, but noisy, and every column needs an ADC — so models must be trained to tolerate the noise.</p></div>
</div>

## Other paradigms

<div class="cards">
<div class="card c5"><span class="k">events</span><h4>Neuromorphic</h4><p>Spiking neurons and synapses that compute only when spikes arrive (Intel Loihi 2, IBM TrueNorth, SpiNNaker). Excellent for sparse, event-driven sensors; needs spiking models.</p></div>
<div class="card c5"><span class="k">light</span><h4>Photonic</h4><p>Matrix multiplies by interfering light in waveguides and modulators. Compute remains research-stage; optical <i>interconnect</i> between chips is the nearer-term impact.</p></div>
<div class="card c6"><span class="k">scale</span><h4>Wafer-scale</h4><p>One processor per 300 mm wafer, routing around defects: hundreds of thousands of cores and tens of GB of SRAM with on-wafer bandwidth no package can match.</p></div>
<div class="card c3"><span class="k">fixed</span><h4>Hardwired ASICs</h4><p>One model family in silicon — a transformer-only chip, a keyword-spotting engine. The most efficient and least future-proof point on the map.</p></div>
<div class="card c4"><span class="k">bits</span><h4>Bit-serial and approximate</h4><p>Process one bit of an operand per cycle so precision is a runtime choice; or accept controlled arithmetic error (approximate multipliers, stochastic computing) for efficiency.</p></div>
<div class="card c1"><span class="k">sensors</span><h4>Near-sensor compute</h4><p>Processing stacked under the image sensor itself, so raw pixels never cross a bus.</p></div>
</div>

## The zoo in one table

| Architecture | What moves | Control | Strength | Weakness |
|---|---|---|---|---|
| von Neumann / Harvard | instructions and operands, every op | program counter | universal, easy to program | memory bottleneck |
| SIMD / vector / VLIW | fewer instructions, many operands | program counter + compiler | amortized instruction cost | lanes idle on irregular code |
| SIMT GPU | warps of threads | hardware schedulers | massive parallelism, great software | power, needs large batches/occupancy |
| Systolic array | operands, neighbour to neighbour | fixed schedule | huge reuse, dense | fill/drain, shape sensitivity |
| Spatial dataflow | activations between layer regions | data arrival / static compiler schedule | no DRAM in the loop, low latency | weights must fit on chip; compiler complexity |
| CGRA | words between ALUs | per-kernel configuration | flexible and efficient | reconfiguration cost, compiler maturity |
| PIM / CIM | compute goes to the data | memory-side control | minimal data movement | limited op types; analog noise and ADCs |
| Neuromorphic | spikes (events) | event-driven | very low power on sparse inputs | needs spiking models |
| Hardwired | data only | none | maximum efficiency | one algorithm forever |

<div class="callout ponder"><span class="ct">Open question</span>Model architectures change every year; silicon lasts five. Spatial dataflow and hardwired designs bet on the shape of the workload. How much flexibility should a chip keep — and can compilers make spatial machines as easy to target as GPUs?</div>

## Key Takeaways

- Architectures differ in what moves — instructions, operands, compute or events — and how far.
- The von Neumann family (Harvard, SIMD, VLIW, multicore, SIMT) keeps fetch-execute and amortizes it; all still pay for operands from memory structures.
- Systolic arrays reuse each fetched operand across a row or column; dataflow machines lay the network out spatially and keep weights next to compute.
- Dataflow’s energy advantage is largest at small batch and depends on weights fitting on chip; batching narrows the gap for NPUs.
- Beyond those: CGRAs, PIM, digital and analog compute-in-memory, neuromorphic, photonic, wafer-scale, hardwired, bit-serial and approximate designs — each a different flexibility/efficiency trade.

## Check Yourself

<details class="check"><summary>What is the von Neumann bottleneck, in one sentence?</summary><p>Every instruction and operand must travel over the path between memory and processor, so that path, not the arithmetic, limits speed and energy.</p></details>
<details class="check"><summary>Why does a systolic array need R + K + N − 2 cycles, and when does that overhead matter?</summary><p>Inputs enter skewed by one cycle per row and results leave skewed by one cycle per column, so the wavefront takes K + N − 2 cycles to fill and drain on top of R rows of work. It matters when R is small, such as batch-1 inference on a large array.</p></details>
<details class="check"><summary>A dataflow chip vendor shows 60× better energy than a GPU on LLM decode at batch 1. What two questions do you ask?</summary><p>Do all the weights fit in on-chip SRAM (and across how many chips)? And how does the advantage hold up at the batch sizes and sequence lengths of the real deployment, where the GPU amortizes weight traffic?</p></details>
<details class="check"><summary>What makes analog compute-in-memory efficient, and what makes it hard?</summary><p>The multiply-accumulate happens physically where the weights are stored, with almost no data movement. But results are noisy and must be digitized by ADCs, and device variation requires noise-aware training and calibration.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| First Draft of a Report on the EDVAC | von Neumann, 1945 | [doi:10.1109/85.238389](https://doi.org/10.1109/85.238389) | The stored-program architecture |
| Can Programming Be Liberated from the von Neumann Style? | Backus, CACM 1978 | doi:10.1145/359576.359579 | The von Neumann bottleneck |
| Why Systolic Architectures? | Kung, IEEE Computer 1982 | doi:10.1109/MC.1982.1653825 | Systolic arrays and reuse |
| Data Flow Supercomputers | Dennis, IEEE Computer 1980 | doi:10.1109/MC.1980.1653418 | Dataflow execution |
| In-Datacenter Performance Analysis of a Tensor Processing Unit | Jouppi et al., ISCA 2017 | arXiv:1704.04760 | A production systolic ML accelerator |
| Eyeriss: A Spatial Architecture for Energy-Efficient Dataflow for CNNs | Chen, Emer & Sze, ISCA 2016 | doi:10.1109/ISCA.2016.40 | Normalized data-movement energy costs |
| Plasticine: A Reconfigurable Architecture for Parallel Patterns | Prabhakar et al., ISCA 2017 | doi:10.1145/3079856.3080256 | Reconfigurable dataflow (basis of SambaNova) |
| Think Fast: A Tensor Streaming Processor for Accelerating Deep Learning Workloads | Abts et al. (Groq), ISCA 2020 | doi:10.1109/ISCA45697.2020.00023 | Deterministic, compiler-scheduled streaming |
| Cerebras Architecture Deep Dive | Lie, Hot Chips 2022 / IEEE Micro 2023 | doi:10.1109/MM.2023.3256384 | Wafer-scale engine |
| Hardware Architecture and Software Stack for PIM Based on Commercial DRAM Technology | Lee et al. (Samsung), ISCA 2021 | doi:10.1109/ISCA52012.2021.00013 | HBM-PIM |
| Memory devices and applications for in-memory computing | Sebastian et al., Nature Nanotechnology 2020 | doi:10.1038/s41565-020-0655-z | Analog compute-in-memory |
| Loihi: A Neuromorphic Manycore Processor with On-Chip Learning | Davies et al., IEEE Micro 2018 | doi:10.1109/MM.2018.112130359 | Neuromorphic computing |
| Deep learning with coherent nanophotonic circuits | Shen et al., Nature Photonics 2017 | doi:10.1038/nphoton.2017.93 | Photonic matrix multiplication |
