---
title: "Step 6 — Verilog & Simulation"
description: "Pathway step 6. RTL is written in a hardware description language, usually Verilog (or VHDL). The MAC written line by line in Verilog; why every line runs at once; a testbench that drives a design under test; a simulator that computes what the circuit would do; waveforms, the main debugging view; test vectors kept in files; and lint, which finds mistakes without running anything."
---

[← Back to Contents](./README.md)

# Verilog & Simulation

> **The one-sentence version:** RTL is written in a hardware description language, usually Verilog. It looks like a program but describes a circuit in which every line is active all the time, and a simulator lets you run that description, cycle by cycle, long before any hardware exists.

{% include stepkit.html %}

Step 5 described the MAC's <span class="term" data-t="rtl">RTL</span> in English: at each clock edge, the accumulator takes in its old value plus w × x. This step writes the same thing in the language engineers actually use, and then runs it.

## A language for describing hardware

A hardware description language (HDL) is a text format for RTL. The dominant one is <dfn id="c-verilog">Verilog</dfn>, standardised by the IEEE, together with its modern superset SystemVerilog (IEEE 1800), which adds richer types and many verification features. When people say "the Verilog" or "the SV" they mean the chip's RTL source files.

Here is the MAC from Steps 3–5 as a Verilog <span class="term" data-t="module">module</span>:

```verilog
// no-run (the full, runnable version with its testbench is further down)
module mac (
    input  wire               clk,     // the clock
    input  wire               start,   // 1 for the first pair of a new dot product
    input  wire signed [7:0]  w, x,    // INT8 weight and input (two's complement)
    output reg  signed [31:0] acc      // the 32-bit accumulator register
);
    wire signed [15:0] product = w * x;               // combinational: a multiplier
    always @(posedge clk)                              // at every rising clock edge ...
        acc <= (start ? 32'sd0 : acc) + product;      // ... the register takes in a new value
endmodule
```

Read it line by line, with the earlier steps in mind:

- `module mac ( … ) … endmodule` declares a module and its **ports**: `clk`, `start`, `w` and `x` come in, `acc` goes out.
- `signed [7:0]` means an 8-bit two's-complement bus (bits 7 down to 0). `[31:0]` is 32 bits.
- `wire … product = w * x` is **combinational logic**: a multiplier whose output is always w × x. The synthesis tool of Step 7 will build it out of gates.
- `always @(posedge clk)` means "at every rising edge of the clock". Whatever is assigned inside becomes a **register**.
- `acc <= …` uses `<=`, the *non-blocking* assignment. All non-blocking assignments triggered by the same edge read their right-hand sides first and update together. That is exactly the simultaneous update of Step 4, where two registers swapped cleanly.
- `start ? 32'sd0 : acc` is a **mux**: start a new sum from zero, or keep adding.

Notice what is *not* there: no loop over the four pairs, no "first do this, then that". The text describes a circuit. The multiplier, the adder, the mux and the register all exist at once and work all the time, and the clock edge is the only moment anything changes.

<aside class="side"><span class="sk">the other HDL</span>VHDL says the same things in a more verbose, strongly typed syntax: <code>process(clk)</code> and <code>rising_edge(clk)</code> instead of <code>always @(posedge clk)</code>.</aside>

Verilog has a sibling. <dfn id="c-vhdl">VHDL</dfn> is an older, more verbose and more strictly typed hardware description language, common in Europe, aerospace and defence, and FPGA work. It describes the same things (modules, which VHDL calls entities, plus registers, logic and clocks), so everything on this pathway applies to it unchanged.

## Running hardware that doesn't exist yet: the simulator

Building a chip takes months and millions, so nobody finds out whether the RTL works by building it. Instead they run it in a <dfn id="c-simulator">simulator</dfn>: a program that reads the Verilog and computes what every wire and register *would* do, moment by moment. Simulators are event-driven. They advance time to the next interesting moment (a clock edge, say), re-evaluate every piece of logic whose inputs changed, update the registers, and repeat. This page uses Icarus Verilog, a free open-source simulator.

A design on its own just sits there; something has to supply a clock and inputs, and check the outputs. That something is a <dfn id="c-testbench">testbench</dfn>: more Verilog, which exists only in simulation and never becomes hardware. It generates the clock, applies inputs, waits for edges and checks results. The design being tested is called the <dfn id="c-dut">DUT</dfn> (design, or device, under test). In the testbench below, the `mac` instance is literally named `dut`.

