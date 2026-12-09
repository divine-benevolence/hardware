---
title: "Step 17 — Verification: Proving It Works"
description: "Pathway step 17. How a chip is proven correct before it exists: design verification, drivers, monitors, scoreboards and coverage, regressions, cocotb and the UVM flow (sequences, agents, phases), assertions and formal proof — run for real on a planted bug — and the machines that run RTL faster: Verilator, DPI-linked C models, SystemC virtual platforms and cycle-accurate models, gate-level simulation, emulators and FPGA prototypes."
---

[← Back to Contents](./README.md)

# Verification: Proving It Works

> **The one-sentence version:** Verification drives the RTL with huge numbers of random and corner-case inputs, checks every output against the golden C model, measures which situations have actually been exercised, and formally proves the most critical properties. Because plain simulation is slow, it also borrows faster machines (compiled simulators, emulators and FPGA prototypes) to run real software before silicon exists.

{% include stepkit.html %}

Step 16 defined *what* correct means: the <span class="term" data-t="c-model">C model</span> and the <span class="term" data-t="random-vectors">test vectors</span>. This step is about the industrial process that applies that definition millions of times. Step 10 showed why it's worth the effort: only 14 % of chip projects get first silicon right, and every miss is a <span class="term" data-t="respin">re-spin</span>.

## Design verification

The engineers whose job is to find bugs in the RTL before tape-out do <dfn id="c-dv">design verification</dfn>, or **DV**. DV is usually the largest front-end team, often larger than the team writing the RTL, because showing that a design is right for every relevant input is harder than writing it. Their basic tool is Step 6's <span class="term" data-t="testbench">testbench</span>, grown up into a self-checking machine.

## A self-checking testbench

A professional testbench has a few standard parts:

- **stimulus** generates inputs: constrained-random tensors plus directed <span class="term" data-t="corner-case">corner cases</span>;
- a <dfn id="c-driver">driver</dfn> turns each input, a whole transaction such as one dot product, into signal changes on the <span class="term" data-t="dut">DUT</span>'s ports, cycle by cycle, obeying the interface's protocol;
- a <dfn id="c-monitor">monitor</dfn> only watches: it samples the DUT's ports and reassembles what it sees into transactions, without driving anything;
- a <dfn id="c-scoreboard">scoreboard</dfn> receives each DUT result and the <span class="term" data-t="golden-model">golden model</span>'s answer for the same input, and checks they match. For bit-exact datapaths, the check is equality.

Passing tests isn't enough, though. A testbench can pass a million tests that all exercise the same easy situations. So DV also measures <dfn id="c-coverage">coverage</dfn>: a record of *which* situations have actually occurred, such as every opcode, saturation in both directions, every rounding tie, every buffer full and empty. Each situation is a "bin"; coverage is the fraction of bins hit. Verification is done when coverage reaches the plan, not when tests pass.

Here is the whole loop, run for real on the MAC from Step 6. Python generates vectors, Icarus Verilog simulates the RTL, a scoreboard compares with the golden model, and coverage counts bins. To make it interesting, a bug is planted in the second run: the accumulator is only 18 bits wide.

