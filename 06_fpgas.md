---
title: "FPGAs: Hardware You Can Rewire"
description: "What is inside an FPGA — lookup tables, flip-flops, DSP slices, block RAM and routing — why a LUT is a tiny memory, the same INT8 MAC mapped by Yosys to an iCE40 and to a Xilinx 7-series part with and without DSP slices, the FPGA–ASIC gap, and the three jobs FPGAs do in an ML chip project."
related:
  - { id: chips-fpga, why: "FPGA architecture, vendors and where FPGAs win in more depth." }
  - { id: mo-dataflow, why: "Optimizing networks for FPGA-style dataflow accelerators." }
---

[← Back to Contents](./README.md)

# FPGAs: Hardware You Can Rewire

> **The one-sentence version:** An FPGA is a chip made of thousands of small programmable lookup tables, flip-flops, hardened multipliers and memories, wired together by a configurable network — so the same RTL that would become an ASIC can run on it today, bigger, slower and changeable.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“On the prototyping <b data-t="fpga">FPGA</b> we’re at 70 % of the <b data-t="lut">LUTs</b> but out of <b data-t="dsp-slice">DSP slices</b>, so half the INT8 multipliers spilled into LUTs and it only closes at 50 MHz. And every new <b data-t="bitstream">bitstream</b> is a six-hour build.”</p><span class="oh-who">— an emulation engineer</span></div>

## What is inside

<figure class="plate"><div class="fig" data-fig="fpga"><noscript>An FPGA fabric: a grid of configurable logic blocks, two columns of DSP slices, two columns of block RAM, and IO around the edge.</noscript></div><figcaption><b>An FPGA fabric</b> is a grid of tiles in columns: logic (LUTs + flip-flops), DSP slices (hardened multiply-add), block RAM, and IO. Programmable routing between them is most of the silicon. Click a tile.</figcaption></figure>

<div class="cards">
<div class="card c1"><span class="k">logic</span><h4>LUTs + flip-flops</h4><p>Modern parts use 6-input LUTs, grouped with flip-flops and carry chains into blocks (CLBs in AMD terms, ALMs in Intel/Altera terms).</p></div>
<div class="card c4"><span class="k">arithmetic</span><h4>DSP slices</h4><p>Hard multiplier + adder + accumulator register: 25×18 in AMD 7-series DSP48E1, 27×18 in UltraScale DSP48E2, with dedicated AI engines on newer devices.</p></div>
<div class="card c2"><span class="k">memory</span><h4>Block RAM</h4><p>36 Kb dual-port SRAM blocks in columns; larger UltraRAM blocks on newer AMD parts. On-chip weights and line buffers live here.</p></div>
<div class="card c6"><span class="k">wiring</span><h4>Programmable routing</h4><p>Switch boxes connecting everything. Takes most of the area and most of the delay — the price of flexibility.</p></div>
</div>

The configuration of all of it — every LUT’s contents, every switch, every DSP mode — is a file called the **bitstream**, generated from RTL by the vendor’s synthesis and place-and-route tools and loaded at power-up.

## A LUT is a tiny memory

A *k*-input **lookup table** is a 2<sup>k</sup>-bit memory whose address lines are the inputs. Configure the bits with the truth table of any function and the LUT computes it. A 4-input XOR, a majority vote and a 2-bit comparator all cost exactly one LUT4:

```python
def lut_init(f, n=4):
    """The configuration word of an n-input LUT: bit `addr` holds f(inputs that spell addr)."""
    word = 0
    for addr in range(2 ** n):
        bits = [(addr >> (n - 1 - i)) & 1 for i in range(n)]   # a is the MSB of the address
        word |= f(*bits) << addr
    return word

functions = {
    "a & b & c & d":     lambda a, b, c, d: a & b & c & d,
    "a ^ b ^ c ^ d":     lambda a, b, c, d: a ^ b ^ c ^ d,
    "majority(a,b,c)":   lambda a, b, c, d: int(a + b + c >= 2),
    "ab >= cd (2-bit)":  lambda a, b, c, d: int(2 * a + b >= 2 * c + d),
}
for name, f in functions.items():
    print(f"{name:18s} -> LUT4 init = 0x{lut_init(f):04X}")
print(f"\ndistinct functions one LUT4 can hold: 2^16 = {2**16:,}; one LUT6: 2^64 = {2**64:.2e}")
```

