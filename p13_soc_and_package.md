---
title: "Step 13 — SoC & Package: The Chip Around It"
description: "Pathway step 13. The NPU shares a die with a CPU cluster (the AP), memory controllers and IO: a system-on-chip assembled from IP blocks, joined by a network-on-chip, AXI and AXI4-Stream, and connected to the outside world through PHYs. Then the package: system-in-package, chiplets, interposers, through-silicon vias, CoWoS and UCIe."
---

[← Back to Contents](./README.md)

# SoC & Package: The Chip Around It

> **The one-sentence version:** The accelerator is one block on a system-on-chip: a die that also holds a CPU cluster, memory controllers, IO and the on-chip network joining them. That die sits in a package which, for the biggest ML chips, also holds stacked HBM and sometimes several dies wired together on a slab of silicon.

{% include stepkit.html %}

Step 12 built the <span class="term" data-t="npu">NPU</span>. Something has to start it, give it work and feed it data from <span class="term" data-t="dram">DRAM</span>; and something has to protect the <span class="term" data-t="die">die</span> and connect it to a circuit board. This step zooms out twice: first to the whole die, then to the package around it.

## The system-on-chip

In a phone, a car or a camera, the NPU isn't a separate chip. It's one block on a <dfn id="c-soc">system-on-chip</dfn> (SoC): a single die that holds a complete computer. A typical SoC has a CPU cluster, the NPU, often a GPU, an image signal processor for cameras, a DSP, security and power-management blocks, memory controllers, and the circuits that talk to the outside world.

No company designs all of that from scratch. An SoC is assembled from <dfn id="c-ip">IP blocks</dfn> (intellectual property): reusable, often licensed designs such as a CPU core from Arm, a DRAM controller from an interface vendor, or an SRAM compiler from the foundry. The NPU itself may be the company's own IP, or licensed too. "Integrate the NPU IP" is a sentence you'll hear.

The main CPU cluster is the <dfn id="c-ap">application processor</dfn> (AP): a group of general-purpose <span class="term" data-t="von-neumann">von Neumann</span> cores (usually Arm Cortex-A or RISC-V) running the operating system, the NPU driver and the runtime. The AP is the NPU's boss: it prepares work, starts the NPU and waits for it to finish. "AP" also distinguishes it from the small microcontrollers scattered elsewhere on the die.

<figure class="plate"><div class="fig" data-fig="soc"><noscript>Blocks of a system-on-chip: AP cluster, GPU, NPU, ISP, DSP, security, OTP/eFuse, power management, interconnect, memory controller and PHY, IO.</noscript></div><figcaption><b>One die, one system.</b> Every block here is a separate IP; the interconnect joins them and gives them all access to DRAM. Click a block.</figcaption></figure>

## Connecting the blocks

The blocks talk to each other, and above all to memory, over an on-die communication fabric. In large SoCs this is a <dfn id="c-noc">network-on-chip</dfn> (NoC): a small packet-switched network of routers and links, like a miniature datacenter network on the die. Its <span class="term" data-t="bandwidth">bandwidth</span> and its contention, when several blocks want memory at once, can slow the NPU as surely as slow DRAM does.

For blocks from different vendors to plug into the same fabric they need a common interface. The most widely used one is <dfn id="c-axi">AXI</dfn>, part of Arm's AMBA standard. It defines separate channels for read and write addresses and data, plus a handshake so either side can pause the other. "The NPU's DMA is an AXI master" means the NPU's DMA engine starts its own reads and writes on that interface.

Every full-AXI transfer carries an address, which suits reading and writing memory. Many blocks, though, just pass a stream along: a camera to the image processor, or a DMA engine to the accelerator's input FIFO. For them, AMBA has an address-free member of the family. <dfn id="c-axi-stream">AXI4-Stream</dfn> is Step 12's <span class="term" data-t="valid-ready">valid/ready handshake</span> with standard signal names:

- `TVALID` and `TREADY`, the handshake. One transfer, called a *beat*, happens at each clock edge where both are high. The specification spells out both promises: once `TVALID` is high it must stay high until the beat is taken, and the sender must not wait for `TREADY` before raising `TVALID`.
- `TDATA`, the data, a whole number of bytes wide.
- `TLAST`, which marks the last beat of a packet: the end of an image row, of a tile, or of a dot product.
- optional extras: `TKEEP` and `TSTRB` say which bytes of a beat are real, `TID` and `TDEST` route streams, and `TUSER` carries anything else the designer needs.

Because every vendor's block uses the same names and rules, a stream from one company's DMA plugs straight into another company's accelerator. Chapter 22 builds a MAC with AXI4-Stream ports and tests it against a sender and receiver that stall at random.

At the edge of the die, digital signals have to become real electrical signals on package pins: DRAM interfaces at several gigabits per second per pin, PCIe links, camera inputs. The circuit that does this is a <dfn id="c-phy">PHY</dfn> (physical layer). It is a mixed analog-digital block, almost always licensed IP, that sits right at the die's edge because it needs the pins.