<figure class="plate"><div class="fig" data-fig="simloop"><noscript>A testbench (clock, inputs, checks) wraps the design under test; the simulator advances time event by event and produces a waveform file and a printed log.</noscript></div><figcaption><b>Simulation in one picture.</b> The testbench and the DUT are both Verilog; the simulator runs them together and writes a log and a waveform. Click a part.</figcaption></figure>

Here is the whole thing, run for real. The testbench feeds the dot product from the Big Picture, [2, 1, 3, 1] · [1, 2, 3, 1], one pair per cycle, then tries some negative numbers:

```verilog
// run: iverilog
module mac (
    input  wire               clk,
    input  wire               start,
    input  wire signed [7:0]  w, x,
    output reg  signed [31:0] acc
);
    wire signed [15:0] product = w * x;
    always @(posedge clk)
        acc <= (start ? 32'sd0 : acc) + product;
endmodule

module tb;                                 // the testbench: simulation only
    reg clk = 0, start = 0;
    reg  signed [7:0]  w, x;
    wire signed [31:0] acc;
    mac dut (.clk(clk), .start(start), .w(w), .x(x), .acc(acc));
    always #5 clk = ~clk;                  // a clock with a 10 ns period (100 MHz)

    reg signed [7:0] W [0:3], X [0:3];
    integer i;
    initial begin
        $dumpfile("mac.vcd"); $dumpvars(0, tb);   // record a waveform
        W[0] = 2; W[1] = 1; W[2] = 3; W[3] = 1;
        X[0] = 1; X[1] = 2; X[2] = 3; X[3] = 1;
        for (i = 0; i < 4; i = i + 1) begin
            w = W[i]; x = X[i]; start = (i == 0);
            @(posedge clk); #1;                   // wait for the edge, then look
            $display("cycle %0d: w=%0d x=%0d -> acc=%0d", i + 1, w, x, acc);
        end
        if (acc == 14) $display("PASS: dot product = %0d", acc);
        else           $display("FAIL: got %0d, expected 14", acc);
        w = -128; x = -128; start = 1; @(posedge clk); #1;   // two's complement just works
        w = 127;  x = -1;   start = 0; @(posedge clk); #1;
        $display("(-128)*(-128) + 127*(-1) = %0d", acc);
        $finish;
    end
endmodule
```

```text
VCD info: dumpfile mac.vcd opened for output.
cycle 1: w=2 x=1 -> acc=2
cycle 2: w=1 x=2 -> acc=4
cycle 3: w=3 x=3 -> acc=13
cycle 4: w=1 x=1 -> acc=14
PASS: dot product = 14
(-128)*(-128) + 127*(-1) = 16257
```

The accumulator climbs 2, 4, 13, 14, one product per clock cycle, exactly as the tick lab in Step 4 did by hand.

## Test vectors: the inputs, and the answers they must produce

The testbench above has its inputs, and the answer 14, typed into its own code. That works for one dot product, not for the thousands a real block needs. So engineers separate the data from the bench. A <dfn id="c-test-vector">test vector</dfn> is one set of inputs for the DUT together with the outputs it must produce. A separate program computes the right answers (Step 16 calls that program the golden model) and writes the vectors to a plain text file. The testbench reads the file, applies each vector's inputs, and compares each output with the expected one.

The split pays off three ways. The vectors are written once and replayed by any simulator, on an FPGA, and on the finished chip. When the RTL changes, the same file says whether anything broke. And when the intended arithmetic changes, someone regenerates the file and leaves the bench alone.

Below, Python writes 40 vectors (ten random dot products) for the MAC, one row per cycle, and the testbench replays them with `$readmemh`, the Verilog task that loads a file of hex numbers into a memory. Then the same file is replayed against a copy of the MAC with one word deleted:

