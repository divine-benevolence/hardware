---
title: "SoC, SiP, Chiplets & CoWoS"
description: "From one die to a system: what a system-on-chip contains (and what ‘AP’ means), system-in-package, why chiplets exist, 2.5D interposers and TSMC’s CoWoS-S/R/L, HBM stacks and their bandwidth, 3D stacking, UCIe die-to-die links — with computed chiplet economics, HBM bandwidth, and a package builder."
related:
  - { id: chips-pack, why: "Packaging and advanced integration in depth: interposers, HBM, hybrid bonding, chiplets." }
  - { id: chips-soc, why: "SoCs from phones to cars." }
  - { id: langmod-gpu, why: "How HBM bandwidth shapes GPU performance for LLMs." }
---

[← Back to Contents](./README.md)

# SoC, SiP, Chiplets & CoWoS

> **The one-sentence version:** A SoC puts a whole system on one die; a SiP puts several dies in one package; chiplets split what no longer fits one die; and CoWoS-style 2.5D packaging places logic dies next to stacked HBM on a silicon interposer — which is now what limits the size and memory bandwidth of the biggest ML accelerators.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The edge part is a single <b data-t="soc">SoC</b> — <b data-t="ap">AP</b>, NPU and ISP on one die, LPDDR as a <b data-t="sip">SiP</b> on top. The datacenter part is two reticle-sized <b data-t="chiplet">chiplets</b> on <b data-t="cowos">CoWoS-L</b> with eight <b data-t="hbm">HBM4</b> stacks; the die-to-die link is <b data-t="ucie">UCIe</b>. The <b data-t="interposer">interposer</b> is the long pole, not the RTL.”</p><span class="oh-who">— a product architect presenting two SKUs</span></div>

## The system-on-chip

A **SoC** integrates what used to be a motherboard — processors, accelerators, memory controllers, interconnect, peripherals — on a single die. Phone, car and camera chips are SoCs; so is almost every edge ML part.

<figure class="plate"><div class="fig" data-fig="soc"><noscript>SoC blocks: AP cluster, GPU, NPU, ISP, DSP, security island, OTP/eFuse, power management, a network-on-chip, DDR controller and PHY, and IO (PCIe, USB, MIPI, Ethernet).</noscript></div><figcaption><b>Inside an ML SoC.</b> The NPU is one block among many; it reaches DRAM through the same interconnect and memory controller as everything else. Click a block.</figcaption></figure>

**AP — application processor** — is the CPU cluster (Arm Cortex-A or RISC-V application cores) that runs Linux, Android or an RTOS, the NPU driver and the runtime. The term distinguishes it from the small real-time microcontrollers scattered elsewhere on the die (for power management, security, safety). Be careful: in other contexts **APB** is Arm’s slow peripheral bus, and in Arm debug an **AP** is an *access port*. If a sentence doesn’t make sense with “application processor”, ask.

The blocks talk over an **interconnect** — Arm AMBA buses (AXI, CHI) or a packet-switched **network-on-chip (NoC)** — and reach off-chip DRAM through a **memory controller** and a mixed-signal **PHY** at the die edge. For an NPU, the NoC and the DRAM controller are shared resources: when the ISP and the GPU are busy, the NPU’s bandwidth drops.

<div class="callout ml"><span class="ct">ML brain</span>The AP is your host process; the NPU is the device; the NoC is the PCIe link and the cluster network rolled into one die. Most NPU performance surprises on SoCs come from sharing DRAM bandwidth with other blocks, not from the MAC array.</div>

## System-in-package

A **SiP** puts several separate dies — logic, DRAM, flash, radio — in one package, so the board sees a single component. Common forms: DRAM stacked on top of the AP package (package-on-package, standard in phones); LPDDR placed beside the SoC on the package substrate (as in Apple’s M-series); radio and power-management dies alongside a microcontroller.

| | SoC | SiP |
|---|---|---|
| What is integrated | everything on one die | several dies in one package |
| Processes | one process for all blocks | each die in its best process (logic, DRAM, RF, analog) |
| Interconnect | on-die wires: fastest, cheapest per bit | package wires: slower, more energy per bit |
| Cost model | one big die; yield falls with area | smaller dies, tested separately; packaging costs more |
| Typical use | edge ML, phones, cars | memory close to logic; mixed technologies |

## Chiplets: when one die is not enough

Chapter 10 showed two hard limits on a single die: cost per good die grows faster than area, and nothing can exceed the ~858 mm² reticle. **Chiplets** answer both: build several smaller dies, test each one (keeping only *known-good dies*), and assemble them in one package. The yield argument, with the same 5 nm assumptions as Chapter 10:

```python
from math import pi, sqrt, exp, floor

def dpw(a, d=300): return floor(pi * (d / 2) ** 2 / a - pi * d / sqrt(2 * a))
def murphy(a, d0=0.10): ad = a / 100 * d0; return ((1 - exp(-ad)) / ad) ** 2
WAFER = 16988                                    # USD per 5 nm wafer (CSET 2020)

total = 800                                      # mm^2 of logic we need
print(" dies x area    silicon $/good die   silicon $ per product   vs monolithic")
mono = None
for n in (1, 2, 4, 8):
    a = total / n
    per_die = WAFER / (dpw(a) * murphy(a))
    product = n * per_die
    mono = mono or product
    print(f" {n} x {a:5.0f} mm^2 {per_die:14.0f} {product:22.0f} {product / mono:15.2f}")
print("\n(silicon only: die-to-die interfaces add area to each chiplet, and assembly adds cost and yield loss)")
```

