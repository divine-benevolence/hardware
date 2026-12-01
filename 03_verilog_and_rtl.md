---
title: "Verilog & RTL for ML Engineers"
description: "What register-transfer level means, how to read Verilog as a Python person, a multiply-accumulate unit simulated cycle by cycle with Icarus Verilog, blocking versus non-blocking assignment, combinational versus sequential logic, what is synthesizable, and how SystemVerilog and VHDL differ."
related:
  - { id: chips-flow, why: "A pipelined MAC in RTL, then synthesis constraints and timing reports." }
  - { id: chips-verif, why: "SystemVerilog testbenches and assertions written by verification engineers." }
---

[← Back to Contents](./README.md)

# Verilog & RTL for ML Engineers

> **The one-sentence version:** RTL is a description of registers and of the logic between them; Verilog code looks like a program but describes a circuit in which every line is running all the time, and the clock edge is the only moment anything changes.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The lane is a <b data-t="module">module</b> with a registered output — one <b data-t="flop">flop</b> per bit — instantiated 1,024 times. The select in front of the adder is just a <b data-t="mux">mux</b>, pure <b data-t="combinational">combinational</b>; the accumulator is the only <b data-t="sequential">sequential</b> part.”</p><span class="oh-who">— an RTL designer explaining a MAC lane</span></div>

## RTL in one sentence

**Register-transfer level** describes a design as *registers* (storage that updates on a clock edge) and *transfers* between them (combinational logic computing each register’s next value). That is the whole abstraction. A chip with a billion transistors, described at RTL, is still just: on every rising edge of the clock, every register loads the value its logic computed during the previous cycle.

<figure class="plate"><div class="fig" data-fig="macsch"><noscript>Schematic: inputs a and b feed a multiplier; its 16-bit product and the accumulator register’s output feed an adder; the 32-bit sum is stored in the accumulator register on each rising clock edge.</noscript></div><figcaption><b>A multiply-accumulate unit as hardware.</b> The multiplier and adder are combinational — they always compute. The accumulator register is sequential — it only changes on the clock edge, closing the loop acc ← acc + a·b.</figcaption></figure>

## Reading Verilog as a Python person

Here is that MAC in Verilog, with a small testbench that feeds it four pairs of numbers. The output below was produced by simulating this exact file with [Icarus Verilog](https://github.com/steveicarus/iverilog):

```verilog
// run: iverilog
`timescale 1ns/1ps
module mac #(parameter N = 8, parameter ACC = 32) (
  input  wire                  clk, clr,
  input  wire signed [N-1:0]   a, b,
  output reg  signed [ACC-1:0] acc
);
  always @(posedge clk)                 // on every rising clock edge...
    if (clr) acc <= 0;
    else     acc <= acc + a * b;        // ...one multiply and one add, in hardware
endmodule

module tb;                              // testbench: not hardware, just a script that drives the DUT
  reg clk = 0, clr = 1;
  reg  signed [7:0] a = 0, b = 0;
  wire signed [31:0] acc;
  mac dut (.clk(clk), .clr(clr), .a(a), .b(b), .acc(acc));
  always #5 clk = ~clk;                 // 10 ns period = 100 MHz
  reg signed [7:0] A [0:3], B [0:3];
  integer i;
  initial begin
    A[0] = 3;    B[0] = 5;    A[1] = -7;   B[1] = 6;
    A[2] = 127;  B[2] = -128; A[3] = -128; B[3] = -128;
    @(posedge clk); #1 clr = 0;
    for (i = 0; i < 4; i = i + 1) begin
      a = A[i]; b = B[i];
      @(posedge clk); #1;
      $display("t=%0d ns  a=%4d  b=%4d  ->  acc=%0d", $time, a, b, acc);
    end
    $finish;
  end
endmodule
```

```text
t=16 ns  a=   3  b=   5  ->  acc=15
t=26 ns  a=  -7  b=   6  ->  acc=-27
t=36 ns  a= 127  b=-128  ->  acc=-16283
t=46 ns  a=-128  b=-128  ->  acc=101
```

The translation table:

| Verilog | Read it as | But remember |
|---|---|---|
| `module mac (...)` | a class with a fixed signature | each *instance* is a separate physical copy, with its own area |
| `input` / `output` ports | arguments and return values | they are wires, live all the time — not values passed once |
| `parameter N = 8` | a constructor argument | fixed at build time; a different N is a different circuit |
| `wire` | a variable that is always equal to some expression | it has no memory |
| `reg ... ; always @(posedge clk)` | state updated once per training step | it becomes flip-flops only if written on a clock edge |
| `assign y = a & b;` | a permanent equation | not executed once; true forever |
| `<=` inside a clocked block | “next value of” | all `<=` in a cycle update together (below) |
| `initial`, `#5`, `$display` | test scaffolding | not synthesizable — they exist only in simulation |

