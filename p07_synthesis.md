---
title: "Step 7 — Synthesis: From Code to Gates"
description: "Pathway step 7. A synthesis tool turns RTL into a netlist of gates chosen from a standard-cell library; gate count in NAND2 gate-equivalents measures the result; area in square millimetres follows from the process node. The MAC from Step 6, synthesized with Yosys and counted."
---

[← Back to Contents](./README.md)

# Synthesis: From Code to Gates

> **The one-sentence version:** A synthesis tool reads RTL and produces a netlist, an explicit list of gates and the wires between them, chosen from a library of pre-designed cells for the target process. Counting those gates, in units of one two-input NAND, measures how big the design is, and the process node turns that count into square millimetres.

{% include stepkit.html %}

In Step 6 a <span class="term" data-t="simulator">simulator</span> ran the MAC's <span class="term" data-t="verilog">Verilog</span> as software. A chip, though, needs the *circuit*: actual <span class="term" data-t="logic-gate">gates</span> and <span class="term" data-t="flop">flip-flops</span>. Nobody draws those by hand any more. A tool derives them from the RTL.

## What synthesis does

<dfn id="c-synthesis">Synthesis</dfn> is the automatic translation of RTL into gates. The tool reads the Verilog and:

1. **works out the hardware the text implies**: a `*` becomes a multiplier, a `?:` a mux, every register assigned in `always @(posedge clk)` a bank of flip-flops;
2. **optimises the logic**: it removes duplication and simplifies Boolean expressions, and trades area against speed;
3. **maps the result onto real gates** available for the target manufacturing process.

The output is a <dfn id="c-netlist">netlist</dfn>: a list of gate *instances* ("this NAND, with these inputs and this output") and the *nets* (wires) that connect them. The RTL says *what* the circuit computes; the netlist says *which gates, wired how*. It is still a text file, usually in Verilog syntax too, but now there is nothing left to interpret.

Here it is for real, with the open-source synthesis tool Yosys. First, one line of RTL. The tool is allowed only NAND, NOR and NOT gates, so it has to apply De Morgan's law from Step 2. Then the whole MAC from Step 6:

```python
# Synthesis with Yosys: Verilog in, a netlist of gates out, then count it.
import os, re, subprocess, tempfile

def synth(verilog, top):
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "in.v"), "w").write(verilog)
        subprocess.run(["yosys", "-q", "-p",
                        f"read_verilog in.v; synth -flatten -top {top}; abc -g cmos2; opt_clean; rename -enumerate; "
                        "write_verilog -noattr -noexpr out.v; tee -q -o st.txt stat -tech cmos"], cwd=d, check=True)
        return open(os.path.join(d, "out.v")).read(), open(os.path.join(d, "st.txt")).read()

# 1. One line of RTL becomes three gates (the tool may use only NAND, NOR and NOT)
net, _ = synth("module tiny(input a, b, c, output y); assign y = (a & b) | c; endmodule", "tiny")
for cell, pins, out in re.findall(r"\\\$_(\w+)_\s+\w+\s*\((.*?)\.Y\((\w+)\)", net, re.S):
    print(f"{cell:5s} reads {', '.join(re.findall(r'\.\w\((\w+)\)', pins)):9s} drives {out}")

# 2. The MAC from Step 6
MAC = """module mac(input clk, input start, input signed [7:0] w, x, output reg signed [31:0] acc);
  wire signed [15:0] product = w * x;
  always @(posedge clk) acc <= (start ? 32'sd0 : acc) + product;
endmodule"""
_, st = synth(MAC, "mac")
cells = {k: int(v) for k, v in re.findall(r"\$_(\w+)_\s+(\d+)", st)}
tr = int(re.search(r"transistors:\s+(\d+)", st).group(1))
print("MAC netlist:", ", ".join(f"{n} {k}" for k, n in cells.items()), f"= {sum(cells.values())} cells")
print(f"about {tr:,} transistors = {tr / 4:,.0f} gate-equivalents (one NAND2 = 4 transistors)")
for node, nand2 in (("45 nm", 0.798), ("7 nm", 0.041)):      # NAND2 cell area in um^2 (Chapter 7)
    print(f"  at {node}: {tr / 4 * nand2 / 0.7:7.0f} um^2 of silicon (cells cover ~70% of the area)")
```