```text
 dies x area    silicon $/good die   silicon $ per product   vs monolithic
 1 x   800 mm^2            560                    560            1.00
 2 x   400 mm^2            175                    350            0.62
 4 x   200 mm^2             68                    270            0.48
 8 x   100 mm^2             29                    234            0.42

(silicon only: die-to-die interfaces add area to each chiplet, and assembly adds cost and yield loss)
```

Splitting 800 mm² of logic into four 200 mm² chiplets roughly halves the silicon cost per product — and makes products possible that a single reticle cannot hold. The price: each chiplet needs **die-to-die interfaces** (area, power, latency), and the package becomes complex and expensive. **UCIe** (Universal Chiplet Interconnect Express) standardizes those links; version 3.0 (August 2025) raised the top rate to 64 GT/s per lane. Chiplets also let a design mix processes — compute on the newest node, IO and SRAM on cheaper ones — which matters now that SRAM barely shrinks (Chapter 8).

## 2.5D packaging and CoWoS

A memory interface on an organic package substrate can carry tens of wires per millimetre; HBM needs thousands of wires between the processor and each memory stack. **2.5D integration** solves this by placing dies side by side on an **interposer** — a slab of silicon (or fine redistribution layers) with very dense wiring — which then sits on the package substrate.

<figure class="plate"><div class="fig" data-fig="cowos"><noscript>Cross-section: board, solder balls, organic package substrate, C4 bumps, silicon interposer, micro-bumps, a logic die in the middle and HBM stacks (DRAM dies on a base die, with TSVs) on both sides.</noscript></div><figcaption><b>A CoWoS-style package in cross-section</b> (not to scale). Micro-bumps connect the dies to the interposer; through-silicon vias (TSVs) carry signals vertically through the interposer and through each HBM stack. Click a layer.</figcaption></figure>

TSMC’s **CoWoS** (Chip-on-Wafer-on-Substrate) family is the dominant 2.5D technology for AI accelerators:

<div class="cards">
<div class="card c2"><span class="k">CoWoS-S</span><h4>Silicon interposer</h4><p>One continuous silicon interposer. The original form; size limited to a few reticles.</p></div>
<div class="card c4"><span class="k">CoWoS-R</span><h4>RDL interposer</h4><p>Organic redistribution layers instead of silicon: cheaper and larger, with coarser wiring.</p></div>
<div class="card c6"><span class="k">CoWoS-L</span><h4>Local silicon bridges</h4><p>An RDL interposer with small embedded silicon bridges only where dense die-to-die wiring is needed. Scales to many reticles.</p></div>
</div>

Sizes are quoted in **reticles** (multiples of ~858 mm²). TSMC reported **5.5-reticle CoWoS in mass production in 2026** (about 4,700 mm² of interposer, up to 12 HBM stacks), with a **9.5-reticle** version on its roadmap for 2027. That is why “the interposer is the long pole”: the largest accelerators are now sized by how much silicon and HBM fit on the biggest interposer that can be built and yielded — and CoWoS capacity has been a supply constraint on AI accelerators since 2023.

## HBM: bandwidth by stacking

**High Bandwidth Memory** stacks 8–16 DRAM dies on a base logic die, connected vertically by TSVs, and exposes a very wide interface — 1,024 bits per stack through HBM3E, **2,048 bits in HBM4** (JEDEC JESD270-4, April 2025). Wide and slow-per-pin beats narrow and fast:

```python
interfaces = [   # name, bus width (bits), data rate per pin (Gb/s)
    ("LPDDR5X-8533, x64 (phone/edge SoC)",   64, 8.533),
    ("GDDR7 at 32 Gb/s, one 32-bit device",  32, 32.0),
    ("HBM3E stack at 9.6 Gb/s",            1024, 9.6),
    ("HBM4 stack at 8 Gb/s (JEDEC baseline)", 2048, 8.0),
]
for name, width, gbps in interfaces:
    print(f"{name:40s} {width:5d} bits x {gbps:6.3f} Gb/s = {width * gbps / 8:7.0f} GB/s")
print(f"\n8 HBM4 stacks: {8 * 2048 * 8.0 / 8 / 1000:.1f} TB/s   |   12 stacks: {12 * 2048 * 8.0 / 8 / 1000:.1f} TB/s")
```

```text
LPDDR5X-8533, x64 (phone/edge SoC)          64 bits x  8.533 Gb/s =      68 GB/s
GDDR7 at 32 Gb/s, one 32-bit device         32 bits x 32.000 Gb/s =     128 GB/s
HBM3E stack at 9.6 Gb/s                   1024 bits x  9.600 Gb/s =    1229 GB/s
HBM4 stack at 8 Gb/s (JEDEC baseline)     2048 bits x  8.000 Gb/s =    2048 GB/s

8 HBM4 stacks: 16.4 TB/s   |   12 stacks: 24.6 TB/s
```

