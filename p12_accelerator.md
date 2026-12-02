---
title: "Step 12 — The Accelerator: MAC Arrays & Buffers"
description: "Pathway step 12. Why a CPU (a von Neumann machine) wastes energy on neural networks, and what an NPU does instead: a MAC array of processing elements, systolic data movement, which operand stays stationary, output feature maps, line buffers, double buffering, utilization and TOPS per watt."
---

[← Back to Contents](./README.md)

# The Accelerator: MAC Arrays & Buffers

> **The one-sentence version:** An ML accelerator is a large grid of MACs surrounded by memories that exist to feed it, arranged so that each number fetched is passed from MAC to MAC and reused many times. How fast and how efficiently it runs your model depends on how well each layer's shape matches that grid.

{% include stepkit.html %}

You now have every ingredient: <span class="term" data-t="mac">MACs</span> built from <span class="term" data-t="multiplier">multipliers</span>, <span class="term" data-t="adder">adders</span> and <span class="term" data-t="accumulator">accumulators</span>; <span class="term" data-t="sram">SRAM</span>, <span class="term" data-t="dram">DRAM</span> and <span class="term" data-t="dma">DMA</span> to hold and move numbers; and Step 11's lesson that moving a number costs far more than computing with it. This step assembles them into the chip your model actually runs on.

## Why not just use a CPU?

A conventional processor is a <dfn id="c-von-neumann">von Neumann machine</dfn>: instructions and data sit in the same memory, and the processor repeatedly fetches an instruction, decodes it, fetches its operands into registers, computes, and writes the result back, one instruction after another. That design runs *any* program, which is its great strength. But for a matrix multiply, each MAC costs an instruction fetch, a decode, and several register and memory accesses around a tiny bit of arithmetic. Most of the energy goes into the machinery of being general, not into multiplying (Horowitz, 2014). And the shared path between processor and memory becomes the bottleneck: the "von Neumann bottleneck".

Neural networks don't need that generality *within* a layer. The same operation (multiply, add) is applied to millions of numbers in a fixed, known pattern. A chip built for that pattern can throw out instruction handling and spend its area on MACs and memory.

## The NPU

A chip, or a block of a chip, built for this is a neural processing unit, or <dfn id="c-npu">NPU</dfn>. Other names for the same idea include TPU and AI accelerator. Its parts:

<figure class="plate"><div class="fig" data-fig="accel"><noscript>Block diagram: DRAM and a DMA engine feed weight and activation buffers (SRAM) and a line buffer; these feed the MAC array; accumulators and a post-processing unit produce the output buffer; a controller sequences everything.</noscript></div><figcaption><b>An NPU.</b> DMA copies blocks ("tiles") of data from DRAM into SRAM buffers; the buffers feed the MAC array; wide accumulators collect the sums; a post-processing unit turns them back into 8-bit numbers ("requant", Step 15); a controller runs the sequence. Click a block.</figcaption></figure>

At its centre is the <dfn id="c-mac-array">MAC array</dfn>: a grid of MACs, for example 32 × 32 = 1,024 or 64 × 64 = 4,096, that all perform one multiply-accumulate on every <span class="term" data-t="clock">clock</span> <span class="term" data-t="cycle">cycle</span>. Each cell of the grid is a <dfn id="c-pe">processing element</dfn> (PE): a MAC plus a few registers to hold and pass on its operands. Peak speed is simple arithmetic: 4,096 MACs × 2 operations (a multiply and an add) × 1 GHz ≈ **8 TOPS** (tera-operations per second).

## Systolic arrays: pass numbers to the neighbours

Feeding 4,096 MACs from SRAM every cycle would need an enormous number of memory reads. The classic answer is to let PEs **hand numbers to their neighbours**. In a <dfn id="c-systolic">systolic array</dfn>, each PE does its MAC and then, at the clock edge, passes its input to the PE on its right and its partial sum to the PE below. Data pulses through the grid in a steady rhythm, like blood pumped by a heart (hence the name, from H. T. Kung, 1982). A value read from SRAM once is used by every PE in its row or column. Google's first TPU was a 256 × 256 systolic array (Jouppi et al., 2017).

<figure class="plate"><div class="fig" data-fig="systolic"><noscript>A 3×3 weight-stationary systolic array multiplying two matrices: weights stay in the PEs, inputs enter skewed from the left, partial sums flow down, outputs appear at the bottom.</noscript></div><figcaption><b>A systolic array, cycle by cycle.</b> Weights stay inside the PEs; rows of the input enter from the left, staggered one cycle apart; partial sums flow down and finished outputs come out of the bottom. Each input is read once and used three times.</figcaption></figure>