```text
NOT   reads c         drives _0_
NAND  reads b, a      drives _1_
NAND  reads _0_, _1_  drives y
MAC netlist: 32 DFF_P, 1117 NAND, 1246 NOR, 246 NOT = 2641 cells
about 10,456 transistors = 2,614 gate-equivalents (one NAND2 = 4 transistors)
  at 45 nm:    2980 um^2 of silicon (cells cover ~70% of the area)
  at 7 nm:     153 um^2 of silicon (cells cover ~70% of the area)
```

The first three lines are a complete netlist: `y = NAND(NOT c, NAND(a, b))`, which equals `(a & b) | c`. The MAC became 2,641 cells: 32 flip-flops (`DFF_P`, one per accumulator bit, clocked on the positive edge) and about 2,600 gates for the multiplier, the adder and the mux.

<figure class="plate"><div class="fig" data-fig="synth"><noscript>RTL (assign y = (a AND b) OR c) becomes a netlist of an AND2 and an OR2 cell, whose library areas add up to 2.67 gate-equivalents.</noscript></div><figcaption><b>Three views of one circuit.</b> RTL says what; the netlist says which cells and how they connect; the library says how big each cell is.</figcaption></figure>

## Standard cells: the gates a factory actually offers

The tool above was limited to three toy gate types to keep the printout readable. Real synthesis maps onto a **standard-cell library**: a catalogue, supplied for one specific <span class="term" data-t="process-node">process node</span>, of every gate the foundry has pre-designed and characterised. That means NAND and NOR in several sizes, AND-OR-INVERT combinations, full adders, multiplexers and flip-flops, usually several hundred cells. Each one is a <dfn id="c-stdcell">standard cell</dfn>: a little block of <span class="term" data-t="cmos">CMOS</span> transistors of fixed height, so cells can be placed in tidy rows, with a published area, delay and power.

Because a library has complex cells (a whole full adder as one cell, for example), real netlists are much smaller than our NAND/NOR/NOT one. That leads to the next question: how do you compare sizes fairly?

## Gate count: the unit of size

Chip designers measure logic size in **gate-equivalents (GE)**: the area of the design divided by the area of one two-input NAND cell in the same library. Two NAND gates are 2 GE; a full adder cell that occupies the area of 5.3 NANDs is 5.3 GE. This number is the <dfn id="c-gate-count">gate count</dfn>, and it is the unit you will hear in reviews: "the post-processor is 180 kGE", "the MAC array is 3 MGE". It's popular because it barely depends on the process. A design that is 1 MGE at 28 nm is still about 1 MGE at 5 nm. Only the size of one GE shrinks.

Gate count also depends on the tool and the library, which explains the gap you may have noticed. Yosys restricted to two-input gates needed about 2,600 GE for the MAC. With a real library's full-adder cells and a carefully structured multiplier, Chapter 7 estimates an INT8 MAC with a 26-bit accumulator at about 670 GE, the figure the Big Picture used. Both are honest measurements of different things. So when someone quotes a gate count, ask "with which library, and which tool?"

<div class="callout ml"><span class="ct">ML brain</span>Gate count is the hardware twin of parameter count: a size that ignores the deployment target. Like parameter count it is a fair way to compare designs with each other, and like parameter count it hides something important. Memory is not built from gates (Step 11), so a chip's gate count says nothing about its SRAM, which is often the larger part.</div>

## From gates to square millimetres

To get physical size, multiply the gate count by the area of one NAND2 cell at the target node, then divide by the fraction of the area that cells actually cover. The rest is needed for wiring; about 70 % coverage is typical. That result is the design's <dfn id="c-area">area</dfn> in mm², and area is what silicon costs. The printout shows it for the MAC: about 2,980 µm² at 45 nm, but only 153 µm² at 7 nm. Same netlist, same gate count, roughly twenty times smaller, because each NAND2 is.

