---
title: "Testbench, DUT & Test Vectors — and the Tools That Run Them"
description: "The three words every verification conversation uses: the DUT, the testbench and the test vector. A portable vector-file testbench run unchanged on Icarus Verilog and on Verilator (and the end-of-file trap that broke it), Verilator's lint as a check-in gate, the ML team's C model called from SystemVerilog through DPI-C, the same vectors driven from Python with cocotb, and which kind of bench suits which job."
related:
  - { id: chips-verif, why: "Testbenches, SVA, coverage, UVM and formal at full depth." }
  - { id: quant-debug, why: "The model-side debugging habits that pair with vector-based hardware tests." }
---

[← Back to Contents](./README.md)

# Testbench, DUT & Test Vectors — and the Tools That Run Them

> **The one-sentence version:** The DUT is the block being tested. The testbench is the simulation-only code that drives it and checks it. Test vectors are the inputs and expected outputs, written by a reference model into files that any bench can replay. Keeping those three separate is what lets one set of answers check the RTL on Icarus, on Verilator, through a C model over DPI, from Python with cocotb, and later on the chip itself.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="dut">DUT</b> is <b data-t="lint">lint</b>-clean, and the <b data-t="test-vector">test vectors</b> come from the <b data-t="c-model">C model</b>. The same <b data-t="testbench">testbench</b> runs on Icarus when we debug and on <b data-t="verilator">Verilator</b> for the nightly <b data-t="regression">regression</b>. The block-level scoreboard calls the C model over <b data-t="dpi">DPI</b>, and the ML team’s checks are in <b data-t="cocotb">cocotb</b>. Last week’s hang? A vector file with no newline at the end. Verilator dropped the last line.”</p><span class="oh-who">— a verification engineer, at the weekly sync</span></div>

## Three words

[Step 6](p06_verilog.md) introduced them, and every later conversation uses them:

- The <span class="term" data-t="dut">DUT</span> (design, or device, under test) is the RTL being checked. In this chapter it is the AXI4-Stream MAC from [Chapter 22](22_streaming_interfaces.md). The DUT is the only part that becomes silicon.
- The <span class="term" data-t="testbench">testbench</span> is everything around it that exists only in simulation: a clock, reset, a **driver** that turns inputs into signal changes on the DUT's pins, a **monitor** that watches its outputs, and a **checker** that compares them with the expected results.
- A <span class="term" data-t="test-vector">test vector</span> is one set of inputs plus the outputs they must produce. A separate reference program, the <span class="term" data-t="golden-model">golden model</span>, generates the vectors and writes them to files.

The separation matters more than any tool. The vectors don't depend on who wrote the bench. The bench doesn't depend on the simulator, as long as it sticks to features every simulator shares. And the DUT doesn't know it is being tested.

<figure class="plate"><div class="fig" data-fig="benches"><noscript>The golden model writes stim.hex and expect.hex; one testbench (driver, DUT, monitor, checker) reads them; the same files feed Icarus, Verilator, a cocotb test and the chip tester; a DPI-C bench calls the C model directly instead of reading files.</noscript></div><figcaption><b>One set of answers, many benches.</b> The golden model's vector files are the fixed point; simulators, Python benches and eventually the silicon tester all replay them. Click a box.</figcaption></figure>

## A portable vector-file testbench

Here is the bench in full. It is plain Verilog with no simulator-specific features, so it runs on any simulator:

- `stim.hex` holds one input beat per line: `{last, x, w}` as five hex digits. `expect.hex` holds one expected result per dot product. `$readmemh` loads each into a memory.
- The **driver** is the first half of the `always` block. It presents the next beat, holds it until the DUT accepts it (the handshake rules of Chapter 22), and idles one cycle in four.
- The consumer side drops `m_tready` one cycle in three: deliberate backpressure.
- The **monitor and checker** take each result as it leaves the DUT and compare it with the next line of `expect.hex`.
- A **watchdog** ends the run if the DUT hangs, so a broken design fails quickly instead of running forever.

The idle and backpressure patterns are fixed, not random. That is deliberate: functions like `$urandom` don't produce the same sequence on every simulator, and a bench meant to give identical results everywhere must not depend on them. Python writes 20,000 random dot products as vectors, and the same two files then go to two very different simulators:

