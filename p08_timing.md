---
title: "Step 8 — Timing: How Fast Can It Tick?"
description: "Pathway step 8. The slowest register-to-register path, the critical path, sets the fastest clock; slack measures each path's margin; timing closure is making every path fit; pipelining buys clock speed with latency; latency versus throughput; dynamic and leakage power; clock gating; and crossing between clock domains."
---

[← Back to Contents](./README.md)

# Timing: How Fast Can It Tick?

> **The one-sentence version:** Between two registers, a signal must ripple through every gate in its path before the next clock edge, so the slowest such path sets the fastest possible clock. Cutting long paths with extra registers (pipelining) lets the clock run faster at the cost of latency, and every tick of that faster clock costs power.

{% include stepkit.html %}

Step 7 measured the MAC's size. The netlist fixes one more number, its speed, because every <span class="term" data-t="logic-gate">gate</span> in it has a <span class="term" data-t="prop-delay">propagation delay</span> (Step 2) and every <span class="term" data-t="register">register</span> captures only at a <span class="term" data-t="clock">clock</span> edge (Step 4). This step puts those two facts together.

## One cycle of work

Follow a value through one stage of a design:

1. At a rising edge, register A takes in a new value. Its output changes a few picoseconds later; this is the flip-flop's *clock-to-output* delay.
2. The new value ripples through the combinational logic between A and B. Every gate on the way adds its delay.
3. The result must reach register B a little **before** the next rising edge, so B can capture it reliably. That margin is B's *setup time*.

So the clock period can be no shorter than clock-to-output + logic delay + setup time. If it is shorter, register B captures a half-computed value and the chip computes garbage.

A design has millions of register-to-register paths, and all of them share one clock. The clock can only be as fast as the **slowest** of them allows. That slowest path is the <dfn id="c-critical-path">critical path</dfn>, and its delay sets the maximum clock frequency, f_max = 1 / (slowest path delay).

<figure class="plate"><div class="fig" data-fig="critpath"><noscript>Top: one stage whose slowest path is 3 ns, limiting the clock to about 330 MHz. Bottom: the same logic cut into three stages of about 1 ns each by extra registers.</noscript></div><figcaption><b>The slowest path sets the clock.</b> Above, many paths run between two registers and the 3 ns one wins, so the clock can't tick faster than about 330 MHz. Below, two extra registers cut the work into three 1 ns stages.</figcaption></figure>

## Slack and timing closure

Engineers don't measure path delays on silicon. A *static timing analysis* tool adds up the library's published delay for every cell and wire on every path, and compares each path with the target clock period. The margin left over is the path's <dfn id="c-slack">slack</dfn>: the time required minus the time actually taken.

- **Positive slack**: the path finishes with time to spare.
- **Negative slack**: the path is too slow for the target clock. It's a *timing violation*, and the chip would fail at that speed.

Getting every path to zero or positive slack at the target clock is <dfn id="c-timing-closure">timing closure</dfn>. It is an iterative grind: re-run <span class="term" data-t="synthesis">synthesis</span> with tighter goals, use bigger and faster cells, restructure logic, move cells closer together (Step 10), and when nothing else works, change the RTL. "The block doesn't close at 1.2 GHz" is one of the most common sentences in a chip project.

## Pipelining: more registers, faster clock

If a path is too long, cut it. Insert a register in the middle of the logic, and one long path becomes two short ones, each with a whole clock period to finish. Splitting work into stages separated by registers is called a <dfn id="c-pipeline">pipeline</dfn>. The MAC picture in Step 5 already had one extra register between the multiplier and the adder, for exactly this reason.

Pipelining is not free:

- every cut adds a bank of flip-flops, which means more area and more power;
- each stage still pays the fixed clock-to-output and setup overhead, so cutting a path into very many stages brings diminishing returns;
- each result now takes more cycles to come out the other end.

Try it. Watch f_max rise and then flatten as the register overhead starts to dominate:

<div class="lab" data-lab="pipeline" id="lab-pipeline"><noscript>Interactive pipelining: logic delay, number of stages and register overhead give the clock period, f_max, latency and extra flip-flops.</noscript></div>

## Latency and throughput

That last cost needs two words to describe precisely. <dfn id="c-latency">Latency</dfn> is how many cycles (or nanoseconds) pass between an input going in and its result coming out. A three-stage pipeline has a latency of three cycles.

<dfn id="c-throughput">Throughput</dfn> is how many results come out per cycle once the pipeline is full. A pipeline accepts a new input every cycle, and each stage works on a different input at the same time, so its throughput is one result per cycle however many stages it has. Pipelining raises latency in cycles but, by raising the clock, raises throughput in results per *second*.

<div class="callout ml"><span class="ct">ML brain</span>You know this trade from serving: time to first token is latency, tokens per second is throughput. Pipeline parallelism across GPUs works the same way: more stages and micro-batches keep every device busy and raise throughput, but each request passes through every stage, so its latency grows.</div>

## Speed costs power

Recall from Step 1 that <span class="term" data-t="cmos">CMOS</span> spends energy mainly when signals switch. A chip's <dfn id="c-power">power</dfn>, its energy use per second in watts, has two parts:

- **Dynamic power** ≈ activity × capacitance × voltage² × clock frequency. Every wire that flips charges or discharges a little capacitance. Double the clock and you double the flips per second. Raising the voltage makes gates faster but costs its *square*.
- **Leakage power**: real transistors are not perfect switches, and a little current trickles through even when they are "off". It flows whether or not anything is computing.