## The package

A bare die is fragile, its connection pads are tens of micrometres apart, and it gets hot. The <dfn id="c-package">package</dfn> fixes all three. The die is flipped face-down onto a *substrate*, a small multi-layer circuit board that fans its tiny bumps out to solder balls a millimetre apart. A lid spreads the heat, and the whole thing becomes one component that can be soldered to a board. "Chip" in everyday speech usually means die plus package.

A package can hold more than one die. When several dies (logic, DRAM, radio) are assembled into one package that acts as a single component, it's a <dfn id="c-sip">system-in-package</dfn> (SiP). A common example is an SoC with its LPDDR memory stacked on top, in one package.

## Chiplets: when one die isn't enough

Step 10 gave two reasons a single huge die is a bad idea: no die can exceed the ~858 mm² <span class="term" data-t="reticle">reticle</span>, and <span class="term" data-t="yield">yield</span> falls fast as dies grow. With the same 5 nm-class numbers as Step 10:

| Design | Dies per wafer | Yield | Silicon cost per product |
|---|---|---|---|
| one 800 mm² die | 64 | 47 % | ≈ $560 |
| two 400 mm² dies | 143 each | 68 % | ≈ 2 × $175 = $350 |

Splitting the design is 1.6× cheaper in silicon, before the cost of joining the pieces back together. Dies designed to be combined like this in one package are <dfn id="c-chiplet">chiplets</dfn>. The price is extra circuitry on every chiplet to talk to the others (area, power, a few cycles of latency) and a much harder package.

## Interposers, TSVs and CoWoS

Chiplets, and an accelerator and its HBM, need thousands of wires between neighbouring dies, far denser than an ordinary substrate can carry. The answer is an <dfn id="c-interposer">interposer</dfn>: a thin slab of silicon (or fine-pitch organic wiring) placed under several dies, with dense metal layers connecting them side by side. This is called **2.5D** packaging: dies next to each other on a shared wiring layer, rather than stacked.

Wires sometimes have to go *through* a die: down through the interposer to the substrate, or up and down a stack of DRAM dies. A vertical copper connection etched straight through the silicon is a <dfn id="c-tsv">through-silicon via</dfn> (TSV). The <span class="term" data-t="hbm">HBM</span> from Step 11 is exactly this: DRAM dies stacked on a base die and connected by thousands of TSVs.

Put the two together, a compute die and HBM stacks side by side on a silicon interposer, which sits on a package substrate, and you have TSMC's <dfn id="c-cowos">CoWoS</dfn> (Chip-on-Wafer-on-Substrate). It's the packaging behind most datacenter GPUs and AI accelerators. CoWoS capacity has been one of the industry's tightest bottlenecks, and interposer size now limits how much compute and HBM one package can hold. TSMC has reported volume production at about 5.5 reticles of interposer, with plans for more.

<figure class="plate"><div class="fig" data-fig="cowos"><noscript>Cross-section: board, solder balls, package substrate, silicon interposer, micro-bumps, a logic die in the middle and HBM stacks with TSVs on both sides.</noscript></div><figcaption><b>A CoWoS-style package in cross-section.</b> The compute die and HBM stacks sit side by side on the interposer, whose dense wiring links them; TSVs carry signals through the interposer and up the DRAM stacks. Click a layer.</figcaption></figure>

Build one yourself, and see how quickly HBM stacks fill an interposer:

<div class="lab" data-lab="package" id="lab-package"><noscript>Interactive package builder: compute dies plus HBM stacks, and how many reticles of interposer they need.</noscript></div>

Chiplets from different companies need a common die-to-die link, just as IP blocks needed AXI. <dfn id="c-ucie">UCIe</dfn> (Universal Chiplet Interconnect Express) is the open standard for that. Version 3.0, published in August 2025, raised the top data rate to 64 GT/s per lane.

<div class="callout ml"><span class="ct">ML brain</span>Chiplets are model parallelism for silicon: when one die can't hold the design, shard it and pay for communication between the shards. The interposer plays the part of NVLink, a very short, very wide link, and its bandwidth sets how well the shards act as one. And HBM on CoWoS is why a datacenter GPU decodes tokens so much faster than a laptop: Step 11's bandwidth table, made physical.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li>An <b>SoC</b> puts a whole system on one die, assembled from <b>IP</b> blocks; the <b>AP</b> runs the OS and drives the NPU.</li>
<li>A <b>NoC</b> joins the blocks; <b>AXI</b> is the common interface, and <b>AXI4-Stream</b> its address-free, valid/ready member for data streams; <b>PHYs</b> turn data into pin signals.</li>
<li>A <b>package</b> protects the die and fans out its connections; a <b>SiP</b> holds several dies as one component.</li>
<li><b>Chiplets</b> split designs too big (or too low-yield) for one die.</li>
<li>An <b>interposer</b> wires dies side by side; <b>TSVs</b> go through silicon; <b>CoWoS</b> puts logic and HBM on a silicon interposer; <b>UCIe</b> standardises die-to-die links.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The edge part is one <b data-t="soc">SoC</b>: the <b data-t="ap">AP</b> boots Linux and kicks the NPU over <b data-t="axi">AXI</b> on the <b data-t="noc">NoC</b>, and the camera pixels stream straight into it over <b data-t="axi-stream">AXI4-Stream</b> with <code>TLAST</code> on every row; the DDR <b data-t="phy">PHY</b> is licensed <b data-t="ip">IP</b>, and the LPDDR rides along as a <b data-t="sip">SiP</b> in the same <b data-t="package">package</b>. The datacenter part is two <b data-t="chiplet">chiplets</b> joined by <b data-t="ucie">UCIe</b>, with eight HBM stacks — <b data-t="tsv">TSVs</b> all the way down — on a <b data-t="cowos">CoWoS</b> <b data-t="interposer">interposer</b>.”</p><span class="oh-who">— a product architect, comparing two chips</span></div>

