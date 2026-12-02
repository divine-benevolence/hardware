---
title: "Step 4 — Memory & the Clock: Flip-flops and Registers"
description: "Pathway step 4. Gates wired in a loop remember a bit (a latch); a clock tells every memory when to update; a flip-flop captures its input only at the clock's rising edge; a register is a row of flip-flops; sequential logic is logic plus registers; and the MAC finally gets its accumulator."
---

[← Back to Contents](./README.md)

# Memory & the Clock: Flip-flops and Registers

> **The one-sentence version:** Feed a gate's output back into its own input and the loop remembers a bit. Add a clock, a steady square wave that tells every memory element *when* to take in a new value, and you get flip-flops and registers: the parts that let a circuit keep a running total from one step to the next.

{% include stepkit.html %}

Step 3 ended with a problem. A <span class="term" data-t="mac">MAC</span> must keep its running total between one multiply and the next, but <span class="term" data-t="combinational">combinational logic</span> forgets the moment its inputs change. This step builds memory, and then the clock that keeps all the memory in step.

## Memory from a loop

Every circuit in Step 2 was drawn without loops: signals flowed from inputs to outputs and stopped. Break that rule on purpose. Take two NOR gates and connect each one's output to one of the other's inputs. Now the circuit can sit in one of two stable states, Q = 1 or Q = 0, and **it stays there by itself**, because each gate's output holds the other gate in place.

Give each gate one free input, called SET and RESET. Pulsing SET to 1 forces the loop to Q = 1; pulsing RESET forces Q = 0. When both go back to 0, the loop keeps whatever it was last told. That is one bit of memory, made entirely of gates. A memory element like this is a <dfn id="c-latch">latch</dfn>.

<figure class="plate"><div class="fig" data-fig="latch"><noscript>A set-reset latch: two NOR gates, each output feeding the other's input. Pulsing SET makes Q = 1; pulsing RESET makes Q = 0; with both at 0 the loop holds its value.</noscript></div><figcaption><b>Memory is a loop.</b> Pulse SET or RESET and then let go: the output stays where you put it, held only by the two gates holding each other.</figcaption></figure>

## The clock: when to remember

A chip has millions of memory elements, and the logic between them needs time to settle (that is the <span class="term" data-t="prop-delay">propagation delay</span> from Step 2). If every memory element took in a new value whenever its input changed, half-finished results would race through the circuit and nothing would be predictable.

The solution is to agree on a common moment. A <dfn id="c-clock">clock</dfn> is a signal that flips between 0 and 1 forever at a fixed rate. It is a square wave, delivered to every memory element on the chip. Memory elements update only at one particular instant of each wave, the **rising edge** when the clock goes from 0 to 1. Between edges they hold still, and the logic between them has time to settle.

The clock's rate is its frequency. At 1 GHz the clock ticks a billion times a second, so one period lasts 1 nanosecond. One period of the clock is a <dfn id="c-cycle">cycle</dfn>, and hardware people measure time in cycles: "the multiply takes three cycles", "the result appears 12 cycles later". A cycle count only becomes seconds once you know the clock frequency.

<div class="callout ml"><span class="ct">ML brain</span>The clock is like the step counter of a training loop. Nothing in the model changes in the middle of a step; at the end of each step, every parameter updates at once, from values computed during the step. A chip runs the same rhythm a billion times a second.</div>

## The flip-flop: capture at the edge

A latch follows its input for as long as it is enabled. What we want instead is a memory element that **captures its input at the rising edge, and only then**. Two latches in a row, enabled on opposite halves of the clock, do exactly that: the first follows the input while the clock is low, and the second passes the captured value out when the clock rises.

That edge-triggered element is a <dfn id="c-flop">flip-flop</dfn>, or "flop". It has a data input D, a clock input, and an output Q:

- at each rising edge, Q becomes whatever D was just before the edge;
- for the rest of the cycle, Q holds that value, whatever D does.

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"clk","wave":"0.1.0.1.0.1.0.1."},{"name":"D","wave":"0..1....0..1...."},{"name":"Q","wave":"x.0...1...0...1."}],"cw":26,"marks":[{"at":2,"t":"edge"},{"at":6,"t":"edge"},{"at":10,"t":"edge"},{"at":14,"t":"edge"}]}'></div><figcaption><b>A flip-flop only looks at D at the rising edge.</b> D can change at any time; Q changes only at an edge, to whatever D was just before it, and then holds for a whole cycle.</figcaption></figure>

## Registers: a number's worth of flip-flops

One flip-flop holds one <span class="term" data-t="bit">bit</span>. Put n of them side by side on the same clock and they hold an n-bit number. That group is a <dfn id="c-register">register</dfn>, and its width is just a <span class="term" data-t="bit-width">bit-width</span> like any other: a 32-bit register is 32 flip-flops.

Circuits made of combinational logic *and* registers are called <dfn id="c-sequential">sequential logic</dfn>, because their outputs depend on the sequence of past inputs (through what the registers hold), not only on the present ones.

The rule that makes sequential logic predictable is simple. **At each edge, every register captures what its logic computed from the values before the edge — all registers at once.** This is the most important idea in this step, and it differs from how software runs. Here it is in Python, with two registers wired to take each other's value:

```python
# Registers all capture at the same clock edge, from values computed before that edge.
# Two registers wired to take each other's value therefore swap cleanly on every edge.
state = {"a": 1, "b": 2}

def next_values(s):            # the combinational logic: reads only the current register values
    return {"a": s["b"], "b": s["a"]}

for edge in range(1, 4):
    state = next_values(state)  # the clock edge: every register updates at once
    print("after edge", edge, state)

# A program that runs one line at a time does something different. Hardware does NOT do this:
a, b = 1, 2
a = b
b = a
print("one line at a time:", {"a": a, "b": b})
```