```python
# One vector-file testbench, two simulators: Icarus Verilog (event-driven) and Verilator (compiled to C++)
import math, random, subprocess, tempfile, time

def golden(pairs):                                   # the spec: round half up, >> 7, saturate to INT8
    return max(-128, min(127, (sum(x * w for x, w in pairs) + 64) >> 7))

def main():
    rng = random.Random(23)
    tests = [[(rng.randint(-128, 127), rng.randint(-128, 127)) for _ in range(rng.randint(1, 16))] for _ in range(20000)]
    beats = [(int(k == len(t) - 1), x, w) for t in tests for k, (x, w) in enumerate(t)]
    d = tempfile.mkdtemp()
    with open(f"{d}/stim.hex", "w") as f:            # one beat per line: {last, x, w} in hex
        f.write("".join(f"{l:01x}{x & 0xFF:02x}{w & 0xFF:02x}\n" for l, x, w in beats))
    with open(f"{d}/expect.hex", "w") as f:          # one expected result per dot product
        f.write("".join(f"{golden(t) & 0xFF:02x}\n" for t in tests))
    open(f"{d}/tb.sv", "w").write(TB)
    open(f"{d}/dut.v", "w").write(RTL)
    print(f"vectors: {len(tests)} dot products, {len(beats)} beats; stim.hex starts",
          " ".join(open(f"{d}/stim.hex").read().split()[:4]), "...")

    def timed(cmd):
        t0 = time.perf_counter()
        out = subprocess.run(cmd, cwd=d, capture_output=True, text=True, check=True).stdout
        return out, time.perf_counter() - t0

    P = {"NBEATS": len(beats), "NTESTS": len(tests)}  # the same parameters, each tool's own flag
    _, ib = timed(["iverilog", "-g2012", *[f"-Ptb.{k}={v}" for k, v in P.items()], "-o", "sim", "tb.sv", "dut.v"])
    i_out, ir = timed(["vvp", "-n", "sim"])
    _, vb = timed(["verilator", "--binary", "--timing", "-Wno-fatal", "--top-module", "tb",
                   *[f"-G{k}={v}" for k, v in P.items()], "-o", "Vtb", "tb.sv", "dut.v"])
    v_out, vr = timed([f"{d}/obj_dir/Vtb"])
    result = lambda out: [l for l in out.splitlines() if "results" in l][0]
    roughly = lambda s: "milliseconds" if s < 0.1 else "under a second" if s < 1 else "seconds"
    print("Icarus Verilog :", result(i_out))
    print("Verilator      :", result(v_out))
    print(f"build : Icarus took {roughly(ib)}, Verilator {roughly(vb)} (it writes C++ and compiles it)")
    print(f"run   : Verilator was about {10 ** round(math.log10(ir / vr)):,}x faster on this small block")

TB = r"""
// A self-checking testbench driven by vector files. Runs unchanged on Icarus Verilog and on Verilator.
module tb;
    parameter NBEATS = 1, NTESTS = 1;
    reg clk = 0, rst_n = 0, s_tvalid = 0, s_tlast = 0, m_tready = 0;
    reg [15:0] s_tdata = 0;
    wire s_tready, m_tvalid; wire [7:0] m_tdata;
    axis_mac dut (.*);                                   // the DUT
    always #5 clk = ~clk;

    reg [16:0] stim [0:NBEATS-1];                        // test vectors: {last, x, w} per beat
    reg [7:0]  expect_y [0:NTESTS-1];                    // golden outputs, one per dot product
    integer k = 0, n_got = 0, n_bad = 0, cycles = 0;

    always @(posedge clk) if (rst_n) begin               // driver: present beats, hold until accepted
        cycles <= cycles + 1;
        if (!s_tvalid || s_tready) begin
            if (k < NBEATS && (cycles % 4 != 3)) begin   // a fixed pattern of idle cycles
                s_tvalid <= 1; {s_tlast, s_tdata} <= stim[k]; k <= k + 1;
            end else s_tvalid <= 0;
        end
        m_tready <= (cycles % 3 != 2);                   // a fixed pattern of backpressure
        if (m_tvalid && m_tready) begin                  // monitor + checker
            if (m_tdata !== expect_y[n_got]) n_bad <= n_bad + 1;
            n_got <= n_got + 1;
        end
    end
    initial begin
        $readmemh("stim.hex", stim);
        $readmemh("expect.hex", expect_y);
        repeat (2) @(negedge clk); rst_n = 1;
        while (n_got != NTESTS && cycles < 20 * NBEATS) @(posedge clk);   // with a watchdog
        $display("%0d results, %0d mismatches, %0d cycles", n_got, n_bad, cycles);
        $finish;
    end
endmodule
"""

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

main()
```