```text
a & b & c & d      -> LUT4 init = 0x8000
a ^ b ^ c ^ d      -> LUT4 init = 0x6996
majority(a,b,c)    -> LUT4 init = 0xFCC0
ab >= cd (2-bit)   -> LUT4 init = 0xF731

distinct functions one LUT4 can hold: 2^16 = 65,536; one LUT6: 2^64 = 1.84e+19
```

Play with it — the inputs are just an address:

<div class="lab" data-lab="lut" id="lab-lut"><noscript>Interactive LUT: pick a function and see its 16 configuration bits; toggle inputs to read one.</noscript></div>

This is why FPGA people count **LUTs**, not gates: a LUT holding XOR costs the same as one holding AND. It is also why an FPGA “gate count” does not translate directly into ASIC gates.

## One MAC, two FPGAs

Here is the INT8 MAC with a 24-bit accumulator from Chapter 3, mapped by Yosys to two FPGA families: a small Lattice iCE40 (LUT4s, no DSP slices) and an AMD/Xilinx 7-series part, with and without its DSP48E1 slices.

```python
import subprocess, tempfile, os, re

MAC = """module mac(input clk, input clr, input signed [7:0] a, input signed [7:0] b,
                output reg signed [23:0] acc);
  always @(posedge clk) if (clr) acc <= 0; else acc <= acc + a * b;
endmodule"""
targets = [("iCE40 (LUT4, no DSP)", "synth_ice40 -top mac"),
           ("Xilinx 7-series, DSPs allowed", "synth_xilinx -family xc7 -noiopad -top mac"),
           ("Xilinx 7-series, DSPs off", "synth_xilinx -family xc7 -noiopad -nodsp -top mac")]
print(f"{'target':32s} {'LUTs':>5s} {'flip-flops':>10s} {'DSP':>4s} {'carry':>6s}")
for name, cmd in targets:
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "mac.v"), "w").write(MAC)
        out = subprocess.run(["yosys", "-q", "-p", f"read_verilog mac.v; {cmd}; tee -o stat.txt stat"],
                             cwd=d, capture_output=True, text=True, check=True)
        stat = open(os.path.join(d, "stat.txt")).read()
    cells = dict((k, int(v)) for k, v in re.findall(r"^\s+(\S+)\s+(\d+)$", stat, re.M))
    luts = sum(v for k, v in cells.items() if "LUT" in k)
    ffs = sum(v for k, v in cells.items() if k.startswith(("SB_DFF", "FD")))
    dsp = sum(v for k, v in cells.items() if "DSP" in k)
    carry = sum(v for k, v in cells.items() if "CARRY" in k)
    print(f"{name:32s} {luts:5d} {ffs:10d} {dsp:4d} {carry:6d}")
```

```text
target                            LUTs flip-flops  DSP  carry
iCE40 (LUT4, no DSP)               317         24    0     18
Xilinx 7-series, DSPs allowed        0          0    1      0
Xilinx 7-series, DSPs off          272         24    0      6
```

With DSP slices allowed, the whole MAC — multiplier, adder *and* accumulator register — disappears into a single DSP48E1, because the hard block was designed for exactly this pattern. Take the DSPs away and the same 8-bit MAC costs a few hundred LUTs. That is the overheard problem: an FPGA has a fixed number of DSP slices (from tens on small parts to several thousand on large ones), and a design that runs out spills multipliers into LUTs, where they are large and slow.

<div class="callout ml"><span class="ct">ML brain</span>DSP slices are the FPGA’s tensor cores: the efficient path exists only for the shapes the hardware was built for. INT4 or ternary weights do not fit a 25×18 multiplier well, which is why low-bit FPGA accelerators (FINN, for example) often build their MACs from LUTs on purpose — a LUT-based 2-bit multiplier is tiny.</div>

## The FPGA–ASIC gap

The same RTL on an FPGA and as a standard-cell ASIC in the same process node differs by large, well-measured factors. Kuon and Rose compared them across many benchmark circuits:

<div class="facts">
<div><b>~35×</b><span>more area for logic-only circuits (≈18× using hard multipliers and memories)</span></div>
<div><b>3–4×</b><span>slower critical paths</span></div>
<div><b>~14×</b><span>more dynamic power (≈7× with hard blocks)</span></div>
</div>

Those numbers were measured at 90 nm and the exact factors have moved since, but the shape holds: programmability costs an order of magnitude in area and power. In exchange, an FPGA design can change the day after you ship it, needs no masks and no NRE beyond engineering, and is available today.