Power is also how you compare operations. Horowitz (ISSCC 2014), at 45 nm, measured about 0.03 pJ for an 8-bit add, 0.2 pJ for an 8-bit multiply and 3.7 pJ for a 32-bit floating-point multiply. That is another reason INT8 hardware is attractive.

The cheapest switching is the switching that never happens. **Clock gating** turns off the clock to registers that have nothing to do this cycle: their outputs stay put, nothing downstream flips, and their dynamic power drops to almost nothing. <dfn id="c-clock-gating">Clock gating</dfn> is inserted mostly by tools and is the most common power-saving technique in digital design.

## More than one clock

Not everything on a chip runs at the same speed. A CPU might run at 2 GHz, an accelerator at 1 GHz and a memory interface at its own rate. Each group of registers sharing one clock is a *clock domain*. A signal that passes from one domain to another arrives at a moment unrelated to the receiving clock's edges. If it changes right at an edge, the receiving flip-flop can briefly settle to neither 0 nor 1, a failure called *metastability*.

Moving data safely between domains is <dfn id="c-cdc">clock-domain crossing</dfn> (CDC). It uses special synchronizer flip-flops for single bits and small dual-clock queues (FIFOs) for data. CDC bugs are rare, intermittent and hard to reproduce, so they get their own dedicated checking tools.

<div class="recap"><span class="rk">So far</span>
<ol>
<li>Clock period ≥ clock-to-output + logic delay + setup; the slowest path is the <b>critical path</b>.</li>
<li><b>Slack</b> = required − actual time; negative slack is a violation; making all paths fit is <b>timing closure</b>.</li>
<li>A <b>pipeline</b> cuts long paths with registers: faster clock, more flip-flops, more <b>latency</b>, same <b>throughput</b> per cycle.</li>
<li><b>Power</b> = dynamic (∝ activity × C × V² × f) + leakage; <b>clock gating</b> saves dynamic power.</li>
<li>Signals between clock domains need <b>CDC</b> synchronizers.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="critical-path">critical path</b> runs through the multiplier: we have negative <b data-t="slack">slack</b> at 1.2 GHz, so <b data-t="timing-closure">timing closure</b> needs one more <b data-t="pipeline">pipeline</b> stage. That’s one more <b data-t="cycle">cycle</b> of <b data-t="latency">latency</b>, but <b data-t="throughput">throughput</b> stays one result per cycle. Also, <b data-t="clock-gating">clock-gate</b> the idle lanes — <b data-t="power">power</b> is already over budget — and get the <b data-t="cdc">CDC</b> into the memory interface’s clock reviewed.”</p><span class="oh-who">— a design lead, after the first timing run</span></div>

## Key Takeaways

- Every register-to-register path must finish within one clock period; the slowest path (the critical path) sets f_max.
- Static timing analysis reports each path's slack; timing closure means removing all negative slack at the target clock.
- Pipelining inserts registers to shorten paths, buying clock speed with flip-flops, power and latency.
- Latency is cycles per result; throughput is results per cycle. A full pipeline delivers one result per cycle whatever its depth.
- Dynamic power scales with activity, capacitance, V² and frequency; leakage flows regardless. Clock gating stops idle registers from switching.
- Different clock domains need careful CDC logic to avoid metastability.

## Check Yourself

<details class="check"><summary>A path has 0.05 ns clock-to-output, 0.85 ns of logic and 0.05 ns setup. What is the fastest clock it allows?</summary><p>The period must be at least 0.95 ns, so f_max ≈ 1 / 0.95 ns ≈ 1.05 GHz.</p></details>
<details class="check"><summary>The target clock period is 1.0 ns and a path takes 1.1 ns. What is its slack, and what could fix it?</summary><p>−0.1 ns, a violation. Fixes: faster or larger cells, restructured logic, shorter wires through better placement, or a pipeline register in the middle of the path.</p></details>
<details class="check"><summary>A 5-stage pipeline runs at 1 GHz. What are its latency and throughput?</summary><p>Latency 5 cycles = 5 ns; throughput 1 result per cycle = 10⁹ results per second once full.</p></details>
<details class="check"><summary>Why does raising the supply voltage to hit a faster clock cost so much power?</summary><p>Dynamic power grows with V² and with f, so a higher voltage at a higher frequency increases power much faster than the speed gain.</p></details>
<details class="check"><summary>Why can't a signal from a 2 GHz domain simply be wired into a 1 GHz register?</summary><p>Its changes are unrelated to the receiving clock's edges, so it can change during the setup window and leave the register metastable. A synchronizer or dual-clock FIFO is needed.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>You can now describe hardware (RTL in Verilog), test it (simulation), size it (synthesis and gate count) and speed it up (timing and pipelining). Step 9 looks at two shortcuts: writing hardware at a higher level than RTL, and running RTL on chips that can be <i>rewired</i> instead of manufactured.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Static Timing Analysis for Nanometer Designs | Bhasker & Chadha, 2009 | ISBN 978-0387938196 | Setup, clock-to-output, slack and critical paths |
| Digital Integrated Circuits, 2nd ed. | Rabaey, Chandrakasan & Nikolić, 2003 | ISBN 978-0130909961 | Dynamic and leakage power; clock gating |
| Computing's Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | doi:10.1109/ISSCC.2014.6757323 | Energy per 8-bit add, 8-bit multiply and FP32 multiply at 45 nm |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | Pipelining; clock domains and synchronizers |
| Clocks, registers & pipelines (this guide, Chapter 4) | divine-benevolence, 2026 | [04_clocks_registers_pipelines](04_clocks_registers_pipelines.md) | The pipeline lab's model and the reference treatment |