```text
vectors: 20000 dot products, 170122 beats; stim.hex starts 0aa88 01d58 04237 0c2e2 ...
Icarus Verilog : 20000 results, 0 mismatches, 229884 cycles
Verilator      : 20000 results, 0 mismatches, 229884 cycles
build : Icarus took milliseconds, Verilator seconds (it writes C++ and compiles it)
run   : Verilator was about 10x faster on this small block
```

Both simulators report the same 20,000 results with no mismatches, in exactly the same number of cycles, which is the point of a portable bench. They differ in how they get there. Icarus Verilog is an event-driven interpreter: it compiles in milliseconds, keeps four-state values (`x` and `z` show up as such), and suits a quick edit-and-rerun loop. <span class="term" data-t="verilator">Verilator</span> translates the design and bench into C++ and compiles that. Building takes seconds, and the result runs about ten times faster on this small block. On large designs the gap is usually much wider ([Chapter 14](14_simulators_and_emulators.md)). Verilator is two-state, so an uninitialised register reads 0 instead of `x`. Since version 5 it accepts testbench timing (`#5`, `@(posedge clk)`) with `--timing`, which is why this bench needed no changes.

## The trap: one missing newline

The bench above writes a newline after every line, including the last. Here is why that matters:

```python
# A portability trap: the same 3-line vector file, with and without a newline at the end
import os, subprocess, tempfile
d = tempfile.mkdtemp()
open(f"{d}/no_nl.hex", "w").write("0a\n0b\n0c")          # an editor or a script that forgets the final newline
open(f"{d}/nl.hex", "w").write("0a\n0b\n0c\n")
open(f"{d}/t.sv", "w").write("""module t;
    reg [7:0] a [0:2], b [0:2];
    initial begin
        $readmemh("no_nl.hex", a);  $readmemh("nl.hex", b);
        $display("last entry without final newline = %h, with = %h", a[2], b[2]);
        $finish;
    end
endmodule
""")
def run(cmd): return subprocess.run(cmd, cwd=d, capture_output=True, text=True, check=True).stdout
run(["iverilog", "-g2012", "-o", "sim", "t.sv"])
print("Icarus Verilog", run(["iverilog", "-V"]).split()[3], ":", run(["vvp", "-n", "sim"]).splitlines()[0])
run(["verilator", "--binary", "-Wno-fatal", "t.sv"])
print("Verilator", run(["verilator", "--version"]).split()[1], "    :", run([f"{d}/obj_dir/Vt"]).splitlines()[0])
```

```text
Icarus Verilog 12.0 : last entry without final newline = 0c, with = 0c
Verilator 5.020     : last entry without final newline = 00, with = 0c
```

With the final newline missing, the Verilator 5.020 build used for this guide never loads the file's last value: the entry stays at its initial value, 0 in a two-state simulator. Icarus reads it either way. A testbench that expected one more result than it ever received would hang, and without the watchdog it would hang silently. The habit that prevents it is simple: **always end vector files with a newline, and always give a bench a watchdog.** Other tools may behave differently, and that is exactly the point. A vector file should be written so that no tool's parser has to make a choice.

## Lint before you simulate

<span class="term" data-t="lint">Lint</span> reads the RTL without running it and flags code that is legal but usually wrong. Teams run it on every check-in and treat a warning as a failure, unless someone has reviewed it and recorded a **waiver** in the source. Here is Verilator's lint (`--lint-only -Wall`) on four files: [Step 6](p06_verilog.md)'s deliberately sloppy MAC, a corrected version, and a one-line module that widens a signed value on purpose, before and after its waiver:

