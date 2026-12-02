---
title: "Step 2 — Gates: Computing With Switches"
description: "Pathway step 2. A few transistors wired together compute a fixed function of bits: a logic gate. Truth tables, why NAND alone can build anything, combinational logic as a pure function, propagation delay, and the multiplexer."
---

[← Back to Contents](./README.md)

# Gates: Computing With Switches

> **The one-sentence version:** Wire a few transistors so that some inputs switch an output, and you get a logic gate, a tiny circuit that computes a fixed function of one or two bits. Networks of gates can compute *any* function of bits, but each gate takes a little time to respond, and those delays add up.

{% include stepkit.html %}

In Step 1 the <span class="term" data-t="cmos">CMOS</span> inverter turned a 1 into a 0 and a 0 into a 1. That is already a computation: the output is a function of the input. This step adds more transistors to get more interesting functions, then shows how to combine them.

## A gate from four transistors

Take two p-type <span class="term" data-t="transistor">transistors</span> side by side (in *parallel*) between the supply and the output. Take two n-type transistors one after the other (in *series*) between the output and ground. Drive one transistor of each kind from input A and the other from input B.

- The series n-type pair connects the output to ground only when **both** A and B are 1.
- In every other case at least one p-type transistor is closed, so the output is connected to the supply.

The output is 0 only when both inputs are 1. That circuit is a **NAND** gate ("not-AND"). A <dfn id="c-logic-gate">logic gate</dfn> is any small circuit like this: a handful of transistors that computes a fixed function of one or two input <span class="term" data-t="bit">bits</span>. The common ones have names:

- **NOT** flips its input (the inverter, 2 transistors);
- **AND** gives 1 only if both inputs are 1;
- **OR** gives 1 if either input is 1;
- **NAND** and **NOR** are AND and OR followed by NOT;
- **XOR** ("exclusive or") gives 1 if the inputs differ.

## Truth tables

The cleanest way to describe a gate is to list its output for every possible input. That list is a <dfn id="c-truth-table">truth table</dfn>. Two input bits have 2 × 2 = 4 combinations, so a two-input gate's truth table has four rows:

| A | B | AND | OR | NAND | XOR |
|---|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 1 | 0 |
| 0 | 1 | 0 | 1 | 1 | 1 |
| 1 | 0 | 0 | 1 | 1 | 1 |
| 1 | 1 | 1 | 1 | 0 | 0 |

With n input bits there are 2ⁿ rows. Here is a useful thought for later: a truth table *is* the function. If you store the right column in a tiny memory and use the inputs as the row number, you have built the gate without designing it. Step 9 shows that FPGAs work exactly this way.

Toggle the inputs below and watch all the gates answer at once.

<figure class="plate"><div class="fig" data-fig="gatezoo"><noscript>Seven logic gates — NOT, AND, OR, NAND, NOR, XOR and a multiplexer — with their outputs for inputs A and B.</noscript></div><figcaption><b>The gate gallery.</b> Every gate sees the same A and B and answers at the same time. The last tile, the mux, uses a third input S to choose between A and B.</figcaption></figure>

## NAND can build anything

A remarkable fact: NAND gates alone can build every other gate.

