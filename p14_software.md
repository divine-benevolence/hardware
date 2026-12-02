---
title: "Step 14 — Software Meets Silicon"
description: "Pathway step 14. How a trained model reaches the NPU: firmware on the chip's processors, control and status registers that software writes, a command stream the NPU executes, tiling layers to fit on-chip SRAM, and the two ways of producing all that — compiler mode and non-compiler mode."
---

[← Back to Contents](./README.md)

# Software Meets Silicon

> **The one-sentence version:** The NPU doesn't run Python. It runs a list of commands (load this tile, multiply, requantize, store) prepared ahead of time and handed over by firmware writing a few registers. In compiler mode, software produces that list automatically for any supported network; in non-compiler mode, engineers configure the hardware layer by layer, or the hardware runs one fixed network.

{% include stepkit.html %}

Step 13 put the <span class="term" data-t="npu">NPU</span> on a system-on-chip next to the <span class="term" data-t="ap">AP</span>. This step follows your trained model from a file on disk to MACs ticking in the array, and introduces the software vocabulary of a hardware meeting.

## Firmware and registers

The lowest layer of software on a chip is <dfn id="c-firmware">firmware</dfn>: code that runs on the chip's own processors (the AP, or a small microcontroller inside the NPU), close to the hardware. It boots the chip, sets up clocks and memory, loads programs for the NPU, starts it, and handles its "done" signals (interrupts). Firmware is written by a dedicated team and usually shipped with the chip.

How does software, running on a CPU, tell a block of hardware what to do? Through registers it can address. Each hardware block exposes a set of <span class="term" data-t="register">registers</span> that appear to software as memory addresses. Writing a value to one of those addresses sets the register; reading one returns the block's state. These are <dfn id="c-csr">control and status registers</dfn> (CSRs): "write 1 to `NPU_START` at address 0x4000_0010", "poll `NPU_STATUS` until bit 0 says done". This is the second meaning of "register" you'll hear in meetings. It's the same physical flip-flops, seen from the software side.

## The command stream

Configuring an NPU register by register for every layer would keep the AP busy and slow everything down. Instead, the work is written ahead of time into memory as a list of compact instructions: load this block of weights, multiply these tiles, requantize with these parameters, store the result here. The NPU's controller reads the list itself and executes it entry by entry. That list is the <dfn id="c-command-stream">command stream</dfn>. The firmware's job shrinks to writing the address of the list into a CSR and pressing start.

## Tiling: making layers fit

A layer's tensors rarely fit in the on-chip <span class="term" data-t="sram">SRAM</span> all at once. A 4,096 × 4,096 INT8 weight matrix alone is 16 MiB. So each layer is cut into blocks small enough to fit, processed block by block. Choosing those blocks is <dfn id="c-tiling">tiling</dfn>. Tile sizes matter enormously: bigger tiles mean each number fetched from DRAM is reused more times (Step 11), as long as they still fit; the wrong shape leaves the <span class="term" data-t="mac-array">MAC array</span> half idle.

Here is a toy compiler doing exactly that for one matrix multiply C = A · B: pick the largest square tile that fits a 256 KiB SRAM, then emit the command stream.

```python
# A toy compiler: tile C = A.B (INT8, M = K = N = 512) to fit a 256 KiB SRAM, and emit a command stream.
M = K = N = 512
SRAM = 256 * 1024                                   # bytes of on-chip buffer

def fits(T):                                        # A panel + B panel (INT8) + an INT32 output tile
    return T * K + K * T + 4 * T * T <= SRAM

T = max(t for t in (32, 64, 128, 256) if fits(t))
cmds, dram = [], 0
for i in range(0, M, T):
    cmds.append(f"DMA_LOAD   A[{i}:{i + T}, :]      -> SRAM"); dram += T * K
    for j in range(0, N, T):
        cmds.append(f"DMA_LOAD   B[:, {j}:{j + T}]      -> SRAM"); dram += K * T
        cmds.append(f"MATMUL     tile ({i},{j}): {T}x{K} . {K}x{T}")
        cmds.append(f"REQUANT    tile ({i},{j}) -> INT8")
        cmds.append(f"DMA_STORE  C[{i}:{i + T}, {j}:{j + T}]"); dram += T * T
print(f"tile T = {T}; {len(cmds)} commands; DRAM traffic {dram // 1024} KiB "
      f"(the three matrices themselves are {(M * K + K * N + M * N) // 1024} KiB)")
for c in cmds[:7]:
    print("  ", c)
```

```text
tile T = 128; 68 commands; DRAM traffic 1536 KiB (the three matrices themselves are 768 KiB)
   DMA_LOAD   A[0:128, :]      -> SRAM
   DMA_LOAD   B[:, 0:128]      -> SRAM
   MATMUL     tile (0,0): 128x512 . 512x128
   REQUANT    tile (0,0) -> INT8
   DMA_STORE  C[0:128, 0:128]
   DMA_LOAD   B[:, 128:256]      -> SRAM
   MATMUL     tile (0,128): 128x512 . 512x128
```

That's a real command stream, if a tiny one. `REQUANT` is the step that turns 32-bit sums back into 8-bit numbers; Step 15 explains it. Notice the DRAM traffic: twice the size of the data, because B is reloaded once for every row of tiles. A bigger SRAM, a different loop order or a different tile shape would cut it. Searching that space for every layer is what a real compiler spends its time on. Try it:

<div class="lab" data-lab="tiling" id="lab-tiling"><noscript>Interactive tiling: matrix sizes and SRAM size give the tile size, DRAM traffic and reuse.</noscript></div>

## Two ways to produce the commands

There are two broad ways to get from a trained network to the commands the NPU runs.