```python
# Lint as a gate: every RTL file must be warning-free, or carry a reviewed waiver, before it is simulated
import re, subprocess, tempfile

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
CLEAN = """module mac_clean (
    input  wire              clk, start,
    input  wire signed [7:0] w, x,
    output reg  signed [7:0] y
);
    reg  signed [23:0] acc;
    wire signed [15:0] prod = w * x;
    wire signed [23:0] sum  = acc + { {8{prod[15]}}, prod };    // sign extension written out: 16 -> 24 bits
    wire signed [23:0] scaled = acc >>> 8;
    always @(posedge clk) begin
        acc <= start ? 24'sd0 : sum;                         // '<=' in a clocked block; widths match
        y   <= scaled > 24'sd127  ? 8'sd127 :                // saturate instead of truncating
               scaled < -24'sd128 ? 8'h80   : scaled[7:0];
    end
endmodule
"""
WIDEN = """module widen (input signed [15:0] prod, input signed [23:0] acc, output signed [23:0] sum);
    assign sum = acc + prod;                          // relies on Verilog sign-extending prod: intended
endmodule
"""
WAIVED = WIDEN.replace("    assign sum = acc + prod;", "    /* verilator lint_off WIDTHEXPAND */           // reviewed: the widening is intended\n"
                       "    assign sum = acc + prod;\n    /* verilator lint_on WIDTHEXPAND */")

def lint(module, src, label):
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/{module}.v", "w").write(src)
        err = subprocess.run(["verilator", "--lint-only", "-Wall", f"{module}.v"], cwd=d, capture_output=True, text=True).stderr
    found = sorted(re.findall(r"%Warning-(\w+): [^:\s]+:(\d+):\d+:", err), key=lambda f: int(f[1]))
    print(f"{label:22s} {len(found)} warning(s)" + "".join(f"  {k} (line {line})" for k, line in found))

lint("mac_sloppy", SLOPPY, "mac_sloppy")
lint("mac_clean", CLEAN, "mac_clean")
lint("widen", WIDEN, "widen")
lint("widen", WAIVED, "widen, with a waiver")
```

```text
mac_sloppy             6 warning(s)  UNUSEDSIGNAL (line 7)  WIDTHTRUNC (line 8)  WIDTHEXPAND (line 10)  BLKSEQ (line 10)  LATCH (line 11)  WIDTHTRUNC (line 12)
mac_clean              0 warning(s)
widen                  1 warning(s)  WIDTHEXPAND (line 2)
widen, with a waiver   0 warning(s)
```

The corrected MAC fixes each of the six findings: a 24-bit `sum`, `<=` in the clocked block, the debug register removed, an explicit saturating output instead of a truncated one, and `y` as a proper register instead of a latch. The `widen` module shows the other half of lint discipline. Adding a 16-bit signed product into a 24-bit sum relies on Verilog sign-extending it, which is exactly what is wanted. Chapter 21's `fxmac` does the same thing, and Verilator flags that line too. The right response is not to ignore the warning but to waive it where it occurs, with a comment saying who reviewed it, so the next real width bug still stands out.

## The C model inside the bench: DPI-C

Vector files have a limit: someone has to generate them in advance, and there are only as many as were written. The alternative is to call the golden model *during* simulation. SystemVerilog's <span class="term" data-t="dpi">Direct Programming Interface</span> (DPI-C) lets a testbench import a C function and call it like a Verilog function. The ML team's <span class="term" data-t="c-model">C model</span> then runs alongside the RTL: the driver pushes each random beat to both, and the scoreboard keeps a queue of the C model's predicted results and compares each DUT output as it appears.

