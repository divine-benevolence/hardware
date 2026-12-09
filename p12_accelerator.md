---
title: "Step 12 — The Accelerator: MAC Arrays & Buffers"
description: "Pathway step 12. Why a CPU (a von Neumann machine) wastes energy on neural networks, and what an NPU does instead: a MAC array of processing elements, systolic data movement, which operand stays stationary, output feature maps, line buffers, double buffering, the valid/ready handshake that moves data between blocks (with backpressure, FIFOs and skid buffers), utilization and TOPS per watt."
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

## Handing numbers between blocks: valid and ready

Every arrow in the NPU diagram is a place where one block hands numbers to another: DMA to buffer, buffer to array, array to post-processing. The two sides don't move in lockstep. The DMA has nothing to send while it waits for DRAM, and the post-processing unit can't accept a result while the output buffer is full. So each arrow carries two control wires next to its data wires, and one rule for using them.

That rule is the <dfn id="c-valid-ready">valid/ready handshake</dfn>. The sender sets `valid` to 1 when its data wires hold a real item, and the receiver sets `ready` to 1 when it can take one. An item moves at a rising <span class="term" data-t="clock">clock</span> edge only if both were 1 during the <span class="term" data-t="cycle">cycle</span> before it. Otherwise nothing moves, so no item is ever lost or counted twice. Two promises make it safe. Once the sender raises `valid`, it keeps `valid` and the data unchanged until the item moves. And the sender never waits for `ready` before raising `valid`: if each side waited for the other, nothing would ever move.

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"clk","wave":"p........."},{"name":"valid","wave":"01...01..0"},{"name":"ready","wave":"1.0.1..01."},{"name":"data","wave":"x23..x23.x","data":["A","B","C","D"]}],"cw":52,"marks":[{"at":2,"t":"A"},{"at":5,"t":"B"},{"at":7,"t":"C"},{"at":9,"t":"D"}]}'></div><figcaption><b>Four items, four transfers.</b> An item moves at an edge only when valid and ready were both high in the cycle before it (marked A–D). When ready drops, the sender holds B, and later D, steady until it is taken. The sixth cycle is idle because the sender has nothing to offer.</figcaption></figure>

When a receiver keeps `ready` low, its sender has to stop. If that sender's own input keeps arriving, it soon drops *its* `ready`, and the stall spreads back up the chain one block at a time. This is <dfn id="c-backpressure">backpressure</dfn>, and it is how a full output buffer can pause a DMA engine three blocks upstream with no central controller involved.

A direct connection wastes cycles whenever one side is ready and the other isn't. The usual cure is a small queue between them. A <dfn id="c-fifo">FIFO</dfn> (first in, first out) is a few <span class="term" data-t="register">registers</span> or a small SRAM, written at one end and read at the other in arrival order. Its `ready` means "not full" and its `valid` means "not empty". A FIFO absorbs bursts: when the receiver pauses for a few cycles, the sender keeps going until the FIFO fills. Here is that effect, with a sender and a receiver that are each active at random half the time:

```python
# Valid/ready with random stalls on both sides: a direct connection versus a FIFO in between
import random

def items_per_cycle(p, q, depth, cycles=200_000, seed=12):
    rng = random.Random(seed)
    holding, count, moved = False, 0, 0         # holding: the sender has raised valid and is waiting
    for _ in range(cycles):
        if not holding:
            holding = rng.random() < p          # with probability p the sender has a new item to offer
        ready = rng.random() < q                # with probability q the receiver can take one
        if depth == 0:                          # direct: the item moves only when both are 1
            if holding and ready:
                holding, moved = False, moved + 1
        else:                                   # FIFO: its ready means "not full", its valid "not empty"
            pop = count > 0 and ready
            push = holding and count < depth
            count += push - pop
            moved += pop
            holding = holding and not push
    return moved / cycles

p = q = 0.5
print(f"sender has an item {p:.0%} of cycles, receiver ready {q:.0%} of cycles")
print(f"direct connection : {items_per_cycle(p, q, 0):.3f} items per cycle")
for depth in (2, 4, 8, 16):
    print(f"FIFO {depth:2d} deep      : {items_per_cycle(p, q, depth):.3f} items per cycle")
```

```text
sender has an item 50% of cycles, receiver ready 50% of cycles
direct connection : 0.333 items per cycle
FIFO  2 deep      : 0.400 items per cycle
FIFO  4 deep      : 0.443 items per cycle
FIFO  8 deep      : 0.470 items per cycle
FIFO 16 deep      : 0.484 items per cycle
```

The direct connection manages a third of an item per cycle. Every doubling of the FIFO gets closer to one half, which is the most the sender can offer and the receiver can take. The cost is flip-flops: Chapter 22 synthesizes these FIFOs and counts them.

One more problem appears when many blocks are chained. Each block's `ready` usually depends on the next block's `ready` in the same cycle, so a `ready` signal can ripple backwards through the whole chain before the next clock edge. That ripple can become the design's <span class="term" data-t="critical-path">critical path</span>. A <dfn id="c-skid-buffer">skid buffer</dfn> cuts it. It is a two-item buffer whose own `ready` comes straight from a register: the handshake version of a pipeline register. Because that `ready` is a cycle late, the sender may push one more item after the receiver has stopped. The second slot catches that item, so the data "skids" to a halt without being lost.