## Who stays still: stationary dataflows

A matrix multiply has three kinds of numbers: weights, inputs and partial sums. In any array, one of them is kept fixed inside the PEs while the other two move. Which one stays put is the array's **dataflow**, and it's named after the operand that is <dfn id="c-stationary">stationary</dfn>:

- **weight-stationary**: load weights once and stream inputs past them (the TPU above). Good when weights are reused across many inputs.
- **output-stationary**: each PE owns one output and accumulates it in place; weights and inputs stream through. This avoids moving wide partial sums.
- **row-stationary** (Eyeriss) mixes the two to maximise reuse at every level of the memory hierarchy.

The choice is decided by Step 11's energy table: keep still whatever would cost the most to move.

<figure class="plate"><div class="fig" data-fig="stationary"><noscript>Three dataflows compared: weight-stationary, output-stationary and row-stationary, with what stays in each PE and what moves.</noscript></div><figcaption><b>Three answers to "what stays put?"</b> Each dataflow reuses a different operand inside the PEs, and so moves a different one through the memory hierarchy.</figcaption></figure>

## Around the array: accumulators, outputs and buffers

**Outputs.** In a convolutional network, a layer's input tensor is its *input feature map* (IFM), and the tensor it produces is its <dfn id="c-ofm">output feature map</dfn> (OFM). The array's 32-bit accumulators hold OFM values while they are being summed. A post-processing unit then adds the bias, scales the sums back to 8 bits (Step 15 shows exactly how), applies the activation function, and writes the OFM to an output buffer, ready to be the next layer's IFM.

**Line buffers.** Image models often process a camera stream pixel by pixel, row after row. A 3 × 3 convolution needs, for each output, pixels from three consecutive rows, so the rows already seen must be kept. A <dfn id="c-line-buffer">line buffer</dfn> is a small SRAM holding the last K − 1 image rows (for a K × K kernel), so each pixel is fetched from DRAM exactly once and reused for every window that needs it. For a 1920-pixel-wide image with 16 INT8 channels and a 3 × 3 kernel, that is 2 × 1920 × 16 = 61,440 bytes, instead of buffering the whole frame.

<div class="lab" data-lab="linebuf" id="lab-linebuf"><noscript>Interactive line buffer: a K×K window slides over a raster-order image; the buffer holds K−1 rows.</noscript></div>

**Double buffering.** While the array computes on one block of data, the DMA can't be loading the *next* block into the same buffer, or it would overwrite numbers still in use. The fix is to keep two copies of each buffer: compute from one while the DMA fills the other, then swap. This <dfn id="c-double-buffer">double buffering</dfn> hides memory transfers behind computation, at the cost of twice the SRAM for that buffer.

## Peak versus real: utilization and TOPS per watt

The 8 TOPS above is a **peak**, reached only if every PE does useful work every cycle. The fraction of peak a real workload achieves is its <dfn id="c-utilization">utilization</dfn>, and it is often far below 100 %:

- **shape mismatch**: a first convolution layer with 3 input channels uses 3 of a 32-wide array's columns; depthwise convolutions have too little reuse to fill the grid;
- **starvation**: if DRAM <span class="term" data-t="bandwidth">bandwidth</span> can't deliver weights as fast as the array consumes them, PEs sit idle (Step 11's tokens-per-second limit);
- **overheads**: loading weights, draining results, and switching between layers.

Efficiency is quoted as <dfn id="c-tops-w">TOPS per watt</dfn>: operations per second per watt of <span class="term" data-t="power">power</span>, or equivalently operations per joule. Like TOPS, it is usually quoted at peak. Ask for both numbers *on your network*.

