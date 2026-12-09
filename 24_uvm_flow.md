---
title: "The UVM Flow: Sequences, Agents, Phases and the Factory"
description: "How the Universal Verification Methodology organises a testbench: transactions and sequences, drivers, monitors and agents, analysis ports feeding a scoreboard and coverage, the environment and the test, the fixed phases (build top-down, connect bottom-up, a concurrent run phase ended by objections, then check and report), the configuration database and factory overrides. A complete UVM bench, written in Python with pyuvm, is run against the streaming MAC and against a copy with a backpressure bug, followed by the same structure in SystemVerilog."
related:
  - { id: chips-verif, why: "UVM, SVA, coverage closure and formal in a full verification flow." }
---

[← Back to Contents](./README.md)

# The UVM Flow: Sequences, Agents, Phases and the Factory

> **The one-sentence version:** UVM is a standard way to build testbenches from reusable parts. Sequences generate transactions; agents (a sequencer, a driver and a monitor) turn them into pin activity and back; monitors feed a scoreboard and coverage; every component goes through the same phases. Tests change only which sequences run and which parts are swapped in through the factory, so one environment serves hundreds of tests.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The stream <b data-t="uvm-agent">agent</b> is reused from the last chip. Its <b data-t="driver">driver</b> randomizes idle cycles, and its <b data-t="monitor">monitor</b> feeds the <b data-t="scoreboard">scoreboard</b> and <b data-t="coverage">coverage</b> through analysis ports. The new corner <b data-t="uvm-sequence">sequence</b> closed both saturation bins. The burst test is just a factory override on the driver. And last week’s first-result mismatch was ours, not the RTL’s: the test released reset mid-cycle, and the monitor never saw the first beat of the <b data-t="uvm-phase">run phase</b>.”</p><span class="oh-who">— a DV engineer, at the regression review</span></div>

## Why UVM exists

A hand-written testbench ([Chapter 23](23_testbench_dut_vectors.md)) works for one block. Then the next block has the same AXI4-Stream interface, and someone writes the driver again, slightly differently. Multiply that by a chip with hundreds of blocks and dozens of verification engineers, and the testbenches become the largest and least consistent code base in the project.

<span class="term" data-t="uvm">UVM</span>, the Universal Verification Methodology (IEEE 1800.2), answers with a class library and a set of conventions. Every testbench is built from the same kinds of parts, connected the same way and run through the same phases. A driver written for an interface can then be reused on every block, and by every team, that has that interface. UVM is written in SystemVerilog and runs on the commercial simulators. **pyuvm** implements the same classes and phases in Python on top of cocotb, which is how this chapter can run a complete UVM bench with open-source tools.

## Transactions and sequences

UVM testbenches think in **transactions**, not wires. For the MAC the natural transaction is a whole dot product: a list of (x, w) pairs. The class that holds one is a *sequence item*. A <span class="term" data-t="uvm-sequence">sequence</span> is a class whose `body()` generates a stream of them, such as 300 random dot products or five deliberate corner cases, without knowing anything about clocks or pins.

A sequence hands items to a driver through a **sequencer**, in a short handshake. `start_item()` waits until the driver asks for the next item, the sequence fills in the item (randomizing it, typically), and `finish_item()` hands it over and waits until the driver has finished with it. Several sequences can run on one sequencer, which arbitrates between them, and that is how a test mixes background traffic with targeted stimulus.

## Agents: driver, monitor and sequencer

The <span class="term" data-t="driver">driver</span> takes each transaction and plays it onto the DUT's pins, one beat per cycle, obeying the interface protocol: hold each beat until `s_tready`, idle at random. The <span class="term" data-t="monitor">monitor</span> only watches. It samples the pins on every clock edge, rebuilds transactions from the beats that actually moved, and broadcasts each one through an **analysis port**. Any number of subscribers can listen to an analysis port, and the monitor doesn't know or care who they are.

A sequencer, a driver and a monitor for one interface are bundled into a <span class="term" data-t="uvm-agent">UVM agent</span>. This MAC has two interfaces, so the bench has two agents. The input agent is *active*: it drives the stream into the DUT. The output agent drives only `m_tready`, at random, to create backpressure, and monitors the results. An agent for a standard interface such as AXI4-Stream is exactly the reusable part UVM exists for.