In <dfn id="c-compiler-mode">compiler mode</dfn>, a graph compiler takes any supported network, typically exported as ONNX or a framework graph, and does everything automatically. It *partitions* the graph (which operators run on the NPU, and which fall back to the AP or DSP), *tiles* each layer, *schedules* the tiles, *allocates* SRAM and DRAM, and emits the command stream plus a blob of packed weights. A runtime and driver on the AP load these and start the NPU. One toolchain serves every model, so new networks can be deployed without new hardware work.

In <dfn id="c-non-compiler-mode">non-compiler mode</dfn>, there's no general compiler in the loop. Either engineers configure the NPU layer by layer, writing register tables or hand-written firmware for one specific network, or the hardware itself is built to run one fixed network. It is used for first bring-up (before the compiler works), for tiny fixed-function devices, and where every instruction must be reviewed and certified, such as in safety-critical automotive systems. It trades generality for control and predictability.

<figure class="plate"><div class="fig" data-fig="modes"><noscript>Compiler mode: ONNX graph → graph compiler (partition, tile, schedule, allocate) → command stream → runtime and driver → NPU. Non-compiler mode: a fixed network → hand-written firmware or register tables → NPU.</noscript></div><figcaption><b>Two routes from a network to the NPU.</b> Above, a compiler does the work for any supported graph; below, engineers do it by hand for one network, or the hardware is built for one network.</figcaption></figure>

<div class="callout ml"><span class="ct">ML brain</span>Compiler mode is <code>torch.compile</code> or TensorRT for an NPU: graph in, optimized kernels out, with unsupported ops falling back to the CPU. That fallback is where latency usually hides. A command stream is like a recorded CUDA graph: the work is captured once and replayed with almost no host involvement. Your most useful question for the compiler team: "which of my operators fall back, and what does each fallback cost?"</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li><b>Firmware</b> runs on the chip's processors: boot, configure, start, handle interrupts.</li>
<li><b>CSRs</b> are registers software reaches through memory addresses.</li>
<li>The NPU executes a <b>command stream</b> prepared in memory.</li>
<li><b>Tiling</b> cuts layers into blocks that fit SRAM and maximise reuse.</li>
<li><b>Compiler mode</b> generates all of this automatically; <b>non-compiler mode</b> configures by hand or fixes one network in hardware.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“For bring-up we run in <b data-t="non-compiler-mode">non-compiler mode</b>: <b data-t="firmware">firmware</b> writes the <b data-t="csr">CSRs</b> for each layer by hand. Once the <b data-t="compiler-mode">compiler mode</b> toolchain is ready, it does the <b data-t="tiling">tiling</b> and emits the <b data-t="command-stream">command stream</b>, and the AP just points the NPU at it and waits for the interrupt.”</p><span class="oh-who">— a firmware lead, explaining the bring-up plan</span></div>

## Key Takeaways

- Firmware is the low-level software on the chip's own processors; it boots the chip and drives the NPU.
- CSRs are hardware registers that software reads and writes through memory addresses: the boundary between software and hardware.
- The NPU executes a command stream (DMA loads, compute, requantize, stores) prepared in memory, so the AP only has to start it.
- Tiling cuts each layer into blocks that fit on-chip SRAM; tile shape decides reuse, DRAM traffic and utilization.
- Compiler mode generates tiling, scheduling, memory allocation and commands automatically for any supported network; non-compiler mode configures one network by hand or builds it into hardware.
- Operators the NPU can't run fall back to the CPU or DSP, often the biggest latency cost.

## Check Yourself

<details class="check"><summary>What is the difference between a register in the MAC datapath and a CSR?</summary><p>Both are flip-flops. A datapath register holds intermediate values inside the computation; a CSR is mapped to an address so that software can read or write it to configure the hardware or read its status.</p></details>
<details class="check"><summary>Why does the NPU read a command stream instead of having the AP write registers for every operation?</summary><p>Writing registers for every tile would keep the AP busy and add latency between operations. A prepared list lets the NPU run a whole network with one start command.</p></details>
<details class="check"><summary>In the toy compiler, why was DRAM traffic twice the size of the three matrices?</summary><p>Each B panel was loaded once per row of A tiles (four times), because the SRAM couldn't hold all of B alongside an A panel. More SRAM or a different loop order would reduce the reloads.</p></details>
<details class="check"><summary>When would a team deliberately choose non-compiler mode?</summary><p>For first bring-up before the compiler is ready, for small fixed-function products that run one network, or when every configuration must be reviewed and certified, as in safety-critical systems.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>The whole machine is now in place, from transistor to command stream. One thing has been put off repeatedly: what exactly happens to the <i>numbers</i>, the "requantize" step, the 32-bit sums, the rounding. Step 15 begins the last leg, where the ML team's work matters most: arithmetic with integers only.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| TVM: An Automated End-to-End Optimizing Compiler for Deep Learning | Chen et al., OSDI 2018 | arXiv:1802.04799 | Graph partitioning, tiling and scheduling for accelerators |
| MLIR: A Compiler Infrastructure for the End of Moore's Law | Lattner et al., 2020 | arXiv:2002.11054 | Compiler infrastructure used by many NPU toolchains |
| NVIDIA TensorRT Developer Guide | NVIDIA | [docs.nvidia.com](https://docs.nvidia.com/deeplearning/tensorrt/) | Production compiler behaviour; fallbacks |
| Compiler mode vs non-compiler mode (this guide, Chapter 17) | divine-benevolence, 2026 | [17_compiler_modes](17_compiler_modes.md) | The reference treatment and the tiling lab's model |
| Python 3 | Python Software Foundation | [python.org](https://www.python.org/) | Runs the toy compiler printed above |
