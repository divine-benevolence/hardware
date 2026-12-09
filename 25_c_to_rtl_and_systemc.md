---
title: "From C to RTL: HLS, Refinement and SystemC"
description: "The two ways a C model becomes hardware. The direct route, high-level synthesis, schedules the C into clock cycles: a toy HLS back end sweeps the unroll factor of a dot product and every version is checked against the C compiled by gcc, synthesized and costed, next to a hand-written design and a real Vitis HLS version with AXI4-Stream ports. The indirect, general route, refinement, keeps the C as the spec and adds detail one checked level at a time. SystemC ties the levels together: one SystemC testbench runs a loosely-timed model and the Verilog RTL (through verilator --sc) on the same 100,000 dot products."
related:
  - { id: chips-flow, why: "Where HLS and hand-written RTL sit in the whole design flow." }
  - { id: chips-fpga, why: "FPGAs, where HLS is used the most." }
---

[← Back to Contents](./README.md)

# From C to RTL: HLS, Refinement and SystemC

> **The one-sentence version:** There are two ways from a C model to RTL. Directly, a high-level synthesis tool schedules the C into clock cycles and writes the RTL for you. Indirectly, by refinement, the C stays the spec while engineers add detail one level at a time (bit-accurate, timed, cycle-accurate, RTL), checking each level against the one above with the same test vectors. SystemC is the C++ library that lets those levels, and the RTL itself, run in one simulation.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The pooling block went straight through <b data-t="hls">HLS</b>: unroll by four, <b data-t="ii">II</b> of one, two <b data-t="pragma">pragmas</b> and done. The MAC array is hand RTL, by <b data-t="refinement">refinement</b> from the <b data-t="c-model">C model</b>, and both are <b data-t="bit-exact">bit-exact</b> on the same <b data-t="test-vector">test vectors</b>. Software is already running on the <b data-t="systemc">SystemC</b> model, but it’s loosely timed, so nobody quotes a latency until the <b data-t="cycle-accurate">cycle-accurate</b> run, with the RTL pulled in through <b data-t="verilator">Verilator</b>.”</p><span class="oh-who">— an SoC architect, at the planning review</span></div>

## One C function, two routes

Every accelerator block starts life as an algorithm, and on an ML team that algorithm usually exists first as software: a NumPy reference, then a bit-accurate C model ([Chapter 12](12_the_four_models.md)). Here is the smallest interesting example, a 16-term INT8 dot product:

```cpp
// no-run — shown on its own here; the Python block below compiles this same function with gcc
int32_t dot(const int8_t x[16], const int8_t w[16]) {
    int32_t acc = 0;
    for (int i = 0; i < 16; i++)
        acc += x[i] * w[i];
    return acc;
}
```

Nothing in it says how many multipliers to build, how many clock cycles to take, or what the ports look like. Those are the decisions that turn an algorithm into hardware, and there are two ways to make them.

<figure class="plate"><div class="fig" data-fig="c2rtl"><noscript>Two routes from a C model to RTL: directly through HLS, which needs synthesizable fixed-width C; or by refinement, where engineers write RTL by hand and check it against the C model with the same test vectors.</noscript></div><figcaption><b>Two ways down.</b> HLS turns suitable C straight into RTL. Refinement keeps the C model as the spec and answer key while people design and check each more detailed level. Click a route.</figcaption></figure>

- **Directly**, with <span class="term" data-t="hls">high-level synthesis</span>: a tool reads the C and makes the decisions itself, guided by <span class="term" data-t="pragma">pragmas</span> and a clock constraint. The C *is* the design.
- **Indirectly**, by <span class="term" data-t="refinement">refinement</span>: engineers make the decisions, write the RTL themselves, and use the C as the specification and the answer key. The C is the *reference* for the design.

## The direct route: what an HLS tool does

An HLS tool compiles the C into a graph of operations (loads, multiplies, adds, compares) and the dependences between them. It then makes three decisions. **Scheduling** assigns each operation to a clock cycle, packing as many into a cycle as the clock period allows. **Allocation** decides how many multipliers, adders and memory ports to build. **Binding** assigns each operation to one of those units. Around the result it generates a controller (a state machine that steps through the schedule), the registers and multiplexers of the datapath, and the interface: here a start/done handshake, in Vitis `ap_start` and `ap_done`.

The pragmas steer those decisions. `UNROLL` by a factor U makes U copies of the loop body, so U multiply-accumulates run in parallel each cycle. `PIPELINE II=1` overlaps iterations so that a new one starts every cycle, where the <span class="term" data-t="ii">initiation interval</span> II is the number of cycles between starts ([Chapter 5](05_hand_hls_generators.md) has the full pragma table).

