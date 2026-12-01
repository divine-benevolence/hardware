---
title: "Gate Count & Area: Why the Multiplier Is the Expensive Part"
description: "What a gate equivalent is, how synthesis turns RTL into a gate count, why multipliers grow with bits² while adders and registers grow with bits — measured with Yosys on generic gates and on the open Nangate 45 nm library — how gate count becomes mm² at 45 nm to 3 nm, integer versus floating-point MAC area, and what gate count leaves out."
related:
  - { id: chips-quant, why: "Why low precision saves area, power and bandwidth, from the chip side." }
  - { id: mo-formats, why: "The number formats whose hardware cost this chapter measures." }
---

[← Back to Contents](./README.md)

# Gate Count & Area: Why the Multiplier Is the Expensive Part

> **The one-sentence version:** Chip size is counted in NAND2 gate equivalents; an n-bit multiplier needs on the order of n² gates while adders and registers need on the order of n — so halving the bit-width shrinks a multiplier about 4×, a MAC only 2.5–3×, and the whole chip much less, because memory is not counted in gates at all.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“An INT8 <b data-t="mac">MAC</b> is roughly 700 gates in our library, so 4K of them is under 3 <b data-t="gate-count">MGE</b> — about 0.16 mm² at 7 nm. Going to INT4 doesn’t halve the <b data-t="area">area</b>: the multiplier drops 4× but the accumulator <b data-t="register">registers</b> barely shrink. And none of that counts the <b data-t="sram">SRAM</b>.”</p><span class="oh-who">— an NPU architect sizing a MAC array</span></div>

## The unit: a gate equivalent

Area in square millimetres depends on the process node; designers want a number that does not. The convention is the **gate equivalent (GE)**: total cell area divided by the area of the smallest two-input NAND gate in the same library.

$$\text{GE} = \frac{\text{cell area}}{\text{area}(\text{NAND2\_X1})}$$

A NAND2 has four transistors, so 1 GE ≈ 4 transistors of logic. Sizes are quoted as **kGE** (thousands) and **MGE** (millions). A small microcontroller is tens of kGE; an NPU’s MAC array is a few MGE; a large GPU is billions.

In the open Nangate 45 nm library, NAND2_X1 is 0.798 µm², so a full-adder cell (4.256 µm²) is 5.33 GE and a D flip-flop (4.522 µm²) is 5.67 GE. Those two numbers — about five gates for one bit of addition, about six for one bit of storage — explain most of this chapter.

<div class="callout ml"><span class="ct">ML brain</span>Gate count is to a chip what parameter count is to a model: a size that ignores the hardware it will run on. And just as 7B parameters in FP16 or INT4 occupy very different memory, 3 MGE at 16 nm or 3 nm occupy very different mm².</div>

## Measuring it: synthesis

Gate count is not estimated by eye; it is **measured** by synthesizing RTL and adding up the cells. Here are multipliers and adders of growing width, synthesized with Yosys to plain two-input NAND/NOR/NOT gates and counted in transistors (÷ 4 = GE):

```python
import subprocess, tempfile, os, re

RTL = """module mul #(parameter N=8) (input signed [N-1:0] a, b, output signed [2*N-1:0] p); assign p = a * b; endmodule
module add #(parameter N=8) (input signed [N-1:0] a, b, output signed [N:0] s);     assign s = a + b; endmodule"""

def ge(top, n):
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "x.v"), "w").write(RTL)
        subprocess.run(["yosys", "-q", "-p", f"read_verilog x.v; chparam -set N {n} {top}; synth -flatten -top {top}; "
                        "abc -g cmos2; opt_clean; tee -o st.txt stat -tech cmos"], cwd=d, check=True)
        t = int(re.search(r"transistors:\s+(\d+)", open(os.path.join(d, "st.txt")).read()).group(1))
    return t / 4

print(" bits | multiplier GE  GE/n^2 | adder GE  GE/n")
prev = None
for n in (4, 8, 16, 32):
    m, a = ge("mul", n), ge("add", n)
    grow = f"  (x{m/prev:.2f} vs half the bits)" if prev else ""
    print(f"{n:5d} | {m:13.0f} {m/n**2:7.1f} | {a:8.0f} {a/n:5.1f}{grow}")
    prev = m
```

