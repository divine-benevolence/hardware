---
title: "Clocks, Registers & Pipelines"
description: "Why chips are synchronous, what a flip-flop does, setup and hold, the critical path that sets the maximum clock, how pipelining trades latency and flip-flops for frequency — simulated in Verilog and computed — plus clock domains, clock gating and the other meaning of ‘register’."
related:
  - { id: chips-flow, why: "Static timing analysis, slack reports and clock-tree synthesis from the physical-design side." }
  - { id: chips-power, why: "Dynamic power, clock gating and DVFS in more depth." }
---

[← Back to Contents](./README.md)

# Clocks, Registers & Pipelines

> **The one-sentence version:** A clock ticks, every register captures its input on the tick, and the logic between two registers must finish before the next tick — so the slowest path sets the clock speed, and adding registers (pipelining) buys speed with latency and area.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“We can’t <b data-t="timing-closure">close timing</b> at 1.2 GHz — the <b data-t="critical-path">critical path</b> runs through the rounding logic in the requantizer, worst <b data-t="slack">slack</b> is −40 ps. Either we add a <b data-t="pipeline">pipeline</b> stage, which is one more cycle of <b data-t="latency">latency</b> and about 4k flops, or we ship at 1 GHz.”</p><span class="oh-who">— a physical-design lead</span></div>

## The clock

Nearly every digital chip is **synchronous**: a clock signal — a square wave delivered to every flip-flop through a carefully balanced clock tree — tells all registers when to capture. Between edges, combinational logic computes; at the edge, results are frozen into registers; then the next cycle begins.

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"clk","wave":"p......"},{"name":"reg A (out)","wave":"=.=.=.=","data":["x0","x1","x2","x3"]},{"name":"logic f(A)","wave":"x=x=x=x","data":["settling…","settling…","settling…"]},{"name":"reg B (out)","wave":"x.=.=.=","data":["f(x0)","f(x1)","f(x2)"]}],"cw":44}'></div><figcaption><b>One cycle of work.</b> Register A changes at an edge; the logic f needs time to settle; register B captures f(A) at the next edge. If f is not done in time, B captures garbage. Hardware people think in this rhythm.</figcaption></figure>

Frequency and period are two views of the same number: **1 GHz ⇔ 1 ns per cycle**. Design reviews talk in cycles (“that layer is 1.2 M cycles”) because cycles are what the RTL controls; multiply by the period to get seconds.

<div class="callout ml"><span class="ct">ML brain</span>The clock is the global step counter of a training loop: all state updates at once, on the tick, and nothing in between is visible. A synchronous chip is a giant, very fast `state = f(state, inputs)`.</div>

## Flip-flops, setup and hold

A **flip-flop** samples its input `D` at the rising edge and holds it on output `Q` until the next edge. Real flip-flops have three timing parameters, and they show up in every timing report:

<div class="facts">
<div><b>t<sub>clk→Q</sub></b><span>after the edge, how long until Q shows the new value</span></div>
<div><b>t<sub>setup</sub></b><span>how long D must be stable <i>before</i> the edge</span></div>
<div><b>t<sub>hold</sub></b><span>how long D must stay stable <i>after</i> the edge</span></div>
</div>

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"clk","wave":"0..1..0..1.."},{"name":"D","wave":"=.x==.....=.","data":["old","new","",""]},{"name":"Q","wave":"=....=......","data":["old","new"]}],"cw":30,"marks":[{"at":2,"t":"setup window"},{"at":3,"t":"edge"},{"at":4,"t":"hold"}]}'></div><figcaption><b>Setup and hold.</b> D must be stable from the setup point until the hold point around the edge. Arriving too late is a <i>setup violation</i> (the clock is too fast for the logic); changing too soon after is a <i>hold violation</i> (a path is too fast, fixed by adding delay).</figcaption></figure>

**Slack** is the margin: required arrival time minus actual arrival time. Positive slack passes; negative slack is a violation. “Worst negative slack −40 ps” means the slowest path misses its deadline by 40 picoseconds.

## The critical path sets the clock

For a path from one register to the next, the cycle must fit everything:

$$T_{clk} \;\ge\; t_{clk\to Q} + t_{logic} + t_{setup} + t_{skew}$$

The path with the largest $t_{logic}$ is the **critical path**, and it alone sets the maximum frequency $f_{max} = 1/T_{clk,min}$. A thousand fast paths do not help if one is slow.

<figure class="plate"><div class="fig" data-fig="critpath"><noscript>Top: one register-to-register stage whose slowest path is 3 ns, giving about 330 MHz. Bottom: the same logic split by two extra registers into three 1 ns stages.</noscript></div><figcaption><b>Cutting the critical path.</b> Inserting registers splits one long path into several short ones, so the clock can run faster — but each result now takes three cycles to come out.</figcaption></figure>