```python
# DPI-C: the SystemVerilog testbench calls the C model directly, one function call per beat
import subprocess, tempfile

def main():
    d = tempfile.mkdtemp()
    for name, src in (("cmodel.c", C_MODEL), ("tb_dpi.sv", TB), ("axis_mac.v", RTL)):
        open(f"{d}/{name}", "w").write(src)
    subprocess.run(["verilator", "--binary", "--timing", "-Wno-fatal", "--top-module", "tb", "-o", "Vtb",
                    "tb_dpi.sv", "axis_mac.v", "cmodel.c"], cwd=d, check=True, capture_output=True)
    out = subprocess.run([f"{d}/obj_dir/Vtb"], cwd=d, capture_output=True, text=True, check=True).stdout
    print([l for l in out.splitlines() if "scoreboard" in l][0])

C_MODEL = r"""
/* The golden model, in C: the same arithmetic the hardware is specified to do. */
#ifdef __cplusplus
extern "C" {                              /* DPI-C needs C linkage, even when compiled as C++ */
#endif
static long long acc = 0;
void cm_push(int x, int w) { acc += (long long)x * w; }
int  cm_result(void) {
    long long y = (acc + 64) >> 7;          /* arithmetic shift: gcc's choice for negative values */
    acc = 0;
    return y > 127 ? 127 : y < -128 ? -128 : (int)y;
}
#ifdef __cplusplus
}
#endif
"""

TB = r"""
module tb;
    import "DPI-C" function void cm_push(input int x, input int w);     // the C model, called directly
    import "DPI-C" function int  cm_result();
    localparam int NTESTS = 20000;
    logic clk = 0, rst_n = 0, s_tvalid = 0, s_tlast = 0, m_tready = 0;
    logic [15:0] s_tdata = 0;
    logic s_tready, m_tvalid; logic [7:0] m_tdata;
    axis_mac dut (.*);
    always #5 clk = ~clk;

    int expected[$];                       // scoreboard queue: results the C model predicts, in order
    int n_got = 0, n_bad = 0;

    initial begin                          // stimulus + driver: random dot products, AXI-legal handshakes
        repeat (2) @(negedge clk); rst_n = 1;
        for (int t = 0; t < NTESTS; t++) begin
            int K = 1 + $urandom_range(15);
            for (int k = 0; k < K; k++) begin
                logic signed [7:0] x = 8'($urandom), w = 8'($urandom);
                while ($urandom_range(3) == 0) @(negedge clk);              // idle cycles, valid low
                s_tvalid = 1; s_tdata = {x, w}; s_tlast = (k == K - 1);
                cm_push(x, w);
                do @(posedge clk); while (!s_tready);                        // hold until accepted
                @(negedge clk); s_tvalid = 0;
            end
            expected.push_back(cm_result());
        end
    end
    always @(posedge clk) begin            // monitor + scoreboard on the output stream
        m_tready <= ($urandom_range(3) != 0);
        if (rst_n && m_tvalid && m_tready) begin
            if ($signed(m_tdata) != expected.pop_front()) n_bad++;
            n_got++;
            if (n_got == NTESTS) begin
                $display("DPI-C scoreboard: %0d results compared with the C model, %0d mismatches", n_got, n_bad);
                $finish;
            end
        end
    end
endmodule
"""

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

main()
```

```text
DPI-C scoreboard: 20000 results compared with the C model, 0 mismatches
```

Twenty thousand random dot products, each checked against the C model as it happened, with no files involved. Two details in the C file are worth copying. The functions sit inside `extern "C"`, because Verilator compiles `.c` files as C++, and without C linkage the compiler mangles the names and the link fails with "undefined reference". And the C model shifts a negative `long long` right, which C leaves implementation-defined ([Chapter 20](20_shift_and_scale.md)). GCC makes it arithmetic, which is what the spec wants; a portable C model would spell out the floor division instead.

## The same vectors from Python: cocotb