## Three jobs FPGAs do in an ML-chip project

<div class="cards">
<div class="card c2"><span class="k">pre-silicon</span><h4>Prototype the ASIC</h4><p>Partition the ASIC RTL across one or many large FPGAs (Synopsys HAPS, Cadence Protium, or in-house boards) to run firmware and full networks at tens of MHz before silicon exists. Chapter 14.</p></div>
<div class="card c4"><span class="k">product</span><h4>Ship on FPGA</h4><p>For low volumes, fast-changing algorithms or long-life industrial products, the FPGA <i>is</i> the accelerator — AMD Versal, Altera Agilex and similar parts include AI engines alongside the fabric.</p></div>
<div class="card c6"><span class="k">research</span><h4>Custom dataflow per network</h4><p>Compile one network into one bitstream (hls4ml, FINN): every layer gets its own hardware, sized to its bit-widths. Chapter 5 and 18.</p></div>
</div>

Prototyping an ASIC on FPGAs needs some RTL care. ASIC SRAM macros are replaced by block-RAM wrappers; clock-gating cells by enables; analog IP (PLLs, PHYs) by FPGA equivalents or models; and a design too large for one FPGA must be partitioned across several, with the wires between them multiplexed over pins. Teams write RTL with these swaps in mind from day one.

<div class="callout pitfall"><span class="ct">Pitfall</span>“It works on the FPGA” verifies function, not the ASIC’s timing, power or area. The FPGA build uses different memories, different clocks and different arithmetic mapping. Treat FPGA results as functional evidence, and take PPA numbers from ASIC synthesis.</div>

## Key Takeaways

- An FPGA is LUTs + flip-flops + DSP slices + block RAM + programmable routing, configured by a bitstream.
- A k-input LUT is a 2<sup>k</sup>-bit memory; any function of k inputs costs one LUT, so FPGA size is counted in LUTs, not gates.
- Hard DSP slices absorb whole MACs; when they run out, multipliers spill into LUTs and get large and slow.
- FPGAs pay roughly an order of magnitude in area and power versus an ASIC for the same RTL, in exchange for reprogrammability and zero mask cost.
- In ML-chip projects FPGAs prototype the ASIC, sometimes are the product, and host per-network dataflow accelerators.

## Check Yourself

<details class="check"><summary>What is the configuration word of a LUT4 that computes NOT(a)?</summary><p>a is the address MSB, so f = 1 for addresses 0–7 and 0 for 8–15: bits 0–7 set, 0x00FF.</p></details>
<details class="check"><summary>Why did the Xilinx mapping with DSPs need zero LUTs and zero flip-flops for the MAC?</summary><p>The DSP48E1 contains a multiplier, an adder and an output register designed for multiply-accumulate, so synthesis absorbed the whole MAC — including the accumulator flip-flops — into the hard block.</p></details>
<details class="check"><summary>A design “uses 70 % of LUTs”. Is there room to grow?</summary><p>Possibly not. Routing congestion and timing usually degrade well before 100 % utilization, and the binding constraint might be DSPs, block RAM or IO instead of LUTs.</p></details>
<details class="check"><summary>Why are FPGA prototypes much faster than RTL simulation but slower than silicon?</summary><p>The design runs as real hardware in parallel, so millions of cycles per second are possible, but FPGA routing, partitioning across chips and slower logic cap the clock at tens of MHz.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Measuring the Gap Between FPGAs and ASICs | Kuon & Rose, IEEE TCAD 2007 | doi:10.1109/TCAD.2006.884574 | The area, delay and power gap factors |
| FPGA Architecture: Principles and Progression | Boutros & Betz, IEEE CAS Magazine 2021 | doi:10.1109/MCAS.2021.3071607 | LUTs, routing, hard blocks |
| 7 Series DSP48E1 Slice User Guide (UG479) | AMD/Xilinx | [docs.amd.com/v/u/en-US/ug479_7Series_DSP48E1](https://docs.amd.com/v/u/en-US/ug479_7Series_DSP48E1) | DSP slice structure (25×18 multiply, accumulator) |
| Yosys synth_ice40 and synth_xilinx | YosysHQ | [yosyshq.readthedocs.io](https://yosyshq.readthedocs.io/projects/yosys/) | The FPGA technology mappings run in this chapter |
| FINN: A Framework for Fast, Scalable Binarized Neural Network Inference | Umuroglu et al., 2017 | arXiv:1612.07119 | LUT-based low-bit MACs on FPGAs |
