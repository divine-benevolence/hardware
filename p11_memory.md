---
title: "Step 11 — Memory: SRAM, DRAM & Moving Data"
description: "Pathway step 11. Where the numbers live: SRAM (six transistors per bit, generated as macros), register files, ROM, OTP and eFuse on the die; DRAM and HBM off it; memory bandwidth; the memory hierarchy and the energy of each access; and the DMA engines that move blocks between levels."
---

[← Back to Contents](./README.md)

# Memory: SRAM, DRAM & Moving Data

> **The one-sentence version:** Numbers live in a hierarchy of memories. A few in flip-flops beside the arithmetic; megabytes in SRAM on the same die; gigabytes in DRAM off the die. Each level down is bigger, slower and far more expensive in energy per access, so an ML chip is mostly an arrangement of memories built to keep its MACs fed without going to DRAM.

{% include stepkit.html %}

Step 7 found that 4,096 MACs take about 0.16 mm² at 7 nm, a tiny corner of a die. A model, though, has millions to billions of weights, and every layer produces activations. Those numbers have to live somewhere, and the obvious place, <span class="term" data-t="register">registers</span> made of <span class="term" data-t="flop">flip-flops</span>, is far too expensive in <span class="term" data-t="area">area</span> for megabytes. This step is about the memories that hold everything else.

## SRAM: six transistors per bit

Recall the <span class="term" data-t="latch">latch</span> from Step 4: two gates feeding each other hold one bit. Strip that idea to the minimum (two inverters in a loop, 4 transistors) and add two access switches that connect the loop to a pair of shared wires when a row is selected. You get the **6-transistor SRAM cell**.

<figure class="plate"><div class="fig" data-fig="sram6t"><noscript>A 6-transistor SRAM cell: two cross-coupled inverters hold one bit; two access transistors connect it to the bit lines when the word line is selected.</noscript></div><figcaption><b>One bit of SRAM.</b> Two inverters in a loop hold the bit, like Step 4's latch; two access transistors connect it to the bit lines when its row's word line is turned on.</figcaption></figure>

Millions of these cells sit in a grid. Selecting one row (a *word line*) connects every cell in that row to its column's *bit lines*, so a whole word is read or written at once, about one access per clock cycle. That memory is <dfn id="c-sram">SRAM</dfn>, static random-access memory. "Static" because the loop holds its value for as long as power is on; "random access" because any row can be read in the same time. It is fast and lives on the same die as the logic, but each bit still costs six transistors.

Nobody draws SRAM arrays by hand. A *memory compiler* from the foundry or an IP vendor generates each one to order: so many words of so many bits, with its own decoders and sense amplifiers around the cell grid. Each generated block is an <dfn id="c-sram-macro">SRAM macro</dfn>, a fixed rectangle that the <span class="term" data-t="floorplan">floorplan</span> places like a big tile. A chip's "8 MB of SRAM" is really dozens or hundreds of macros.

How big? At 5 nm a high-density SRAM bit cell is reported at about 0.021 µm². After the decoders and sense amplifiers around it (array efficiency around 60 %), **1 MiB of SRAM takes about 0.29 mm²**, nearly twice the area of those 4,096 INT8 MACs. On ML chips, memory and not arithmetic usually fills the die.

<div class="lab" data-lab="sramarea" id="lab-sramarea"><noscript>Interactive SRAM area: capacity, node and array efficiency give macro area, compared with a MAC array.</noscript></div>

## Smaller and stranger memories on the die

Three more kinds of on-die memory come up in reviews:

- A <dfn id="c-register-file">register file</dfn> is a small, fast memory with several read and write ports, so several values can be read and written in the same cycle. It sits between flip-flops and SRAM in size and cost, and holds operands right next to the arithmetic.
- <dfn id="c-rom">ROM</dfn> (read-only memory) has its contents fixed by the masks at manufacture. A typical use is the boot code that runs first when the chip powers up.
- <dfn id="c-otp">OTP</dfn> (one-time programmable) memory is blank when manufactured and written exactly once afterwards, usually on the tester during production or after <span class="term" data-t="bring-up">bring-up</span>. It stores calibration values, chip IDs and security keys. One common form is the <dfn id="c-efuse">eFuse</dfn>, which "blows" tiny fuses with a pulse of current to record bits permanently. It is also used to switch off a faulty core so that a partly defective die can still be sold, which rescues <span class="term" data-t="yield">yield</span>.

None of these hold model weights; they're too small, or can't be rewritten.

## Off the die: DRAM and HBM