```python
# Test vectors: a reference program writes inputs and expected outputs to a file; the testbench replays it
import random, subprocess

random.seed(6)
rows, acc = [], 0
for i in range(40):                                   # 10 dot products of 4 pairs each
    start = int(i % 4 == 0)
    w, x = random.randint(-128, 127), random.randint(-128, 127)
    acc = (0 if start else acc) + w * x               # the reference answer, plain Python
    rows.append(f"{start} {w & 0xFF:02x} {x & 0xFF:02x} {acc & 0xFFFFFFFF:08x}")
open("vectors.hex", "w").write("\n".join(rows) + "\n")
print("vectors.hex  (start, w, x, expected acc; hex, two's complement)")
print("\n".join(rows[:5]) + "\n...")

TB = """
module tb;
    reg clk = 0, start = 0;
    reg  signed [7:0]  w = 0, x = 0;
    wire signed [31:0] acc;
    mac dut (.clk(clk), .start(start), .w(w), .x(x), .acc(acc));
    always #5 clk = ~clk;
    reg [31:0] v [0:159];                             // 40 vectors x 4 fields
    integer i, bad = 0;
    initial begin
        $readmemh("vectors.hex", v);
        for (i = 0; i < 40; i = i + 1) begin
            start = v[4*i]; w = v[4*i+1]; x = v[4*i+2];   // apply the inputs
            @(posedge clk); #1;
            if (acc !== v[4*i+3]) begin                   // compare with the expected output
                if (bad < 2) $display("  vector %0d: w=%0d x=%0d  acc=%0d, expected %0d", i, w, x, acc, $signed(v[4*i+3]));
                bad = bad + 1;
            end
        end
        $display("  %0d vectors, %0d mismatches", i, bad);
        $finish;
    end
endmodule
"""
GOOD = """module mac (input wire clk, start, input wire signed [7:0] w, x, output reg signed [31:0] acc);
    wire signed [15:0] product = w * x;
    always @(posedge clk) acc <= (start ? 32'sd0 : acc) + product;
endmodule
"""
BUGGY = GOOD.replace("wire signed [15:0] product", "wire [15:0] product")    # someone drops one 'signed'

def run(rtl, label):
    open("mac.v", "w").write(rtl)
    open("tb.v", "w").write(TB)
    subprocess.run(["iverilog", "-g2012", "-o", "sim", "mac.v", "tb.v"], check=True)
    out = subprocess.run(["vvp", "-n", "sim"], capture_output=True, text=True).stdout
    print(label)
    print("".join(l for l in out.splitlines(True) if "$finish" not in l), end="")

run(GOOD, "\nthe mac from above, replaying the file:")
run(BUGGY, "the same file, after someone drops one 'signed':")
```

```text
vectors.hex  (start, w, x, expected acc; hex, two's complement)
1 a9 78 ffffd738
0 05 92 ffffd512
0 80 ca fffff012
0 70 3f 00000ba2
1 23 8b fffff001
...

the mac from above, replaying the file:
  40 vectors, 0 mismatches
the same file, after someone drops one 'signed':
  vector 0: w=-87 x=120  acc=55096, expected -10440
  vector 1: w=5 x=-110  acc=120082, expected -10990
  40 vectors, 31 mismatches
```

One missing `signed` turns the 16-bit product into an unsigned number, so every negative product gets added as a large positive one. The vector file caught it on the first vector, and nobody had to think of a test for it.

## Lint: catching mistakes without running anything

Some mistakes can be found by reading the RTL, without running it at all. <dfn id="c-lint">Lint</dfn> is that kind of check: a tool reads the Verilog and warns about constructs that are legal but are usually bugs. The usual list includes a 24-bit value squeezed into 16 bits, a signal that nothing drives or uses, `=` instead of `<=` in a clocked block, and logic that has to remember a value it was never told to remember. That last one builds an accidental memory element called a *latch*. Here is Verilator, a free tool met properly in Step 17, linting a deliberately sloppy MAC:

```python
# Lint: read the RTL and flag likely mistakes, without simulating anything
import re, subprocess

SLOPPY = """module mac_sloppy (
    input  wire              clk, start,
    input  wire signed [7:0] w, x,
    output reg  signed [7:0] y
);
    reg  signed [23:0] acc;
    reg  [7:0] dbg;                                   // left over from debugging
    wire signed [15:0] sum = acc + w * x;             // a 24-bit sum squeezed into 16 bits
    always @(posedge clk)
        acc = start ? 0 : sum;                        // '=' instead of '<=' in a clocked block
    always @(*)
        if (!start) y = acc >>> 8;                    // no 'else': y must remember, so this is a latch
endmodule
"""
open("mac_sloppy.v", "w").write(SLOPPY)
p = subprocess.run(["verilator", "--lint-only", "-Wall", "mac_sloppy.v"], capture_output=True, text=True)
found = re.findall(r"%Warning-(\w+): mac_sloppy\.v:(\d+):\d+: (.*)", p.stderr)
for kind, line, msg in sorted(found, key=lambda f: int(f[1])):
    print(f"line {line:>2}  {kind:12s} {msg}")
print("simulator would have run it without a word:",
      subprocess.run(["iverilog", "-g2012", "-o", "/dev/null", "mac_sloppy.v"], capture_output=True, text=True).returncode == 0)
```