## Environment, scoreboard and coverage

The agents, a <span class="term" data-t="scoreboard">scoreboard</span> and a <span class="term" data-t="coverage">coverage</span> collector live in an **environment**. The connections are all analysis ports. The input monitor's port goes to both the scoreboard and the coverage collector, and the output monitor's port goes to the scoreboard. The scoreboard buffers both streams in analysis FIFOs, computes the golden result for each input transaction, and compares the two in order. The coverage collector records which bins the inputs have hit: one-term and long dot products, negative, zero and positive results, saturation in each direction. A **test** builds the environment, sets its configuration, and chooses which sequences to run.

<figure class="plate"><div class="fig" data-fig="uvmtree"><noscript>A UVM testbench as a tree: a test contains an environment; the environment holds an input agent (sequencer, driver, monitor), an output agent (ready driver, monitor), a scoreboard with two analysis FIFOs, and a coverage collector; sequences run on the input sequencer.</noscript></div><figcaption><b>The bench in this chapter, as UVM sees it.</b> Agents face the DUT; monitors broadcast what they see; the scoreboard and coverage only listen. Tests differ in their sequences and overrides, not in this tree. Click a component.</figcaption></figure>

## Phases: who runs when

Hundreds of components, written by different people, have to be created, wired together, run and shut down in an order everyone can rely on. UVM fixes that order as <span class="term" data-t="uvm-phase">phases</span>, and every component may implement any of them:

- **build**: create child components and read configuration. It runs **top-down**, because a parent must exist, and must have decided what its children are, before they can be built.
- **connect**: wire ports to exports. It runs **bottom-up**, once every component exists.
- **end_of_elaboration** and **start_of_simulation**: last checks and printouts before time starts.
- **run**: the simulation itself. Every component's run phase starts at once, as a concurrent thread. The phase ends when every *objection* raised during it has been dropped; a test raises one while its sequences run.
- **extract**, **check** and **report**: compute the results, judge them, print them.
- **final**: last words, top-down.

<figure class="plate"><div class="fig" data-fig="uvmphases"><noscript>The UVM phases in order: build (top-down), connect, end_of_elaboration, start_of_simulation, run (all components concurrently, ended by objections), extract, check, report, final.</noscript></div><figcaption><b>Time only flows in the run phase.</b> Everything before it builds and wires the bench in zero simulated time; everything after it judges the results. Step through the phases to see which components are active.</figcaption></figure>

SystemVerilog UVM also defines twelve finer run-time phases (reset, configure, main and shutdown, each with a pre- and post- step) that run alongside the run phase. pyuvm implements only the common ones above, which is all this bench needs.

## Configuration and the factory

Two more mechanisms make the same environment serve many tests. The **configuration database** is a hierarchical key-value store. The test sets the number of items and the random seed, and the sequence reads them, without either one holding a reference to the other. The **factory** creates components by type, so a test can say "wherever a `Driver` is built, build a `BurstDriver` instead", with no change to the environment's code. Here, the third test uses an override to swap in a driver that never idles.

## The whole bench, run

Here is the complete UVM testbench in Python. It has transactions, two sequences, the two agents, the scoreboard, the coverage collector, the environment and three tests. It is run with Icarus Verilog against the streaming MAC from [Chapter 22](22_streaming_interfaces.md), and then against a copy that ignores backpressure:

```python
# Run the UVM testbench below against the MAC, then against a copy that ignores backpressure
import json, os, tempfile
from cocotb_tools.runner import get_runner

def run(rtl):
    d = tempfile.mkdtemp()
    open(f"{d}/test_uvm.py", "w").write(BENCH)
    open(f"{d}/axis_mac.v", "w").write(rtl)
    os.environ["RESULT_FILE"] = f"{d}/r.json"            # each test appends its results here in final_phase
    runner = get_runner("icarus")
    saved = os.dup(1), os.dup(2)
    with open(f"{d}/sim.log", "w") as log:              # keep the simulator's own log out of the way
        os.dup2(log.fileno(), 1); os.dup2(log.fileno(), 2)
        try:
            runner.build(sources=[f"{d}/axis_mac.v"], hdl_toplevel="axis_mac", build_dir=f"{d}/b", timescale=("1ns", "1ps"))
            runner.test(hdl_toplevel="axis_mac", test_module="test_uvm", test_dir=d, build_dir=f"{d}/b")
        finally:
            os.dup2(saved[0], 1); os.dup2(saved[1], 2)
    return json.load(open(f"{d}/r.json"))

def main():
    good = run(RTL)
    r = good["WithCorners"]
    print("the component tree (TLM ports and exports left out):")
    print("\n".join("   " + line for line in r["tree"]))
    print("phases, in order :", " -> ".join(r["phases"]))
    print("build_phase ran  :", ", ".join(r["order"]["build"]), "  (parents first)")
    print("connect_phase ran:", ", ".join(r["order"]["connect"]), "  (children first)")
    for label, res in (("the MAC as specified", good), ("the MAC ignoring backpressure (s_tready tied high)", run(BUGGY))):
        print(f"\n{label}:")
        for test, v in res.items():
            holes = f"  holes: {', '.join(v['holes'])}" if v["holes"] else ""
            print(f"  {test:17s} {v['driver']:11s} {v['cycles']:4d} cycles | {v['compared']} compared, {v['mismatches']:3d} wrong,"
                  f" {v['lost']:2d} lost | coverage {v['coverage']}{holes}")

BENCH = r'''# test_uvm.py: a complete UVM testbench in Python (pyuvm on cocotb). Every class maps to a UVM class of the same name.
import os, json, random
import cocotb
from cocotb.clock import Clock
from cocotb.triggers import RisingEdge, ReadOnly
import pyuvm
from pyuvm import *

PHASES = []                                   # every phase the test component passes through, in order
ORDER = {"build": [], "connect": []}           # which components ran build / connect, in order
RESULTS = {}

def golden(pairs):                            # the reference model: the spec, in plain integers
    return max(-128, min(127, (sum(x * w for x, w in pairs) + 64) >> 7))

# ---------------------------------------------------------------- transactions
class MacItem(uvm_sequence_item):
    """One transaction: a whole dot product, not a single beat."""
    def __init__(self, name, pairs=None):
        super().__init__(name)
        self.pairs = pairs or []
    def randomize(self, rng):                      # realistic data: full-range activations, small weights
        self.pairs = [(rng.randint(-128, 127), rng.randint(-20, 20)) for _ in range(rng.randint(1, 16))]

class RandomSeq(uvm_sequence):
    async def body(self):
        n = ConfigDB().get(None, "", "N_ITEMS")
        rng = random.Random(ConfigDB().get(None, "", "SEED"))
        for i in range(n):
            item = MacItem(f"item{i}")
            await self.start_item(item)            # wait until the driver asks for an item
            item.randomize(rng)
            await self.finish_item(item)           # hand it over; returns when the driver is done

class CornerSeq(uvm_sequence):
    async def body(self):
        for pairs in ([(-128, -128)] * 16, [(127, -128)] * 16, [(1, 64)], [(-1, 64)], [(0, 0)]):
            item = MacItem("corner", pairs)
            await self.start_item(item)
            await self.finish_item(item)

# ---------------------------------------------------------------- the input agent
class Driver(uvm_driver):
    IDLE = 0.25                                    # chance of an idle cycle before each beat
    def start_of_simulation_phase(self):
        self.dut = cocotb.top
        self.rng = random.Random(7)
    async def run_phase(self):
        dut = self.dut
        dut.s_tvalid.value = 0
        while True:
            item = await self.seq_item_port.get_next_item()
            for k, (x, w) in enumerate(item.pairs):
                while self.rng.random() < self.IDLE:
                    dut.s_tvalid.value = 0
                    await RisingEdge(dut.clk)
                dut.s_tvalid.value, dut.s_tlast.value = 1, int(k == len(item.pairs) - 1)
                dut.s_tdata.value = ((x & 0xFF) << 8) | (w & 0xFF)
                while True:                        # AXI rule: hold the beat until it is accepted
                    await ReadOnly()
                    ok = bool(dut.s_tready.value)
                    await RisingEdge(dut.clk)
                    if ok: break
            dut.s_tvalid.value = 0
            self.seq_item_port.item_done()

class BurstDriver(Driver):
    IDLE = 0.0                                     # never idles: swapped in by a factory override

class InMonitor(uvm_component):
    """Watches the input handshake and rebuilds whole dot products from accepted beats."""
    def build_phase(self):
        self.ap = uvm_analysis_port("ap", self)
    async def run_phase(self):
        dut, pairs = cocotb.top, []
        while True:
            await RisingEdge(dut.clk)
            await ReadOnly()
            if dut.rst_n.value and dut.s_tvalid.value and dut.s_tready.value:
                d = int(dut.s_tdata.value)
                pairs.append(((d >> 8) - 256 * (d >> 15), (d & 0xFF) - 256 * ((d >> 7) & 1)))
                if dut.s_tlast.value:
                    self.ap.write(MacItem("seen", pairs))
                    pairs = []

class InAgent(uvm_agent):
    def build_phase(self):
        ORDER["build"].append(self.get_name())
        self.sqr = uvm_sequencer("sqr", self)
        self.drv = Driver.create("drv", self)      # created through the factory, so it can be overridden
        self.mon = InMonitor("mon", self)
    def connect_phase(self):
        ORDER["connect"].append(self.get_name())
        self.drv.seq_item_port.connect(self.sqr.seq_item_export)

# ---------------------------------------------------------------- the output agent
class ReadyDriver(uvm_component):
    """The consumer side: drives TREADY at random, which is backpressure."""
    async def run_phase(self):
        dut, rng = cocotb.top, random.Random(9)
        while True:
            dut.m_tready.value = int(rng.random() < 0.6)
            await RisingEdge(dut.clk)

class OutMonitor(uvm_component):
    def build_phase(self):
        self.ap = uvm_analysis_port("ap", self)
    async def run_phase(self):
        dut = cocotb.top
        while True:
            await RisingEdge(dut.clk)
            await ReadOnly()
            if dut.m_tvalid.value and dut.m_tready.value:
                self.ap.write(dut.m_tdata.value.to_signed())

class OutAgent(uvm_agent):
    def build_phase(self):
        self.rdy = ReadyDriver("rdy", self)
        self.mon = OutMonitor("mon", self)

# ---------------------------------------------------------------- checking
class Scoreboard(uvm_component):
    def build_phase(self):
        ORDER["build"].append(self.get_name())
        self.in_fifo = uvm_tlm_analysis_fifo("in_fifo", self)
        self.out_fifo = uvm_tlm_analysis_fifo("out_fifo", self)
        self.in_get = uvm_get_port("in_get", self)
        self.out_get = uvm_get_port("out_get", self)
    def connect_phase(self):
        ORDER["connect"].append(self.get_name())
        self.in_get.connect(self.in_fifo.get_export)
        self.out_get.connect(self.out_fifo.get_export)
    def check_phase(self):                          # runs after the run phase: compare everything
        n = bad = 0
        while self.out_get.can_get():
            _, actual = self.out_get.try_get()
            _, item = self.in_get.try_get()
            n += 1
            bad += int(actual != golden(item.pairs))
        lost = 0
        while self.in_get.can_get():                # inputs that never produced an output
            self.in_get.try_get(); lost += 1
        RESULTS["compared"], RESULTS["mismatches"], RESULTS["lost"] = n, bad, lost

class Coverage(uvm_subscriber):
    BINS = ("K = 1", "K >= 8", "negative", "zero", "positive", "saturates high", "saturates low")
    def build_phase(self):
        self.hit = set()
    def write(self, item):
        acc, y = sum(x * w for x, w in item.pairs), golden(item.pairs)
        for b, cond in zip(self.BINS, (len(item.pairs) == 1, len(item.pairs) >= 8, y < 0, y == 0, y > 0,
                                       (acc + 64) >> 7 > 127, (acc + 64) >> 7 < -128)):
            if cond: self.hit.add(b)
    def report_phase(self):
        RESULTS["coverage"] = f"{len(self.hit)}/{len(self.BINS)}"
        RESULTS["holes"] = [b for b in self.BINS if b not in self.hit]

class MacEnv(uvm_env):
    def build_phase(self):
        ORDER["build"].append(self.get_name())
        self.inp = InAgent("inp", self)
        self.out = OutAgent("out", self)
        self.sb = Scoreboard("sb", self)
        self.cov = Coverage("cov", self)
    def connect_phase(self):
        ORDER["connect"].append(self.get_name())
        self.inp.mon.ap.connect(self.sb.in_fifo.analysis_export)
        self.inp.mon.ap.connect(self.cov.analysis_export)
        self.out.mon.ap.connect(self.sb.out_fifo.analysis_export)

# ---------------------------------------------------------------- tests
def tree(c, depth=0):                         # the component hierarchy, without TLM ports and exports
    lines = [f"{'   ' * depth}{c.get_name()} ({type(c).__name__})"]
    for ch in c.get_children():
        if not any(k in type(ch).__name__.lower() for k in ("port", "export", "imp")):
            lines += tree(ch, depth + 1)
    return lines

class MacTest(uvm_test):
    CORNERS = True
    def build_phase(self):
        PHASES.append("build"); RESULTS.clear(); ORDER["build"].clear(); ORDER["connect"].clear()
        ORDER["build"].append(self.get_name())
        ConfigDB().set(None, "*", "N_ITEMS", 300)
        ConfigDB().set(None, "*", "SEED", 2026)
        self.env = MacEnv("env", self)
    def connect_phase(self):
        PHASES.append("connect"); ORDER["connect"].append(self.get_name())
    def end_of_elaboration_phase(self):
        PHASES.append("end_of_elaboration")
        RESULTS["tree"] = tree(self)
        RESULTS["driver"] = type(self.env.inp.drv).__name__
    def start_of_simulation_phase(self):  PHASES.append("start_of_simulation")
    async def run_phase(self):
        PHASES.append("run")
        self.raise_objection()                     # "don't end the run phase yet"
        dut = cocotb.top
        cocotb.start_soon(Clock(dut.clk, 10, unit="ns").start())
        dut.rst_n.value = 0
        for _ in range(3): await RisingEdge(dut.clk)
        dut.rst_n.value = 1                        # release reset on a clock edge, like everything else
        t0 = cocotb.utils.get_sim_time("ns")
        await RandomSeq("random").start(self.env.inp.sqr)
        if self.CORNERS:
            await CornerSeq("corners").start(self.env.inp.sqr)
        for _ in range(100): await RisingEdge(dut.clk)    # let the last results drain
        RESULTS["cycles"] = int(cocotb.utils.get_sim_time("ns") - t0) // 10
        self.drop_objection()                      # all objections dropped: the run phase ends
    def extract_phase(self):              PHASES.append("extract")
    def check_phase(self):                PHASES.append("check")
    def report_phase(self):               PHASES.append("report")
    def final_phase(self):
        PHASES.append("final")
        RESULTS["phases"] = list(PHASES); PHASES.clear()
        RESULTS["order"] = {k: list(v) for k, v in ORDER.items()}
        out = os.environ["RESULT_FILE"]
        allr = json.load(open(out)) if os.path.exists(out) else {}
        allr[type(self).__name__] = dict(RESULTS)
        json.dump(allr, open(out, "w"))

@pyuvm.test()
class RandomOnly(MacTest):
    CORNERS = False

@pyuvm.test()
class WithCorners(MacTest):
    pass

@pyuvm.test()
class BurstyWithCorners(MacTest):
    def build_phase(self):
        uvm_factory().set_type_override_by_type(Driver, BurstDriver)   # same env, different driver
        super().build_phase()
'''

# the DUT: Chapter 22's axis_mac, unchanged
RTL = r"""

module axis_mac (
    input  wire        clk, rst_n,
    // AXI4-Stream in: one (x, w) pair per beat, TLAST on the last term of each dot product
    input  wire        s_tvalid,
    output wire        s_tready,
    input  wire [15:0] s_tdata,                    // {x, w}, both INT8
    input  wire        s_tlast,
    // AXI4-Stream out: one INT8 result per dot product
    output reg         m_tvalid,
    input  wire        m_tready,
    output reg  [7:0]  m_tdata
);
    wire signed [7:0] x = s_tdata[15:8], w = s_tdata[7:0];
    wire s_fire = s_tvalid && s_tready;            // a beat moves only when both are high
    wire m_fire = m_tvalid && m_tready;
    assign s_tready = !m_tvalid || m_tready;       // backpressure: stall while a result is stuck at the output

    reg signed [23:0] acc;
    reg first;
    wire signed [23:0] sum = (first ? 24'sd0 : acc) + x * w;
    wire signed [23:0] scaled = (sum + 24'sd64) >>> 7;          // round half up, Q4.11 -> Q3.4
    wire        [7:0]  sat = scaled > 127 ? 8'd127 : scaled < -128 ? 8'h80 : scaled[7:0];

    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin
            acc <= 0;  first <= 1'b1;  m_tvalid <= 1'b0;  m_tdata <= 0;
        end else begin
            if (m_fire) m_tvalid <= 1'b0;                        // the consumer took the result
            if (s_fire) begin
                acc   <= sum;
                first <= s_tlast;
                if (s_tlast) begin m_tdata <= sat; m_tvalid <= 1'b1; end
            end
        end
endmodule
"""
BUGGY = RTL.replace("assign s_tready = !m_tvalid || m_tready;", "assign s_tready = 1'b1;")

main()
```