```python
# A tiny verification loop: random + corner-case vectors -> RTL in a simulator -> scoreboard -> coverage.
import os, random, subprocess, tempfile

K = 16                                                     # terms per dot product
random.seed(7)
def vec(dist):
    if dist == "uniform": return [random.randint(-128, 127) for _ in range(K)]
    if dist == "small":   return [random.randint(-8, 8) for _ in range(K)]
    return [0 if random.random() < 0.8 else random.randint(-128, 127) for _ in range(K)]   # sparse
randoms = [(vec(d), vec(d)) for d in ("uniform", "small", "sparse") for _ in range(100)]
corners = [([-128] * K, [-128] * K), ([127] * K, [-128] * K), ([0] * K, [55] * K)]

RTL = """module mac #(parameter ACCW = 32) (input clk, input start, input signed [7:0] w, x,
                                      output reg signed [ACCW-1:0] acc);
  always @(posedge clk) acc <= (start ? 0 : acc) + w * x;
endmodule
module tb; parameter ACCW = 32, N = 0;
  reg clk = 0, start; reg signed [7:0] w, x; wire signed [ACCW-1:0] acc;
  reg [7:0] W [0:N*%d-1], X [0:N*%d-1]; integer t, k;
  mac #(.ACCW(ACCW)) dut(.clk(clk), .start(start), .w(w), .x(x), .acc(acc));
  always #5 clk = ~clk;
  initial begin $readmemh("w.hex", W); $readmemh("x.hex", X);
    for (t = 0; t < N; t = t + 1) begin
      for (k = 0; k < %d; k = k + 1) begin w = W[t*%d+k]; x = X[t*%d+k]; start = (k == 0); @(posedge clk); #1; end
      $display("%%0d", acc);
    end
    $finish;
  end
endmodule""" % (K, K, K, K, K)

def simulate(tests, accw):
    with tempfile.TemporaryDirectory() as d:
        for name, idx in (("w.hex", 0), ("x.hex", 1)):
            open(os.path.join(d, name), "w").write("\n".join(f"{v & 0xFF:02x}" for t in tests for v in t[idx]))
        open(os.path.join(d, "t.v"), "w").write(RTL)
        subprocess.run(["iverilog", "-g2012", f"-Ptb.ACCW={accw}", f"-Ptb.N={len(tests)}", "-o", "sim", "t.v"], cwd=d, check=True)
        out = subprocess.run(["vvp", "-n", "sim"], cwd=d, capture_output=True, text=True, check=True).stdout
    return [int(v) for v in out.split() if v.lstrip("-").isdigit()]

golden = lambda tests: [sum(a * b for a, b in zip(w, x)) for w, x in tests]   # the C model
BINS = {"negative result": lambda r: r < 0, "zero result": lambda r: r == 0, "positive result": lambda r: r > 0,
        "|result| >= 2^15": lambda r: abs(r) >= 2**15, "|result| >= 2^17": lambda r: abs(r) >= 2**17}

for accw in (32, 18):                                      # 18 bits: a planted bug, the accumulator is too narrow
    print(f"RTL with a {accw}-bit accumulator:")
    for label, tests in (("300 random tests", randoms), ("+ 3 corner cases", randoms + corners)):
        exp, got = golden(tests), simulate(tests, accw)
        bad = sum(e != g for e, g in zip(exp, got))
        hit = [b for b, f in BINS.items() if any(f(e) for e in exp)]
        print(f"   {label:17s}: scoreboard {len(tests) - bad:3d} pass, {bad} FAIL | coverage {len(hit)}/{len(BINS)} bins"
              + ("" if len(hit) == len(BINS) else f" (missing: {', '.join(b for b in BINS if b not in hit)})"))
```

```text
RTL with a 32-bit accumulator:
   300 random tests : scoreboard 300 pass, 0 FAIL | coverage 4/5 bins (missing: |result| >= 2^17)
   + 3 corner cases : scoreboard 303 pass, 0 FAIL | coverage 5/5 bins
RTL with a 18-bit accumulator:
   300 random tests : scoreboard 300 pass, 0 FAIL | coverage 4/5 bins (missing: |result| >= 2^17)
   + 3 corner cases : scoreboard 301 pass, 2 FAIL | coverage 5/5 bins
```

Read the second run carefully. The buggy design **passed all 300 random tests**: random sums never got big enough to overflow 18 bits. What gave it away *before* any test failed was coverage. The bin "|result| ≥ 2¹⁷" was never hit, a hole in the testing. Adding corner cases aimed at that hole filled the bin and immediately produced two failures. That is the whole philosophy of DV in one printout.

## Regressions, cocotb and UVM

A real project keeps thousands of tests like these and reruns all of them, with fresh random seeds, every night and after every RTL change. That suite is the <dfn id="c-regression">regression</dfn>, the hardware twin of CI. A rising pass rate and rising coverage, tracked week by week, are how a project knows it's converging towards tape-out.

The testbench above was written in Python, which is increasingly common. <dfn id="c-cocotb">cocotb</dfn> is an open-source framework for writing testbenches in Python: Python coroutines drive and watch the RTL running in an ordinary simulator, so the golden model can be the ML team's own NumPy code. The industry's traditional heavyweight is <dfn id="c-uvm">UVM</dfn> (the Universal Verification Methodology, IEEE 1800.2), a large SystemVerilog class library that standardises drivers, monitors, scoreboards, sequences and coverage so that testbench components can be reused across blocks and projects.

UVM's vocabulary turns up in every DV meeting, so it is worth knowing even if you never write SystemVerilog. Stimulus is written as a <dfn id="c-uvm-sequence">sequence</dfn>: a class that generates a stream of transactions, such as a thousand random dot products or one saturating tie, without knowing anything about the DUT's pins. A *sequencer* hands those transactions to the driver one at a time. The driver, the monitor and the sequencer for one interface are packaged together as a <dfn id="c-uvm-agent">UVM agent</dfn>, which can be reused on every block that has that interface. An <span class="term" data-t="axi-stream">AXI4-Stream</span> agent written once serves the whole chip. Agents, the scoreboard and the coverage collectors sit inside an *environment*, and a *test* chooses which sequences to run in it.