```text
line  7  UNUSEDSIGNAL Signal is not driven, nor used: 'dbg'
line  8  WIDTHTRUNC   Operator ASSIGNW expects 16 bits on the Assign RHS, but Assign RHS's ADD generates 24 bits.
line 10  WIDTHEXPAND  Operator COND expects 32 or 24 bits on the Conditional False, but Conditional False's VARREF 'sum' generates 16 bits.
line 10  BLKSEQ       Blocking assignment '=' in sequential logic process
line 11  LATCH        Latch inferred for signal 'y' (not all control paths of combinational always assign a value)
line 12  WIDTHTRUNC   Operator ASSIGN expects 8 bits on the Assign RHS, but Assign RHS's SHIFTRS generates 24 bits.
simulator would have run it without a word: True
```

Every warning points at a real problem, and the simulator would have run the file without complaint. Teams run lint on every check-in and treat a warning as a failure unless someone signs it off.

## Waveforms: seeing every signal

The `$dumpfile` line made the simulator record every signal at every moment into a file. Opened in a viewer, that recording is a <dfn id="c-waveform">waveform</dfn>: one row per signal, time running left to right. Here is the run above drawn as one:

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"clk","wave":"p....."},{"name":"start","wave":"1.0..."},{"name":"w","wave":"=2345.","data":["2","1","3","1"]},{"name":"x","wave":"=2345.","data":["1","2","3","1"]},{"name":"acc","wave":"x2345.","data":["2","4","13","14"]}],"cw":56,"marks":[{"at":1,"t":"edge 1"},{"at":4,"t":"edge 4"}]}'></div><figcaption><b>The simulation as a waveform.</b> Inputs change between edges; acc changes only at rising edges, each time adding the product of the inputs that were present just before that edge.</figcaption></figure>

Waveforms are where hardware debugging happens. When a test fails, an engineer opens the waveform at the failing cycle and traces backwards: which register had the wrong value, which input made it wrong, at which edge.

<div class="callout ml"><span class="ct">ML brain</span>A testbench is a unit test for a circuit, and the simulator is the runtime that executes it. The habit is the one you already have when you check a custom CUDA kernel against a slow NumPy reference: feed both the same inputs and compare. Step 16 makes that reference precise, and the ML team usually writes it.</div>

<div class="callout pitfall"><span class="ct">Pitfall</span>Not every line of Verilog can become hardware. <code>#5</code> delays, <code>$display</code> and <code>initial</code> blocks are testbench-only. The parts that tools can turn into gates are called the <i>synthesizable</i> subset: modules, wires, <code>assign</code>, and <code>always @(posedge clk)</code> registers, which is everything in <code>mac</code> above.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li>RTL is written in <b>Verilog</b> (or SystemVerilog, or <b>VHDL</b>): modules, ports, wires and clocked <code>always</code> blocks.</li>
<li>Every statement describes hardware that is always active; <code>&lt;=</code> updates registers together at the edge.</li>
<li>A <b>simulator</b> computes what the design would do; a <b>testbench</b> drives the <b>DUT</b> and checks it.</li>
<li>A <b>waveform</b> records every signal over time and is the main debugging view.</li>
<li>A <b>test vector</b> is a set of inputs plus the outputs they must produce, computed by a separate program and stored in a file any bench can replay.</li>
<li><b>Lint</b> reads the RTL and flags likely bugs (width truncation, latches, unused signals) without simulating it.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="verilog">Verilog</b> compiles, and the <b data-t="testbench">testbench</b> passes in the <b data-t="simulator">simulator</b> — but look at the <b data-t="waveform">waveform</b>: the <b data-t="dut">DUT</b> asserts <code>done</code> one <b data-t="cycle">cycle</b> early. The <b data-t="vhdl">VHDL</b> version of the old block didn’t. Regenerate the <b data-t="test-vector">test vectors</b> with the new length, and get <b data-t="lint">lint</b> clean before anyone reruns.”</p><span class="oh-who">— an RTL designer, at a debug session</span></div>