<div class="callout ml"><span class="ct">ML brain</span>Utilization is MFU (model FLOPs utilization) by another name, and it fails for the same reasons on a GPU: odd layer shapes, memory-bound phases, launch overheads. Tensor cores are small MAC arrays; shared memory is the activation buffer; <code>cudaMemcpyAsync</code> with two streams is double buffering. When the hardware team asks for your model's layer shapes, they're estimating your utilization.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li>A <b>von Neumann</b> CPU spends most energy on instructions and data movement, not arithmetic.</li>
<li>An <b>NPU</b> is a <b>MAC array</b> of <b>PEs</b>, plus buffers, accumulators, post-processing and a controller.</li>
<li><b>Systolic</b> arrays pass data between neighbouring PEs so each value read is reused many times.</li>
<li>The <b>stationary</b> operand stays inside the PEs: weight-, output- or row-stationary.</li>
<li>Accumulators build the <b>OFM</b>; <b>line buffers</b> stream images; <b>double buffering</b> hides DMA time.</li>
<li><b>Utilization</b> is the real fraction of peak; <b>TOPS/W</b> measures efficiency.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“Unlike the <b data-t="von-neumann">von Neumann</b> core, the <b data-t="npu">NPU</b> is a 64×64 <b data-t="systolic">systolic</b> <b data-t="mac-array">MAC array</b> — each <b data-t="pe">PE</b> is <b data-t="stationary">weight-stationary</b>. The <b data-t="line-buffer">line buffer</b> feeds the first conv; the <b data-t="ofm">OFM</b> goes to a <b data-t="double-buffer">double-buffered</b> output SRAM. On your detector we measure 41 % <b data-t="utilization">utilization</b>, so the 12 <b data-t="tops-w">TOPS/W</b> on the slide is really about 5.”</p><span class="oh-who">— an NPU architect, presenting benchmark results</span></div>

## Key Takeaways

- A von Neumann CPU is general but spends most of its energy on instruction handling and data movement; NPUs specialise in the fixed, repetitive MAC pattern of neural networks.
- An NPU is a MAC array of processing elements fed by SRAM buffers, with wide accumulators, a post-processing unit and a controller.
- Systolic arrays pass operands between neighbours each cycle so a value read once is used many times; the stationary operand (weights, outputs or a mix) defines the dataflow.
- Line buffers keep the last K−1 image rows for streaming convolutions; double buffering overlaps DMA transfers with compute.
- Peak TOPS = MACs × 2 × clock; real throughput is peak × utilization, which shape mismatch and bandwidth starvation can cut sharply. TOPS/W measures efficiency.

## Check Yourself

<details class="check"><summary>Why does a systolic array need far less SRAM bandwidth than an array where every PE reads its own operands?</summary><p>Each value read from SRAM is passed from PE to PE along a row or column and used by every PE it passes, so one read serves many MACs.</p></details>
<details class="check"><summary>A 32×32 weight-stationary array runs a layer with 3 input channels mapped across its 32 rows. What is the best possible utilization?</summary><p>About 3/32 ≈ 9 %: only 3 of the 32 rows have work. Early layers often need a different mapping or run inefficiently.</p></details>
<details class="check"><summary>How big is a line buffer for a 5×5 convolution on a 3840-wide image with 32 INT8 channels?</summary><p>(K − 1) × width × channels × 1 byte = 4 × 3840 × 32 = 491,520 bytes, about 480 KiB.</p></details>
<details class="check"><summary>What does double buffering cost, and what does it buy?</summary><p>It costs a second copy of the buffer (more SRAM area). It buys overlap: the DMA fills one copy while the array computes from the other, hiding transfer time.</p></details>
<details class="check"><summary>An NPU has 8 TOPS peak and runs your model at 35 % utilization. What is its effective throughput?</summary><p>8 × 0.35 = 2.8 TOPS.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>The NPU doesn't live alone. It shares a die with a CPU, memory controllers and input/output, and that die sits in a package, sometimes next to stacks of HBM. Step 13 zooms out to the whole system-on-chip and the package around it.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Efficient Processing of Deep Neural Networks | Sze, Chen, Yang & Emer, 2020 | doi:10.2200/S01004ED1V01Y202004CAC050 | Accelerator anatomy, dataflows, reuse, utilization |
| Eyeriss: A Spatial Architecture for Energy-Efficient Dataflow for CNNs | Chen, Emer & Sze, ISCA 2016 | doi:10.1109/ISCA.2016.40 | Weight-, output- and row-stationary dataflows |
| Why Systolic Architectures? | Kung, IEEE Computer 1982 | doi:10.1109/MC.1982.1653825 | Systolic arrays |
| In-Datacenter Performance Analysis of a Tensor Processing Unit | Jouppi et al., ISCA 2017 | arXiv:1704.04760 | TPU v1: a 256×256 weight-stationary systolic array |
| First Draft of a Report on the EDVAC | von Neumann, 1945 | — | The stored-program architecture |
| Computing's Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | doi:10.1109/ISSCC.2014.6757323 | Instruction overhead versus arithmetic energy |
| Anatomy of an ML accelerator (this guide, Chapter 9) | divine-benevolence, 2026 | [09_accelerator_anatomy](09_accelerator_anatomy.md) | Line-buffer sizes (computed in `hw-core.js`) and the reference treatment |