To see what an unroll factor turns into, here is a toy HLS back end. It doesn't parse C. It's a template that writes the RTL a real tool would produce for this loop at each unroll factor: U multipliers and an adder tree, an accumulator, a loop counter, and an `ap_start`/`ap_done` handshake. Each version is simulated on 300 random vector pairs and compared with the C itself, compiled by gcc. Then it's synthesized by Yosys to the same simple cells as [Chapter 7](07_gate_count_and_area.md). The last row is the indirect route: a 4-lane design written by hand from the spec.

```python
# One C function, two routes to hardware. Both are checked against the C itself, compiled by gcc.
import os, re, random, subprocess, tempfile

C_SRC = r"""
#include <stdint.h>
#include <stdio.h>
#define N 16
int32_t dot(const int8_t x[N], const int8_t w[N]) {        /* the algorithm: what an HLS tool would read */
    int32_t acc = 0;
    for (int i = 0; i < N; i++)
        acc += x[i] * w[i];
    return acc;
}
int main(void) {                                             /* reads test vectors, prints the C results */
    int8_t x[N], w[N]; int v;
    while (1) {
        for (int i = 0; i < N; i++) { if (scanf("%d", &v) != 1) return 0; x[i] = (int8_t)v; }
        for (int i = 0; i < N; i++) { if (scanf("%d", &v) != 1) return 1; w[i] = (int8_t)v; }
        printf("%d\n", dot(x, w));
    }
}
"""

def toy_hls(N, U):
    """A toy 'HLS' back end: schedule the loop as N/U cycles of U parallel MACs (UNROLL factor U) and emit RTL
    with an ap_start / ap_done handshake. Real tools parse the C, build a dataflow graph and schedule it
    against a clock constraint; this template only shows what such a schedule turns into."""
    T = N // U
    lanes = "\n".join(f"    wire signed [15:0] p{u} = $signed(x_flat[8*(i*{U}+{u}) +: 8]) * $signed(w_flat[8*(i*{U}+{u}) +: 8]);" for u in range(U))
    tree = " + ".join(f"p{u}" for u in range(U))
    return f"""
module dot_u{U} (input clk, rst_n, ap_start, input [{8*N-1}:0] x_flat, w_flat,
                 output reg ap_done, output reg signed [31:0] y);
    reg [{max(1, (T - 1).bit_length()) - 1}:0] i;           // loop counter: {T} iterations
    reg busy;
    reg signed [31:0] acc;
{lanes}
    wire signed [31:0] step = {tree};                    // {U} multipliers and an adder tree
    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin busy <= 0; ap_done <= 0; end
        else begin
            ap_done <= 0;
            if (ap_start && !busy) begin busy <= 1; i <= 0; acc <= 0; end
            else if (busy) begin
                acc <= acc + step;  i <= i + 1;
                if (i == {T - 1}) begin busy <= 0; ap_done <= 1; y <= acc + step; end
            end
        end
endmodule"""

HAND_RTL = """
module dot_hand (input clk, rst_n, ap_start, input [127:0] x_flat, w_flat,
                 output reg ap_done, output reg signed [31:0] y);
    // written by hand from the C model's spec: 4 MAC lanes, 4 iterations (the same choice as U = 4)
    reg [1:0] i; reg busy; reg signed [31:0] acc;
    wire signed [7:0] x0 = x_flat[32*i +: 8], x1 = x_flat[32*i+8 +: 8], x2 = x_flat[32*i+16 +: 8], x3 = x_flat[32*i+24 +: 8];
    wire signed [7:0] w0 = w_flat[32*i +: 8], w1 = w_flat[32*i+8 +: 8], w2 = w_flat[32*i+16 +: 8], w3 = w_flat[32*i+24 +: 8];
    wire signed [31:0] step = (x0 * w0 + x1 * w1) + (x2 * w2 + x3 * w3);
    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin busy <= 0; ap_done <= 0; end
        else begin
            ap_done <= 0;
            if (ap_start && !busy) begin busy <= 1; i <= 0; acc <= 0; end
            else if (busy) begin
                acc <= acc + step; i <= i + 1;
                if (i == 3) begin busy <= 0; ap_done <= 1; y <= acc + step; end
            end
        end
endmodule"""

def tb(top, n_tests):
    return f"""
module tb;
    reg clk = 0, rst_n = 0, ap_start = 0; reg [127:0] xf, wf; wire ap_done; wire signed [31:0] y;
    reg [127:0] X [0:{n_tests-1}], W [0:{n_tests-1}];
    integer t, c, total = 0;
    {top} dut(.clk(clk), .rst_n(rst_n), .ap_start(ap_start), .x_flat(xf), .w_flat(wf), .ap_done(ap_done), .y(y));
    always #5 clk = ~clk;
    initial begin
        $readmemh("x.hex", X); $readmemh("w.hex", W);
        repeat (2) @(negedge clk); rst_n = 1;
        for (t = 0; t < {n_tests}; t = t + 1) begin
            xf = X[t]; wf = W[t]; ap_start = 1; @(negedge clk); ap_start = 0; c = 1;
            while (!ap_done) begin @(negedge clk); c = c + 1; end
            $display("%0d", y); total = total + c;
        end
        $display("cycles %0d", total / {n_tests});
        $finish;
    end
endmodule"""

def synth(rtl, top):
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/x.v", "w").write(rtl)
        subprocess.run(["yosys", "-q", "-p", f"read_verilog -sv x.v; synth -flatten -top {top}; abc -g cmos2; opt_clean; "
                        "tee -o st.txt stat; tee -o ltp.txt ltp -noff"], cwd=d, check=True, capture_output=True)
        st, lt = open(f"{d}/st.txt").read(), open(f"{d}/ltp.txt").read()
    cells = dict((k, int(v)) for k, v in re.findall(r"\$_(\w+)_\s+(\d+)", st))
    ge = (4 * cells.get("NAND", 0) + 4 * cells.get("NOR", 0) + 2 * cells.get("NOT", 0)) / 4
    ffs = sum(v for k, v in cells.items() if k.startswith(("DFF", "SDFF")))
    return ge, ffs, int(re.search(r"length=(\d+)", lt).group(1))

N, NT = 16, 300
rng = random.Random(25)
vecs = [([rng.randint(-128, 127) for _ in range(N)], [rng.randint(-128, 127) for _ in range(N)]) for _ in range(NT)]
with tempfile.TemporaryDirectory() as d:
    open(f"{d}/dot.c", "w").write(C_SRC)
    subprocess.run(["gcc", "-O2", "-Wall", "-o", f"{d}/dot", f"{d}/dot.c"], check=True)
    c_out = subprocess.run([f"{d}/dot"], input=" ".join(str(v) for x, w in vecs for v in x + w), capture_output=True, text=True).stdout.split()
c_ref = [int(v) for v in c_out]
print(f"gcc ran the C on {len(c_ref)} random vector pairs: these are the reference answers\n")

def hexrow(v): return "".join(f"{b & 0xFF:02x}" for b in reversed(v))
def simulate(rtl, top):
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/x.hex", "w").write("".join(hexrow(x) + "\n" for x, w in vecs))
        open(f"{d}/w.hex", "w").write("".join(hexrow(w) + "\n" for x, w in vecs))
        open(f"{d}/t.v", "w").write(rtl + tb(top, NT))
        subprocess.run(["iverilog", "-g2012", "-o", "sim", "t.v"], cwd=d, check=True)
        out = subprocess.run(["vvp", "-n", "sim"], cwd=d, capture_output=True, text=True, check=True).stdout.split("\n")
    ys = [int(l) for l in out if l.lstrip("-").isdigit()]
    cyc = int(next(l for l in out if l.startswith("cycles")).split()[1])
    return sum(a != b for a, b in zip(ys, c_ref)) + abs(len(ys) - NT), cyc

def row(name, rtl, top, lanes):
    bad, cyc = simulate(rtl, top)
    ge, ffs, depth = synth(rtl, top)
    cost = (ge + 5.67 * ffs) * cyc / 1000           # area x time: GE (flip-flops at 5.67 GE, Chapter 7) x cycles
    print(f"{name:31s} | {lanes:5d} | {cyc:6d} | {ge:8.0f} | {ffs:10d} | {depth:5d} | {cost:13.1f} | {bad} wrong")

print("route                           | MACs  | cycles | logic GE | flip-flops | depth | kGE x cycles  | vs gcc")
for U in (1, 2, 4, 8, 16):
    row(f"direct: toy HLS, UNROLL={U}", toy_hls(N, U), f"dot_u{U}", U)
row("indirect: hand-written, 4 lanes", HAND_RTL, "dot_hand", 4)
```

