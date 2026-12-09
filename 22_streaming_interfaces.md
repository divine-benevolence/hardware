---
title: "Streaming Interfaces: Valid, Ready & AXI4-Stream"
description: "How hardware blocks pass a stream of data without losing or duplicating any of it: the valid/ready handshake and its two rules, AXI4-Stream's signals, a MAC with AXI4-Stream ports traced through a stall, a random-stall test with a protocol checker that catches a MAC ignoring backpressure, the throughput a direct connection loses (pq/(p+q−pq)), and skid buffers and FIFOs simulated and synthesized."
related:
  - { id: chips-soc, why: "How the blocks of a system-on-chip are wired together." }
  - { id: mo-dataflow, why: "Dataflow accelerators, where streams between layers are the whole design." }
---

[← Back to Contents](./README.md)

# Streaming Interfaces: Valid, Ready & AXI4-Stream

> **The one-sentence version:** Blocks that pass a stream of data agree on two wires, valid from the sender and ready from the receiver, and an item moves only at a clock edge where both are high. That rule makes stalls safe in both directions. Most of the engineering is in what it costs: cycles lost when the two sides disagree, buffers to win them back, and the long combinational ready path that a skid buffer cuts.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The conv engine is <b data-t="axi-stream">AXI4-Stream</b> in and out, with <code>TLAST</code> on each row. We lose a third of the cycles to <b data-t="backpressure">backpressure</b> from the writer, so it gets a 16-deep <b data-t="fifo">FIFO</b>. And the <b data-t="valid-ready">ready</b> chain through all six stages is now our <b data-t="critical-path">critical path</b>, so each stage boundary gets a <b data-t="skid-buffer">skid buffer</b>.”</p><span class="oh-who">— a micro-architect, planning the next timing closure</span></div>

## Why blocks need a handshake

Inside an accelerator, data flows from block to block: DMA engine to buffer, buffer to <span class="term" data-t="mac-array">MAC array</span>, array to post-processing, post-processing to memory. The blocks run off the same <span class="term" data-t="clock">clock</span> but not in lockstep. A DMA read waits on DRAM, and a writer stalls when the memory system is busy. A block whose output can't leave has to stop taking input, or it will overwrite results nobody has collected yet.

The standard answer is the <span class="term" data-t="valid-ready">valid/ready handshake</span>, introduced in [Step 12](p12_accelerator.md). The sender drives `valid` high when its data wires hold a real item. The receiver drives `ready` high when it can accept one. An item moves (a *transfer*, or a *beat*) at each rising edge where both were high during the cycle before. In every other cycle nothing moves and nothing is lost.

Two rules make it work, and the AXI4-Stream specification states both explicitly:

1. **Once valid is high, it stays high, with the data unchanged, until the transfer happens.** The sender may not withdraw or change an item it has offered.
2. **The sender must not wait for ready before raising valid.** The receiver *is* allowed to wait for valid before raising ready. If both waited for each other, nothing would ever move.

<figure class="plate"><div class="fig" data-fig="handshake"><noscript>A chain of three pipeline stages: valid and data flow forward, ready flows backward. Without skid buffers, ready ripples back through every stage in one cycle; a skid buffer at a boundary registers ready and cuts that path.</noscript></div><figcaption><b>Valid and data go forward; ready goes backward.</b> In a chain of stages, each stage's ready depends on the next one's in the same cycle, so one long combinational path runs from the end of the chain to its start. Toggle the skid buffers to see where they cut it.</figcaption></figure>

## AXI4-Stream: the handshake with standard names

[Step 13](p13_soc_and_package.md) introduced <span class="term" data-t="axi-stream">AXI4-Stream</span>, the member of Arm's AMBA family for address-free streams. Its signals are the handshake plus a few agreed extras:

| Signal | Direction | Meaning |
|---|---|---|
| `TVALID` | sender → receiver | the data wires hold a real beat |
| `TREADY` | receiver → sender | the receiver can accept a beat this cycle |
| `TDATA` | sender → receiver | the payload, a whole number of bytes wide |
| `TLAST` | sender → receiver | this beat ends a packet: a row, a tile, a dot product |
| `TKEEP`, `TSTRB` | sender → receiver | optional: which bytes of `TDATA` are real |
| `TID`, `TDEST`, `TUSER` | sender → receiver | optional: stream identity, routing and user sideband |