## Key Takeaways

- A system-on-chip holds a whole computer on one die (CPU cluster, NPU, GPU, ISP, DSP, memory controllers, IO), assembled from IP blocks.
- The application processor (AP) is the main CPU cluster: it runs the OS and driver and controls the NPU.
- Blocks connect through a network-on-chip using standard interfaces such as AXI; PHYs drive the high-speed signals at the die's edge.
- AXI4-Stream is the standard valid/ready stream: TVALID, TREADY, TDATA and TLAST, with no addresses, so stream blocks from different vendors plug together.
- A package protects the die and fans its tiny connections out to the board; a SiP holds several dies as one component.
- Chiplets beat the reticle limit and improve yield (two 400 mm² dies cost ~1.6× less silicon than one 800 mm² die) at the cost of die-to-die links.
- Interposers wire dies side by side (2.5D), TSVs pass through silicon, CoWoS combines a logic die and HBM on a silicon interposer, and UCIe standardises chiplet links.

## Check Yourself

<details class="check"><summary>What is the difference between an SoC and a SiP?</summary><p>An SoC is one die holding a complete system. A SiP is several separate dies assembled into one package so they act as one component.</p></details>
<details class="check"><summary>Why would an image pipeline use AXI4-Stream rather than full AXI between the camera interface and the NPU?</summary><p>The pixels flow in order and never need an address, so the address channels of full AXI are wasted wires and logic. AXI4-Stream is just the valid/ready handshake plus data and TLAST to mark row or frame boundaries.</p></details>
<details class="check"><summary>Why does a DRAM interface need a PHY instead of ordinary logic gates driving the pins?</summary><p>Driving signals at gigabits per second through package and board wiring needs analog circuitry for drive strength, timing alignment and signal integrity. The PHY provides that mixed-signal layer.</p></details>
<details class="check"><summary>Give two reasons to split a design into chiplets.</summary><p>It may not fit within the reticle limit as one die, and smaller dies yield better, so total silicon cost falls. Chiplets can also be reused across products or made in different process nodes.</p></details>
<details class="check"><summary>What do HBM stacks and CoWoS each contribute to a datacenter accelerator?</summary><p>HBM provides very wide, fast DRAM by stacking dies with TSVs; CoWoS places those stacks millimetres from the compute die on a silicon interposer, providing the thousands of short wires that make the bandwidth possible.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>The hardware is now complete, from transistor to package. What remains is how your trained model gets onto it. Step 14 follows the software path: firmware on the AP, registers the software writes, and the compiler that turns your graph into the commands the NPU executes.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| AMBA AXI Protocol Specification | Arm | [developer.arm.com](https://developer.arm.com/documentation/ihi0022/latest) | The AXI interface |
| AMBA AXI-Stream Protocol Specification (IHI 0051B) | Arm, 2021 | [developer.arm.com/documentation/ihi0051/b](https://developer.arm.com/documentation/ihi0051/b/) | AXI4-Stream signals and handshake rules |
| UCIe 3.0 Specification | UCIe Consortium, August 2025 | [uciexpress.org](https://www.uciexpress.org/) | Die-to-die links up to 64 GT/s |
| JEDEC JESD270-4 (HBM4) | JEDEC, April 2025 | [jedec.org](https://www.jedec.org/) | Stacked DRAM with TSVs |
| TSMC 3DFabric CoWoS overview; Tom's Hardware coverage of the 2026 Technology Symposium | TSMC; Tom's Hardware, 2026 | [3dfabric.tsmc.com](https://3dfabric.tsmc.com/english/dedicatedFoundry/technology/cowos.htm) | CoWoS-S/R/L; ~5.5-reticle interposers in volume (reported) |
| Computer Architecture: A Quantitative Approach, 6th ed. | Hennessy & Patterson, 2017 | ISBN 978-0128119051 | Die-cost model used for the chiplet comparison |
| SoC, SiP, chiplets & CoWoS (this guide, Chapter 16) | divine-benevolence, 2026 | [16_soc_sip_cowos](16_soc_sip_cowos.md) | The reference treatment and the package-builder model |