```text
gcc ran the C on 300 random vector pairs: these are the reference answers

route                           | MACs  | cycles | logic GE | flip-flops | depth | kGE x cycles  | vs gcc
direct: toy HLS, UNROLL=1       |     1 |     17 |     3424 |         70 |    82 |          65.0 | 0 wrong
direct: toy HLS, UNROLL=2       |     2 |      9 |     5052 |         69 |    88 |          49.0 | 0 wrong
direct: toy HLS, UNROLL=4       |     4 |      5 |     8236 |         68 |    94 |          43.1 | 0 wrong
direct: toy HLS, UNROLL=8       |     8 |      3 |    14446 |         67 |   100 |          44.5 | 0 wrong
direct: toy HLS, UNROLL=16      |    16 |      2 |    26756 |         67 |   105 |          54.3 | 0 wrong
indirect: hand-written, 4 lanes |     4 |      5 |     8158 |         68 |    94 |          42.7 | 0 wrong
```

Every version, including the hand-written one, agrees with gcc on all 300 calls. Correctness isn't what the unroll factor changes; cost is. Doubling the lanes roughly halves the cycles per call (17, 9, 5, 3, 2: one cycle to start, then 16/U) and multiplies the logic by 1.5 to 1.9 at each step, from 3,424 to 26,756 GE. The flip-flops hardly change, because the accumulator, the result and the control are the same in every version.