```text
 bits | multiplier GE  GE/n^2 | adder GE  GE/n
    4 |           163    10.2 |       38   9.5
    8 |           898    14.0 |       89  11.1  (x5.51 vs half the bits)
   16 |          3636    14.2 |      182  11.4  (x4.05 vs half the bits)
   32 |         14393    14.1 |      386  12.1  (x3.96 vs half the bits)
```

Doubling the bit-width multiplies the multiplier’s gate count by about four once n ≥ 8 (more at tiny widths, where fixed overheads matter), and the adder’s by about two. The constants depend on the gates you allow, so we repeated the sweep mapping to a real standard-cell library — the open Nangate 45 nm library used by the OpenROAD project:

```bash
# no-run — needs NangateOpenCellLibrary_typical.lib from OpenROAD-flow-scripts (flow/platforms/nangate45/lib)
yosys -p "read_verilog x.v; chparam -set N 8 mul; synth -flatten -top mul; \
          abc -liberty nangate45.lib; opt_clean; stat -liberty nangate45.lib"
```

| bits n | multiplier µm² | multiplier GE | GE / n² | adder µm² | adder GE | GE / n |
|---:|---:|---:|---:|---:|---:|---:|
| 4 | 76.3 | 96 | 6.0 | 21.8 | 27 | 6.8 |
| 8 | 443.7 | 556 | 8.7 | 41.0 | 51 | 6.4 |
| 16 | 1,847.4 | 2,315 | 9.0 | 85.1 | 107 | 6.7 |
| 32 | 7,419.8 | 9,298 | 9.1 | 175.6 | 220 | 6.9 |

*Measured December 2026 with Yosys 0.33 and ABC against NangateOpenCellLibrary_typical; GE = µm² ÷ 0.798.*

Three different gate models — two-input gates (~14 n²), a real library through an open-source mapper (~9 n²), and a hand-built array of library cells (~6.7 n², below) — give constants that differ by 2×. Commercial synthesis with Booth encoding and compressor trees does better still. **The constant is a property of your tools; the n² is a property of multiplication.** When someone quotes a MAC’s gate count, ask which library and which tool — and trust ratios more than absolutes.

## Why multiplication is quadratic

Multiplying two n-bit numbers on paper produces n rows of n partial-product bits, which must all be added up. Hardware does the same thing:

<figure class="plate"><div class="fig" data-fig="pparray"><noscript>Partial-product array: an n-bit multiplier needs n×n partial-product bits, an adder needs n.</noscript></div><figcaption><b>Partial products.</b> Each ochre square is one AND gate producing one partial-product bit, and almost every one of them needs a full adder to be summed. Slide n: the multiplier grows as n², the adder (teal) as n.</figcaption></figure>

An **array multiplier** uses n² AND gates for the partial products and about n(n−1) full adders to sum them. With Nangate cell areas:

$$\text{GE}_{mul}(n) \approx 1.33\,n^2 + 5.33\,n(n-1) \approx 6.7\,n^2 \qquad \text{GE}_{add}(n) \approx 5.33\,n$$

Faster designs rearrange the same work — **Booth encoding** roughly halves the number of partial-product rows; **Wallace and Dadda trees** add them in logarithmic depth instead of linear — but the total stays proportional to n². That is the single most important hardware fact behind quantization: **4-bit multipliers are about a quarter the size of 8-bit ones**, and 8-bit ones about a quarter of 16-bit ones.

## A MAC is more than a multiplier

A multiply-accumulate unit is a multiplier, an adder and an accumulator register. The accumulator must be wide enough not to overflow: an n×n product has 2n bits, and summing K of them adds ⌈log₂K⌉ bits (Chapter 11). Using the cell-array model above and 5.67 GE per flip-flop:

```python
from math import ceil, log2

def mac_ge(n, K):
    acc = 2 * n + ceil(log2(K))                       # accumulator width for K terms
    mul = 1.333 * n * n + 5.333 * n * (n - 1)         # n^2 AND2 + n(n-1) full adders
    add = 5.333 * acc                                 # ripple-carry adder, one FA per bit
    reg = 5.67 * acc                                  # accumulator flip-flops (DFF_X1)
    return acc, mul, add, reg

print("format  acc bits   mult    add    reg   total   mult share")
base = None
for n in (16, 8, 4, 2):
    acc, m, a, r = mac_ge(n, K=1024)
    t = m + a + r
    print(f" INT{n:<3d} {acc:7d} {m:7.0f} {a:6.0f} {r:6.0f} {t:7.0f}   {m/t:6.0%}" + (f"   x{base/t:.2f} smaller than INT16" if base else ""))
    base = base or t
```