Here is the fixed-point MAC of [Chapter 21](21_mac_unit.md), cut down to one stage and given AXI4-Stream ports. Each input beat carries one (x, w) pair in `TDATA`, `TLAST` closes a dot product, and the output stream carries one rounded, saturated INT8 result per dot product. The interesting line is `assign s_tready = !m_tvalid || m_tready`. The MAC can take a new beat if its output register is empty, or if the result in it is leaving this cycle. That one line is <span class="term" data-t="backpressure">backpressure</span>: when the consumer stops, the MAC stops, and so does the producer behind it.

The testbench feeds two dot products and makes the consumer busy for three cycles, right when the first result appears:

```verilog
// run: iverilog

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

module tb;                                    // a directed test: two dot products, with the consumer stalling
    reg clk = 0, rst_n = 0, s_tvalid = 0, s_tlast = 0, m_tready = 1;
    reg [15:0] s_tdata = 0;
    wire s_tready, m_tvalid; wire [7:0] m_tdata;
    axis_mac dut (.*);
    always #5 clk = ~clk;
    reg [16:0] beats [0:4];                   // {last, x, w}: (16 x 32) + (-16 x 64), then 3 x (24 x 96)
    integer k = 0, c = 0;
    always @(posedge clk) if (rst_n) begin    // at each edge: print the cycle that just ended, then update
        c = c + 1;
        $write("%4d |    %0d     %0d   ", c, s_tvalid, s_tready);
        if (s_tvalid) $write("beat %0d %s", k, s_tready ? "moves " : "waits "); else $write("  -          ");
        $write("|    %0d     %0d  %4d", m_tvalid, m_tready, $signed(m_tdata));
        if (m_tvalid && m_tready) $display("   result taken");
        else if (m_tvalid)        $display("   result held");
        else                      $display("");
        if (s_tvalid && s_tready) k = k + 1;  // the source: present beat k until it is accepted
        s_tvalid <= (k < 5);
        {s_tlast, s_tdata} <= beats[k < 5 ? k : 4];
        m_tready <= !(c >= 3 && c <= 5);      // the consumer is busy (ready low) for three cycles
    end
    initial begin
        beats[0] = {1'b0, 8'd16, 8'd32};  beats[1] = {1'b1, -8'sd16, 8'd64};
        beats[2] = {1'b0, 8'd24, 8'd96};  beats[3] = {1'b0, 8'd24, 8'd96};  beats[4] = {1'b1, 8'd24, 8'd96};
        $display("edge | s_tvalid s_tready input  | m_tvalid m_tready m_tdata");
        repeat (2) @(negedge clk); rst_n = 1;
        repeat (10) @(posedge clk);
        #1 $finish;
    end
endmodule
```

```text
edge | s_tvalid s_tready input  | m_tvalid m_tready m_tdata
   1 |    0     1     -          |    0     1     0
   2 |    1     1   beat 0 moves |    0     1     0
   3 |    1     1   beat 1 moves |    0     1     0
   4 |    1     0   beat 2 waits |    1     0    -4   result held
   5 |    1     0   beat 2 waits |    1     0    -4   result held
   6 |    1     0   beat 2 waits |    1     0    -4   result held
   7 |    1     1   beat 2 moves |    1     1    -4   result taken
   8 |    1     1   beat 3 moves |    0     1    -4
   9 |    1     1   beat 4 moves |    0     1    -4
  10 |    0     1     -          |    1     1    54   result taken
```

The first dot product, 16 × 32 + (−16) × 64 = −512, comes out as −4 (−512 / 128 = −4, exactly). Its result is ready after edge 3, but the consumer holds `m_tready` low, so for three edges the result is *held*, unchanged, as rule 1 demands. Meanwhile `s_tready` is low too, so beat 2 waits at the input. That is backpressure travelling upstream in the same cycle. At edge 7 the consumer is ready again: the result leaves and beat 2 enters at the same edge, with no cycle wasted. The second dot product, 3 × 24 × 96 = 6912, gives 6912 / 128 = 54.0, so 54.

## Random stalls on both sides, and a protocol checker

