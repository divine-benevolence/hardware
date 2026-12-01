---
title: "Memory on the Die: Flip-flops, SRAM, Register Files, ROM & OTP"
description: "What is on the die and what is not: compute, registers and SRAM are; DRAM, HBM and flash are not. Flip-flops versus SRAM per bit — measured with Yosys — SRAM macros and memory compilers, register-file ports, boot ROM, OTP and eFuse, the energy of each access, and how much die a megabyte costs."
related:
  - { id: chips-mem, why: "SRAM, DRAM, HBM and flash compared in depth." }
  - { id: chips-pack, why: "How HBM and 3D-stacked SRAM get close to the die without being on it." }
---

[← Back to Contents](./README.md)

# Memory on the Die: Flip-flops, SRAM, Register Files, ROM & OTP

> **The one-sentence version:** Compute, registers and SRAM all live on the logic die, alongside a little ROM and one-time-programmable memory; DRAM, HBM and flash do not — and because a megabyte of SRAM costs square millimetres while every DRAM access costs a hundred times an SRAM one, deciding what lives where is most of accelerator design.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The weights won’t fit in 32 MB of <b data-t="sram">SRAM</b>, so they stream from <b data-t="dram">LPDDR</b>. The PE <b data-t="register-file">register files</b> are 2R1W. Trim codes and the secure-boot key hash go in <b data-t="otp">OTP</b>, the <b data-t="rom">boot ROM</b> is 64 KB, and two NPU cores per wafer get <b data-t="efuse">fused off</b> for yield.”</p><span class="oh-who">— an SoC architect</span></div>

## Is it in the die?

Short answer to the question every ML engineer eventually asks — *are compute, memory and registers all inside the chip?*

<figure class="plate"><div class="fig" data-fig="memhier"><noscript>On the die: flip-flops and registers, register files, SRAM macros, ROM/OTP/eFuse. Off the die: DRAM (LPDDR/DDR/GDDR), HBM stacks, flash.</noscript></div><figcaption><b>Where memory lives.</b> Everything above the line is built in the same silicon as the MACs. Everything below is a separate chip — on the board (DRAM, flash) or in the same package (HBM). Click a row.</figcaption></figure>

| Thing | On the logic die? | Why |
|---|---|---|
| MACs, ALUs, control logic | **yes** | standard cells |
| Registers / flip-flops, register files | **yes** | standard cells or small custom arrays |
| SRAM (buffers, caches) | **yes** | 6-transistor cells in the same logic process |
| Boot ROM, OTP, eFuse | **yes** | small arrays built in the logic process |
| DRAM (LPDDR, DDR, GDDR) | **no** | needs a capacitor-optimized process; separate chips on the board |
| HBM | **no**, but in the package | DRAM dies stacked next to the logic die on an interposer (Ch 16) |
| Flash | **no** | non-volatile process; holds firmware and model files |

There are exceptions worth knowing by name — embedded DRAM (eDRAM) in some IBM and older designs, embedded MRAM or flash in microcontrollers, and SRAM dies stacked *on top* of logic (AMD’s 3D V-Cache) — but the rule holds for almost every ML accelerator: **if it is fast and small, it is on the die; if it is big, it is not.**

<div class="callout ml"><span class="ct">ML brain</span>Map it to a GPU: registers and shared memory/L1 and L2 are on the die (flip-flops, register files and SRAM); HBM is in the package; host DRAM and NVMe are elsewhere. An NPU has the same hierarchy with different names and, usually, no caches — the compiler moves data explicitly.</div>

## Flip-flops versus SRAM

You can describe a memory in Verilog as an array of registers, and synthesis will build it from flip-flops plus read multiplexers. Here is what that costs as it grows, measured with Yosys:

```python
import subprocess, tempfile, os, re

RTL = """module regmem #(parameter D=64, W=8) (input clk, input we, input [$clog2(D)-1:0] wa, ra,
                 input [W-1:0] wd, output [W-1:0] rd);
  reg [W-1:0] m [0:D-1];
  always @(posedge clk) if (we) m[wa] <= wd;   // write port: one row per cycle
  assign rd = m[ra];                           // read port: a D-to-1 mux per bit
endmodule"""
print(" depth x 8   bits   flip-flops   mux/decode GE   GE per bit   vs a 6T SRAM bit")
for depth in (16, 64, 256):
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "m.v"), "w").write(RTL)
        subprocess.run(["yosys", "-q", "-p", f"read_verilog m.v; chparam -set D {depth} regmem; synth -flatten -top regmem; "
                        "abc -g cmos2; opt_clean; tee -o st.txt stat -tech cmos"], cwd=d, check=True)
        st = open(os.path.join(d, "st.txt")).read()
    ff = int(re.search(r"\$_DFFE\S*\s+(\d+)", st).group(1))
    logic_ge = int(re.search(r"transistors:\s+(\d+)", st).group(1)) / 4
    bits = depth * 8
    ge_bit = (logic_ge + 5.67 * ff) / bits                     # DFF_X1 = 5.67 GE
    # a 6T bitcell at 45 nm is 0.346 um^2; in a macro with ~60 % array efficiency ~0.58 um^2/bit
    ratio = ge_bit * 0.798 / 0.7 / (0.346 / 0.6)
    print(f"{depth:7d}   {bits:5d}   {ff:9d}   {logic_ge:13.0f}   {ge_bit:9.1f}   {ratio:8.0f}x the area")
```

```text
 depth x 8   bits   flip-flops   mux/decode GE   GE per bit   vs a 6T SRAM bit
     16     128         128             396         8.8         17x the area
     64     512         512            1626         8.8         17x the area
    256    2048        2048            6474         8.8         17x the area
```

Each stored bit costs a flip-flop (≈ 5.7 GE ≈ 24 transistors) plus about 3 GE of write-enable and read-multiplexer logic — a D-to-1 mux needs about D−1 two-input muxes per output bit, so the overhead per bit stays constant as the memory grows instead of amortizing. A 6-transistor SRAM bitcell in a dense memory array is well over ten times smaller. That is why anything beyond a few hundred bytes is built as an **SRAM macro**, and why designers say “that should be a memory, not flops.”

## SRAM macros and memory compilers

<figure class="plate"><div class="fig" data-fig="sram6t"><noscript>A 6-transistor SRAM cell: two cross-coupled inverters store a bit; two access transistors connect it to the bit lines when the word line is high.</noscript></div><figcaption><b>The 6T SRAM cell.</b> Two cross-coupled inverters (four transistors) hold a bit as long as power is on; two access transistors connect it to the bit-line pair when its word line is raised. Millions of these tile an array; sense amplifiers at the bottom read the tiny bit-line difference.</figcaption></figure>

Nobody draws SRAM by hand. A **memory compiler** from the foundry or an IP vendor generates **macros** — fixed rectangular blocks with a chosen depth, width and port configuration — together with their timing models. The designer instantiates them like black-box modules. Things you will hear:

<div class="cards">
<div class="card c2"><span class="k">ports</span><h4>1RW, 1R1W, 2RW</h4><p>Single-port macros are densest. A separate read and write port (1R1W) or two full ports cost roughly 1.5–2× the area per bit.</p></div>
<div class="card c2"><span class="k">shape</span><h4>Depth × width</h4><p>Compilers support a range of shapes; a 32 MB buffer is hundreds of macros. Banking (many narrow macros) gives more bandwidth per cycle.</p></div>
<div class="card c4"><span class="k">efficiency</span><h4>Array efficiency</h4><p>Decoders, sense amplifiers, redundancy rows and IO take 30–50 % of a macro, so effective area per bit is well above the bitcell.</p></div>
<div class="card c5"><span class="k">scaling</span><h4>SRAM stopped shrinking</h4><p>TSMC’s high-density bitcell went from 0.021 µm² (N5) to 0.021 µm² (N3E) — no shrink — then ~0.0175 µm² at N2. Logic keeps shrinking faster than memory.</p></div>
</div>

