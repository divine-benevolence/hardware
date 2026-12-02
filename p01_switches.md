---
title: "Step 1 — Switches: Bits, Transistors & Dies"
description: "Pathway step 1. Everything a chip does is built from one part: a transistor, a switch flipped by a voltage. What a bit physically is, how n-type and p-type transistors pair up into CMOS, what a die is, and what a process node like '5 nm' means."
---

[← Back to Contents](./README.md)

# Switches: Bits, Transistors & Dies

> **The one-sentence version:** A chip is built from billions of copies of one part, the transistor, which is a switch flipped by a voltage. A bit is nothing more than a voltage on a wire that such a switch can sense and set.

{% include stepkit.html %}

This is the first step, and it assumes nothing. If you have used a GPU you already know that chips run models. This step is about what a chip is *made of*, and only that. Every later step builds on the five ideas introduced here.

## Numbers are stored as bits

Every number in your model, whether a weight, an activation or an index, is stored in the computer as a pattern of **bits**. A <dfn id="c-bit">bit</dfn> is the smallest piece of information there is: a choice between two values, written 0 and 1. An INT8 weight is eight bits. An FP32 activation is thirty-two.

On a chip, a bit is physical: it is **the voltage on a wire**. A wire close to 0 volts carries a 0. A wire close to the chip's supply voltage carries a 1. In recent chips that supply is somewhere around 0.7 V.

Why only two levels, instead of ten levels for ten digits? Because two levels are easy to tell apart even when the signal is noisy. Anything near the bottom counts as 0 and anything near the top counts as 1, so a little noise never changes the answer. That robustness lets billions of these signals work together reliably.

<div class="callout ml"><span class="ct">ML brain</span>You already think in bits when you quantize: INT8 means each weight is one of 2⁸ = 256 bit patterns. Inside the chip, each of those eight bits is a separate wire that is either near 0 V or near 0.7 V at any given moment. "Fewer bits" literally means fewer wires — and, as you will see in Step 3, far fewer switches.</div>

## The transistor: a switch flipped by a voltage

To compute with voltages you need something that a voltage can control. That part is the <dfn id="c-transistor">transistor</dfn>. The kind used in chips is a MOSFET (metal-oxide-semiconductor field-effect transistor), and you can think of it as a switch with three terminals:

- a **gate** — the control input (an unfortunate name, since "logic gate" means something else in Step 2);
- a **source** and a **drain** — the two ends of the switch.

The voltage on the gate decides whether current can flow between source and drain. There are two flavours, and they behave as mirror images:

| Flavour | Gate at 0 (low) | Gate at 1 (high) |
|---|---|---|
| **n-type** | switch open — no current | switch closed — current flows |
| **p-type** | switch closed — current flows | switch open — no current |

There are no moving parts: the "switch" is a thin channel in the silicon that appears or disappears under the gate, and it changes state in a few picoseconds. Real transistors are analog devices with leakage, resistance and capacitance. For everything on this pathway, though, *a switch controlled by a voltage* is the right mental model. Engineers who design with gates work at that level every day.

## CMOS: pairing the two flavours

One switch on its own can only pass a signal or block it. The trick that makes modern chips possible is to pair the two flavours so they always do opposite things. Put a p-type transistor between the output and the supply, and an n-type between the output and ground, and drive both gates from the same input:

- input = 0 → the p-type is closed, the n-type is open → the output is connected to the supply → **output = 1**;
- input = 1 → the p-type is open, the n-type is closed → the output is connected to ground → **output = 0**.

That two-transistor circuit is an **inverter**: it flips a bit. Logic built from complementary pairs like this is called <dfn id="c-cmos">CMOS</dfn> (complementary metal-oxide-semiconductor), and essentially every digital chip made today uses it. Flip the input below and watch which switch closes.

<figure class="plate"><div class="fig" data-fig="inverter"><noscript>A CMOS inverter: a p-type transistor between the supply and the output, an n-type transistor between the output and ground, both controlled by the input. Input 0 connects the output to the supply (1); input 1 connects it to ground (0).</noscript></div><figcaption><b>Two switches, one inverter.</b> Exactly one of the two is closed at any time, so the output is always firmly connected to either the supply or ground — never both, never neither.</figcaption></figure>

CMOS has one property you will need again in Step 8. Because exactly one of the two switches is closed in a steady state, no current flows straight from the supply to ground. A CMOS circuit spends most of its energy at the moment it *switches*, when wires charge and discharge. A chip that is busy flipping bits gets hot; a chip whose bits sit still mostly doesn't.

<aside class="side"><span class="sk">why "complementary"</span>The p-type network and the n-type network are complements: whenever one conducts, the other doesn't. Step 2 builds every logic gate this way.</aside>

## From one switch to billions: the die

Transistors are made side by side on the surface of a thin slice of very pure silicon, with layer upon layer of tiny copper wires above them connecting them up. One finished rectangle of silicon carrying a complete circuit is a <dfn id="c-die">die</dfn>. You will also hear it called an integrated circuit (IC), or just "the chip". (Strictly, "chip" sometimes means the die together with its protective package, which comes in Step 13.)