```text
format  acc bits   mult    add    reg   total   mult share
 INT16       42    1621    224    238    2083      78%
 INT8        26     384    139    147     670      57%   x3.11 smaller than INT16
 INT4        18      85     96    102     283      30%   x7.35 smaller than INT16
 INT2        14      16     75     79     170       9%   x12.25 smaller than INT16
```

The multiplier dominates at 16 and 8 bits, but at 4 bits the accumulator’s adder and register are more than half the MAC. That is the overheard point: **INT8 → INT4 shrinks the multiplier about 4.5× but the whole MAC only about 2.4×**, because the accumulator still has to hold sums of thousands of products. Designs that push to very low bit-widths therefore also share accumulators, accumulate in narrower partial sums, or use bit-serial arithmetic.

<div class="lab" data-lab="macarea" id="lab-macarea"><noscript>Interactive MAC area calculator: bits, number of MACs, accumulation depth, gate model and process node give GE per MAC, array gate count and area.</noscript></div>

## From gates to square millimetres

To turn GE into area you need the NAND2 area of the target process and a **utilization** factor — placed cells typically cover 60–80 % of a block, the rest being routing space. A NAND2 cell is about three contacted-poly pitches wide and one cell height tall; for Nangate 45 that is exactly 3 × 0.19 µm × 1.4 µm = 0.798 µm². Using reported pitches and cell heights for newer nodes:

```python
nodes = {   # contacted poly pitch (nm), standard-cell height (nm): reported values, approximate
    "45 nm (Nangate)": (190, 1400), "28 nm": (117, 810), "16 nm": (90, 576),
    "7 nm": (57, 240), "5 nm": (51, 210), "3 nm": (48, 169),
}
mac_ge, macs, util = 670, 4096, 0.70        # INT8 MAC with a 26-bit accumulator (above); 4K MACs
print("node              NAND2 um^2   MGE/mm^2 (70% util)   4K INT8 MACs (mm^2)")
for name, (cpp, h) in nodes.items():
    nand2 = 3 * cpp * h / 1e6
    density = util / nand2                   # million GE per mm^2
    print(f"{name:17s} {nand2:10.3f} {density:17.1f} {macs*mac_ge/1e6/density:21.2f}")
```

```text
node              NAND2 um^2   MGE/mm^2 (70% util)   4K INT8 MACs (mm^2)
45 nm (Nangate)        0.798               0.9                  3.13
28 nm                  0.284               2.5                  1.11
16 nm                  0.156               4.5                  0.61
7 nm                   0.041              17.1                  0.16
5 nm                   0.032              21.8                  0.13
3 nm                   0.024              28.8                  0.10
```

Treat these as estimates: real libraries have several cell heights, foundries do not publish exact NAND2 areas, and wires — not transistors — limit density in the newest nodes. But they put the overheard claim in context: 4K INT8 MACs are a fraction of a square millimetre in a modern node. Chips are big for other reasons.

## Integer versus floating point

Floating-point arithmetic needs exponent comparison, alignment shifters, normalization and rounding around the core multiplier, so it costs much more than integer arithmetic of the same width. Horowitz’s widely used 45 nm figures:

| Operation (45 nm) | Area (µm²) | Energy (pJ) | vs INT8 add |
|---|---:|---:|---:|
| INT8 add | 36 | 0.03 | 1× area |
| INT32 add | 137 | 0.1 | 3.8× |
| INT8 multiply | 282 | 0.2 | 7.8× |
| FP16 add | 1,360 | 0.4 | 38× |
| FP16 multiply | 1,640 | 1.1 | 46× |
| INT32 multiply | 3,495 | 3.1 | 97× |
| FP32 add | 4,184 | 0.9 | 116× |
| FP32 multiply | 7,700 | 3.7 | 214× |

An FP16 multiplier is almost 6× the area of an INT8 one, and an FP32 multiplier about 27×. That ratio, more than anything else, is why inference accelerators use integers or narrow floats (FP8, FP4) and keep FP32 for accumulation only where needed.

## What gate count leaves out