For gigabytes you need a denser cell. <dfn id="c-dram">DRAM</dfn> (dynamic RAM) stores each bit as charge on a tiny capacitor behind a single transistor: one transistor and one capacitor per bit instead of six transistors. The charge leaks away, so every row must be read and rewritten (*refreshed*) every few tens of milliseconds, which is the "dynamic". DRAM is made in a different manufacturing process from logic, so it lives on **separate chips**: the LPDDR next to a phone processor, the DDR modules in a server, the GDDR on a graphics card.

The fastest form stacks several DRAM dies on top of each other and places the stack right next to the processor, inside the same package, with a very wide connection between them. That is <dfn id="c-hbm">HBM</dfn> (high-bandwidth memory), the memory of datacenter GPUs and accelerators. Step 13 shows how it's assembled.

## Bandwidth: how fast numbers arrive

The rate at which a memory can deliver data is its <dfn id="c-bandwidth">memory bandwidth</dfn>: bytes per second = the interface's <span class="term" data-t="bit-width">bit-width</span> ÷ 8 × the number of transfers per second. Wide and fast both help, and HBM is very wide.

For LLM inference this one number often sets the speed limit. Generating one token at batch size 1 reads every weight once, so tokens per second can't exceed bandwidth ÷ model size:

```python
# Memory bandwidth = interface width (bytes) x transfers per second
def gb_per_s(bits, mega_transfers):
    return bits / 8 * mega_transfers * 1e6 / 1e9

lp = gb_per_s(64, 8533)      # an LPDDR5X interface: 64 bits at 8,533 MT/s
hbm = gb_per_s(2048, 8000)   # one HBM4 stack: 2,048 bits at 8 GT/s
print(f"LPDDR5X, 64 bits @ 8,533 MT/s : {lp:8.1f} GB/s")
print(f"HBM4,  2,048 bits @ 8,000 MT/s: {hbm:8.1f} GB/s")

weights_gb = 7.0             # a 7-billion-parameter model in INT8
for name, bw in (("LPDDR5X x64", lp), ("1 HBM4 stack", hbm), ("8 HBM4 stacks", 8 * hbm)):
    print(f"{name:13s}: all weights once = {weights_gb / bw * 1e3:6.1f} ms  ->  at most {bw / weights_gb:5.0f} tokens/s at batch 1")
```

```text
LPDDR5X, 64 bits @ 8,533 MT/s :     68.3 GB/s
HBM4,  2,048 bits @ 8,000 MT/s:   2048.0 GB/s
LPDDR5X x64  : all weights once =  102.5 ms  ->  at most    10 tokens/s at batch 1
1 HBM4 stack : all weights once =    3.4 ms  ->  at most   293 tokens/s at batch 1
8 HBM4 stacks: all weights once =    0.4 ms  ->  at most  2341 tokens/s at batch 1
```

No number of MACs changes those limits. Only more bandwidth, smaller weights, or reusing each weight for many tokens at once (batching) does.

## The memory hierarchy, and what each access costs

Put it all together and you get the <dfn id="c-memory-hierarchy">memory hierarchy</dfn>: registers, then register files, then on-die SRAM, then off-die DRAM or HBM. Each level is bigger, slower, and **much more expensive in energy per access** than the one above it. The Eyeriss accelerator study normalised the energy of moving one value to the energy of one MAC:

| Where the value comes from | Energy, relative to one MAC |
|---|---|
| a register next to the MAC | ≈ 1× |
| a neighbouring compute unit | ≈ 2× |
| the on-chip SRAM buffer | ≈ 6× |
| off-chip DRAM | **≈ 200×** |

Horowitz's 45 nm measurements tell the same story in picojoules: about 0.2 pJ for an 8-bit multiply, 10 pJ for a 64-bit read from a small SRAM, and 1,300 pJ or more for a 64-bit DRAM access. So **moving data costs far more energy than computing with it**, and the art of accelerator design is arranging for each number fetched from DRAM to be used as many times as possible before it is thrown away.

The data moving between levels is copied in blocks by a <dfn id="c-dma">DMA</dfn> (direct memory access) engine: a small dedicated controller that is told "copy this many bytes from this DRAM address to that SRAM address" and then does it by itself, while the processor and the MACs get on with other work.