One HBM4 stack at the JEDEC baseline rate delivers about 2 TB/s — thirty times an edge SoC’s whole LPDDR5X interface. For LLM decode, where nearly all energy and time go into reading weights (Chapter 10), that ratio *is* the performance difference between an edge chip and a datacenter accelerator.

## 3D stacking

**3D integration** stacks dies on top of each other instead of side by side. **Hybrid bonding** (copper-to-copper, micron-scale pitch; TSMC SoIC, Intel Foveros Direct) gives far denser vertical connections than micro-bumps. The best-known example is AMD’s 3D V-Cache — an extra SRAM die bonded on top of a CPU die — and the same idea is being applied to put large SRAM directly on top of AI compute. The hard parts are heat (the top die insulates the bottom one) and testing before stacking.

## Build a package

<div class="lab" data-lab="package" id="lab-package"><noscript>Package builder: number and size of compute dies, number and generation of HBM stacks, and spacing overhead give total interposer area in reticles and which CoWoS class it fits.</noscript></div>

## Key Takeaways

- A SoC integrates CPU (the AP), accelerators, memory controllers, interconnect and IO on one die; the NPU shares DRAM bandwidth with everything else.
- “AP” usually means application processor — but APB and debug access ports exist too.
- A SiP packages several dies, each in its best process, as one component.
- Chiplets beat the reticle limit and big-die yield loss (four 200 mm² dies cost about half the silicon of one 800 mm² die at 5 nm), at the price of die-to-die interfaces and complex packaging; UCIe standardizes the links.
- CoWoS places logic and HBM side by side on an interposer; 5.5-reticle interposers were in volume production in 2026, with 9.5 reticles planned for 2027.
- HBM4 doubles the interface to 2,048 bits per stack, ~2 TB/s per stack at the baseline rate — the bandwidth that LLM inference lives on.

## Check Yourself

<details class="check"><summary>A colleague says “the AP is saturating the NoC”. What are they describing?</summary><p>The application-processor CPU cluster is generating enough memory traffic on the shared on-chip interconnect to slow down other blocks, such as the NPU, that need DRAM bandwidth.</p></details>
<details class="check"><summary>Why can’t a 1,200 mm² accelerator be built as one die?</summary><p>No die can exceed the lithography reticle (~858 mm²). It must be split into chiplets and assembled on an interposer or bridge-based package.</p></details>
<details class="check"><summary>How much bandwidth do 6 HBM4 stacks give at 8 Gb/s per pin?</summary><p>6 × 2,048 bits × 8 Gb/s ÷ 8 = 12,288 GB/s ≈ 12.3 TB/s.</p></details>
<details class="check"><summary>What does CoWoS-L add compared with CoWoS-S?</summary><p>Instead of one monolithic silicon interposer, it uses a redistribution-layer interposer with small embedded silicon bridges where dense wiring is needed, which allows much larger packages (many reticles).</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| CoWoS technology overview (3DFabric) | TSMC | [3dfabric.tsmc.com — CoWoS](https://3dfabric.tsmc.com/english/dedicatedFoundry/technology/cowos.htm) | CoWoS-S/R/L |
| TSMC CoWoS roadmap reporting (2026 Technology Symposium) | Tom’s Hardware, 2026 | [tomshardware.com — CoWoS roadmap](https://www.tomshardware.com/tech-industry/semiconductors/tsmcs-details-next-gen-cowos-roadmap-over-14-reticle-packages-and-48x-leap-in-compute-power-expected-by-2029-massive-size-enables-24-hbm5e-stacks-and-additional-memory-bandwidth-jump) | 5.5-reticle volume production; 9.5-reticle plan (reported) |
| JEDEC JESD270-4 HBM4 standard release | JEDEC / Business Wire, April 2025 | [businesswire.com](https://www.businesswire.com/news/home/20250416843598/en) | 2,048-bit interface; ~2 TB/s per stack |
| UCIe 3.0 specification announcement | UCIe Consortium, August 2025 | [businesswire.com](https://www.businesswire.com/news/home/20250805909613/en/UCIe-Consortium-Introduces-3.0-Specification-With-64-GTs-Performance-and-Enhanced-Manageability) | 48 and 64 GT/s data rates |
| AI Chips: What They Are and Why They Matter | Khan & Mann, CSET, 2020 | [cset.georgetown.edu](https://cset.georgetown.edu/publication/ai-chips-what-they-are-and-why-they-matter/) | Wafer price for the chiplet cost estimate |
| AMD 3D V-Cache | AMD | [amd.com/en/products/processors/technologies/3d-v-cache.html](https://www.amd.com/en/products/processors/technologies/3d-v-cache.html) | SRAM stacked on logic with hybrid bonding |
| Chips — Packaging & Advanced Integration (companion guide) | divine-benevolence, 2026 | [chips/appendix_e_packaging](https://divine-benevolence.github.io/chips/appendix_e_packaging.html) | Deeper treatment of interposers, TSVs and hybrid bonding |