What lives on critical paths in ML accelerators: wide adders at the end of a multiplier tree, carry chains in 32-bit accumulators, rounding and saturation logic after a requantization multiply, wide muxes in front of SRAM, and long wires across a big MAC array.

## Pipelining

**Pipelining** inserts registers into long logic so each stage is short. Throughput stays one result per cycle (at a faster clock), but **latency** grows by one cycle per stage and every stage boundary costs a register for every bit crossing it. Here is a three-stage multiply-add, simulated:

```verilog
// run: iverilog
module pipe3 (input clk, input signed [7:0] a, b, input signed [15:0] c, output reg signed [16:0] y);
  reg signed [7:0]  a1, b1;
  reg signed [15:0] c1, c2, p2;
  always @(posedge clk) begin
    a1 <= a;     b1 <= b;   c1 <= c;      // stage 1: capture inputs
    p2 <= a1 * b1;          c2 <= c1;     // stage 2: multiply (c travels alongside)
    y  <= p2 + c2;                        // stage 3: add
  end
endmodule

module tb;
  reg clk = 0; reg signed [7:0] a = 0, b = 0; reg signed [15:0] c = 0; wire signed [16:0] y;
  pipe3 dut (clk, a, b, c, y);
  integer t;
  initial begin
    for (t = 1; t <= 7; t = t + 1) begin
      a = t; b = 10; c = 100 * t;                 // a new problem every cycle
      #1 clk = 1; #1 clk = 0;
      $display("cycle %0d: in a=%0d b=%0d c=%0d   out y=%0d", t, a, b, c, y);
    end
    $finish;
  end
endmodule
```

```text
cycle 1: in a=1 b=10 c=100   out y=x
cycle 2: in a=2 b=10 c=200   out y=x
cycle 3: in a=3 b=10 c=300   out y=110
cycle 4: in a=4 b=10 c=400   out y=220
cycle 5: in a=5 b=10 c=500   out y=330
cycle 6: in a=6 b=10 c=600   out y=440
cycle 7: in a=7 b=10 c=700   out y=550
```

The first answer, 1·10 + 100 = 110, appears three cycles after its inputs; after that, one finished result arrives every cycle. That is the deal: same throughput per cycle, more cycles of latency, faster cycles.

How far can you push it? Each stage adds register overhead (clock-to-Q plus setup plus skew) that does not shrink:

```python
logic_ns, overhead_ns = 4.0, 0.08          # 4 ns of logic; flip-flop overhead per stage
print("stages  period(ns)  f_max(MHz)  latency(ns)  speed-up  efficiency")
base = 1 / (logic_ns + overhead_ns)
for s in [1, 2, 3, 4, 6, 8, 16]:
    period = logic_ns / s + overhead_ns
    f = 1 / period
    print(f"{s:6d}  {period:10.3f}  {1e3*f:10.0f}  {s*period:11.2f}  {f/base:8.2f}  {f/base/s:9.0%}")
```

```text
stages  period(ns)  f_max(MHz)  latency(ns)  speed-up  efficiency
     1       4.080         245         4.08      1.00       100%
     2       2.080         481         4.16      1.96        98%
     3       1.413         708         4.24      2.89        96%
     4       1.080         926         4.32      3.78        94%
     6       0.747        1339         4.48      5.46        91%
     8       0.580        1724         4.64      7.03        88%
    16       0.330        3030         5.28     12.36        77%
```

Doubling stages roughly doubles the clock at first; by 16 stages the overhead is a quarter of every cycle (0.08 of 0.33 ns) and efficiency has fallen to 77 % — while latency, flip-flop count and power keep growing. Try it:

<div class="lab" data-lab="pipeline" id="lab-pipeline"><noscript>Interactive pipeline calculator: combinational delay, stages, register overhead and width give period, f_max, latency and flip-flop count.</noscript></div>

<div class="rosetta">
<div class="ro-h"><span>In your world</span><span></span><span>In theirs</span></div>
<div class="ro"><div><b>Pipeline parallelism</b>stages on different GPUs, micro-batches in flight</div><i>⇄</i><div><b>Pipelined datapath</b>stages separated by registers, one item per stage per cycle</div></div>
<div class="ro"><div><b>Bubble</b>idle stage while the pipeline fills</div><i>⇄</i><div><b>Pipeline fill / stall</b>cycles before the first result, or when an input is not ready</div></div>
<div class="ro"><div><b>Time to first token vs tokens/s</b></div><i>⇄</i><div><b>Latency vs throughput</b>cycles until a result vs results per cycle</div></div>
</div>