The numbers are hard to picture. NVIDIA's H100 GPU, for example, is a single die of 814 mm², a bit under 3 cm on a side, carrying 80 billion transistors (NVIDIA, 2022). Every one of them is an n-type or p-type switch like the ones above.

## Process nodes: "7 nm", "5 nm", "3 nm"

Chips are manufactured by specialist factories using a particular generation of manufacturing technology, called a <dfn id="c-process-node">process node</dfn>. Nodes are named with a number of nanometres: 28 nm, 7 nm, 5 nm, 3 nm. Smaller numbers are newer. The name is a marketing label, not a length you could measure on the chip, but the trend it labels is real. Each new node packs more transistors into a square millimetre and switches them with less energy.

How much more? Chapter 7 estimates the area of a basic logic gate at about 0.8 µm² in an open 45 nm library and about 0.03 µm² at 5 nm. That is roughly 25 times more logic in the same area. It is why a design moved to a newer node gets smaller, faster or cooler, and also more expensive per wafer, as Step 10 will show.

<div class="recap"><span class="rk">So far</span>
<ol>
<li>A <b>bit</b> is 0 or 1; on a chip it is a low or high voltage on a wire.</li>
<li>A <b>transistor</b> is a switch controlled by the voltage on its gate. n-type closes on 1, p-type closes on 0.</li>
<li><b>CMOS</b> pairs them so the output is always driven to exactly 0 or 1 — and power is spent mostly when bits change.</li>
<li>A <b>die</b> is one piece of silicon with billions of transistors and the wires between them.</li>
<li>A <b>process node</b> is the manufacturing generation; newer nodes give more transistors per mm².</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“It’s the same <b data-t="die">die</b> size on the new <b data-t="process-node">node</b>, but we fit about twice the <b data-t="transistor">transistors</b>. Nothing exotic — plain <b data-t="cmos">CMOS</b>; every <b data-t="bit">bit</b> is still just a wire sitting at 0 or at the supply.”</p><span class="oh-who">— a process engineer, summarizing the roadmap</span></div>

## Key Takeaways

- Everything digital reduces to bits, and a bit on a chip is a voltage on a wire: near 0 V for 0, near the supply (≈ 0.7 V) for 1.
- A transistor is a voltage-controlled switch. n-type conducts when its gate is 1; p-type conducts when its gate is 0.
- CMOS pairs the two so every output is actively driven to 0 or 1. The simplest CMOS circuit, the inverter, uses two transistors.
- CMOS spends energy mainly when signals switch. Keep this in mind; it becomes "dynamic power" in Step 8.
- A die is a single piece of silicon with billions of transistors and many layers of wiring; a process node is the manufacturing generation it was made in.

## Check Yourself

<details class="check"><summary>Why do chips use two voltage levels rather than, say, ten?</summary><p>Two levels can be told apart reliably even with noise: anything near the bottom reads as 0 and anything near the top as 1. With ten levels, small disturbances would change the value, and errors would multiply across billions of signals.</p></details>
<details class="check"><summary>In the inverter, what happens if the input is 1?</summary><p>The n-type transistor (closed on 1) connects the output to ground and the p-type (open on 1) disconnects it from the supply, so the output is 0. The inverter flips 1 to 0.</p></details>
<details class="check"><summary>Why does a CMOS circuit use little power when its inputs don't change?</summary><p>In a steady state, one of each complementary pair is open, so there is no direct path from the supply to ground. Energy is spent mainly while outputs change, charging and discharging the wires.</p></details>
<details class="check"><summary>Is a "5 nm" transistor 5 nm long?</summary><p>No. The node name is a label for a manufacturing generation, not a physical dimension. What does hold is that newer nodes fit more transistors per mm² and switch them with less energy.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>One switch can only pass or block. In Step 2 we wire a few switches together so that the output of one circuit controls the next. A handful of transistors then compute AND, OR, XOR and more: the <i>logic gates</i> that every later step is built from.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| CMOS VLSI Design: A Circuits and Systems Perspective, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | The transistor as a switch; complementary CMOS; the inverter |
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Logic levels and noise margins; nMOS and pMOS switch models |
| Digital Integrated Circuits, 2nd ed. | Rabaey, Chandrakasan & Nikolić, 2003 | ISBN 978-0130909961 | Why CMOS power is dominated by switching |
| NVIDIA H100 Tensor Core GPU Architecture (whitepaper) | NVIDIA, 2022 | [resources.nvidia.com](https://resources.nvidia.com/en-us-tensor-core) | 80 billion transistors on an 814 mm² die (vendor figure) |
| Gate areas by node (this guide, Chapter 7) | divine-benevolence, 2026 | [07_gate_count_and_area](07_gate_count_and_area.md) | NAND2 area ≈ 0.8 µm² at 45 nm vs ≈ 0.03 µm² at 5 nm (estimates) |