- Tie both inputs of a NAND together and it becomes a NOT.
- A NAND followed by a NOT is an AND.
- Put NOTs on both inputs of a NAND and you get OR. (This is De Morgan's law: "not (not A and not B)" is "A or B".)

And with NOT, AND and OR you can write down any truth table, by OR-ing together one AND term for each row whose output is 1. So any function of bits whatsoever can be built from NAND gates. Claude Shannon showed in 1938 that switching circuits and Boolean algebra are the same mathematics, and chip design has rested on it ever since. Step 7 uses this fact to define the unit chip designers measure size in: the area of one two-input NAND.

## Combinational logic: a pure function of the inputs

Now connect gates into a network, with the output of some gates driving the inputs of others. As long as no signal loops back to an earlier gate, the network's outputs depend **only on its present inputs**. Change the inputs, and after a short moment the outputs settle to the new answer. Change them back, and the old answer returns. The network has no memory of what happened before.

A network like this is called <dfn id="c-combinational">combinational logic</dfn>. Two examples:

- **Is a 4-bit number zero?** OR all four bits together and invert the result: 1 only if every bit is 0.
- **Are two 4-bit numbers equal?** XOR each pair of matching bits (1 where they differ), then check that all four XOR outputs are 0.

Comparators, adders and multipliers are bigger examples of the same thing. The next step builds those.

<div class="callout ml"><span class="ct">ML brain</span>Combinational logic is a <b>pure function</b>: no state, no side effects, same output for the same input every time. A truth table is that function written as a lookup over its whole input domain. That's practical only because the domain is tiny: 2 inputs give 4 rows, 8 give 256. Your activation functions are pure functions too. Step 15 shows how hardware often implements them as exactly such tables.</div>

## Gates take time: propagation delay

When an input changes, the output doesn't change instantly. The transistors' channels have to form or vanish, and the wire to the next gate has to charge or discharge. The time from an input changing to the output settling is the <dfn id="c-prop-delay">propagation delay</dfn>. On a modern node it is on the order of ten picoseconds for a simple gate driving a short wire, and more for a gate driving a long wire or many other gates.

Delays **add up along a chain**. A signal that has to pass through ten gates in a row takes about ten gate delays to settle. Take the "are two 32-bit numbers equal?" circuit: one layer of XORs, then a tree of ORs that combines 32 results pairwise (16, 8, 4, 2, 1), then a NOT. That is 1 + 5 + 1 = 7 gates deep. The output is valid seven gate delays after the inputs change, and not before.

Hold on to this idea. In Step 8, the longest chain of gate delays in a design decides how fast its clock can tick.

## The multiplexer: choosing between inputs

One more combinational circuit is so common that it has its own name. A <dfn id="c-mux">multiplexer</dfn>, or **mux**, has two data inputs A and B and a select input S. When S is 0 it passes A through; when S is 1 it passes B. In gates: (A AND NOT S) OR (B AND S).

Muxes are how hardware makes decisions. "If this is the first number, start the sum from zero, otherwise keep adding" becomes a mux whose select line says "first number". Wider muxes pick one of 4, 8 or more inputs. A chip contains them by the million.

<aside class="side"><span class="sk">ML twin</span>A mux is <code>torch.where(S, B, A)</code>, computed for every element at once and with no branching, because both inputs are always present on wires.</aside>

<div class="recap"><span class="rk">So far</span>
<ol>
<li>A few transistors make a <b>logic gate</b>: NOT, AND, OR, NAND, NOR, XOR.</li>
<li>A <b>truth table</b> lists a function's output for every input; it <i>is</i> the function.</li>
<li>NAND alone can build every gate, so any function of bits can be built.</li>
<li>Networks of gates without feedback are <b>combinational logic</b>: pure functions of their present inputs.</li>
<li>Each gate has a <b>propagation delay</b>; delays add along a chain.</li>
<li>A <b>mux</b> selects one of its inputs according to a select bit.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“That block is pure <b data-t="combinational">combinational</b> — a comparator, a few <b data-t="logic-gate">gates</b> and a wide <b data-t="mux">mux</b>. I checked its <b data-t="truth-table">truth table</b> exhaustively; the only worry is the <b data-t="prop-delay">delay</b> through that long chain.”</p><span class="oh-who">— an RTL designer, at the whiteboard</span></div>

## Key Takeaways

- A logic gate is a few transistors computing a fixed function of one or two bits. A NAND takes four transistors.
- A truth table lists the output for all 2ⁿ input combinations; storing the table is a way to implement the function.
- NAND is universal, so every digital function can be built from it.
- Combinational logic, meaning gates wired without feedback, is a pure function: its outputs depend only on its present inputs.
- Every gate has a propagation delay; the delay of a circuit is the sum along its longest chain of gates.
- A multiplexer selects between inputs and is how hardware implements "if".

## Check Yourself

<details class="check"><summary>How many rows does the truth table of a 3-input function have?</summary><p>2³ = 8. In general, n inputs give 2ⁿ rows, which is why truth tables are only practical for small n.</p></details>
<details class="check"><summary>How do you make a NOT gate from a NAND gate?</summary><p>Tie both inputs together. NAND(A, A) = NOT(A AND A) = NOT A.</p></details>
<details class="check"><summary>A circuit's output depends on whether a button was pressed a minute ago. Is it combinational?</summary><p>No. Combinational logic depends only on its present inputs; remembering the past needs memory, which is the subject of Step 4.</p></details>
<details class="check"><summary>One circuit is 4 gates deep, another is 12 gates deep. Which can produce a valid answer sooner after its inputs change?</summary><p>The 4-gate-deep one: its output settles after about four gate delays, the other after about twelve, assuming similar gates and wires.</p></details>
<details class="check"><summary>Write a mux in terms of AND, OR and NOT.</summary><p>out = (A AND NOT S) OR (B AND S). When S = 0 the first term passes A; when S = 1 the second passes B.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>Gates work on single bits, but your model works on numbers. Step 3 writes numbers in binary and builds the circuits that add and multiply them. The result is the multiply-accumulate unit, where every operation in a neural network ends up.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| A Symbolic Analysis of Relay and Switching Circuits | Shannon, Trans. AIEE, 1938 | doi:10.1109/T-AIEE.1938.5057767 | Switching circuits as Boolean algebra |
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Gates, truth tables, De Morgan, combinational logic, multiplexers |
| The Elements of Computing Systems, 2nd ed. (Nand2Tetris) | Nisan & Schocken, 2021 | ISBN 978-0262539807 | Building every gate from NAND |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | The CMOS NAND (series n-type, parallel p-type); gate delay |