A directed test only covers the stalls someone thought of. The real test makes both neighbours unpredictable: a producer that offers beats at random, but always obeys rule 1, and a consumer whose `ready` is random. A third piece, a **protocol checker**, watches the MAC's output and flags any cycle where a stalled result changed or disappeared. Run 400 dot products under five traffic patterns, then repeat with a planted bug, a MAC that ignores backpressure (`s_tready` tied high):

```python
# A MAC with AXI4-Stream ports, driven by a random (but legal) producer into a consumer that stalls at random.
import os, random, subprocess, tempfile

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

TB = r"""
module tb;
    parameter NBEATS = 1, NTESTS = 1, PV = 100, PR = 100;    // percent chance of valid / ready per cycle
    reg clk = 0, rst_n = 0;
    reg s_tvalid = 0, s_tlast = 0, m_tready = 0;
    reg [15:0] s_tdata = 0;
    wire s_tready, m_tvalid; wire [7:0] m_tdata;
    axis_mac dut (.*);
    always #5 clk = ~clk;

    reg [16:0] stim [0:NBEATS-1];
    reg [7:0]  expect_y [0:NTESTS-1];
    integer k = 0, n_out = 0, n_bad = 0, n_proto = 0, cycles = 0, seed = 11;
    reg pv = 0, pr = 0; reg [7:0] pd = 0;

    // producer: may offer a beat or not, at random -- but once TVALID is up it holds the beat until TREADY
    always @(posedge clk) if (rst_n) begin
        if (s_tvalid && s_tready) k = k + 1;
        if (!s_tvalid || s_tready) begin
            if (k < NBEATS && $urandom(seed) % 100 < PV) begin s_tvalid <= 1; {s_tlast, s_tdata} <= stim[k]; end
            else s_tvalid <= 0;
        end
    end
    // consumer: ready at random (backpressure), checks each result it accepts against the golden model
    always @(posedge clk) if (rst_n) begin
        m_tready <= $urandom(seed) % 100 < PR;
        if (m_tvalid && m_tready) begin
            if (m_tdata !== expect_y[n_out]) n_bad = n_bad + 1;
            n_out = n_out + 1;
        end
    end
    // protocol checker: a stalled beat (valid, not ready) must still be there, unchanged, next cycle
    always @(posedge clk) if (rst_n) begin
        if (pv && !pr && (!m_tvalid || m_tdata !== pd)) n_proto = n_proto + 1;
        pv <= m_tvalid; pr <= m_tready; pd <= m_tdata;
        cycles = cycles + 1;
    end
    initial begin
        $readmemh("stim.hex", stim);  $readmemh("expect.hex", expect_y);
        repeat (2) @(negedge clk);  rst_n = 1;
        wait (n_out == NTESTS || cycles > 50 * NBEATS);
        $write("%0d/%0d results, %0d wrong, %0d protocol violations, ", n_out, NTESTS, n_bad, n_proto);
        if (n_out == NTESTS) $display("%.2f beats/cycle", 1.0 * NBEATS / cycles);
        else                 $display("watchdog stopped it after %0d cycles", cycles);
        $finish;
    end
endmodule
"""

def golden(pairs):
    y = (sum(x * w for x, w in pairs) + 64) >> 7
    return max(-128, min(127, y))

rng = random.Random(22)
tests = [[(rng.randint(-128, 127), rng.randint(-128, 127)) for _ in range(rng.choice([1, 2, 3, 8, 16]))] for _ in range(400)]

def run(rtl, pv, pr):
    beats = [(int(k == len(t) - 1), x, w) for t in tests for k, (x, w) in enumerate(t)]
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/stim.hex", "w").write("\n".join(f"{l:01x}{x & 0xFF:02x}{w & 0xFF:02x}" for l, x, w in beats))
        open(f"{d}/expect.hex", "w").write("\n".join(f"{golden(t) & 0xFF:02x}" for t in tests))
        open(f"{d}/t.v", "w").write(rtl + TB)
        subprocess.run(["iverilog", "-g2012", f"-Ptb.NBEATS={len(beats)}", f"-Ptb.NTESTS={len(tests)}",
                        f"-Ptb.PV={pv}", f"-Ptb.PR={pr}", "-o", "sim", "t.v"], cwd=d, check=True)
        out = subprocess.run(["vvp", "-n", "sim"], cwd=d, capture_output=True, text=True, check=True).stdout
    return [l for l in out.splitlines() if "$finish" not in l][-1]

print(f"{len(tests)} dot products, {sum(map(len, tests))} beats\n")
for pv, pr in ((100, 100), (100, 50), (50, 100), (50, 50), (100, 10)):
    print(f"valid {pv:3d} %, ready {pr:3d} %:  {run(RTL, pv, pr)}")
print("\nplanted bug: the MAC ignores backpressure (s_tready tied high)")
bug = RTL.replace("assign s_tready = !m_tvalid || m_tready;", "assign s_tready = 1'b1;")
for pv, pr in ((100, 100), (100, 50)):
    print(f"valid {pv:3d} %, ready {pr:3d} %:  {run(bug, pv, pr)}")
```