```text
the component tree (TLM ports and exports left out):
   uvm_test_top (WithCorners)
      env (MacEnv)
         inp (InAgent)
            sqr (uvm_sequencer)
            drv (Driver)
            mon (InMonitor)
         out (OutAgent)
            rdy (ReadyDriver)
            mon (OutMonitor)
         sb (Scoreboard)
            in_fifo (uvm_tlm_analysis_fifo)
            out_fifo (uvm_tlm_analysis_fifo)
         cov (Coverage)
phases, in order : build -> connect -> end_of_elaboration -> start_of_simulation -> run -> extract -> check -> report -> final
build_phase ran  : uvm_test_top, env, inp, sb   (parents first)
connect_phase ran: inp, sb, env, uvm_test_top   (children first)

the MAC as specified:
  RandomOnly        Driver      3638 cycles | 300 compared,   0 wrong,  0 lost | coverage 5/7  holes: saturates high, saturates low
  WithCorners       Driver      3685 cycles | 305 compared,   0 wrong,  0 lost | coverage 7/7
  BurstyWithCorners BurstDriver 2818 cycles | 305 compared,   0 wrong,  0 lost | coverage 7/7

the MAC ignoring backpressure (s_tready tied high):
  RandomOnly        Driver      3486 cycles | 291 compared, 235 wrong,  9 lost | coverage 5/7  holes: saturates high, saturates low
  WithCorners       Driver      3531 cycles | 294 compared, 238 wrong, 11 lost | coverage 7/7
  BurstyWithCorners BurstDriver 2628 cycles | 289 compared, 228 wrong, 16 lost | coverage 7/7
```