<div class="cards">
<div class="card c2"><span class="k">memory</span><h4>SRAM macros</h4><p>Memories are generated as macros and reported in mm² or bits, not GE. On ML chips they are often the largest block (Ch 8).</p></div>
<div class="card c4"><span class="k">wires</span><h4>Routing</h4><p>Wires cost area (utilization below 100 %), power and delay. A huge MAC array can be routing-limited.</p></div>
<div class="card c5"><span class="k">analog</span><h4>PHYs, PLLs, IO</h4><p>DDR/HBM/PCIe PHYs and the pad ring are mixed-signal blocks sized in mm² and fixed by the interface, not by logic.</p></div>
<div class="card c1"><span class="k">overheads</span><h4>DFT, clock tree, power grid</h4><p>Scan flip-flops, clock buffers and power straps add several percent of area each.</p></div>
</div>

So a review that says “the NPU is 3 MGE” has described only its logic. Ask for the SRAM in MB and mm², and for the total block area after place-and-route.

## Key Takeaways

- A gate equivalent (GE) is cell area ÷ NAND2 area — a process-independent size; 1 GE ≈ 4 transistors.
- Gate count is measured by synthesis; the constant depends on library and tool (2× spread), the scaling does not.
- Multipliers grow as n², adders and registers as n: INT8 → INT4 shrinks a multiplier ~4.5×, a MAC with a wide accumulator only ~2.4×.
- GE becomes mm² through NAND2 area and utilization; 4K INT8 MACs are a fraction of a mm² in a modern node.
- Floating-point units cost several times integer units of the same width; FP32 multiply ≈ 27× INT8 multiply in area at 45 nm.
- Gate count excludes SRAM, wires, analog IP and many overheads — the parts that usually make chips big.

## Check Yourself

<details class="check"><summary>A block is 2.4 mm² of standard cells in a library whose NAND2 is 0.04 µm², at 70 % utilization. About how many GE is it?</summary><p>Cell area ≈ 2.4 mm² × 0.7 = 1.68 mm² = 1.68 × 10⁶ µm²; ÷ 0.04 µm² ≈ 42 million GE (42 MGE).</p></details>
<details class="check"><summary>Why does going from INT8 to INT4 shrink the multiplier about 4× but the MAC much less?</summary><p>The multiplier scales with n², but the accumulator width is set by the product width plus log₂K growth bits; its adder and flip-flops scale only with that width, and for INT4 with K = 1024 they are more than half of the MAC.</p></details>
<details class="check"><summary>Two vendors quote 450 GE and 900 GE for the same 8×8 multiplier. Is one of them wrong?</summary><p>Not necessarily. Library cells (full adders, compound gates), synthesis algorithms (Booth, Wallace trees) and timing targets all change the constant. Compare like with like: same library, same tool, same clock.</p></details>
<details class="check"><summary>Why is SRAM not included in a gate count?</summary><p>SRAM is built as dense custom macros from a memory compiler, not from standard logic cells, so it is reported separately in bits and mm².</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Computing’s Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | doi:10.1109/ISSCC.2014.6757323 | 45 nm area and energy per arithmetic operation |
| Nangate Open Cell Library (FreePDK45), via OpenROAD-flow-scripts | Nangate / OpenROAD project | [github.com/The-OpenROAD-Project/OpenROAD-flow-scripts](https://github.com/The-OpenROAD-Project/OpenROAD-flow-scripts) | Cell areas (NAND2 0.798, FA 4.256, DFF 4.522 µm²) and the library-mapped sweep |
| Yosys Open SYnthesis Suite | YosysHQ | [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) | The synthesis runs and transistor counts |
| A Signed Binary Multiplication Technique | Booth, 1951 | doi:10.1093/qjmam/4.2.236 | Booth encoding |
| A Suggestion for a Fast Multiplier | Wallace, IEEE Trans. Electronic Computers 1964 | doi:10.1109/PGEC.1964.263830 | Tree multipliers |
| WikiChip: 7 nm, 5 nm and 3 nm lithography process pages | WikiChip | [en.wikichip.org/wiki/7_nm_lithography_process](https://en.wikichip.org/wiki/7_nm_lithography_process) | Reported contacted poly pitch and cell heights (estimates) |
| Gate equivalent | Wikipedia | [en.wikipedia.org/wiki/Gate_equivalent](https://en.wikipedia.org/wiki/Gate_equivalent) | GE convention |