<div class="callout ml"><span class="ct">ML brain</span>A `module` is closer to an `nn.Module` *instance placed on silicon* than to a function. Writing `for` in a `generate` block to create 1,024 lanes is not a loop that runs — it is 1,024 copies, each with its own gates. In hardware, code size is area.</div>

## Everything happens at once

The single most important difference from software: inside a clocked block, **non-blocking assignments (`<=`) all read the old values and update together** at the clock edge. That is what registers physically do — they all sample at the same instant. Blocking assignments (`=`) execute line by line, like Python. Watch the difference on a swap:

```verilog
// run: iverilog
module swap_demo;
  reg clk = 0;
  reg [3:0] x = 1, y = 2;   // updated with non-blocking <=
  reg [3:0] p = 1, q = 2;   // updated with blocking =
  always @(posedge clk) begin x <= y; y <= x; end
  always @(posedge clk) begin p = q;  q = p;  end
  initial begin
    $display("start        : x=%0d y=%0d    p=%0d q=%0d", x, y, p, q);
    #1 clk = 1; #1 $display("after edge 1 : x=%0d y=%0d    p=%0d q=%0d", x, y, p, q);
    #1 clk = 0; #1 clk = 1; #1 $display("after edge 2 : x=%0d y=%0d    p=%0d q=%0d", x, y, p, q);
    $finish;
  end
endmodule
```

```text
start        : x=1 y=2    p=1 q=2
after edge 1 : x=2 y=1    p=2 q=2
after edge 2 : x=1 y=2    p=2 q=2
```

`x` and `y` swap every cycle — two registers wired to each other. `p` and `q` collapse to the same value, because the second line saw the result of the first. The rule RTL designers follow: **`<=` for registers in clocked blocks, `=` for combinational logic**. Mixing them is a classic source of simulation-versus-hardware mismatches.

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"clk","wave":"p....."},{"name":"clr","wave":"10...."},{"name":"a","wave":"x3456x","data":["3","-7","127","-128"]},{"name":"b","wave":"x3456x","data":["5","6","-128","-128"]},{"name":"acc","wave":"=.2345","data":["0","15","-27","-16283","101"]}],"marks":[{"at":2,"t":"acc samples a·b here"}]}'></div><figcaption><b>The MAC as a timing diagram.</b> Inputs change between edges; the accumulator changes only at rising edges, one cycle after the inputs it consumed. Hardware engineers read and draw these diagrams constantly.</figcaption></figure>

## Combinational and sequential

Every piece of digital logic is one of two kinds:

<div class="compare">
<div><h4>Combinational</h4><ul><li>Output depends only on current inputs</li><li>Adders, multipliers, muxes, comparators, decoders</li><li>Takes time to settle — that delay limits the clock (Ch 4)</li><li>In Verilog: <code>assign</code>, or <code>always @(*)</code> with <code>=</code></li></ul></div>
<div><h4>Sequential</h4><ul><li>Has state; changes on clock edges</li><li>Flip-flops, registers, counters, state machines, FIFOs</li><li>Costs area per bit stored (Ch 8)</li><li>In Verilog: <code>always @(posedge clk)</code> with <code>&lt;=</code></li></ul></div>
</div>

Underneath both are gates. The lab shows the full adder — the building block of every adder and multiplier — as five gates. Toggle the inputs:

<div class="lab" data-lab="gates" id="lab-gates"><noscript>Interactive full adder: two XOR gates, two AND gates and an OR gate computing sum and carry from a, b and carry-in.</noscript></div>

A few more pieces you will hear named:

<div class="cards">
<div class="card c1"><span class="k">mux</span><h4>Multiplexer</h4><p>Picks one of N inputs: <code>assign y = sel ? b : a;</code>. The hardware <code>if</code>. Wide muxes are surprisingly expensive.</p></div>
<div class="card c1"><span class="k">fsm</span><h4>Finite-state machine</h4><p>A state register plus next-state logic. Every controller — a DMA, a layer sequencer — is one.</p></div>
<div class="card c4"><span class="k">fifo</span><h4>FIFO</h4><p>A small queue between blocks with <code>valid</code>/<code>ready</code> handshakes, absorbing rate differences.</p></div>
<div class="card c2"><span class="k">handshake</span><h4>valid / ready</h4><p>The universal streaming protocol: data moves on a cycle where both are 1. Back-pressure is ready = 0.</p></div>
</div>

## What is synthesizable

RTL has a double life: a simulator runs it, and a synthesis tool turns it into gates. Only a subset of Verilog means something in hardware.