Read the output from the top. The tree is the environment that every test shares. The phase order is fixed. The build and connect lines show the two directions: the test is built first and its children after it, while connections are made children first.

All three tests pass on the correct MAC, and the differences between them are the point. `RandomOnly` compares 300 results with no mismatches, yet leaves two coverage holes. Its random weights are small (−20 to 20), so no sum ever saturates. `WithCorners` runs the corner sequence after the random one and closes both bins. `BurstyWithCorners` is the same environment with the factory override: its driver never idles, so the same 305 transactions finish in 2,818 cycles instead of 3,685.

Against the buggy MAC, every test fails loudly, and for two reasons the scoreboard can tell apart. Results are **lost**: 9 to 16 inputs never produced an output, because a result still waiting in the output register was overwritten. And results are **wrong**: once one result is lost, the outputs and the expected results are out of step, so most later comparisons fail (235 of 291 in the first test). Note that `RandomOnly` would have failed this bug even with its coverage holes. Coverage measures what the stimulus exercised, not whether the design is right, and a bench needs both.

<div class="callout pitfall"><span class="ct">Pitfall</span>An early version of this bench reported exactly one wrong result per test on the correct MAC. The test released reset after a fixed 25 ns delay, half-way through a clock cycle, and started the sequence straight away. So the driver put the first beat, (35, 12), on the bus mid-cycle, and the DUT took it at the next edge. The monitor samples just after each edge, so it never saw that beat. It passed the scoreboard a dot product one term short, and the first comparison failed: 34 from the DUT, 31 expected. Releasing reset on a clock edge, as the bench above does, fixed it. In UVM, as in RTL, everything should happen on a clock edge, reset included. A single mismatch at the very start of a test is usually a bench problem, not a design bug.</div>