How much die does a megabyte cost? With the reported high-density bitcells and 60 % array efficiency:

```python
cells = {"45 nm": 0.346, "28 nm": 0.127, "16 nm": 0.074, "7 nm": 0.027, "5 nm": 0.021, "3 nm (N3E)": 0.021, "2 nm (N2)": 0.0175}
eff = 0.60                                     # array efficiency: bitcells / macro area
print("node          bitcell um^2   mm^2 per MiB   MiB in 100 mm^2")
for node, a in cells.items():
    mm2_per_mib = 8 * 2**20 * a / eff / 1e6
    print(f"{node:12s} {a:12.4f} {mm2_per_mib:14.2f} {100 / mm2_per_mib:16.0f}")
```

```text
node          bitcell um^2   mm^2 per MiB   MiB in 100 mm^2
45 nm              0.3460           4.84               21
28 nm              0.1270           1.78               56
16 nm              0.0740           1.03               97
7 nm               0.0270           0.38              265
5 nm               0.0210           0.29              341
3 nm (N3E)         0.0210           0.29              341
2 nm (N2)          0.0175           0.24              409
```

At 5 nm a mebibyte of dense SRAM costs about 0.3 mm² before routing; 32 MiB is ~9.4 mm², more than fifty times the 0.16 mm² of 4K INT8 MACs computed in Chapter 7. This is the most important ratio in ML-accelerator design: **on-chip memory, not arithmetic, fills the die**.

<div class="lab" data-lab="sramarea" id="lab-sramarea"><noscript>Interactive SRAM area calculator: MiB, node and array efficiency give SRAM area, compared with a MAC array of chosen size.</noscript></div>

## Register files

Between flip-flops and SRAM sit **register files**: small arrays with several ports so that a processing element can read two operands and write one result every cycle (2R1W). Each extra port adds a word line and a bit line to every cell, so area grows quickly with port count — roughly with the square of the number of ports. Register files appear in CPU and GPU cores, DSPs and in each PE of many NPUs (Eyeriss’s PEs, for example, hold a filter row and partial sums in local register files). When an architect says “PE-local storage”, they mean these.

## ROM, OTP and eFuse

Every chip also contains small amounts of memory whose job is not computation but **identity and configuration**:

| Memory | Written | Typical size | Holds |
|---|---|---|---|
| **Boot ROM** | at manufacture, in the masks | tens of KB | the first code the AP runs: load firmware, check its signature |
| **OTP (antifuse)** | once, electrically, at test or in the field | bits to tens of Kbit | analog trim codes, chip ID, key hashes, security settings, SRAM repair data |
| **eFuse** | once, by blowing a link with current | bits to Kbit | the same jobs; also disabling failing cores (“harvesting”) |
| Embedded flash / MRAM | many times | MB | mostly microcontrollers; rare on leading-edge ML SoCs |

**Antifuse OTP** programs a bit by breaking down a thin gate oxide so that it conducts permanently — it needs no extra masks, is very hard to read out by physical attack, and leaks little. **eFuses** blow a metal or polysilicon link; they are simpler but visible under a microscope. Both are written once and kept forever without power.

<div class="callout pitfall"><span class="ct">Pitfall</span>OTP is not a place for weights or anything you may want to change. It exists so a chip remembers its calibration and its identity. If someone proposes “burning” model parameters into OTP, the answer is SRAM loaded from flash at boot — or, for truly fixed networks, ROM.</div>

Two uses deserve a sentence each. **SRAM repair**: large memories are built with spare rows; at test, failing rows are mapped to spares and the mapping is burned into OTP/eFuse so it survives power-off. **Harvesting**: a die with one broken NPU core can have that core fused off and be sold as a smaller part — the trick behind many product line-ups.

## The energy of an access

Area is one cost; energy is the other, and it is even more lopsided. Horowitz’s 45 nm figures:

| Access (45 nm) | Energy | vs one INT8 multiply (0.2 pJ) |
|---|---:|---:|
| 64-bit read, 8 KB SRAM | 10 pJ | 50× |
| 64-bit read, 32 KB SRAM | 20 pJ | 100× |
| 64-bit read, 1 MB SRAM | 100 pJ | 500× |
| 64-bit read, DRAM | 1,300–2,600 pJ | 6,500–13,000× |

Bigger memories cost more per access (longer wires), and leaving the die costs one to two orders of magnitude more again. Every architecture in Chapter 18 is, at heart, a strategy for keeping operands in the small memories near the MACs and touching DRAM as rarely as possible.

## Key Takeaways

- Compute, flip-flops, register files, SRAM, boot ROM, OTP and eFuse are on the logic die; DRAM, HBM and flash are separate chips (HBM in the package).
- A bit in flip-flops costs well over ten times the area of a bit in an SRAM macro, so anything beyond a few hundred bytes becomes a memory macro.
- SRAM macros come from memory compilers in fixed shapes; ports and periphery add large overheads; SRAM density has nearly stopped scaling.
- At 5 nm a MiB of dense SRAM is ~0.3 mm² — on-chip memory, not MACs, usually dominates ML-accelerator area.
- OTP and eFuse hold trims, IDs, keys, repair maps and harvesting fuses — never weights.
- A DRAM access costs thousands of times an INT8 multiply; architecture is the art of avoiding it.

## Check Yourself

<details class="check"><summary>Is HBM “on chip”?</summary><p>On-package, not on-die. HBM stacks are separate DRAM dies placed beside the logic die on an interposer. They are much closer and wider than board DRAM, but they are not built in the logic process.</p></details>
<details class="check"><summary>Why would a designer replace a 4 KB register array with an SRAM macro?</summary><p>At that size flip-flops plus read muxes cost over ten times the area per bit of an SRAM macro and burn more power; the macro is far denser.</p></details>
<details class="check"><summary>What might be stored in OTP on an NPU SoC?</summary><p>Analog trim values (for PLLs, voltage regulators, sensors), a unique chip ID, hashes of secure-boot keys, security/debug lock settings, SRAM repair maps and fuses disabling failed cores.</p></details>
<details class="check"><summary>32 MiB of SRAM at 5 nm: roughly how much area, and how does it compare to 4K INT8 MACs?</summary><p>About 32 × 0.29 ≈ 9.4 mm² at 60 % array efficiency, versus about 0.13–0.16 mm² for 4K INT8 MACs — the memory is around sixty times larger.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Computing’s Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | doi:10.1109/ISSCC.2014.6757323 | Energy per SRAM and DRAM access at 45 nm |
| SRAM scaling isn’t dead after all — TSMC’s 2 nm process tech claims major improvements | Tom’s Hardware, 2024 | [tomshardware.com](https://www.tomshardware.com/tech-industry/sram-scaling-isnt-dead-after-all-tsmcs-2nm-process-tech-claims-major-improvements) | Reported bitcell areas N5/N3E/N2 and the ~38 Mb/mm² N2 macro |
| 2nm Platform Technology Featuring Energy-Efficient Nanosheet Transistors and Interconnects Co-Optimized with 3DIC | Yeap et al. (TSMC), IEDM 2024 | doi:10.1109/IEDM50854.2024.10873485 | N2 SRAM macro density |
| Scalability, Security and Reliability with One-Time Programmable Non-Volatile Memory | Synopsys | [synopsys.com/articles/non-volatile-memory.html](https://www.synopsys.com/articles/non-volatile-memory.html) | Antifuse versus eFuse OTP, uses in SoCs |
| The Benefits of Antifuse OTP | Semiconductor Engineering | [semiengineering.com/the-benefits-of-antifuse-otp](https://semiengineering.com/the-benefits-of-antifuse-otp/) | Antifuse mechanism, security and power |
| Eyeriss: A Spatial Architecture for Energy-Efficient Dataflow for CNNs | Chen, Emer & Sze, ISCA 2016 | doi:10.1109/ISCA.2016.40 | PE-local register files in an ML accelerator |
| Yosys Open SYnthesis Suite | YosysHQ | [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) | Register-array synthesis measurement |