All of these components go through the same fixed <dfn id="c-uvm-phase">phases</dfn>. In the build phase each component creates its children, from the top down; in the connect phase their ports are wired together; in the run phase the simulation happens, with every component running at once; and the check and report phases close it out. The phases let hundreds of components written by different people start, run and finish in a defined order. Chapter 24 runs a complete UVM bench, written in Python, against a MAC with a planted bug.

<figure class="plate"><div class="fig" data-fig="uvmtree"><noscript>A UVM testbench as a tree: a test contains an environment; the environment holds an input agent (sequencer, driver, monitor), an output agent (monitor), a scoreboard with the reference model, and a coverage collector; sequences run on the sequencer.</noscript></div><figcaption><b>UVM in one tree.</b> The test owns an environment; agents talk to the DUT's pins; monitors feed the scoreboard and coverage. The sequence is the only part that changes from test to test. Click a component.</figcaption></figure>

<figure class="plate"><div class="fig" data-fig="tb"><noscript>A self-checking testbench: stimulus, driver, DUT, monitor, a reference model, a scoreboard comparing the two, and coverage collection.</noscript></div><figcaption><b>The anatomy of a self-checking testbench</b>, whether written in cocotb or UVM. The reference model is the C model; the scoreboard is where bit-exactness is enforced. Click a part.</figcaption></figure>

## Assertions and formal proof

Tests only check the inputs you thought to try. Two more tools go further.

An <dfn id="c-assertion">assertion</dfn> is a property written into the RTL or testbench that must *always* hold, for example "the FIFO never overflows", "`done` is high for exactly one cycle", or "the accumulator is cleared when `start` is high". The simulator checks it on every cycle of every test and flags the first violation, which catches bugs at their source rather than many cycles later at an output.