| Construct | Simulates | Synthesizes | Notes |
|---|---|---|---|
| `always @(posedge clk)` with `<=` | yes | yes → flip-flops | the core of sequential logic |
| `assign`, `always @(*)` | yes | yes → gates | combinational logic |
| `a * b`, `a + b`, comparisons | yes | yes | width matters: an 8×8 multiply is ~4× a 4×4 (Ch 7) |
| `for` loop with constant bounds | yes | yes → unrolled copies | each iteration is more hardware |
| `#5` delays | yes | **ignored** | timing comes from real gates, not from code |
| `initial` blocks | yes | **no** (mostly) | testbench only; FPGAs allow some initial values |
| `$display`, `$readmemh`, file I/O | yes | **no** | testbench only |
| `/` and `%` by a variable | yes | expensive or refused | division is a big circuit; designers avoid it |
| `real` (floating point) | yes | **no** | floating point is built from integer logic explicitly |

<div class="callout pitfall"><span class="ct">Pitfall</span>A design that simulates correctly can still synthesize into something different — for example, an incomplete `if` in combinational logic infers an unintended latch. That is one reason teams run gate-level simulation and equivalence checking on the synthesized netlist (Ch 14–15).</div>

## Verilog, SystemVerilog, VHDL

<div class="cards">
<div class="card c1"><span class="k">IEEE 1364 → 1800</span><h4>Verilog</h4><p>C-like syntax, weakly typed, dominant in US and Asian ASIC teams. Now formally part of SystemVerilog.</p></div>
<div class="card c4"><span class="k">IEEE 1800</span><h4>SystemVerilog</h4><p>Verilog plus types (<code>logic</code>, structs, enums), <code>always_ff</code>/<code>always_comb</code>, interfaces, assertions — and a full object-oriented verification language used by UVM.</p></div>
<div class="card c2"><span class="k">IEEE 1076</span><h4>VHDL</h4><p>Ada-like, strongly typed, verbose, common in Europe, defence and FPGA shops. Same hardware, different spelling.</p></div>
</div>

In SystemVerilog the MAC would use `always_ff @(posedge clk)` (the tool then *checks* that you really built flip-flops) and `logic` instead of `reg`/`wire`. Modern teams write design code in a conservative subset of SystemVerilog and verification code in the full language — or in Python with cocotb (Ch 15).

## Key Takeaways

- RTL = registers + the combinational logic that computes their next values, synchronized by a clock.
- Verilog modules are circuits, not functions: each instance is physical, every line is always active, and code size becomes area.
- Non-blocking `<=` updates all registers together at the clock edge; blocking `=` runs in order. Use `<=` for registers.
- Logic is combinational (no state, has delay) or sequential (has state, updates on edges).
- Only a subset of Verilog synthesizes; delays, `initial`, `$display` and floating point are simulation-only.

## Check Yourself

<details class="check"><summary>In the MAC simulation, why does the accumulator reach 101 after the fourth input?</summary><p>15 − 42 = −27; −27 + 127·(−128) = −27 − 16,256 = −16,283; −16,283 + (−128)·(−128) = −16,283 + 16,384 = 101. The 32-bit accumulator never overflows on these values.</p></details>
<details class="check"><summary>What does `for (i = 0; i < 1024; i = i + 1)` inside a generate block cost in hardware?</summary><p>1,024 copies of whatever the loop body describes. A loop in RTL is replication, not repetition over time.</p></details>
<details class="check"><summary>Why did p and q end up equal in the swap demo?</summary><p>Blocking assignments run sequentially: p = q sets p to 2, then q = p reads the new p and sets q to 2. Non-blocking assignments would have read both old values.</p></details>
<details class="check"><summary>Is `#5` a way to make a block slower in silicon?</summary><p>No. Delays in RTL are ignored by synthesis. Real delays come from the gates and wires the tool builds.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| IEEE 1800-2023 Standard for SystemVerilog | IEEE, 2024 | [standards.ieee.org/ieee/1800/7743](https://standards.ieee.org/ieee/1800/7743/) | Language semantics: non-blocking assignment, synthesizable subset context |
| Icarus Verilog | Stephen Williams et al. | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | The simulator that produced this chapter’s outputs |
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Combinational/sequential logic, HDL idioms in Verilog and VHDL |
| Nonblocking Assignments in Verilog Synthesis, Coding Styles That Kill! | Cummings, SNUG 2000 | [sunburst-design.com/papers](http://www.sunburst-design.com/papers/CummingsSNUG2000SJ_NBA.pdf) | The blocking/non-blocking coding rules |
| IEEE 1076-2019 Standard VHDL Language Reference Manual | IEEE, 2019 | [standards.ieee.org/ieee/1076/5179](https://standards.ieee.org/ieee/1076/5179/) | VHDL as the alternative HDL |