<div class="callout ml"><span class="ct">ML brain</span>A GPU has the same hierarchy under different names: registers, shared memory/L1, L2, HBM. "Memory-bound" means the HBM level is the bottleneck. FlashAttention, fused kernels and KV-cache quantization are all ways of moving fewer bytes through the slow, expensive levels. Every one of those tricks has a hardware twin in the next step.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li><b>SRAM</b>: six transistors per bit, on the die, fast; generated as <b>SRAM macros</b>. ~0.29 mm² per MiB at 5 nm.</li>
<li><b>Register files</b> are small multi-ported memories; <b>ROM</b> is fixed at manufacture; <b>OTP</b> and <b>eFuse</b> are written once.</li>
<li><b>DRAM</b>: one transistor + one capacitor per bit, separate chips, gigabytes; <b>HBM</b> stacks DRAM beside the processor.</li>
<li><b>Bandwidth</b> = width × rate, and often limits ML speed.</li>
<li>The <b>memory hierarchy</b>: each level down costs far more energy per access (DRAM ≈ 200× a MAC).</li>
<li><b>DMA</b> engines copy blocks between levels on their own.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“We have 8 MB of <b data-t="sram">SRAM</b> in 64 <b data-t="sram-macro">macros</b>, plus <b data-t="register-file">register files</b> by the MACs. Boot is in <b data-t="rom">ROM</b>, trims are in <b data-t="otp">OTP</b>, and the core-disable bits are <b data-t="efuse">eFuses</b>. Weights stream from <b data-t="dram">LPDDR</b> through the <b data-t="dma">DMA</b> — on this <b data-t="memory-hierarchy">hierarchy</b> we’re <b data-t="bandwidth">bandwidth</b>-bound on every layer that doesn’t fit on chip, so the datacenter part gets <b data-t="hbm">HBM</b>.”</p><span class="oh-who">— an SoC architect, presenting the memory plan</span></div>

## Key Takeaways

- Flip-flops are too costly for bulk storage. SRAM, six transistors per bit and built from the same feedback loop as a latch, holds megabytes on the die.
- SRAM comes as compiler-generated macros. At 5 nm, 1 MiB is about 0.29 mm², often more area than the MAC array.
- Register files are small multi-ported memories; ROM is fixed at manufacture; OTP and eFuse are written once (calibration, IDs, keys, disabled cores).
- DRAM (one transistor + one capacitor per bit) is dense but lives on separate chips; HBM stacks DRAM next to the processor for very high bandwidth.
- Bandwidth = width × transfer rate, and it bounds LLM decode speed at batch 1 (tokens/s ≤ bandwidth ÷ model bytes).
- Each level down the memory hierarchy costs far more energy per access; a DRAM access is ~200× a MAC. DMA engines move blocks between levels.

## Check Yourself

<details class="check"><summary>Why is SRAM called "static", and DRAM "dynamic"?</summary><p>SRAM's bit is held by a feedback loop that keeps its value as long as power is on. DRAM's bit is charge on a capacitor that leaks, so it must be refreshed periodically.</p></details>
<details class="check"><summary>Where would you keep a chip's unique ID and its trimmed oscillator setting?</summary><p>In OTP or eFuse memory, written once at production test, because it must survive power-off and differs from chip to chip, so it can't be in the masks (ROM).</p></details>
<details class="check"><summary>What limits a 7 GB INT8 model to about 10 tokens/s on one 64-bit LPDDR5X interface?</summary><p>Bandwidth: 68 GB/s ÷ 7 GB ≈ 10 full reads of the weights per second, and batch-1 decoding needs one full read per token.</p></details>
<details class="check"><summary>Why do accelerator designers care so much about reusing each value fetched from DRAM?</summary><p>A DRAM access costs about 200× the energy of the MAC it feeds. Using each fetched weight or activation many times spreads that cost over many MACs.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>You now have every ingredient of an ML accelerator: MACs, registers and a clock to run them; SRAM, DRAM and DMA to feed them; and the energy argument for reuse. Step 12 assembles them into the accelerator itself: a MAC array surrounded by memories, arranged so every number fetched gets used as often as possible.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Computing's Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | doi:10.1109/ISSCC.2014.6757323 | Energy of 8-bit multiply, SRAM and DRAM accesses at 45 nm |
| Eyeriss: A Spatial Architecture for Energy-Efficient Dataflow for CNNs | Chen, Emer & Sze, ISCA 2016 | doi:10.1109/ISCA.2016.40 | Normalized data-movement energy (register 1×, buffer 6×, DRAM 200×) |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | The 6T SRAM cell and array organisation |
| JEDEC JESD270-4 (HBM4) | JEDEC, April 2025 | [jedec.org](https://www.jedec.org/) | 2,048-bit interface per stack, ~2 TB/s |
| JEDEC JESD209-5 (LPDDR5/5X) | JEDEC | [jedec.org](https://www.jedec.org/) | LPDDR5X data rates up to 8,533 MT/s |
| Tom's Hardware, "SRAM scaling isn't dead after all" (2024) | Tom's Hardware, 2024 | [tomshardware.com](https://www.tomshardware.com/) | Reported 5 nm-class SRAM bitcell area (~0.021 µm²) |
| Memory on the die (this guide, Chapter 8) | divine-benevolence, 2026 | [08_memory_on_the_die](08_memory_on_the_die.md) | SRAM area model and on-die memory types at reference depth |