<dfn id="c-formal">Formal verification</dfn> takes assertions further. Instead of simulating chosen inputs, a formal tool *mathematically proves* that a property holds for **all** possible inputs and sequences, or produces a concrete counter-example. It works best on control logic and small datapaths (an arbiter, a FIFO, a requantizer's rounding against a reference), where exhaustive simulation is impossible but a proof is tractable. Formal *equivalence checking* also proves, after synthesis, that the netlist computes exactly what the RTL does.

## Faster machines for slower problems

Simulation is exact and shows every signal, but it is slow. An event-driven simulator running a whole SoC manages roughly hundreds of clock cycles per second; booting an operating system takes billions of cycles. So verification borrows faster machines:

- <dfn id="c-verilator">Verilator</dfn>, an open-source tool, compiles synthesizable Verilog into optimised C++, typically running a block tens to thousands of times faster than event-driven simulation (around 100,000 cycles per second for an accelerator block).
- Through <dfn id="c-dpi">DPI</dfn> (the SystemVerilog Direct Programming Interface), a testbench can call C functions directly, which is how the ML team's C model is usually plugged into a SystemVerilog scoreboard.
- <dfn id="c-systemc">SystemC</dfn> (IEEE 1666) is a C++ library for modelling hardware *above* RTL. Blocks exchange whole transactions ("here's a tile") instead of toggling wires each cycle (transaction-level modelling). A SystemC *virtual platform* of the whole chip runs tens of millions of transactions per second, fast enough for software teams to start writing drivers years before silicon.
- Models differ in how much timing they keep. A transaction-level model knows *what* is computed and roughly how long it takes. A <dfn id="c-cycle-accurate">cycle-accurate</dfn> model also reproduces exactly how many clock cycles everything takes, as the RTL would. Performance architects need that before they trust a throughput number, and it costs speed: the more cycles a model tracks, the slower it runs. Verilator can even wrap RTL as a SystemC module, which is cycle-accurate by construction.
- <dfn id="c-gate-level-sim">Gate-level simulation</dfn> simulates the synthesized netlist itself, sometimes with real delays. It's much slower than RTL simulation and is used sparingly, to check things RTL simulation can't see: reset behaviour, inserted DFT logic, timing on critical paths.
- An <dfn id="c-emulator">emulator</dfn> is a specialised supercomputer (Cadence Palladium, Synopsys ZeBu) that maps the whole RTL onto custom processors or FPGAs and runs it around a million cycles per second. It keeps much of a simulator's visibility, at a price of millions of dollars. Emulators run full networks and boot firmware on the pre-silicon design.
- An <dfn id="c-fpga-proto">FPGA prototype</dfn> partitions the RTL across one or many large FPGAs (Step 9) and runs it at tens of MHz. It's faster than emulation but harder to debug, and is used for software development and long-running tests.

<figure class="plate"><div class="fig" data-fig="speeds"><noscript>Speed ladder on a log scale: event-driven simulator ~100 Hz, Verilator ~100 kHz, emulator ~1.5 MHz, SystemC virtual platform ~50 MHz, FPGA prototype ~30 MHz, silicon ~1 GHz.</noscript></div><figcaption><b>Seven orders of magnitude.</b> Clock cycles per second for each machine, on a log scale. Every step up trades visibility or exactness for speed.</figcaption></figure>

How long would *your* workload take on each machine?

<div class="lab" data-lab="simspeed" id="lab-simspeed"><noscript>Interactive simulation speed: workload cycles on simulators, emulators, FPGA prototypes and silicon.</noscript></div>

<div class="callout ml"><span class="ct">ML brain</span>A regression with coverage is your eval suite with a twist. Instead of asking only "did accuracy hold?", it asks "which behaviours did we actually test?", and it treats an untested behaviour as a failure in its own right. The equivalent in ML would be refusing to ship until your eval set provably contained every rare class, every input length bucket and every failure mode you know about. The planted bug above is the hardware version of a model that aces the benchmark and fails on the long tail.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li><b>DV</b> is the team and work of proving RTL correct before tape-out.</li>
<li>A <b>scoreboard</b> compares DUT outputs with the golden model; <b>coverage</b> measures what was exercised; a <b>regression</b> reruns everything continuously.</li>
<li>A <b>driver</b> turns transactions into pin wiggles; a <b>monitor</b> turns pin wiggles back into transactions.</li>
<li>Testbenches are written in <b>cocotb</b> (Python) or with <b>UVM</b> (SystemVerilog): <b>sequences</b> make stimulus, <b>agents</b> package driver, monitor and sequencer per interface, and fixed <b>phases</b> order build, connect, run and report.</li>
<li><b>Assertions</b> check properties every cycle; <b>formal</b> proves them for all inputs.</li>
<li>Faster machines: <b>Verilator</b>, C models via <b>DPI</b>, <b>SystemC</b> virtual platforms (transaction-level or <b>cycle-accurate</b>), <b>gate-level simulation</b> for the netlist, <b>emulators</b> and <b>FPGA prototypes</b>.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“<b data-t="dv">DV</b> status: the <b data-t="regression">regression</b> is 99.8 % passing, but functional <b data-t="coverage">coverage</b> is stuck at 91 % — nobody has hit saturation on the negative side. The <b data-t="scoreboard">scoreboard</b> calls the C model through <b data-t="dpi">DPI</b> in the <b data-t="uvm">UVM</b> bench; the stream <b data-t="uvm-agent">agent</b> came from the last chip, and its <b data-t="driver">driver</b> now inserts random stalls while the <b data-t="monitor">monitor</b> feeds coverage. The new saturation <b data-t="uvm-sequence">sequence</b> found the bug, once we stopped releasing reset in the wrong <b data-t="uvm-phase">phase</b>. the NPU team’s <b data-t="cocotb">cocotb</b> tests run on <b data-t="verilator">Verilator</b>. <b data-t="formal">Formal</b> proved the arbiter <b data-t="assertion">assertions</b>. The <b data-t="systemc">SystemC</b> model already boots Linux, though it isn’t <b data-t="cycle-accurate">cycle-accurate</b>, so nobody quotes its frame rate; <b data-t="gate-level-sim">gate-level sims</b> start next week, and we have the <b data-t="emulator">emulator</b> on Thursday before the <b data-t="fpga-proto">FPGA prototype</b> ships to the software team.”</p><span class="oh-who">— a DV lead, at the weekly status meeting</span></div>

## Key Takeaways

- Design verification proves RTL correct before tape-out and is usually the largest front-end effort.
- A self-checking testbench drives stimulus, monitors outputs, and compares them with the golden model in a scoreboard.
- Coverage records which situations were exercised; verification is done when coverage closes. A planted 18-bit-accumulator bug passed 300 random tests, and the coverage hole led straight to the corner case that caught it.
- Regressions rerun everything continuously; cocotb (Python) and UVM (SystemVerilog) are the common testbench frameworks.
- In UVM, sequences generate transactions, agents (sequencer, driver, monitor) are reused per interface, and every component goes through the same phases: build top-down, connect, run concurrently, then check and report.
- Assertions check properties every cycle; formal verification proves them for all inputs or returns a counter-example.
- Faster but less exact machines extend simulation: Verilator, DPI-linked C models, SystemC virtual platforms (cycle-accurate models trade speed for exact cycle counts), gate-level simulation for netlists, emulators (~MHz) and FPGA prototypes (tens of MHz).

## Check Yourself

<details class="check"><summary>All 300 random tests passed on the 18-bit design. What should have prompted more testing?</summary><p>The coverage report: the bin for results of magnitude ≥ 2¹⁷ was never hit, so large sums, exactly where a narrow accumulator would fail, were untested.</p></details>
<details class="check"><summary>What does a scoreboard compare, and with what tolerance for a bit-exact datapath?</summary><p>The DUT's outputs against the golden model's outputs for the same inputs, and the tolerance is zero: they must be equal.</p></details>
<details class="check"><summary>What is the difference between a driver and a monitor?</summary><p>A driver turns transactions into signal changes on the DUT's inputs, following the interface protocol. A monitor never drives anything: it watches the pins and turns what it sees back into transactions for the scoreboard and coverage.</p></details>
<details class="check"><summary>Why does UVM bundle the sequencer, driver and monitor of one interface into an agent?</summary><p>So the bundle can be reused unchanged on every block with that interface. The tests change only the sequences they run, not the agents.</p></details>
<details class="check"><summary>When is formal verification a better tool than more random simulation?</summary><p>For properties that must hold for all inputs and sequences, especially in control logic or small datapaths, where random simulation can never be exhaustive but a proof is tractable.</p></details>
<details class="check"><summary>Why would a team run a SystemC model, an emulator and an FPGA prototype on the same design?</summary><p>They trade exactness and visibility for speed at different points. SystemC runs early and fast for software; the emulator runs real RTL with good debug at ~MHz; the FPGA prototype runs faster still for long software runs.</p></details>
<details class="check"><summary>How does the ML team's C model get into a SystemVerilog testbench?</summary><p>Usually through DPI, which lets SystemVerilog call C functions directly. Python testbenches (cocotb) can call it, or NumPy code, directly.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>You've now walked the whole route: switch, gate, adder, register, RTL, Verilog, gates, timing, silicon, memory, accelerator, system, software, numbers and proof. The final step steps back. It looks at the other kinds of chip architects build, how the ML team shapes the chip through co-design, and who sits around the table. Then the field guide is yours.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Writing Testbenches using SystemVerilog | Bergeron, 2006 | ISBN 978-0387292212 | Self-checking testbenches, scoreboards, functional coverage |
| IEEE 1800.2-2020 UVM | IEEE, 2020 | [standards.ieee.org](https://standards.ieee.org/ieee/1800.2/7567/) | The Universal Verification Methodology |
| IEEE 1666-2023 SystemC | IEEE / Accellera, 2023 | [standards.ieee.org](https://standards.ieee.org/ieee/1666/10556/) | SystemC and transaction-level modelling |
| Formal Verification: An Essential Toolkit for Modern VLSI Design, 2nd ed. | Seligman, Schubert & Kumar, 2023 | ISBN 978-0323956123 | Property checking and equivalence checking |
| cocotb · Verilator · Icarus Verilog | open source | [github.com/cocotb/cocotb](https://github.com/cocotb/cocotb) · [github.com/verilator/verilator](https://github.com/verilator/verilator) · [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Python testbenches; compiled simulation; simulated the loop above |
| Cadence Palladium Z3; Synopsys ZeBu-200 / HAPS-200 | Cadence, 2024; Synopsys, 2025 | vendor product pages | Emulator and prototype speeds (vendor figures) |
| 2024 Wilson Research Group IC/ASIC Functional Verification Trend Report | Foster / Siemens EDA, 2024 | [resources.sw.siemens.com](https://resources.sw.siemens.com/en-US/white-paper-2024-wilson-research-group-ic-asic-functional-verification-trend-report/) | Verification effort and first-silicon success |
| Testbenches; the UVM flow; C to RTL and SystemC (this guide, Chapters 23–25) | divine-benevolence, 2026 | [23_testbench_dut_vectors](23_testbench_dut_vectors.md) · [24_uvm_flow](24_uvm_flow.md) · [25_c_to_rtl_and_systemc](25_c_to_rtl_and_systemc.md) | Drivers, monitors, UVM sequences, agents and phases, and cycle-accurate models, run for real |
| Simulators & emulators; Verification (this guide, Chapters 14 and 15) | divine-benevolence, 2026 | [14_simulators_and_emulators](14_simulators_and_emulators.md) · [15_verification](15_verification.md) | The reference treatment and the simulation-speed model |