The last column is the one an architect looks at: area × time, lower is better. Among the generated versions it is lowest at UNROLL=4 (43.1 thousand GE·cycles), with 8 close behind. Few lanes spend many cycles carrying the fixed cost of the accumulator and control. Many lanes waste a large share of their time on the start cycle, which is half of every call at UNROLL=16. The logic depth also grows, from 82 gates at UNROLL=1 to 105 at UNROLL=16, so the widest versions also need a slower clock or an extra pipeline stage. A real HLS tool weighs exactly these numbers against the clock constraint you give it. That's why its pragmas are a design-space search, not a formality.

The hand-written 4-lane design lands next to UNROLL=4: 8,158 against 8,236 GE, the same 5 cycles and the same depth, so its area × time is a hair lower (42.7). On a loop this regular, the two routes reach the same hardware. The differences between them are elsewhere: who controls the details, how much else the block has to do, and how the result is checked.

<div class="lab" data-lab="unroll" id="lab-unroll"><noscript>Interactive unroll explorer: pick an unroll factor and see the multipliers, cycles per call, gates, flip-flops, logic depth and area × time measured above, next to the hand-written design; optionally hide the start cycle to see how the best factor moves.</noscript></div>

### What a real HLS tool adds

The toy only chose an unroll factor. Production tools (AMD Vitis HLS, Siemens Catapult, Cadence Stratus, and open-source ones such as Bambu and Google's XLS) also schedule against a real clock period, pipeline loops, partition arrays into memory banks, and generate standard interfaces. Here is the streaming MAC of [Chapter 22](22_streaming_interfaces.md) written for Vitis HLS. Two pragmas turn the two `hls::stream` arguments into AXI4-Stream ports, with the valid/ready handshake and the backpressure generated by the tool:

```cpp
// no-run — AMD Vitis HLS (needs the vendor tool): Chapter 22's streaming MAC, written as C++ for HLS
#include <ap_int.h>
#include <ap_axi_sdata.h>
#include <hls_stream.h>
typedef ap_axis<16, 0, 0, 0> beat_t;                  // TDATA = {x, w}; the struct also carries TLAST, TKEEP, TSTRB
typedef ap_axis<8, 0, 0, 0>  result_t;

void axis_mac(hls::stream<beat_t> &s, hls::stream<result_t> &m) {
#pragma HLS INTERFACE mode=axis port=s                  // generates s_TVALID, s_TREADY, s_TDATA, s_TLAST, ...
#pragma HLS INTERFACE mode=axis port=m
#pragma HLS INTERFACE mode=ap_ctrl_none port=return     // no start/done handshake: a free-running stream block
  ap_int<24> acc = 0;
  beat_t b;
  do {
#pragma HLS PIPELINE II=1                               // one beat per clock cycle
    b = s.read();                                       // waits for TVALID; the tool writes the handshake logic
    ap_int<8> x = b.data.range(15, 8), w = b.data.range(7, 0);
    acc += x * w;
  } while (!b.last);                                    // TLAST ends the dot product
  ap_int<24> y = (acc + 64) >> 7;                       // round half up, as in Chapter 21
  result_t r;
  r.data = y > 127 ? 127 : y < -128 ? -128 : (int)y;    // saturate to INT8
  r.keep = -1; r.strb = -1; r.last = 1;
  m.write(r);                                           // waits for TREADY: backpressure, for free
}
```

The tool also reports what it built: the latency and II it achieved, and the multipliers, flip-flops and lookup tables it used. And it runs **C/RTL co-simulation**, in which the C testbench drives the generated RTL and the results are compared, the same bit-exact check the toy did with gcc. HLS still needs C written for hardware: fixed loop bounds, fixed-width types (`ap_int`, `ap_fixed`), no dynamic memory or recursion. The ML team's NumPy model can't go through as it stands. Someone first rewrites it in this style, keeping the original as the answer key.

## The indirect route: refinement

Refinement is the general method, used for any block, and for most of a large chip. The C model is written first and becomes the specification. The design then goes down one level of detail at a time, and each level is checked against the one above it with the same test vectors before the next one is written:

<figure class="plate"><div class="fig" data-fig="refine"><noscript>The refinement ladder: an untimed algorithm, then a bit-accurate C model, a loosely-timed SystemC model, a cycle-accurate model, RTL and finally gates. Each level adds detail and is checked against the level above with the same vectors.</noscript></div><figcaption><b>Refinement, one checked level at a time.</b> Each level adds one kind of detail: exact bits, then rough timing, then exact cycles, then wires, then gates. Click a level to see what it knows, what it's for, and what it's checked against.</figcaption></figure>

1. **Untimed algorithm.** NumPy or PyTorch: what the block computes, in floating point.
2. **Bit-accurate C model.** The same computation in the integer arithmetic the hardware will use, with its rounding and saturation ([Chapter 21](21_mac_unit.md)). From here on, results are compared bit for bit.
3. **Loosely-timed model.** The architecture: which blocks, which buffers, roughly how long each transaction takes. Fast enough to run real workloads and real software.
4. **Cycle-accurate model.** Exactly how many cycles everything takes, stalls included.
5. **RTL.** Written by hand, linted, verified with testbenches and UVM ([Chapters 23](23_testbench_dut_vectors.md) and [24](24_uvm_flow.md)).
6. **Gates.** Synthesis, then equivalence checking against the RTL.

Not every team writes every level. Many go straight from the bit-accurate C to RTL, and some blocks inside a refined design are generated by HLS. What makes it refinement is that the levels are written separately and checked against each other. The C never *becomes* the RTL. It stays the RTL's answer key.

Why go the long way when a tool could do it directly? Because the designer controls everything: the pipeline, the widths, the clocking, the area. Because HLS handles control-heavy blocks (protocol engines, arbiters, DMA controllers) poorly, and a chip is full of them. And because the intermediate models are valuable in themselves. The loosely-timed one lets software and architecture work start a year or more before the RTL is ready.

## SystemC: one simulation for every level

Levels 3 and 4 are usually written in <span class="term" data-t="systemc">SystemC</span>, a C++ class library (IEEE 1666) for modelling hardware. It adds what plain C++ lacks: modules with ports, concurrent processes, signals and FIFOs between them, clocks, and an event-driven simulation kernel with its own notion of time, much like a Verilog simulator's. Because it's ordinary C++, a model can call the ML team's C code directly. And because Verilator can turn RTL into a SystemC module (`verilator --sc`), the RTL can be dropped into the same simulation.

Here is one SystemC testbench with two models of the streaming MAC. `MacLT` is loosely timed: a whole dot product arrives as one transaction in a FIFO, the model computes the result, then waits 10 ns per beat to stand in for the hardware's speed. `TbRTL` drives the real Verilog from [Chapter 22](22_streaming_interfaces.md), converted by Verilator, pin by pin and cycle by cycle on a 100 MHz clock. Both run the same 100,000 random dot products and are checked against the same C function. The RTL runs twice, once with a consumer that's always ready and once with idle input cycles and backpressure:

```python
# Build one SystemC testbench around two models of the MAC, then run both on the same 100,000 dot products
import math, os, subprocess, tempfile, time

SC_MAIN = r"""// sc_main.cpp: one SystemC testbench, two models of the streaming MAC.
//   lt  : the architect's loosely-timed model, one transaction = one whole dot product
//   rtl : Chapter 22's Verilog, turned into a SystemC module by verilator --sc, driven pin by pin
#include <systemc>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include "Vaxis_mac.h"
using namespace sc_core;

struct Beat { int x, w; bool last; };
using Txn = std::vector<Beat>;                             // one transaction: a dot product
inline std::ostream& operator<<(std::ostream& o, const Txn& t) { return o << t.size() << " beats"; }

static int rescale(long long acc) {                        // the spec: round half up, >> 7, saturate to INT8
    long long y = (acc + 64) >> 7;
    return y > 127 ? 127 : y < -128 ? -128 : (int)y;
}
static std::vector<Txn> tests;
static std::vector<int> expect_y;
static int n_got = 0, n_bad = 0;
static bool stalls = false;
static void check(int y) { n_bad += (y != expect_y[n_got]); if (++n_got == (int)tests.size()) sc_stop(); }

// ------------------------------------------------ level 1: loosely timed. No clock, no pins.
SC_MODULE(MacLT) {
    sc_fifo_in<Txn> in;  sc_fifo_out<int> out;
    void run() {
        while (true) {
            Txn t = in.read();                             // a whole dot product arrives in one call
            long long acc = 0;
            for (auto& b : t) acc += (long long)b.x * b.w;
            wait(10 * t.size(), SC_NS);                    // timing by annotation: one beat per 10 ns cycle
            out.write(rescale(acc));
        }
    }
    SC_CTOR(MacLT) { SC_THREAD(run); }
};
SC_MODULE(TbLT) {
    sc_fifo<Txn> to_mac{4};  sc_fifo<int> from_mac{4};  MacLT mac{"mac"};
    void produce() { for (auto& t : tests) to_mac.write(t); }
    void consume() { while (true) check(from_mac.read()); }
    SC_CTOR(TbLT) { mac.in(to_mac); mac.out(from_mac); SC_THREAD(produce); SC_THREAD(consume); }
};

// ------------------------------------------------ level 2: the RTL, cycle by cycle, pin by pin
SC_MODULE(TbRTL) {
    sc_clock clk{"clk", 10, SC_NS};
    sc_signal<bool> rst_n, s_tvalid, s_tready, s_tlast, m_tvalid, m_tready;
    sc_signal<uint32_t> s_tdata, m_tdata;                  // Verilator maps buses of up to 32 bits to uint32_t
    Vaxis_mac dut{"dut"};
    void drive() {                                         // AXI4-Stream source: hold each beat until it is taken
        rst_n = 0; for (int i = 0; i < 3; i++) wait(clk.posedge_event()); rst_n = 1;
        size_t cyc = 0;
        for (auto& t : tests) for (auto& b : t) {
            while (stalls && cyc++ % 4 == 3) { s_tvalid = 0; wait(clk.posedge_event()); }   // an idle cycle in 4
            s_tvalid = 1; s_tlast = b.last; s_tdata = ((b.x & 0xFF) << 8) | (b.w & 0xFF);
            do wait(clk.posedge_event()); while (!s_tready.read());
        }
        s_tvalid = 0;
    }
    void sink() {                                          // the consumer: with stalls, ready 2 cycles in 3
        size_t cyc = 0;
        while (true) {
            m_tready = !stalls || (cyc++ % 3 != 2);
            wait(clk.posedge_event());
            if (rst_n.read() && m_tvalid.read() && m_tready.read()) check((int8_t)(m_tdata.read() & 0xFF));
        }
    }
    SC_CTOR(TbRTL) {
        dut.clk(clk); dut.rst_n(rst_n); dut.s_tvalid(s_tvalid); dut.s_tready(s_tready); dut.s_tlast(s_tlast);
        dut.s_tdata(s_tdata); dut.m_tvalid(m_tvalid); dut.m_tready(m_tready); dut.m_tdata(m_tdata);
        SC_THREAD(drive); SC_THREAD(sink);
    }
};

int sc_main(int argc, char* argv[]) {
    sc_report_handler::set_actions(SC_INFO, SC_DO_NOTHING);
    const char* mode = argv[1];
    stalls = !strcmp(mode, "rtl-stalls");
    srand(25);
    for (int i = 0; i < atoi(argv[2]); i++) {              // the same random dot products for every model
        Txn t; int K = 1 + rand() % 16; long long a = 0;
        for (int k = 0; k < K; k++) { Beat b{rand() % 256 - 128, rand() % 256 - 128, k == K - 1}; a += (long long)b.x * b.w; t.push_back(b); }
        tests.push_back(t); expect_y.push_back(rescale(a));
    }
    auto t0 = std::chrono::steady_clock::now();
    if (strncmp(mode, "rtl", 3)) { TbLT tb("tb"); sc_start(); } else { TbRTL tb("tb"); sc_start(); }
    double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    long beats = 0; for (auto& t : tests) beats += t.size();
    std::printf("%d %d %.0f %ld %g %s\n", n_got, n_bad, sc_time_stamp().to_seconds() * 1e6, beats, beats / secs, sc_release());
    return 0;
}
"""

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

d = tempfile.mkdtemp()
open(f"{d}/sc_main.cpp", "w").write(SC_MAIN)
open(f"{d}/axis_mac.v", "w").write(RTL)
t0 = time.time()
subprocess.run(["verilator", "--sc", "--exe", "--build", "-j", "2", "-Wno-fatal", "-o", "mac_sc",
                "axis_mac.v", "sc_main.cpp"], cwd=d, check=True, capture_output=True)
print("verilator --sc turned axis_mac.v into a SystemC module and built the testbench in",
      "seconds" if time.time() - t0 < 60 else "minutes")

N = 100_000
env = dict(os.environ, SYSTEMC_DISABLE_COPYRIGHT_MESSAGE="1")
res = {}
for mode, what in (("lt", "loosely timed C++ model"), ("rtl", "RTL, consumer always ready"),
                   ("rtl-stalls", "RTL, idle and backpressure cycles")):
    out = subprocess.run([f"{d}/obj_dir/mac_sc", mode, str(N)], capture_output=True, text=True, env=env, check=True).stdout
    got, bad, us, beats, rate, version = out.split()
    if mode == "lt": print(f"SystemC {version}\n")
    res[mode] = float(us), float(rate)
    print(f"{mode:10s} {what:34s} {got} results, {bad} wrong, {float(us):6.0f} us of simulated time")

print(f"\n{int(beats):,} beats in all. With stalls the RTL took {res['rtl-stalls'][0] / res['lt'][0] - 1:.0%} longer than the LT model predicts.")
ratio = res["lt"][1] / res["rtl"][1]
print(f"The LT model simulated about {10 ** round(math.log10(ratio))}x more beats per second of wall-clock time than the RTL.")
```

```text
verilator --sc turned axis_mac.v into a SystemC module and built the testbench in seconds
SystemC 2.3.4-Accellera

lt         loosely timed C++ model            100000 results, 0 wrong,   8496 us of simulated time
rtl        RTL, consumer always ready         100000 results, 0 wrong,   8496 us of simulated time
rtl-stalls RTL, idle and backpressure cycles  100000 results, 0 wrong,  11557 us of simulated time

849,571 beats in all. With stalls the RTL took 36% longer than the LT model predicts.
The LT model simulated about 10x more beats per second of wall-clock time than the RTL.
```

All three runs produce 100,000 correct results, so the loosely-timed model and the RTL agree on every bit. When the stream flows freely, they also agree on time, to the microsecond, because the model's "10 ns per beat" is exactly what the RTL does with nothing stalling it. Add the idle and backpressure cycles and the RTL takes 36 % longer: most of it from the source's idle cycles, the rest from results waiting for the consumer. The loosely-timed model can't see either, because it has no clock and no handshake. That is the difference between <span class="term" data-t="cycle-accurate">loosely timed and cycle-accurate</span>, and the reason architects don't quote a throughput figure from a loosely-timed model.

What the loosely-timed model gives in return is speed: about ten times more beats per second here, where a transaction is a single dot product. Virtual platforms model whole tiles, DMA transfers or layers as single transactions, and run orders of magnitude faster than RTL ([Chapter 2](02_abstraction_ladder.md)). That is fast enough to boot firmware and run a network ([Chapter 14](14_simulators_and_emulators.md)). This build used SystemC 2.3.4. The current release, SystemC 3.0, implements IEEE 1666-2023 and requires C++17.

SystemC is also the meeting point of the two routes. Catapult and Stratus accept SystemC as an HLS input, so a team can refine a model down to a cycle-accurate SystemC description and then synthesize that directly.

## Which route when

| | Direct (HLS) | Indirect (refinement) |
|---|---|---|
| The C is | the design | the specification and answer key |
| Who decides cycles, lanes, ports | the tool, steered by pragmas | engineers |
| Suits | regular datapaths, filters, FPGA kernels, fast exploration | anything, especially control-heavy blocks and the most area- or timing-critical datapaths |
| Changing the design | edit the C or the pragmas, rerun | edit the RTL, and the model if the spec changed |
| How it's checked | C/RTL co-simulation against the C testbench | the same vectors at every level, bit-exact |
| Typical users | FPGA teams; ASIC teams for selected blocks | most ASIC datapaths and all control logic |

The routes mix freely. On the same chip, one block may come from HLS, the next may be refined by hand, and both are checked against the same C model with the same vectors. The bit-exact comparison is common to both and is what makes either trustworthy.

<div class="callout ml"><span class="ct">ML brain</span>HLS is <code>torch.compile</code> for hardware: the code you wrote becomes the kernel, and you steer it with hints such as unroll factors and pipelining, as you would with Triton block sizes. Refinement is writing the CUDA kernel by hand and testing it against the PyTorch reference with <code>torch.testing.assert_close</code>, except that in hardware the tolerance is zero. A loosely-timed SystemC model is your roofline estimate; the cycle-accurate run is the profiler trace. The first tells you roughly how fast; only the second shows the stalls.</div>

## Key Takeaways

- There are two routes from a C model to RTL. Directly, an HLS tool schedules the C into cycles, allocates and binds hardware, and writes the RTL. Indirectly, by refinement, engineers write each more detailed level and check it against the one above.
- HLS pragmas trade area for time. Here, unrolling the dot product cut its cycles from 17 to 2 but raised its logic from 3,424 to 26,756 GE, and area × time was lowest at UNROLL=4.
- On a regular loop, HLS and hand-written RTL reached the same hardware (8,236 against 8,158 GE, both 5 cycles). Every version agreed with gcc on all 300 calls.
- Real HLS tools also generate standard interfaces (AXI4-Stream from `hls::stream`), report latency, II and resources, and check the RTL against the C by co-simulation. The C must be written for hardware first.
- Refinement is the general method: algorithm, bit-accurate C, loosely-timed model, cycle-accurate model, RTL, gates, each checked bit-exactly with the same vectors. The C stays the answer key.
- SystemC runs every level in one C++ simulation, the RTL included through `verilator --sc`. The loosely-timed model matched the RTL bit for bit, and ran about ten times faster. But it missed the 36 % that stalls added, which only the cycle-accurate run could show.

## Check Yourself

<details class="check"><summary>What are scheduling, allocation and binding?</summary><p>Scheduling puts each operation of the C into a clock cycle. Allocation decides how many hardware units (multipliers, adders, memory ports) to build. Binding assigns each operation to one of those units. Together they turn an untimed program into a datapath and a controller.</p></details>
<details class="check"><summary>Why does area × time get worse at UNROLL=16 even though each call is fastest there?</summary><p>Each call spends one cycle on the start handshake. At UNROLL=16 that's one of only two cycles, so half the time the 16 multipliers sit idle, while their area is paid all the time. Overlapping the start with the previous call (a pipelined schedule) would remove that waste, and the best unroll factor would move up.</p></details>
<details class="check"><summary>Your NumPy reference uses float32 and <code>np.clip</code>. Can it go straight into HLS?</summary><p>No. First rewrite it as C++ in hardware style, with fixed-width integer or fixed-point types, fixed loop bounds and no dynamic memory, and check that rewrite bit-exactly against a bit-accurate model. Then either synthesize it with HLS or use it as the answer key for hand-written RTL.</p></details>
<details class="check"><summary>The loosely-timed model and the RTL agreed on every result. Why not use the model's timing for the performance report?</summary><p>Its timing is an annotation, 10 ns per beat, not a consequence of the hardware. It can't see idle input cycles or backpressure, which here added 36 %. Performance numbers need a cycle-accurate model or the RTL.</p></details>
<details class="check"><summary>What does <code>verilator --sc</code> make possible?</summary><p>It turns RTL into a SystemC module, with SystemC ports and signals, so the real Verilog can be dropped into a SystemC simulation next to transaction-level models. A virtual platform can then swap one block's loosely-timed model for its RTL and run the same software and the same test vectors.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| High-Level Synthesis: From Algorithm to Digital Circuit | Coussy & Morawiec (eds.) · Springer, 2008 | ISBN 978-1402085871 | Scheduling, allocation and binding; how HLS tools are built |
| A Survey and Evaluation of FPGA High-Level Synthesis Tools | Nane et al. · IEEE TCAD 35(10), 2016 | [doi.org/10.1109/TCAD.2015.2513673](https://doi.org/10.1109/TCAD.2015.2513673) | What HLS tools do well and badly, compared on the same benchmarks |
| Vitis High-Level Synthesis User Guide (UG1399) | AMD, 2025 | [docs.amd.com/r/en-US/ug1399-vitis-hls](https://docs.amd.com/r/en-US/ug1399-vitis-hls) | `INTERFACE mode=axis`, `ap_axis`, `hls::stream`, `PIPELINE`, `UNROLL`, C/RTL co-simulation |
| Bambu (PandA framework) | Politecnico di Milano | [github.com/ferrandi/PandA-bambu](https://github.com/ferrandi/PandA-bambu) | An open-source C/C++-to-Verilog HLS tool |
| XLS: Accelerated HW Synthesis | Google | [github.com/google/xls](https://github.com/google/xls) | An open-source HLS toolchain |
| IEEE 1666-2023 SystemC Language Reference Manual | IEEE / Accellera, 2023 | [standards.ieee.org/ieee/1666/10835](https://standards.ieee.org/ieee/1666/10835/) | Modules, processes, channels, time and the simulation kernel |
| SystemC reference implementation | Accellera | [github.com/accellera-official/systemc](https://github.com/accellera-official/systemc) | SystemC 3.0 implements IEEE 1666-2023 with C++17; this chapter ran 2.3.4 |
| Verilator User Guide | Snyder et al. | [verilator.org/guide/latest](https://verilator.org/guide/latest/) | `--sc`: RTL as a SystemC module; port type mapping |
| Yosys · Icarus Verilog · GCC | open source | [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) · [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) · [gcc.gnu.org](https://gcc.gnu.org/) | Synthesized and simulated every version; compiled the C reference |
| Three Ways to Write RTL (this guide, Chapter 5) | divine-benevolence, 2026 | [05_hand_hls_generators](05_hand_hls_generators.md) | Pragmas, II and bit-accurate types |