A useful chain to remember, using Chapter 7's library-cell numbers: one INT8 MAC ≈ 670 GE; 4,096 of them ≈ 2.7 MGE; at 7 nm that is about 0.16 mm². That is a tiny fraction of a typical die, which hints that something other than arithmetic fills the rest of an ML chip. Step 11 shows that it is memory.

<div class="recap"><span class="rk">So far</span>
<ol>
<li><b>Synthesis</b> turns RTL into gates: it infers, optimises and maps onto a library.</li>
<li>The result is a <b>netlist</b>: gate instances and the wires between them.</li>
<li>A <b>standard cell</b> is a pre-designed gate from the foundry's library for one process node.</li>
<li><b>Gate count</b> in NAND2-equivalents measures logic size, nearly independent of the node.</li>
<li><b>Area</b> (mm²) = gate count × NAND2 area ÷ utilization, and it is what silicon costs.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“After <b data-t="synthesis">synthesis</b> the MAC array is 2.7 M in <b data-t="gate-count">gate count</b> — check the <b data-t="netlist">netlist</b>, most of it is full-adder <b data-t="stdcell">standard cells</b> in the multipliers. At 7 nm that’s well under a square millimetre of <b data-t="area">area</b>; the SRAM is the big number.”</p><span class="oh-who">— a physical-design lead, reporting first numbers</span></div>

## Key Takeaways

- Synthesis converts RTL into a netlist: explicit gate instances and the wires connecting them.
- Netlists are built from standard cells, the pre-characterised gates in a foundry's library for one process node.
- Gate count, measured in NAND2 gate-equivalents (GE), is the process-independent measure of logic size. Always ask which tool and library produced it.
- Area = gate count × NAND2 area ÷ utilization; the same design shrinks about 20× from 45 nm to 7 nm.
- An INT8 MAC is roughly 0.7–2.6 kGE depending on cells and tool; thousands of them still fit in a fraction of a mm² at 7 nm.

## Check Yourself

<details class="check"><summary>What is the difference between RTL and a netlist?</summary><p>RTL describes what each register takes in every cycle, using operators like + and *. A netlist lists the actual gates and flip-flops and how they are wired; there are no operators left to interpret.</p></details>
<details class="check"><summary>Why did Yosys turn (a & b) | c into one NOT and two NANDs?</summary><p>It was only allowed NAND, NOR and NOT. By De Morgan's law, (a AND b) OR c = NAND(NOT c, NAND(a, b)).</p></details>
<details class="check"><summary>Why is gate count quoted in NAND2-equivalents rather than in µm²?</summary><p>A GE count barely changes between process nodes, so designs can be compared and budgeted independently of the node. Converting to µm² needs the NAND2 area of a specific library.</p></details>
<details class="check"><summary>A block is 500 kGE. Roughly how big is it at 7 nm, with NAND2 = 0.041 µm² and 70 % utilization?</summary><p>500,000 × 0.041 / 0.7 ≈ 29,000 µm² ≈ 0.03 mm².</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>Synthesis told us how <i>big</i> the MAC is. The other number a netlist decides is how <i>fast</i> it can run. Every gate has a propagation delay, and the clock can only tick as fast as the slowest chain of gates allows. Step 8 is about timing.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Yosys Open SYnthesis Suite | Wolf et al., YosysHQ | [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) | Synthesized the netlists and counts printed above (version 0.33) |
| ABC: A System for Sequential Synthesis and Verification | Berkeley Logic Synthesis and Verification Group | [github.com/berkeley-abc/abc](https://github.com/berkeley-abc/abc) | Technology mapping inside Yosys (`abc -g cmos2`) |
| OpenROAD-flow-scripts (Nangate 45 nm library) | The OpenROAD Project | [github.com/The-OpenROAD-Project/OpenROAD-flow-scripts](https://github.com/The-OpenROAD-Project/OpenROAD-flow-scripts) | NAND2 = 0.798 µm², AND2/OR2 = 1.064 µm² standard-cell areas |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | Standard cells; gate equivalents |
| Gate count & area (this guide, Chapter 7) | divine-benevolence, 2026 | [07_gate_count_and_area](07_gate_count_and_area.md) | Library-cell MAC estimate (≈ 670 GE) and NAND2 areas by node |