## The same structure in SystemVerilog

In a commercial flow the same bench is written in SystemVerilog with the UVM class library. The names map one to one: `uvm_sequence_item`, `uvm_sequence`, `uvm_driver`, `uvm_monitor`, `uvm_agent`, `uvm_env`, `uvm_test`, `uvm_config_db`, and the factory's `type_id::create` and `set_type_override`. Here is an excerpt. Constrained randomization (`rand` fields and `constraint` blocks) replaces the Python `randomize`, and is one of SystemVerilog's main attractions for verification:

```verilog
// no-run — an excerpt: UVM needs a simulator with full SystemVerilog class support; mac_env, burst_driver and axis_if are not shown
import uvm_pkg::*;
`include "uvm_macros.svh"

class mac_item extends uvm_sequence_item;              // one transaction: a whole dot product
  rand int unsigned k;
  rand byte         x[], w[];
  constraint c_len { k inside {[1:16]}; x.size() == k; w.size() == k; }
  constraint c_w   { foreach (w[i]) w[i] inside {[-20:20]}; }
  `uvm_object_utils(mac_item)
  function new(string name = "mac_item"); super.new(name); endfunction
endclass

class random_seq extends uvm_sequence #(mac_item);
  `uvm_object_utils(random_seq)
  function new(string name = "random_seq"); super.new(name); endfunction
  task body();
    repeat (300) begin
      mac_item it = mac_item::type_id::create("it");
      start_item(it);                                    // wait until the driver asks for an item
      if (!it.randomize()) `uvm_error("SEQ", "randomize failed")
      finish_item(it);                                   // hand it over; returns when the driver is done
    end
  endtask
endclass

class mac_driver extends uvm_driver #(mac_item);
  `uvm_component_utils(mac_driver)
  virtual axis_if vif;                                   // the DUT's pins, found through the config database
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  function void build_phase(uvm_phase phase);
    if (!uvm_config_db #(virtual axis_if)::get(this, "", "vif", vif)) `uvm_fatal("DRV", "no virtual interface")
  endfunction
  task run_phase(uvm_phase phase);
    forever begin
      seq_item_port.get_next_item(req);
      foreach (req.x[i]) begin                           // one beat per pair, held until accepted
        vif.s_tvalid <= 1; vif.s_tdata <= {req.x[i], req.w[i]}; vif.s_tlast <= (i == req.k - 1);
        do @(posedge vif.clk); while (!vif.s_tready);    // (production drivers sample through a clocking block)
      end
      vif.s_tvalid <= 0;
      seq_item_port.item_done();
    end
  endtask
endclass

class mac_test extends uvm_test;
  `uvm_component_utils(mac_test)
  mac_env env;
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  function void build_phase(uvm_phase phase);
    env = mac_env::type_id::create("env", this);         // created through the factory, so it can be overridden
  endfunction
  task run_phase(uvm_phase phase);
    random_seq seq = random_seq::type_id::create("seq");
    phase.raise_objection(this);                         // keep the run phase open ...
    seq.start(env.inp.sqr);
    phase.drop_objection(this);                          // ... until the sequence is done
  endtask
endclass

class bursty_test extends mac_test;                      // the same environment with a different driver
  `uvm_component_utils(bursty_test)
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  function void build_phase(uvm_phase phase);
    mac_driver::type_id::set_type_override(burst_driver::get_type());
    super.build_phase(phase);
  endfunction
endclass

// in the top module:  initial run_test();   and choose the test when the simulation starts: +UVM_TESTNAME=bursty_test
```

The test to run is picked when the simulation starts (`+UVM_TESTNAME=bursty_test`), so a regression of hundreds of tests reuses one compiled environment.

## When UVM is worth it

UVM pays off when interfaces are standard and reused, teams are large, and coverage closure is how the project decides it is done. For a small block owned by one person, a plain cocotb test or a vector-file bench ([Chapter 23](23_testbench_dut_vectors.md)) is quicker to write and just as good at finding bugs. Most chip projects use both: UVM environments at block and subsystem level, and simpler benches for quick experiments and for anything the ML team writes.

<div class="callout ml"><span class="ct">ML brain</span>UVM is to testbenches what PyTorch Lightning is to training loops: a framework that fixes the structure so the parts become reusable. Phases are Lightning's hooks (<code>setup</code>, <code>fit</code>, <code>test</code>, called in a fixed order). Agents are DataModules for one interface. Analysis-port subscribers are callbacks. The factory is dependency injection, swapping one class for another from configuration. The trade-off is also the same: more ceremony for a small job, and far less chaos for a large team.</div>

## Key Takeaways

- UVM (IEEE 1800.2) standardises testbench structure so parts are reusable: transactions, sequences, sequencers, drivers, monitors, agents, environments, scoreboards, coverage and tests.
- A sequence generates transactions with `start_item`/`finish_item`; the driver turns each into protocol-correct pin activity; the monitor turns pin activity back into transactions and broadcasts them through an analysis port.
- An agent bundles the sequencer, driver and monitor for one interface; the environment wires agents to a scoreboard and a coverage collector.
- Phases fix the order: build top-down, connect bottom-up, a concurrent run phase ended by objections, then extract, check, report and final.
- The configuration database passes settings without direct references, and factory overrides swap components per test. Here a `BurstDriver` cut the run from 3,685 to 2,818 cycles with no change to the environment.
- Coverage and checking are separate questions. Random tests passed with two coverage holes, which a corner sequence closed. The backpressure bug failed every test, with both lost and wrong results.

## Check Yourself

<details class="check"><summary>Why does build run top-down but connect bottom-up?</summary><p>A parent decides which children exist (and may configure or override them) before they are built, so build must start at the top. Connections need both ends to exist, so they are made after everything is built. Doing it bottom-up means each subtree is complete before its parent wires it into the rest.</p></details>
<details class="check"><summary>What ends the run phase?</summary><p>Objections. A component (usually the test) raises one while it has work to do and drops it when done; when no objections remain, the run phase ends for every component, including the forever-running drivers and monitors.</p></details>
<details class="check"><summary>The input monitor feeds both the scoreboard and the coverage collector. Why through an analysis port rather than direct calls?</summary><p>An analysis port is a broadcast with any number of subscribers, and the monitor needn't know who they are. Adding a second checker or a protocol logger means connecting another subscriber, with no change to the agent, which keeps the agent reusable.</p></details>
<details class="check"><summary>How would you add a test in which the consumer never applies backpressure?</summary><p>Write a subclass of the ready driver that always drives <code>m_tready</code> high, and add a test that sets a factory override from the ready-driver class to it before building the environment. Nothing else changes.</p></details>
<details class="check"><summary><code>RandomOnly</code> passed on the correct MAC with 5 of 7 bins covered. Is the block verified?</summary><p>No. Two behaviours, saturation high and low, were never exercised, so the design could be wrong there without any test noticing. Verification closes when the coverage plan is met, which here needed the corner sequence.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| IEEE 1800.2-2020 Standard for Universal Verification Methodology | IEEE, 2020 | [standards.ieee.org/ieee/1800.2/7567](https://standards.ieee.org/ieee/1800.2/7567/) | Component classes, phases (including the run-time schedule), objections, configuration database, factory |
| UVM reference implementation (UVM 2020 library for IEEE 1800.2) | Accellera | [accellera.org/downloads/standards/uvm](https://www.accellera.org/downloads/standards/uvm) | The SystemVerilog class library the excerpt uses |
| pyuvm | pyuvm contributors | [github.com/pyuvm/pyuvm](https://github.com/pyuvm/pyuvm) | UVM in Python on cocotb; ran the bench above (version 5.0) |
| The UVM Primer | Salemi · Boston Light Press, 2013 | ISBN 978-0974164939 | Sequences, agents, phases and the factory, taught step by step |
| cocotb · Icarus Verilog | open source | [github.com/cocotb/cocotb](https://github.com/cocotb/cocotb) · [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Simulation underneath pyuvm (cocotb 2.1, Icarus 12) |
| IEEE 1800-2023 SystemVerilog | IEEE, 2024 | [standards.ieee.org/ieee/1800/7743](https://standards.ieee.org/ieee/1800/7743/) | Classes and constrained randomization used by UVM |
| Verification (this guide, Chapter 15) | divine-benevolence, 2026 | [15_verification](15_verification.md) | UVM in one page, coverage and regressions |