```text
400 dot products, 2326 beats

valid 100 %, ready 100 %:  400/400 results, 0 wrong, 0 protocol violations, 1.00 beats/cycle
valid 100 %, ready  50 %:  400/400 results, 0 wrong, 0 protocol violations, 0.86 beats/cycle
valid  50 %, ready 100 %:  400/400 results, 0 wrong, 0 protocol violations, 0.51 beats/cycle
valid  50 %, ready  50 %:  400/400 results, 0 wrong, 0 protocol violations, 0.48 beats/cycle
valid 100 %, ready  10 %:  400/400 results, 0 wrong, 0 protocol violations, 0.39 beats/cycle

planted bug: the MAC ignores backpressure (s_tready tied high)
valid 100 %, ready 100 %:  400/400 results, 0 wrong, 0 protocol violations, 1.00 beats/cycle
valid 100 %, ready  50 %:  328/400 results, 319 wrong, 72 protocol violations, watchdog stopped it after 116301 cycles
```

The correct MAC delivers all 400 results under every pattern, with no protocol violations. Only the throughput changes. With the consumer ready half the time, it still moves 0.86 beats per cycle, because there is only one result per dot product (about six beats), so the consumer is rarely the one holding things up.

The buggy MAC passes perfectly when nobody ever stalls. Under backpressure it overwrites results that are still waiting: the checker counts 72 violations of rule 1, 72 results are lost, and since the scoreboard compares in order, 319 of the remaining 328 are reported wrong. The test never finishes; the watchdog ends it. The lesson is general. **A handshake bug is invisible until something stalls**, so every streaming test must stall both sides, at random, and check the protocol as well as the data.

## What a direct connection costs

Connect a producer straight to a consumer and cycles are lost whenever one side is willing and the other isn't. Suppose the producer has a new item with probability p in any cycle, and holds it until it's taken (rule 1), and the consumer is ready with probability q, independently. Let v be the fraction of cycles in which `valid` is high. `Valid` is high either because last cycle's item wasn't taken, with probability v(1 − q), or because a fresh item arrived, with probability p in the remaining cycles:

  v = v(1 − q) + p·(1 − v(1 − q)), so v = p / (p + q − pq), and throughput = q·v = **pq / (p + q − pq)**.

For p = q = ½ that is 1/3 of an item per cycle, although each side alone could manage ½. A buffer between the two lets the producer keep going while the consumer pauses, and vice versa, and with enough depth the throughput approaches min(p, q). Here are the two standard buffers, written in RTL, tested with random stalls (every beat numbered and checked for order), and synthesized with Yosys to count their cost:

```python
# A skid buffer and a FIFO, each tested with random stalls on both sides: every beat must arrive, once, in order.
import os, re, subprocess, tempfile

RTL = r"""
// Skid buffer: two registers. s_ready comes straight from a flip-flop, so the consumer's
// m_ready no longer ripples backwards through every stage in one clock cycle.
module skid #(parameter W = 16) (
    input clk, rst_n,
    input s_valid, output s_ready, input [W-1:0] s_data,
    output m_valid, input m_ready, output [W-1:0] m_data
);
    reg [W-1:0] main_d, skid_d;
    reg main_v, skid_v;
    assign s_ready = !skid_v;
    assign m_valid = main_v;
    assign m_data  = main_d;
    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin main_v <= 0; skid_v <= 0; end
        else if (!main_v || m_ready) begin             // the output slot is free or being emptied
            if (skid_v) begin main_d <= skid_d; main_v <= 1; skid_v <= 0; end
            else begin main_d <= s_data; main_v <= s_valid; end
        end else if (s_valid && s_ready) begin         // output stuck: park the new beat
            skid_d <= s_data; skid_v <= 1;
        end
endmodule

// Synchronous FIFO: DEPTH entries of W bits in a circular buffer.
module fifo #(parameter W = 16, DEPTH = 4) (
    input clk, rst_n,
    input s_valid, output s_ready, input [W-1:0] s_data,
    output m_valid, input m_ready, output [W-1:0] m_data
);
    localparam AW = DEPTH > 1 ? $clog2(DEPTH) : 1;
    reg [W-1:0] mem [0:DEPTH-1];
    reg [AW-1:0] rd, wr;
    reg [AW:0] count;
    assign s_ready = count < DEPTH;
    assign m_valid = count > 0;
    assign m_data  = mem[rd];
    wire push = s_valid && s_ready, pop = m_valid && m_ready;
    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin rd <= 0; wr <= 0; count <= 0; end
        else begin
            if (push) begin mem[wr] <= s_data; wr <= (wr == DEPTH - 1) ? 0 : wr + 1; end
            if (pop)  rd <= (rd == DEPTH - 1) ? 0 : rd + 1;
            count <= count + push - pop;
        end
endmodule
"""

TB = r"""
module tb;
    parameter KIND = 0, DEPTH = 4, N = 4000, PV = 50, PR = 50;      // KIND 0: wire, 1: skid, 2: fifo
    reg clk = 0, rst_n = 0, s_valid = 0, m_ready = 0;
    reg [15:0] s_data = 0;
    wire s_ready, m_valid; wire [15:0] m_data;
    generate
        if (KIND == 0) begin assign s_ready = m_ready; assign m_valid = s_valid; assign m_data = s_data; end
        else if (KIND == 1) skid #(16) u (.*);
        else fifo #(16, DEPTH) u (.*);
    endgenerate
    always #5 clk = ~clk;
    integer sent = 0, got = 0, bad = 0, cycles = 0, seed = 5;
    always @(posedge clk) if (rst_n) begin
        cycles = cycles + 1;
        if (s_valid && s_ready) sent = sent + 1;                     // producer: beats are 0, 1, 2, ...
        if (!s_valid || s_ready) begin
            if (sent < N && $urandom(seed) % 100 < PV) begin s_valid <= 1; s_data <= sent; end
            else s_valid <= 0;
        end
        if (m_valid && m_ready) begin                                // consumer: expects 0, 1, 2, ... in order
            if (m_data !== got[15:0]) bad = bad + 1;
            got = got + 1;
        end
        m_ready <= $urandom(seed) % 100 < PR;
    end
    initial begin
        repeat (2) @(negedge clk); rst_n = 1;
        wait (got == N || cycles > 100 * N);
        $display("%0d %0d %0d", got, bad, cycles);
        $finish;
    end
endmodule
"""

def sim(kind, depth=4, pv=50, pr=50, n=4000):
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/t.v", "w").write(RTL + TB)
        subprocess.run(["iverilog", "-g2012", f"-Ptb.KIND={kind}", f"-Ptb.DEPTH={depth}", f"-Ptb.N={n}",
                        f"-Ptb.PV={pv}", f"-Ptb.PR={pr}", "-o", "sim", "t.v"], cwd=d, check=True)
        out = subprocess.run(["vvp", "-n", "sim"], cwd=d, capture_output=True, text=True, check=True).stdout
    got, bad, cycles = map(int, out.split()[:3])
    return got, bad, n / cycles

def cost(top, params):
    with tempfile.TemporaryDirectory() as d:
        open(f"{d}/x.v", "w").write(RTL)
        sets = "; ".join(f"chparam -set {k} {v} {top}" for k, v in params.items())
        subprocess.run(["yosys", "-q", "-p", f"read_verilog -sv x.v; {sets}; synth -flatten -top {top}; abc -g cmos2; "
                        "opt_clean; tee -o st.txt stat"], cwd=d, check=True, capture_output=True)
        st = open(f"{d}/st.txt").read()
    cells = dict((k, int(v)) for k, v in re.findall(r"\$_(\w+)_\s+(\d+)", st))
    return sum(v for k, v in cells.items() if k.startswith("DFF")), (4 * cells.get("NAND", 0) + 4 * cells.get("NOR", 0) + 2 * cells.get("NOT", 0)) / 4

p, q = 0.5, 0.5
print(f"producer offers a beat 50 % of cycles, consumer ready 50 % of cycles; 4000 numbered beats")
print(f"theory: direct connection p*q/(p+q-p*q) = {p*q/(p+q-p*q):.3f} beats/cycle; ideal buffering -> min(p, q) = {min(p, q):.3f}\n")
print("between them          | delivered in order | throughput  | flip-flops | logic GE")
got, bad, thr = sim(0)
print(f"a wire (direct)       | {got} of 4000, {bad} bad | {thr:.3f}/cycle |          0 |        0")
got, bad, thr = sim(1)
ff, ge = cost("skid", {"W": 16})
print(f"skid buffer           | {got} of 4000, {bad} bad | {thr:.3f}/cycle | {ff:10d} | {ge:8.0f}")
for depth in (2, 4, 8, 16, 32):
    got, bad, thr = sim(2, depth)
    ff, ge = cost("fifo", {"W": 16, "DEPTH": depth})
    print(f"FIFO, {depth:2d} deep         | {got} of 4000, {bad} bad | {thr:.3f}/cycle | {ff:10d} | {ge:8.0f}")
```