## Key Takeaways

- Verilog (and its superset SystemVerilog) is the dominant hardware description language; VHDL is the main alternative. They describe circuits, not sequences of steps.
- `wire` and `assign` describe combinational logic; `always @(posedge clk)` with `<=` describes registers that all update together at the edge.
- A simulator executes RTL, event by event, so designs can be tested years before silicon exists.
- A testbench, which never becomes hardware, generates the clock and inputs and checks the outputs of the DUT.
- Waveforms show every signal over time; they are where hardware bugs are found.
- Test vectors put inputs and expected outputs in a file, written by a separate reference program, so any testbench on any simulator (or the chip itself) can replay them.
- Lint catches legal-but-wrong RTL, such as truncated widths, latches and blocking assignments in clocked blocks, before any simulation runs.

## Check Yourself

<details class="check"><summary>In the mac module, which line becomes a multiplier and which becomes a register?</summary><p><code>wire signed [15:0] product = w * x;</code> is the multiplier, combinational logic. The assignment inside <code>always @(posedge clk)</code> creates the 32-bit accumulator register (and the adder and mux in front of it).</p></details>
<details class="check"><summary>Why does the testbench wait for a clock edge and then #1 before printing acc?</summary><p>acc changes only at the rising edge. Waiting just past the edge shows the value the register took in at that edge.</p></details>
<details class="check"><summary>Is the testbench's for-loop part of the chip?</summary><p>No. The testbench exists only in simulation. In the chip, the dot product is computed by the same MAC hardware running once per cycle; the loop only feeds it inputs.</p></details>
<details class="check"><summary>Why keep test vectors in a file instead of typing the expected answers into the testbench?</summary><p>The file is produced by a separate reference program, so the expected answers don't depend on the person who wrote the bench. And the same file can be replayed by any simulator, an FPGA or the chip, and regenerated when the intended arithmetic changes.</p></details>
<details class="check"><summary>The buggy MAC still matched 9 of the 40 vectors. Which ones, and why?</summary><p>The ones where no product so far in the current dot product was negative. Without <code>signed</code>, the 16-bit product is zero-extended instead of sign-extended when it is added to the 32-bit accumulator. For a positive product the two are identical; for a negative one, zero-extension adds 65,536 too much, and the error stays in the total until the next <code>start</code>.</p></details>
<details class="check"><summary>What would go wrong if two registers were updated one after the other instead of together?</summary><p>The second would see the first's new value instead of its old one, as in Step 4's swap example. Hardware registers all capture at the same edge, and non-blocking assignment (<code>&lt;=</code>) models that.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>The simulator ran our Verilog as software. To become a chip, the same Verilog has to become actual gates. Step 7 hands it to a <i>synthesis</i> tool, counts the gates it produces, and turns the count into square millimetres of silicon.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| IEEE 1800-2023 SystemVerilog | IEEE, 2024 | [standards.ieee.org](https://standards.ieee.org/ieee/1800/7743/) | Language semantics: modules, always blocks, non-blocking assignment |
| IEEE 1076-2019 VHDL | IEEE, 2019 | [standards.ieee.org](https://standards.ieee.org/ieee/1076/5179/) | The alternative HDL |
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Verilog idioms for combinational and sequential logic; testbenches |
| Icarus Verilog | Williams et al. | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Simulated the testbench above (version 12) |
| Verilator | Snyder et al. | [github.com/verilator/verilator](https://github.com/verilator/verilator) | The lint run above (<code>--lint-only -Wall</code>, version 5.020) |
| Testbenches, DUTs and test vectors (this guide, Chapter 23) | divine-benevolence, 2026 | [23_testbench_dut_vectors](23_testbench_dut_vectors.md) | Vector files, self-checking benches and lint at reference depth |
| Verilog & RTL for ML engineers (this guide, Chapter 3) | divine-benevolence, 2026 | [03_verilog_and_rtl](03_verilog_and_rtl.md) | Reading Verilog as a Python person, at reference depth |