## Clock domains and crossings

Large chips have many clocks: the AP at 2 GHz, the NPU at 1 GHz, the DDR interface at its own rate, always-on logic at a few MHz. A **clock domain** is the set of registers on one clock. Signals that cross between unrelated clocks — a **CDC** — can catch a flip-flop mid-transition and leave it *metastable*, neither 0 nor 1 for a while. The fixes are standard: two-flip-flop synchronizers for single bits, asynchronous FIFOs (with Gray-coded pointers) for data. CDC bugs do not show up reliably in ordinary simulation, so teams run dedicated CDC checking tools.

<div class="callout ml"><span class="ct">ML brain</span>Two clock domains are two processes running at different speeds with no shared tick. You would never let them write a shared variable without a queue; hardware uses an async FIFO for exactly the same reason.</div>

## Clock gating and power

Every clock edge charges and discharges capacitance in every flip-flop it reaches, whether or not the data changed. **Clock gating** stops the clock to registers that have nothing to do — idle MAC lanes, an unused buffer bank — and is one of the cheapest power savings in a chip. Dynamic power scales roughly as $\alpha C V^2 f$ (activity × capacitance × voltage² × frequency), which is why “run slower at lower voltage” (DVFS) saves energy per operation, not just power. Chapter 10 returns to this.

## The other “register”

When a firmware or compiler engineer says *register*, they usually mean a **control/status register** (CSR): a memory-mapped address that configures a block — “write the requant shift to `NPU_PPU_SHIFT` at offset 0x1C”. Same word, different thing: a CSR is implemented with flip-flops, but its meaning is an API. The collection of them is the **register map**, and it is the contract between hardware and software (Chapter 17).

## Key Takeaways

- Synchronous chips update every register on the clock edge; logic between registers must settle within one period.
- Timing = clock-to-Q + logic + setup + skew ≤ period. The critical path sets f<sub>max</sub>; slack is the margin.
- Pipelining splits logic with registers: higher clock, same results per cycle, more latency and more flip-flops; returns diminish as overhead dominates.
- Multiple clocks create domains; crossing them needs synchronizers or async FIFOs.
- Clock gating and lower voltage cut dynamic power (∝ αCV²f).
- “Register” also means a memory-mapped configuration register (CSR) in software conversations.

## Check Yourself

<details class="check"><summary>A path has 0.9 ns of logic, 50 ps clock-to-Q, 30 ps setup and 20 ps skew. Can the block run at 1 GHz?</summary><p>0.9 + 0.05 + 0.03 + 0.02 = 1.0 ns — exactly the 1 ns period, zero slack. In practice it fails sign-off, which requires margin across process, voltage and temperature corners.</p></details>
<details class="check"><summary>The pipelined multiply-add outputs its first result in cycle 3. Why not cycle 1?</summary><p>Inputs are captured in stage 1, multiplied in stage 2 and added in stage 3; each stage waits for a clock edge. Latency equals the number of register stages on the path.</p></details>
<details class="check"><summary>Why does adding the sixteenth pipeline stage help much less than the second?</summary><p>Register overhead is fixed per stage. With 4 ns of logic, 16 stages leave 0.25 ns of logic per stage against 0.08 ns of overhead, so about a quarter of each cycle is overhead; earlier cuts removed large chunks of logic from the cycle.</p></details>
<details class="check"><summary>What is a hold violation, and how is it usually fixed?</summary><p>Data changing too soon after a clock edge — a path that is too fast, typically between flip-flops placed close together with clock skew. It is fixed by inserting delay (buffers) on the fast path, not by slowing the clock.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| CMOS VLSI Design, 4th ed., ch. 10 (Sequential Circuit Design) | Weste & Harris, 2010 | ISBN 978-0321547743 | Flip-flop timing, setup/hold, skew, the timing inequality |
| Static Timing Analysis for Nanometer Designs | Bhasker & Chadha, 2009 | ISBN 978-0387938196 | Slack, critical paths, corners |
| Clock Domain Crossing (CDC) Design & Verification Techniques Using SystemVerilog | Cummings, SNUG 2008 | [sunburst-design.com/papers](http://www.sunburst-design.com/papers/CummingsSNUG2008Boston_CDC.pdf) | Synchronizers and async FIFOs |
| Icarus Verilog | Stephen Williams et al. | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Simulation of the pipelined multiply-add |
| Digital Integrated Circuits, 2nd ed. | Rabaey, Chandrakasan & Nikolić, 2003 | ISBN 978-0130909961 | Dynamic power αCV²f and clock gating |