```text
producer offers a beat 50 % of cycles, consumer ready 50 % of cycles; 4000 numbered beats
theory: direct connection p*q/(p+q-p*q) = 0.333 beats/cycle; ideal buffering -> min(p, q) = 0.500

between them          | delivered in order | throughput  | flip-flops | logic GE
a wire (direct)       | 4000 of 4000, 0 bad | 0.338/cycle |          0 |        0
skid buffer           | 4000 of 4000, 0 bad | 0.407/cycle |         34 |       58
FIFO,  2 deep         | 4000 of 4000, 0 bad | 0.407/cycle |         36 |       66
FIFO,  4 deep         | 4000 of 4000, 0 bad | 0.446/cycle |         71 |      160
FIFO,  8 deep         | 4000 of 4000, 0 bad | 0.470/cycle |        138 |      318
FIFO, 16 deep         | 4000 of 4000, 0 bad | 0.489/cycle |        269 |      634
FIFO, 32 deep         | 4000 of 4000, 0 bad | 0.493/cycle |        528 |     1210
```

The direct wire measures 0.338 against the formula's 0.333. Each row is one random run of 4,000 beats, which is only good to about ±0.004, and that is the whole gap. A 2-deep FIFO or a skid buffer reaches 0.407 (a much longer run settles at 0.400: the two buffers behave identically), and 16 entries reach 0.489, close to the ideal 0.5. Each doubling of depth roughly halves the remaining gap and doubles the flip-flops, so FIFO depth is a classic diminishing-returns trade. Designers size it from the longest burst or stall they expect, not by habit. Try your own traffic:

<div class="lab" data-lab="handshake" id="lab-handshake"><noscript>Interactive handshake: set how often the producer has data and the consumer is ready, and the buffer between them; see the throughput against the formula, and the first cycles as a timing diagram.</noscript></div>

## Skid buffers: cutting the ready path

The handshake has one structural weakness. In the MAC above, `s_tready` is computed combinationally from `m_tready`. Chain six such stages and the `ready` from the last one ripples back through all six before the next clock edge. That path grows with the length of the chain and can become the design's <span class="term" data-t="critical-path">critical path</span>. A pipeline register cuts a long *forward* path, but registering `ready` naively breaks the protocol. The stage would say "not ready" one cycle late, and the item its neighbour sent in that cycle would be lost.

The <span class="term" data-t="skid-buffer">skid buffer</span> fixes this with a second register. Its `s_ready` comes straight from a flip-flop (`assign s_ready = !skid_v`), so no combinational path crosses it. When the output stalls, the one beat that was already on its way is caught in the spare "skid" register. The data skids to a stop instead of falling on the floor. It costs 34 flip-flops at 16 bits, against the plain wire's zero, and it behaves like a 2-entry FIFO, which is why the two show the same throughput above. Long streaming pipelines put one at every few stage boundaries, wherever timing demands it.

