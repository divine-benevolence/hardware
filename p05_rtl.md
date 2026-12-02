---
title: "Step 5 — RTL: The One Picture of Every Chip"
description: "Pathway step 5. Every digital chip is registers, combinational logic between them, and a clock. Describing a design by what each register takes in at the next clock edge is the register-transfer level (RTL). Datapath versus control, finite-state machines, and modules with ports and hierarchy."
---

[← Back to Contents](./README.md)

# RTL: The One Picture of Every Chip

> **The one-sentence version:** Every digital chip, from one MAC to a whole GPU, is the same picture: registers holding values, combinational logic computing between them, and a clock telling every register when to take in its new value. Describing a design as "what each register takes in at the next clock edge" is the **register-transfer level**, the RTL you hear about in every meeting.

{% include stepkit.html %}

The last three steps gave you all the physical parts: <span class="term" data-t="logic-gate">gates</span> that compute, <span class="term" data-t="register">registers</span> that remember, and a <span class="term" data-t="clock">clock</span> that keeps them in step. This step adds no new parts. It adds the way of *seeing* them that the whole hardware industry uses, and it is the reason the word "RTL" appears in Chapter 1 of the field guide on its first line.

## Every chip is one picture

Take any digital design and colour every <span class="term" data-t="flop">flip-flop</span> one colour and every gate another. You will always find the same structure:

1. **Registers** hold the design's state: its inputs, its partial results, its counters.
2. **Clouds of combinational logic** sit between registers. Each cloud reads some register outputs (and maybe chip inputs) and computes values for other registers' inputs.
3. **One clock** goes to every register. At each rising edge, every register takes in what its cloud computed, all at the same moment, and the clouds start computing again from the new values.

That's the whole picture. A MAC is a few registers and two clouds (a multiplier and an adder). A GPU is billions of flip-flops and correspondingly large clouds, but drawn the same way.

<figure class="plate"><div class="fig" data-fig="rtlpic"><noscript>Registers (input, product, accumulator) with combinational logic clouds between them (multiply, add), a mux on the feedback path, a control state machine, and a clock reaching every register.</noscript></div><figcaption><b>The RTL picture of a MAC.</b> Copper boxes are registers; amber clouds are combinational logic; the dashed lines are the clock reaching every register. Click any part.</figcaption></figure>

## Register-transfer level

Because every design has this shape, there's a compact way to describe one. Don't list gates. For each register, say **what value it takes in at the next clock edge**, as a function of the current register values and inputs. For the MAC:

- at each rising edge, the product register takes in w × x;
- at each rising edge, the accumulator takes in accumulator + product (or 0, if a new dot product is starting).

That style of description is the <dfn id="c-rtl">register-transfer level</dfn>, or **RTL**. The name says what it describes: the **transfers** of values into **registers**, cycle by cycle. "Level" means a level of detail. Think of it as a rung on a ladder:

| Level | What it describes | Introduced in |
|---|---|---|
| Your PyTorch model | the maths, with no notion of time or wires | — |
| **RTL** | which register holds what, in every cycle | this step |
| Gates | which gates compute each cloud | Step 2 |
| Transistors | which switches make each gate | Step 1 |

RTL is the highest level that still pins down **exactly what happens in every clock cycle**. That precision is why engineers design at this level and let tools fill in the levels below: turning RTL into gates (Step 7) and the gates into geometry on silicon (Step 10). When someone says "the RTL", they mean the design's source code at this level, the master description of the chip from which everything below is generated.

## Datapath and control

Look at the picture again and you will see two kinds of logic. Some of it carries and transforms the numbers: the input registers, the multiplier, the adder, the accumulator, the mux that picks "keep adding" or "start from zero". Some of it doesn't touch the numbers at all, and only decides what the number-carrying part should do this cycle.

The number-carrying part is the **datapath**; the deciding part is the **control**. Splitting a design into <dfn id="c-datapath">datapath and control</dfn> is the first thing designers do when they read or draw a block. When something breaks, the first question is usually "is it the datapath or the control?"

## Control as a finite-state machine

Control logic usually has to remember where it is in a job: waiting for work, in the middle of a dot product, finished. That memory is a small register holding a *state*, plus combinational logic that decides the next state and drives the datapath's select lines. This structure is a <dfn id="c-fsm">finite-state machine</dfn> (FSM). For the MAC it might be:

| State | What the datapath does this cycle | Next state |
|---|---|---|
| IDLE | nothing; wait for `start` | RUN when `start` is 1 |
| RUN | add one product; count it | DONE after K products |
| DONE | present the accumulator as the result | IDLE |

The FSM is itself just registers and logic, drawn in the same picture. It's a small piece of RTL steering a bigger piece of RTL.

## Modules: blocks with ports

A real chip is far too big to describe as one picture, so RTL is organised into blocks. A <dfn id="c-module">module</dfn> is a named block of RTL with declared **ports**: input wires coming in and output wires going out. Everything inside is hidden behind the ports. A module can contain *instances* of other modules, so designs form a hierarchy:

- a `mac` module has ports `clk`, `w`, `x`, `start` and `acc`;
- a `mac_array` module contains 4,096 instances of `mac`;
- an `npu` module contains the `mac_array`, its memories and its control;
- the top-level `chip` module contains the `npu` and everything else on the die.

<div class="callout ml"><span class="ct">ML brain</span>Modules nest the way <code>nn.Module</code>s do: a block declares its inputs and outputs, contains sub-blocks, and is instantiated many times. The crucial difference is time. In PyTorch, <code>forward()</code> runs your layers one after another. In RTL, every instance of every module runs all the time, all at once, and the clock edge is the only moment anything is updated. There is no call order, only wiring.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li>Every digital design is registers + combinational logic + one clock.</li>
<li><b>RTL</b> describes a design by what each register takes in at the next edge — the level designers work at.</li>
<li>The <b>datapath</b> carries the numbers; the <b>control</b> decides what the datapath does each cycle.</li>
<li>Control is usually a <b>finite-state machine</b>: a state register plus next-state logic.</li>
<li>RTL is organised into <b>modules</b> with ports, nested into a hierarchy.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“I read the <b data-t="rtl">RTL</b> for the MAC <b data-t="module">module</b>. The <b data-t="datapath">datapath</b> is fine — it’s the <b data-t="fsm">FSM</b>: it leaves the <b data-t="accumulator">accumulator</b> <b data-t="register">register</b> enabled for one extra <b data-t="cycle">cycle</b>, so every result picks up one more product.”</p><span class="oh-who">— a verification engineer, reporting a bug</span></div>

## Key Takeaways

- Every digital chip is the same picture: registers, combinational logic between them, and a clock reaching every register.
- RTL (register-transfer level) describes a design by what each register takes in at the next clock edge. It's the highest level that fixes exactly what happens every cycle.
- "The RTL" is the chip's source code at that level; tools generate the gates and the layout from it.
- Designs split into a datapath (registers, arithmetic, muxes carrying the numbers) and control (usually an FSM deciding what the datapath does each cycle).
- RTL is organised into modules with ports, nested into a hierarchy, and every module runs all the time, in parallel.

## Check Yourself

<details class="check"><summary>What do the three words in "register-transfer level" refer to?</summary><p>Registers (where values are held), transfers (values moving into registers through logic at each clock edge), and level (a level of detail: more abstract than gates, more precise than an algorithm).</p></details>
<details class="check"><summary>In the MAC, which parts are datapath and which are control?</summary><p>Datapath: the input and product registers, the multiplier, the adder, the accumulator and the clear/keep mux. Control: the FSM that decides when to clear, when to add, and when the result is ready.</p></details>
<details class="check"><summary>Why do engineers design at RTL rather than at the gate level?</summary><p>RTL fixes exactly what happens in every cycle, which is all the design intent needs, while being far shorter and easier to change than a list of gates. Tools derive the gates and the geometry automatically.</p></details>
<details class="check"><summary>How is a module instance different from calling a function?</summary><p>A function runs when called and then returns. A module instance is a piece of hardware that exists permanently and computes every cycle, in parallel with every other instance.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>We've described the MAC's RTL in English. Real RTL is written in a <i>hardware description language</i>, and the most common one is Verilog. Step 6 writes the MAC in Verilog, runs it in a simulator, and checks that it computes 14.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Synchronous sequential design; finite-state machines; datapath and control |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | Levels of design abstraction; hierarchy |
| Verilog & RTL for ML engineers (this guide, Chapter 3) | divine-benevolence, 2026 | [03_verilog_and_rtl](03_verilog_and_rtl.md) | RTL as registers and the logic between them, at reference depth |
| The abstraction ladder (this guide, Chapter 2) | divine-benevolence, 2026 | [02_abstraction_ladder](02_abstraction_ladder.md) | The full ladder from PyTorch to layout |