<span class="term" data-t="cocotb">cocotb</span> writes the testbench in Python. The simulator runs the RTL, and Python coroutines drive and watch its pins. Every `await` hands control back to the simulator until a clock edge or another event. The test below reads the same vector-file format, and its driver and consumer both stall at random (this time Python's own random generator, which is the same everywhere). It follows cocotb's safe pattern for each cycle: write the inputs, `await ReadOnly()` to sample once all signals have settled, then `await RisingEdge` for the edge on which the transfer happens.

```python
# cocotb: the same vectors, driven and checked from Python coroutines while Icarus simulates the RTL
import os, json, random, tempfile, textwrap
from cocotb_tools.runner import get_runner

TEST = textwrap.dedent('''
    import os, random, json
    import cocotb
    from cocotb.clock import Clock
    from cocotb.triggers import RisingEdge, ReadOnly

    def s8(h): v = int(h, 16); return v - 256 if v > 127 else v

    async def driver(dut, beats, rng):                       # AXI4-Stream source with random idle cycles
        for last, x, w in beats:
            while rng.random() < 0.25:
                dut.s_tvalid.value = 0
                await RisingEdge(dut.clk)
            dut.s_tvalid.value, dut.s_tlast.value, dut.s_tdata.value = 1, last, ((x & 0xFF) << 8) | (w & 0xFF)
            while True:                                      # hold the beat until it is accepted
                await ReadOnly()                             # everything has settled for this cycle
                accepted = bool(dut.s_tready.value)
                await RisingEdge(dut.clk)                    # the transfer happens at this edge
                if accepted: break
        dut.s_tvalid.value = 0

    @cocotb.test()
    async def vectors_from_files(dut):
        d = os.environ["VEC_DIR"]
        with open(f"{d}/stim.hex") as f: beats = [(int(l[0]), s8(l[1:3]), s8(l[3:5])) for l in f.read().split()]
        with open(f"{d}/expect.hex") as f: expect = [s8(v) for v in f.read().split()]
        rng = random.Random(1)
        cocotb.start_soon(Clock(dut.clk, 10, unit="ns").start())
        dut.rst_n.value, dut.s_tvalid.value, dut.m_tready.value = 0, 0, 0
        for _ in range(2): await RisingEdge(dut.clk)
        dut.rst_n.value = 1
        cocotb.start_soon(driver(dut, beats, rng))
        got = bad = 0
        while got < len(expect):                             # monitor + scoreboard, with random backpressure
            dut.m_tready.value = int(rng.random() < 0.7)
            await ReadOnly()
            fire, y = bool(dut.m_tvalid.value and dut.m_tready.value), dut.m_tdata.value.to_signed()
            await RisingEdge(dut.clk)
            if fire:
                bad += int(y != expect[got])
                got += 1
        json.dump({"got": got, "bad": bad}, open(os.environ["RESULT_FILE"], "w"))
''')
def main():
    d = tempfile.mkdtemp()                           # vector files, the test module and the RTL go here
    open(f"{d}/test_axis.py", "w").write(TEST)
    open(f"{d}/axis_mac.v", "w").write(RTL)
    def golden(pairs): return max(-128, min(127, (sum(x * w for x, w in pairs) + 64) >> 7))
    rng = random.Random(23)
    tests = [[(rng.randint(-128, 127), rng.randint(-128, 127)) for _ in range(rng.randint(1, 16))] for _ in range(2000)]
    beats = [(int(k == len(t) - 1), x, w) for t in tests for k, (x, w) in enumerate(t)]
    open(f"{d}/stim.hex", "w").write("".join(f"{l:01x}{x & 0xFF:02x}{w & 0xFF:02x}\n" for l, x, w in beats))
    open(f"{d}/expect.hex", "w").write("".join(f"{golden(t) & 0xFF:02x}\n" for t in tests))
    os.environ["VEC_DIR"] = d; os.environ["RESULT_FILE"] = f"{d}/r.json"
    runner = get_runner("icarus")                    # cocotb compiles the RTL with Icarus, then runs the test
    log_path = f"{d}/sim.log"                       # the simulator's own chatter goes to a log file
    saved = os.dup(1), os.dup(2)
    with open(log_path, "w") as log:
        os.dup2(log.fileno(), 1); os.dup2(log.fileno(), 2)
        try:
            runner.build(sources=[f"{d}/axis_mac.v"], hdl_toplevel="axis_mac", build_dir=f"{d}/build", timescale=("1ns", "1ps"))
            runner.test(hdl_toplevel="axis_mac", test_module="test_axis", test_dir=d, build_dir=f"{d}/build")
        finally:
            os.dup2(saved[0], 1); os.dup2(saved[1], 2)
    if os.path.exists(f"{d}/r.json"):
        r = json.load(open(f"{d}/r.json"))
        print(f"cocotb on Icarus: {r['got']} results from {len(beats)} beats, {r['bad']} mismatches with the golden model")
    else:
        print(open(log_path).read()[-3000:])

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

main()
```

```text
cocotb on Icarus: 2000 results from 17201 beats, 0 mismatches with the golden model
```

For an ML team, this is often the most natural bench. The golden model can be the same NumPy code that defines the quantized model, and the test reads like a pytest. The price is speed. Every cycle crosses between the simulator and Python, so cocotb runs slower than a pure-Verilog bench. Teams use it for block tests and pair it with Verilator, which cocotb also supports, when the cycle counts grow.

## Which bench for which job

| Bench | What it is good at | What it costs |
|---|---|---|
| Verilog bench + vector files | Portable to any simulator, an FPGA board or the silicon tester; easy to archive | Only as many tests as were generated |
| DPI-C with the C model | Unlimited random tests, checked live against the real reference | Needs a simulator with DPI and careful C linkage |
| cocotb (Python) | Fast to write; NumPy golden models; readable by the ML team | Slower per cycle |
| UVM ([Chapter 24](24_uvm_flow.md)) | Reusable agents, constrained-random stimulus and coverage at scale | A large framework and a learning curve |

Real projects use several: vector files for sign-off and the silicon tester, DPI or cocotb for random testing during development, and UVM where the block and the team are large.

<div class="callout ml"><span class="ct">ML brain</span>Test vectors are golden test cases checked into a regression suite, exactly like the (input, expected logits) pairs you keep for a model export. The same discipline applies. Regenerate them whenever the reference changes, version them with the RTL, and never edit an expected value by hand to make a test pass. When your quantization recipe changes (a new rounding, a new scale), the hardware team's first question is "where are the new vectors?"</div>

## Key Takeaways

- DUT, testbench and test vectors are three separate things: the RTL, the simulation-only code around it, and the reference answers in files.
- A portable vector-file bench avoids simulator-specific features (including random functions) and runs unchanged on Icarus and Verilator, with identical results and cycle counts.
- Icarus compiles in milliseconds and keeps X/Z; Verilator builds C++ for seconds and then runs faster (about 10× on this small block, usually much more on large designs) as a two-state model.
- End every vector file with a newline: Verilator 5.020 silently dropped an unterminated last line. And always give a bench a watchdog.
- Lint every RTL file: fix real findings and waive intended ones in the source, with a reviewer's comment.
- DPI-C runs the C model inside the simulation for unlimited live checks (wrap the C in `extern "C"`); cocotb drives the RTL from Python, which suits ML teams and NumPy golden models.

## Check Yourself

<details class="check"><summary>Why do the Icarus and Verilator runs report exactly the same cycle count?</summary><p>Both read the same vector files, and the bench's idle and backpressure patterns are fixed functions of the cycle count, not random calls. The DUT is the same, so the two simulators compute the same cycle-by-cycle behaviour. Only their speed differs.</p></details>
<details class="check"><summary>A test passes on Icarus and hangs on Verilator. Name two things to check first.</summary><p>The vector files (an unterminated last line, as above), and anything the bench reads before it is driven: Verilator is two-state, so an uninitialised value reads as 0 instead of x, and logic that was never reset can behave differently. The watchdog turns the hang into a failure with a message.</p></details>
<details class="check"><summary>When would you choose DPI over vector files?</summary><p>When you want many more random tests than you would store, or stimulus that reacts to the DUT, and the C model is cheap to call. Vector files win when the same tests must run outside simulation, on an FPGA or a silicon tester.</p></details>
<details class="check"><summary>Why is <code>extern "C"</code> needed around a C model linked with Verilator?</summary><p>Verilator compiles the C file with the C++ compiler, which mangles function names. The SystemVerilog import expects the plain C names, so without C linkage the link step can't find them.</p></details>
<details class="check"><summary>Lint flags a width expansion that you intended. What do you do?</summary><p>Waive it in the source, on that line only, with a comment saying why and who reviewed it. Don't turn the warning off for the whole project: the next unintended width bug would then pass silently.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Verilator User Guide | Snyder et al. | [verilator.org/guide/latest](https://verilator.org/guide/latest/) | `--binary`, `--timing`, `--lint-only -Wall`, warning names and waivers, two-state semantics |
| Verilator | Snyder et al. | [github.com/verilator/verilator](https://github.com/verilator/verilator) | Built and ran the benches (version 5.020) |
| Icarus Verilog | Williams et al. | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Ran the portable bench (version 12.0) |
| cocotb | cocotb contributors | [github.com/cocotb/cocotb](https://github.com/cocotb/cocotb) | Python testbench and runner (version 2.1) |
| IEEE 1800-2023 SystemVerilog | IEEE, 2024 | [standards.ieee.org/ieee/1800/7743](https://standards.ieee.org/ieee/1800/7743/) | `$readmemh`, DPI-C import semantics |
| Writing Testbenches using SystemVerilog | Bergeron, 2006 | ISBN 978-0387292212 | Self-checking benches, file-based stimulus, watchdogs |
| Streaming interfaces (this guide, Chapter 22) | divine-benevolence, 2026 | [22_streaming_interfaces](22_streaming_interfaces.md) | The DUT and its handshake rules |