<div class="callout ml"><span class="ct">ML brain</span>Streaming hardware is a <code>DataLoader</code> pipeline built in silicon. Valid/ready is a blocking queue with capacity 0 or 1. A FIFO is <code>prefetch_factor</code>. Backpressure is the loader workers blocking when the queue is full, and the formula above is why a GPU fed by an unbuffered, bursty loader idles far more than its average throughput suggests. Dataflow accelerators (FINN, hls4ml designs) are this chapter at the scale of a whole network: every layer is a block, every tensor edge a stream, and FIFO sizing between layers decides whether the design runs at full rate or deadlocks.</div>

## Key Takeaways

- A beat moves at a rising edge only when valid and ready were both high. Valid, once raised, holds its data until taken, and it must never wait for ready.
- AXI4-Stream standardises the names: TVALID, TREADY, TDATA, TLAST, plus optional TKEEP/TSTRB/TID/TDEST/TUSER.
- `s_ready = !m_valid || m_ready` is backpressure in one line: a stage takes input only if its output slot is free or emptying this cycle.
- Handshake bugs only show up under stalls. Test with random valid and random ready on both sides, plus a protocol checker. A MAC ignoring backpressure passed with no stalls and lost 72 results with them.
- A direct link moves pq/(p+q−pq) items per cycle (1/3 for p = q = ½). FIFOs approach min(p, q), and each doubling of depth roughly halves the remaining gap for twice the flip-flops.
- A skid buffer registers ready, cutting the combinational ready chain, and its spare slot catches the beat in flight. It behaves like a 2-entry FIFO.

## Check Yourself

<details class="check"><summary>A sender raises TVALID, sees TREADY low, and changes TDATA to a more urgent item before the transfer. Legal?</summary><p>No. Once TVALID is high, TDATA must stay unchanged until the beat is accepted. A protocol checker would flag it, and a receiver may have already started using the original data.</p></details>
<details class="check"><summary>Why is the receiver allowed to wait for valid before raising ready, but the sender not allowed to wait for ready?</summary><p>One side has to commit first, or the link can deadlock. AXI puts that duty on the sender, so a receiver can safely make ready depend on valid, and the two can never wait for each other.</p></details>
<details class="check"><summary>A producer has data 80 % of cycles and a consumer is ready 60 %. What does a direct link deliver, and what is the most a deep FIFO could?</summary><p>pq/(p+q−pq) = 0.48/(1.4 − 0.48) = 0.48/0.92 ≈ 0.52 items per cycle directly; a deep FIFO approaches min(0.8, 0.6) = 0.6.</p></details>
<details class="check"><summary>Why does registering s_ready with a single flip-flop break the protocol, and how does the skid buffer fix it?</summary><p>The registered ready lags by a cycle, so in the cycle when the output first stalls, the stage still says ready and accepts one more beat, with nowhere to put it. The skid buffer's second register holds that beat until the output drains.</p></details>
<details class="check"><summary>The MAC's throughput with the consumer ready only 10 % of cycles was still 0.39 beats per cycle. Why so high?</summary><p>The consumer only matters when a result is waiting, and there is one result per dot product of about six beats. The MAC streams the next dot product's beats until a new result is needed, so it only stalls while a finished result waits to be collected.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| AMBA AXI-Stream Protocol Specification (IHI 0051B) | Arm, 2021 | [developer.arm.com/documentation/ihi0051/b](https://developer.arm.com/documentation/ihi0051/b/) | Signal list; TVALID must not depend on TREADY and must hold until the transfer |
| Building a Skid Buffer for AXI processing | Gisselquist (ZipCPU), 2019 | [zipcpu.com/blog/2019/05/22/skidbuffer.html](https://zipcpu.com/blog/2019/05/22/skidbuffer.html) | Why ready must be registered and how the skid register catches the beat in flight |
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Synchronous FIFOs and pipelined datapaths |
| FINN | AMD/Xilinx Research | [github.com/Xilinx/finn](https://github.com/Xilinx/finn) | Dataflow accelerators built from streaming layers with FIFOs between them |
| Icarus Verilog · Yosys | open source | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) · [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) | Simulated the trace, the random-stall runs and the buffers; synthesized the buffers |
| Build a fixed-point MAC unit (this guide, Chapter 21) | divine-benevolence, 2026 | [21_mac_unit](21_mac_unit.md) | The numeric recipe inside the streaming MAC |