```text
after edge 1 {'a': 2, 'b': 1}
after edge 2 {'a': 1, 'b': 2}
after edge 3 {'a': 2, 'b': 1}
one line at a time: {'a': 2, 'b': 2}
```

The hardware swaps the two values on every edge. The line-by-line program loses one of them. Keep this difference in mind: in Step 6 it becomes a rule of the language engineers use to describe hardware.

## The MAC gets its memory: the accumulator

Now the MAC from Step 3 is complete. Its running total lives in a register, and at every clock edge the register takes in *its own old value plus the new product*. A register used this way, to build up a sum one term per cycle, is an <dfn id="c-accumulator">accumulator</dfn>. Its output feeds back into the adder, and the clock decides when each step happens:

- between edges, the multiplier and adder compute *acc + w·x* from the current values;
- at the edge, the accumulator register takes in that sum, and the next pair (w, x) arrives.

How wide must the accumulator be? An INT8 × INT8 product needs 16 bits. Each time you add up twice as many products, the sum can need one more bit. Summing 1,024 products (2¹⁰) can need 16 + 10 = 26 bits. That is why INT8 hardware almost always accumulates in 32 bits, and why "the accumulator width" is a question you'll hear asked.

Step through it yourself: the logic shows the next value immediately, but the register only changes when you tick.

<div class="lab" data-lab="tick" id="lab-tick"><noscript>Interactive MAC: tick the clock to step through the dot product [2,1,3,1]·[1,2,3,1] = 14.</noscript></div>

<aside class="side"><span class="sk">reset</span>Registers power up holding random values, so designs also have a <b>reset</b> input that forces registers to a known value (often 0) before work begins.</aside>

<div class="recap"><span class="rk">So far</span>
<ol>
<li>A loop of gates holds a bit: a <b>latch</b>.</li>
<li>A <b>clock</b> is a square wave that tells memory when to update; one period is a <b>cycle</b>.</li>
<li>A <b>flip-flop</b> captures its input at the rising edge and holds it for a cycle.</li>
<li>A <b>register</b> is n flip-flops holding an n-bit number.</li>
<li><b>Sequential logic</b> = combinational logic + registers; all registers update together at each edge.</li>
<li>The MAC's running total lives in an <b>accumulator</b> register, wider than its inputs.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="accumulator">accumulator</b> is a 32-bit <b data-t="register">register</b> — 32 <b data-t="flop">flops</b> on the 1 GHz <b data-t="clock">clock</b> — so it updates once per <b data-t="cycle">cycle</b>. Everything in front of it is <b data-t="combinational">combinational</b>; that register is what makes the block <b data-t="sequential">sequential</b>. And no <b data-t="latch">latches</b>, please — edge-triggered only.”</p><span class="oh-who">— a design lead, reviewing a MAC block</span></div>

## Key Takeaways

- Feedback turns gates into memory: a latch holds a bit because its two gates hold each other.
- The clock is a square wave delivered to every memory element; at 1 GHz one cycle is 1 ns, and hardware time is counted in cycles.
- A flip-flop captures its input at the rising clock edge and holds it for the whole cycle; a register is n flip-flops.
- Sequential logic is combinational logic plus registers. At each edge every register updates at once, from values computed before the edge.
- A MAC's running total lives in an accumulator register that must be wider than its inputs (16 bits per INT8 product plus about log₂ of the number of terms), so 32 bits is typical.

## Check Yourself

<details class="check"><summary>Why can't combinational logic alone compute a dot product of 1,000 terms one pair at a time?</summary><p>It has no memory: its outputs depend only on present inputs. The running total from earlier pairs has to be stored somewhere between steps, which needs a register.</p></details>
<details class="check"><summary>A design runs at 500 MHz and an operation takes 40 cycles. How long is that?</summary><p>One cycle is 1 / 500 MHz = 2 ns, so 40 cycles are 80 ns.</p></details>
<details class="check"><summary>D changes three times between two rising edges. What does the flip-flop's Q show during the next cycle?</summary><p>Only the value D had just before the next rising edge. Changes between edges are ignored.</p></details>
<details class="check"><summary>Register A should get B's value and B should get A's at the same edge. Does that work in hardware?</summary><p>Yes. Both registers capture at the same edge from values computed before it, so they swap cleanly. A line-by-line program would overwrite one value first.</p></details>
<details class="check"><summary>How many bits can a sum of 4,096 INT8 × INT8 products need?</summary><p>16 bits for each product plus log₂ 4096 = 12 bits of growth: 28 bits. A 32-bit accumulator holds it.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>You now have every physical part a digital chip uses: gates that compute and flip-flops that remember, kept in step by a clock. Step 5 shows that every chip, from a MAC to a GPU, is one picture made of these parts. That picture has a name you have heard in meetings: <i>RTL</i>.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Latches, flip-flops, registers, synchronous sequential logic |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | Flip-flops built from two latches; clocking |
| Clocks, registers & pipelines (this guide, Chapter 4) | divine-benevolence, 2026 | [04_clocks_registers_pipelines](04_clocks_registers_pipelines.md) | The edge-triggered rhythm, shown as waveforms |
| Python 3 | Python Software Foundation | [python.org](https://www.python.org/) | Runs the simultaneous-update example printed above |