<div class="callout ml"><span class="ct">ML brain</span>You already run this protocol in software. A PyTorch <code>DataLoader</code> with <code>prefetch_factor</code> is a FIFO between the loader workers and the training step. When the GPU stalls, the queue fills and the workers block: backpressure. When the loader is slow, the GPU idles. Hardware engineers size FIFOs the way you size prefetch: just deep enough to cover the bursts.</div>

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
<li>Blocks pass data with a <b>valid/ready</b> handshake; a stalled receiver causes <b>backpressure</b>; a <b>FIFO</b> absorbs bursts; a <b>skid buffer</b> registers <code>ready</code> without losing data.</li>
<li><b>Utilization</b> is the real fraction of peak; <b>TOPS/W</b> measures efficiency.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“Unlike the <b data-t="von-neumann">von Neumann</b> core, the <b data-t="npu">NPU</b> is a 64×64 <b data-t="systolic">systolic</b> <b data-t="mac-array">MAC array</b> — each <b data-t="pe">PE</b> is <b data-t="stationary">weight-stationary</b>. The <b data-t="line-buffer">line buffer</b> feeds the first conv; the <b data-t="ofm">OFM</b> goes to a <b data-t="double-buffer">double-buffered</b> output SRAM. On your detector we measure 41 % <b data-t="utilization">utilization</b>, so the 12 <b data-t="tops-w">TOPS/W</b> on the slide is really about 5. Half the loss is <b data-t="backpressure">backpressure</b> from the output side: <b data-t="valid-ready">ready</b> drops whenever the writer stalls, so we’re deepening that <b data-t="fifo">FIFO</b> and putting a <b data-t="skid-buffer">skid buffer</b> on the long return path.”</p><span class="oh-who">— an NPU architect, presenting benchmark results</span></div>

## Key Takeaways

- A von Neumann CPU is general but spends most of its energy on instruction handling and data movement; NPUs specialise in the fixed, repetitive MAC pattern of neural networks.
- An NPU is a MAC array of processing elements fed by SRAM buffers, with wide accumulators, a post-processing unit and a controller.
- Systolic arrays pass operands between neighbours each cycle so a value read once is used many times; the stationary operand (weights, outputs or a mix) defines the dataflow.
- Line buffers keep the last K−1 image rows for streaming convolutions; double buffering overlaps DMA transfers with compute.
- Blocks hand data over with valid/ready: an item moves at an edge only when both are high, and the sender holds it steady until then. Backpressure spreads stalls upstream; FIFOs absorb bursts; skid buffers register ready to keep it off the critical path.
- Peak TOPS = MACs × 2 × clock; real throughput is peak × utilization, which shape mismatch and bandwidth starvation can cut sharply. TOPS/W measures efficiency.

## Check Yourself

<details class="check"><summary>Why does a systolic array need far less SRAM bandwidth than an array where every PE reads its own operands?</summary><p>Each value read from SRAM is passed from PE to PE along a row or column and used by every PE it passes, so one read serves many MACs.</p></details>
<details class="check"><summary>A 32×32 weight-stationary array runs a layer with 3 input channels mapped across its 32 rows. What is the best possible utilization?</summary><p>About 3/32 ≈ 9 %: only 3 of the 32 rows have work. Early layers often need a different mapping or run inefficiently.</p></details>
<details class="check"><summary>How big is a line buffer for a 5×5 convolution on a 3840-wide image with 32 INT8 channels?</summary><p>(K − 1) × width × channels × 1 byte = 4 × 3840 × 32 = 491,520 bytes, about 480 KiB.</p></details>
<details class="check"><summary>What does double buffering cost, and what does it buy?</summary><p>It costs a second copy of the buffer (more SRAM area). It buys overlap: the DMA fills one copy while the array computes from the other, hiding transfer time.</p></details>
<details class="check"><summary>A receiver holds ready low for three cycles while the sender has an item. What happens to the item?</summary><p>It waits: the sender keeps valid high and the data unchanged for those three cycles, and the item moves at the first edge after a cycle in which ready is high again. That stall is backpressure.</p></details>
<details class="check"><summary>Why must the sender not wait for ready before raising valid?</summary><p>Because the receiver is allowed to wait for valid before raising ready. If both waited for each other, neither signal would ever rise and the link would deadlock.</p></details>
<details class="check"><summary>What does a skid buffer buy that a plain register on the data wouldn't?</summary><p>It registers the ready signal as well as the data, so ready no longer ripples combinationally back through every stage. Its second slot catches the one item that arrives before the late ready takes effect, so nothing is dropped.</p></details>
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
| AMBA AXI-Stream Protocol Specification (IHI 0051B) | Arm, 2021 | [developer.arm.com/documentation/ihi0051/b](https://developer.arm.com/documentation/ihi0051/b/) | The handshake rules: hold until accepted; valid must not wait for ready |
| Streaming interfaces (this guide, Chapter 22) | divine-benevolence, 2026 | [22_streaming_interfaces](22_streaming_interfaces.md) | Handshake, FIFO and skid-buffer RTL with measured throughput and flip-flop counts |
| Anatomy of an ML accelerator (this guide, Chapter 9) | divine-benevolence, 2026 | [09_accelerator_anatomy](09_accelerator_anatomy.md) | Line-buffer sizes (computed in `hw-core.js`) and the reference treatment |
