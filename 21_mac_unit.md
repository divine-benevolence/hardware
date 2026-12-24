---
title: "Build a Fixed-Point MAC Unit"
description: "A complete fixed-point multiply-accumulate unit built the way a hardware team builds one: a written numeric spec (Q3.4 × Q0.7, guard bits, round-half-up, saturation), a golden model, a three-stage pipelined Verilog implementation traced cycle by cycle, 907 test vectors replayed from files with three planted bugs, and synthesis results showing what each pipeline stage buys."
related:
  - { id: chips-quant, why: "Why INT8 MACs are so much cheaper than floating-point ones." }
  - { id: quant-hw, why: "Native precisions and accumulator widths on real accelerators." }
---

[← Back to Contents](./README.md)

# Build a Fixed-Point MAC Unit

> **The one-sentence version:** A fixed-point MAC multiplies integer codes exactly, adds the products into an accumulator with enough guard bits that it can never overflow, and rounds only once, with a shift and a clamp at the end. Building one properly means writing that recipe down as a spec and a golden model first, then pipelining the RTL, and then proving the two agree on hundreds of vectors, corner cases included.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="mac">MAC</b> takes <b data-t="q-format">Q3.4</b> activations and Q0.7 weights, so the products are Q4.11. The <b data-t="accumulator">accumulator</b> carries eight guard bits, and the output stage is a rounding <b data-t="shift">shift</b> by 7 with <b data-t="saturation">saturation</b>. It’s three <b data-t="pipeline">pipeline</b> stages, and the <b data-t="critical-path">critical path</b> is the multiplier now, not the adder. All 907 <b data-t="test-vector">test vectors</b> match the <b data-t="golden-model">golden model</b>, including the ties at ±64.”</p><span class="oh-who">— an RTL designer, at the block's sign-off review</span></div>

## The spec comes first

Before any Verilog, the numbers are pinned down. Every row of this table changes output bits, so every row has to be written down and agreed between the ML side and the hardware side ([Chapter 11](11_fixed_point.md) explains each choice; [Chapter 20](20_shift_and_scale.md) covers the shift).

| Item | Choice | Why |
|---|---|---|
| activation `x` | INT8 code, Q3.4: range [−8, 8), step 1/16 | the layer's activation scale, a power of two |
| weight `w` | INT8 code, Q0.7: range [−1, 1), step 1/128 | weights after per-tensor quantization |
| product | 16 bits, Q4.11, exact | fraction bits add: 4 + 7 = 11 |
| accumulator | 24 bits: 16 + 8 guard bits | K ≤ 256 terms can never overflow |
| rescale | (acc + 2⁶) >>> 7 | Q4.11 → Q3.4: drop 7 fraction bits, round half up |
| output `y` | saturate to INT8, Q3.4 | clamp, never wrap |
| interface | `in_valid`, `in_last` per pair; `out_valid` for one cycle per result | `in_last` marks the end of a dot product |

The spec then becomes a <span class="term" data-t="golden-model">golden model</span>, the same recipe in plain integers. It is four lines of Python:

```python
# no-run — the golden model, exactly as used by the test bench below
def golden(pairs, shift=7, yw=8):
    acc = sum(x * w for x, w in pairs)                  # exact: the 24-bit accumulator never overflows for K <= 256
    y = (acc + (1 << (shift - 1))) >> shift              # Python's >> is arithmetic (floor), like Verilog's >>>
    return max(-(1 << (yw - 1)), min((1 << (yw - 1)) - 1, y))
```

<figure class="plate"><div class="fig" data-fig="fxmac"><noscript>A fixed-point MAC: Q3.4 times Q0.7 gives a Q4.11 product, which is added into a wider accumulator with guard bits; at the end a rounding shift by 7 and saturation give a Q3.4 output.</noscript></div><figcaption><b>Where the binary point goes.</b> The multiplier and the accumulator are exact; only the point moves. All the rounding and clamping for a dot product happens in one place, at the end.</figcaption></figure>

## The RTL: three pipeline stages

The obvious one-line MAC, `acc <= acc + x * w`, puts a multiplier and a 24-bit adder in a single clock cycle. Its <span class="term" data-t="critical-path">critical path</span> runs through both. A <span class="term" data-t="pipeline">pipeline</span> splits the work across cycles with a register between the stages, so each stage gets a whole clock period:

1. **multiply**: register the 16-bit product (and delay `valid` and `last` alongside it, so they stay lined up with their data);
2. **accumulate**: add the product into `acc`, or start a new sum after a `last`;
3. **rescale**: once a sum is finished, round, shift and saturate it into `y`, and raise `out_valid` for one cycle.

Here is the unit, with a directed test that feeds Step 15's dot product (the codes 21, −44, 8, 49 against 64, 32, −90, 127) followed by a two-term sum that must saturate, and prints the pipeline registers after every rising edge:

```verilog
// run: iverilog
module fxmac #(
    parameter XW = 8, WW = 8,          // x: activations Q3.4, w: weights Q0.7 (two's complement)
    parameter ACCW = 24,               // accumulator: 16-bit products + 8 guard bits (K <= 256)
    parameter SHIFT = 7,               // fraction bits to drop: (4 + 7) - 4
    parameter YW = 8                   // y: output Q3.4
) (
    input  wire                 clk, rst_n,
    input  wire                 in_valid,      // a (x, w) pair is present this cycle
    input  wire                 in_last,       // ... and it is the last term of this dot product
    input  wire signed [XW-1:0] x,
    input  wire signed [WW-1:0] w,
    output reg                  out_valid,     // y holds a finished, rescaled result (one cycle)
    output reg  signed [YW-1:0] y
);
    // stage 1: multiply. The product is registered, so the multiplier has a whole cycle to itself.
    reg signed [XW+WW-1:0] prod;
    reg p_valid, p_last;
    always @(posedge clk) begin
        prod    <= x * w;                                      // Q3.4 x Q0.7 = Q4.11, exactly
        p_valid <= in_valid;
        p_last  <= in_valid & in_last;
    end

    // stage 2: accumulate, at full precision. `first` restarts the sum after a `last`.
    reg signed [ACCW-1:0] acc;
    reg first, done;
    wire signed [ACCW-1:0] sum = (first ? 0 : acc) + prod;    // prod is sign-extended to ACCW bits

    // stage 3: rescale the finished sum: round half up, arithmetic shift right, saturate to YW bits
    localparam signed [ACCW-1:0] HALF = 1 <<< (SHIFT - 1);
    localparam signed [ACCW-1:0] YMAX = (1 <<< (YW - 1)) - 1;
    localparam signed [ACCW-1:0] YMIN = -(1 <<< (YW - 1));
    wire signed [ACCW-1:0] scaled = (acc + HALF) >>> SHIFT;
    wire signed [YW-1:0]   sat    = scaled > YMAX ? YMAX[YW-1:0] : scaled < YMIN ? YMIN[YW-1:0] : scaled[YW-1:0];

    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin
            first <= 1'b1;  done <= 1'b0;  out_valid <= 1'b0;  acc <= 0;  y <= 0;
        end else begin
            if (p_valid) begin
                acc   <= sum;
                first <= p_last;                               // the next valid pair starts a new sum
            end
            done      <= p_last;                               // acc holds a finished sum next cycle
            out_valid <= done;
            if (done) y <= sat;                                // stage 3 reads acc before it is reused
        end
endmodule

module tb;                                           // a directed test: two dot products, traced cycle by cycle
    reg clk = 0, rst_n = 0, in_valid = 0, in_last = 0;
    reg signed [7:0] x = 0, w = 0;
    wire out_valid; wire signed [7:0] y;
    fxmac dut (.clk(clk), .rst_n(rst_n), .in_valid(in_valid), .in_last(in_last), .x(x), .w(w),
               .out_valid(out_valid), .y(y));
    always #5 clk = ~clk;
    reg signed [7:0] X [0:5], W [0:5];               // Step 15's example (Q3.4 codes, Q0.7 codes), then 2 more
    integer i, c = 0;
    always @(posedge clk) if (rst_n) begin
        #1 c = c + 1;
        $display("%4d  | %5d %3d %4d %4d | %6d | %6d | %6d %3d", c, in_valid, in_last, x, w, dut.prod, dut.acc, out_valid, y);
    end
    initial begin
        X[0] = 21; X[1] = -44; X[2] = 8;   X[3] = 49;  X[4] = 127; X[5] = 127;
        W[0] = 64; W[1] = 32;  W[2] = -90; W[3] = 127; W[4] = 127; W[5] = 127;
        $display("cycle | valid last   x    w |   prod |    acc | out_valid   y");
        repeat (2) @(negedge clk); rst_n = 1;
        for (i = 0; i < 6; i = i + 1) begin          // drive on the falling edge: stable at the rising edge
            @(negedge clk); in_valid = 1; x = X[i]; w = W[i]; in_last = (i == 3 || i == 5);
        end
        @(negedge clk); in_valid = 0; in_last = 0;
        repeat (2) @(negedge clk);
        $finish;
    end
endmodule
```

```text
cycle | valid last   x    w |   prod |    acc | out_valid   y
   1  |     0   0    0    0 |      0 |      0 |      0   0
   2  |     1   0   21   64 |   1344 |      0 |      0   0
   3  |     1   0  -44   32 |  -1408 |   1344 |      0   0
   4  |     1   0    8  -90 |   -720 |    -64 |      0   0
   5  |     1   1   49  127 |   6223 |   -784 |      0   0
   6  |     1   0  127  127 |  16129 |   5439 |      0   0
   7  |     1   1  127  127 |  16129 |  16129 |      1  42
   8  |     0   0  127  127 |  16129 |  32258 |      0  42
   9  |     0   0  127  127 |  16129 |  32258 |      1 127
```

Follow the first dot product down the table. The pair (21, 64) is captured at edge 2 and its product, 1344, sits in the product register; one edge later it is in `acc`. The last pair arrives at edge 5, the finished sum 5439 is in `acc` after edge 6, and `y = 42` with `out_valid` high appears after edge 7. That's two cycles of **latency** after the last input, and meanwhile the next dot product has already started: at edge 7 `acc` holds 16129, the first product of the second sum. That overlap is the point of pipelining. A new pair can enter every cycle, so the unit's **throughput** is one MAC per cycle whatever its latency.

The second sum, 127 × 127 twice = 32258, is 15.75 in Q4.11, far outside Q3.4's range of [−8, 8). The output stage clamps it to the code 127 (7.9375) instead of letting it wrap.

<figure class="wave-plate"><div class="wave" data-wave='{"signal":[{"name":"clk","wave":"p........"},{"name":"in_valid","wave":"01.....0."},{"name":"in_last","wave":"0...1010."},{"name":"prod","wave":"x222222xx","data":["1344","−1408","−720","6223","16129","16129"]},{"name":"acc","wave":"xx222324.","data":["1344","−64","−784","5439","16129","32258"]},{"name":"out_valid","wave":"0.....101"},{"name":"y","wave":"x.....3.4","data":["42","127"]}],"cw":58,"nameW":84,"marks":[{"at":4,"t":"last pair"},{"at":6,"t":"y = 42"},{"at":8,"t":"y = 127"}]}'></div><figcaption><b>The trace as a waveform.</b> Each column is the cycle after one rising edge. A pair's product is registered one edge after it arrives, enters the accumulator one edge later, and a finished sum (highlighted) becomes <code>y</code> one edge after that. The second dot product starts while the first is still being rescaled.</figcaption></figure>

## Test vectors, a self-checking bench and three planted bugs

One directed test proves almost nothing. The real check replays a large set of <span class="term" data-t="test-vector">test vectors</span>: 900 random dot products of 1 to 64 terms drawn from three distributions (uniform, small, sparse), plus seven <span class="term" data-t="corner-case">corner cases</span>. Two of the corners saturate high and low with 256 terms each, four are exact rounding ties, and one is all zeros. The golden model writes the expected outputs to a file. The testbench reads the stimulus and the expected values with `$readmemh`, inserts random idle cycles between beats, and compares every result in order.

To see whether the bench can catch anything, it is then run three more times against copies of the RTL with one realistic mistake each:

```python
# The fixed-point MAC unit, its golden model, test vectors in files, and a self-checking testbench.
import os, random, subprocess, tempfile

RTL = r"""
module fxmac #(
    parameter XW = 8, WW = 8,          // x: activations Q3.4, w: weights Q0.7 (two's complement)
    parameter ACCW = 24,               // accumulator: 16-bit products + 8 guard bits (K <= 256)
    parameter SHIFT = 7,               // fraction bits to drop: (4 + 7) - 4
    parameter YW = 8                   // y: output Q3.4
) (
    input  wire                 clk, rst_n,
    input  wire                 in_valid,      // a (x, w) pair is present this cycle
    input  wire                 in_last,       // ... and it is the last term of this dot product
    input  wire signed [XW-1:0] x,
    input  wire signed [WW-1:0] w,
    output reg                  out_valid,     // y holds a finished, rescaled result (one cycle)
    output reg  signed [YW-1:0] y
);
    // stage 1: multiply. The product is registered, so the multiplier has a whole cycle to itself.
    reg signed [XW+WW-1:0] prod;
    reg p_valid, p_last;
    always @(posedge clk) begin
        prod    <= x * w;                                      // Q3.4 x Q0.7 = Q4.11, exactly
        p_valid <= in_valid;
        p_last  <= in_valid & in_last;
    end

    // stage 2: accumulate, at full precision. `first` restarts the sum after a `last`.
    reg signed [ACCW-1:0] acc;
    reg first, done;
    wire signed [ACCW-1:0] sum = (first ? 0 : acc) + prod;    // prod is sign-extended to ACCW bits

    // stage 3: rescale the finished sum: round half up, arithmetic shift right, saturate to YW bits
    localparam signed [ACCW-1:0] HALF = 1 <<< (SHIFT - 1);
    localparam signed [ACCW-1:0] YMAX = (1 <<< (YW - 1)) - 1;
    localparam signed [ACCW-1:0] YMIN = -(1 <<< (YW - 1));
    wire signed [ACCW-1:0] scaled = (acc + HALF) >>> SHIFT;
    wire signed [YW-1:0]   sat    = scaled > YMAX ? YMAX[YW-1:0] : scaled < YMIN ? YMIN[YW-1:0] : scaled[YW-1:0];

    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin
            first <= 1'b1;  done <= 1'b0;  out_valid <= 1'b0;  acc <= 0;  y <= 0;
        end else begin
            if (p_valid) begin
                acc   <= sum;
                first <= p_last;                               // the next valid pair starts a new sum
            end
            done      <= p_last;                               // acc holds a finished sum next cycle
            out_valid <= done;
            if (done) y <= sat;                                // stage 3 reads acc before it is reused
        end
endmodule
"""

TB = r"""
module tb;
    parameter NBEATS = 1, NTESTS = 1;
    reg clk = 0, rst_n = 0, in_valid = 0, in_last = 0;
    reg signed [7:0] x, w;
    wire out_valid; wire signed [7:0] y;
    fxmac dut (.clk(clk), .rst_n(rst_n), .in_valid(in_valid), .in_last(in_last), .x(x), .w(w), .out_valid(out_valid), .y(y));
    always #5 clk = ~clk;

    reg [16:0] stim [0:NBEATS-1];          // one beat per line: {last, x[7:0], w[7:0]} in hex
    reg [7:0]  expect_y [0:NTESTS-1];      // one expected output per dot product
    integer i, n_out = 0, n_bad = 0, seed = 1;

    initial begin
        $readmemh("stim.hex", stim);
        $readmemh("expect.hex", expect_y);
        repeat (2) @(negedge clk);  rst_n = 1;
        for (i = 0; i < NBEATS; i = i + 1) begin                 // drive on the falling edge, so inputs
            while ($urandom(seed) % 4 == 0) begin                 // are stable at the rising edge
                in_valid = 0; @(negedge clk);                     // a random bubble: no data this cycle
            end
            {in_last, x, w} = stim[i];  in_valid = 1;
            @(negedge clk);
        end
        in_valid = 0;
        repeat (5) @(posedge clk);
        $display("%0d results checked, %0d mismatches", n_out, n_bad);
        $finish;
    end

    always @(posedge clk) if (out_valid) begin               // the checker: compare in order
        if (y !== expect_y[n_out]) begin
            n_bad = n_bad + 1;
            if (n_bad <= 3) $display("  test %0d: got %0d, expected %0d", n_out, y, $signed(expect_y[n_out]));
        end
        n_out = n_out + 1;
    end
endmodule
"""

# ---- the golden model: exactly what the hardware is specified to do, in plain integers
def golden(pairs, shift=7, yw=8):
    acc = sum(x * w for x, w in pairs)                  # exact; the 24-bit accumulator never overflows for K <= 256
    y = (acc + (1 << (shift - 1))) >> shift              # Python's >> is arithmetic (floor), like >>>
    return max(-(1 << (yw - 1)), min((1 << (yw - 1)) - 1, y))

# ---- test vectors: random dot products from several distributions, plus directed corner cases
rng = random.Random(2026)
def draw(kind):
    if kind == "uniform": return rng.randint(-128, 127)
    if kind == "small":   return rng.randint(-6, 6)
    return 0 if rng.random() < 0.7 else rng.randint(-128, 127)          # sparse
tests = []
for kind in ("uniform", "small", "sparse"):
    for _ in range(300):
        K = rng.randint(1, 64)
        tests.append([(draw(kind), draw(kind)) for _ in range(K)])
tests += [[(-128, -128)] * 256,                 # largest positive sum: saturates high
          [(127, -128)] * 256,                  # largest negative sum: saturates low
          [(1, 64)], [(-1, 64)],                # +64 and -64: exactly half an output LSB (ties)
          [(3, 64)], [(-3, 64)],                # +-192: ties at 1.5 LSB
          [(0, 0)]]

def run(rtl, tests):
    with tempfile.TemporaryDirectory() as d:
        beats = [(int(k == len(t) - 1), x, w) for t in tests for k, (x, w) in enumerate(t)]
        open(f"{d}/stim.hex", "w").write("\n".join(f"{l:01x}{x & 0xFF:02x}{w & 0xFF:02x}" for l, x, w in beats))
        open(f"{d}/expect.hex", "w").write("\n".join(f"{golden(t) & 0xFF:02x}" for t in tests))
        open(f"{d}/t.v", "w").write(rtl + TB)
        subprocess.run(["iverilog", "-g2012", f"-Ptb.NBEATS={len(beats)}", f"-Ptb.NTESTS={len(tests)}",
                        "-o", "sim", "t.v"], cwd=d, check=True)
        out = subprocess.run(["vvp", "-n", "sim"], cwd=d, capture_output=True, text=True, check=True).stdout
    return "".join(l + "\n" for l in out.splitlines() if "$finish" not in l)

print(f"{len(tests)} test vectors ({sum(len(t) for t in tests)} input beats); expected outputs from the golden model")
print("ties: golden(+64) =", golden([(1, 64)]), " golden(-64) =", golden([(-1, 64)]),
      " golden(+192) =", golden([(3, 64)]), " golden(-192) =", golden([(-3, 64)]))
print("\nthe RTL as specified:")
print(run(RTL, tests), end="")
bugs = {
    "truncates instead of rounding":       ("(acc + HALF) >>> SHIFT", "acc >>> SHIFT"),
    "uses >> instead of >>>":              ("(acc + HALF) >>> SHIFT", "(acc + HALF) >> SHIFT"),
    "has a 16-bit accumulator (no guard bits)": ("parameter ACCW = 24", "parameter ACCW = 16"),
}
for name, (old, new) in bugs.items():
    print(f"\nplanted bug: the RTL {name}")
    print(run(RTL.replace(old, new), tests), end="")
```

```text
907 test vectors (29941 input beats); expected outputs from the golden model
ties: golden(+64) = 1  golden(-64) = 0  golden(+192) = 2  golden(-192) = -1

the RTL as specified:
907 results checked, 0 mismatches

planted bug: the RTL truncates instead of rounding
  test 4: got 45, expected 46
  test 8: got -106, expected -105
  test 11: got -51, expected -50
907 results checked, 322 mismatches

planted bug: the RTL uses >> instead of >>>
  test 0: got 127, expected -44
  test 1: got 127, expected -35
  test 6: got 127, expected -83
907 results checked, 349 mismatches

planted bug: the RTL has a 16-bit accumulator (no guard bits)
  test 5: got -128, expected 127
  test 7: got 127, expected -128
  test 20: got -51, expected -128
907 results checked, 63 mismatches
```

The correct RTL matches the golden model on all 907 results. The ties line shows why corner cases are not optional: +64 is exactly half an output LSB and rounds *up* to 1, while −64 rounds up to 0. A truncating design gets every one of those halves wrong, along with any other result whose dropped bits aren't zero.

Each planted bug fails in its own way:

- **Truncating** instead of rounding is off by one LSB, which is small and easy to miss by eye: 322 of 907 results.
- **`>>` instead of `>>>`** turns every negative sum into a huge positive one, which then saturates at 127: 349 results.
- **No guard bits.** With only 16 accumulator bits, long sums wrap around. Only 63 results fail: 62 uniform sums of 10 or more terms, and one of the two saturating corners. The other corner wraps, by coincidence, to −32768, which saturates to the right answer anyway. With short tests alone this bug would have passed. It is the same lesson as the 18-bit accumulator in [Step 17](p17_verification.md): random tests rarely reach the extremes, so the extremes must be tested on purpose.

## What the pipeline buys, and what it costs

Synthesis turns each version into gates. Here are three of them, mapped by Yosys to the same simple cell set as Chapter 7. The table gives area in gate equivalents (GE), the number of flip-flops, and the logic depth: the longest chain of gates between two registers, which sets the minimum clock period.

```python
# Three versions of the same MAC, synthesized: area (gate equivalents), flip-flops, and logic depth
# (the longest chain of gates between registers, which sets the clock period).
import os, re, subprocess, tempfile

VARIANTS = {
"1 stage: acc <= acc + x*w": r"""
module top (input clk, input clr, input signed [7:0] x, w, output reg signed [23:0] acc);
  always @(posedge clk) acc <= (clr ? 24'sd0 : acc) + x * w;          // multiply and add in one cycle
endmodule""",
"2 stages: product registered": r"""
module top (input clk, input clr, input signed [7:0] x, w, output reg signed [23:0] acc);
  reg signed [15:0] prod; reg c;
  always @(posedge clk) begin prod <= x * w; c <= clr; end            // stage 1: multiply
  always @(posedge clk) acc <= (c ? 24'sd0 : acc) + prod;              // stage 2: accumulate
endmodule""",
}
VARIANTS["3 stages: + round/shift/saturate"] = r"""
module top #(
    parameter XW = 8, WW = 8,          // x: activations Q3.4, w: weights Q0.7 (two's complement)
    parameter ACCW = 24,               // accumulator: 16-bit products + 8 guard bits (K <= 256)
    parameter SHIFT = 7,               // fraction bits to drop: (4 + 7) - 4
    parameter YW = 8                   // y: output Q3.4
) (
    input  wire                 clk, rst_n,
    input  wire                 in_valid,      // a (x, w) pair is present this cycle
    input  wire                 in_last,       // ... and it is the last term of this dot product
    input  wire signed [XW-1:0] x,
    input  wire signed [WW-1:0] w,
    output reg                  out_valid,     // y holds a finished, rescaled result (one cycle)
    output reg  signed [YW-1:0] y
);
    // stage 1: multiply. The product is registered, so the multiplier has a whole cycle to itself.
    reg signed [XW+WW-1:0] prod;
    reg p_valid, p_last;
    always @(posedge clk) begin
        prod    <= x * w;                                      // Q3.4 x Q0.7 = Q4.11, exactly
        p_valid <= in_valid;
        p_last  <= in_valid & in_last;
    end

    // stage 2: accumulate, at full precision. `first` restarts the sum after a `last`.
    reg signed [ACCW-1:0] acc;
    reg first, done;
    wire signed [ACCW-1:0] sum = (first ? 0 : acc) + prod;    // prod is sign-extended to ACCW bits

    // stage 3: rescale the finished sum: round half up, arithmetic shift right, saturate to YW bits
    localparam signed [ACCW-1:0] HALF = 1 <<< (SHIFT - 1);
    localparam signed [ACCW-1:0] YMAX = (1 <<< (YW - 1)) - 1;
    localparam signed [ACCW-1:0] YMIN = -(1 <<< (YW - 1));
    wire signed [ACCW-1:0] scaled = (acc + HALF) >>> SHIFT;
    wire signed [YW-1:0]   sat    = scaled > YMAX ? YMAX[YW-1:0] : scaled < YMIN ? YMIN[YW-1:0] : scaled[YW-1:0];

    always @(posedge clk or negedge rst_n)
        if (!rst_n) begin
            first <= 1'b1;  done <= 1'b0;  out_valid <= 1'b0;  acc <= 0;  y <= 0;
        end else begin
            if (p_valid) begin
                acc   <= sum;
                first <= p_last;                               // the next valid pair starts a new sum
            end
            done      <= p_last;                               // acc holds a finished sum next cycle
            out_valid <= done;
            if (done) y <= sat;                                // stage 3 reads acc before it is reused
        end
endmodule
"""   # the fxmac module above, renamed

def measure(rtl):
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "x.v"), "w").write(rtl)
        subprocess.run(["yosys", "-q", "-p", "read_verilog -sv x.v; synth -flatten -top top; abc -g cmos2; opt_clean; "
                        "tee -o st.txt stat; tee -o ltp.txt ltp -noff"], cwd=d, check=True)
        st, lt = open(os.path.join(d, "st.txt")).read(), open(os.path.join(d, "ltp.txt")).read()
    cells = dict((k, int(v)) for k, v in re.findall(r"\$_(\w+)_\s+(\d+)", st))
    ge = (4 * cells.get("NAND", 0) + 4 * cells.get("NOR", 0) + 2 * cells.get("NOT", 0)) / 4   # transistors / 4
    ffs = sum(v for k, v in cells.items() if k.startswith("DFF"))
    depth = int(re.search(r"Longest topological path in \S+ \(length=(\d+)\)", lt).group(1))
    return ge, ffs, depth

print("design                            | logic GE | flip-flops | logic depth (gates)")
for name, rtl in VARIANTS.items():
    ge, ffs, depth = measure(rtl)
    print(f"{name:33s} | {ge:8.0f} | {ffs:10d} | {depth:5d}")
```

```text
design                            | logic GE | flip-flops | logic depth (gates)
1 stage: acc <= acc + x*w         |     1906 |         24 |    58
2 stages: product registered      |     1164 |         41 |    47
3 stages: + round/shift/saturate  |     1258 |         53 |    47
```

Registering the product cuts the logic depth from 58 to 47 gates, so the 2-stage design's clock period can be about a fifth shorter. It costs 17 extra flip-flops, for the 16-bit product register and the delayed `clr`. The third stage adds rounding, shifting and saturation (94 GE and 12 more flip-flops for `y` and the control bits) without lengthening the critical path at all, because it sits in its own stage. The multiplier, at 47 levels, now sets the clock. Making the unit faster still would mean splitting the multiplier itself across stages.

One number needs a caution. The 1-stage design comes out *larger*, 1906 GE against 1164. Given `acc + x * w` in one expression, Yosys builds a single combined multiply-add array that is wider than a 16-bit multiplier followed by a separate adder. A commercial synthesis tool may fuse the two more cleverly, so read the area column as this tool's answer. The depth column is the robust lesson.

Change the formats and watch the bits move through the unit:

<div class="lab" data-lab="fxmac" id="lab-fxmac"><noscript>Interactive fixed-point MAC: choose activation and weight values and formats, the number of terms and the output format; see the codes, the product format, the guard bits the accumulator needs, the rounding shift and whether the output saturates.</noscript></div>

<div class="callout ml"><span class="ct">ML brain</span>This unit is one cell of the <span class="term" data-t="mac-array">MAC array</span> plus one lane of the post-processing unit. Every choice in its spec has a twin in your quantization config. The activation and weight scales are the Q formats. The accumulator width is why frameworks assume INT32 accumulation. The rounding shift is your requantization, and the clamp is your <code>quant_max</code>. If your QM rounds half to even while this unit rounds half up, the two will disagree exactly on the ±64-style ties, the same inputs the corner cases above target.</div>

## Key Takeaways

- Write the numeric spec (formats, accumulator width, rounding, saturation, interface) before the RTL, and turn it into a golden model; both the hardware and the ML side sign it.
- Fraction bits add under multiplication (Q3.4 × Q0.7 = Q4.11). The accumulator needs log₂ K guard bits for K terms, so 24 bits for K ≤ 256 here.
- Stay exact while accumulating and round once at the end: (acc + 2ˢ⁻¹) >>> s, then saturate.
- Pipelining separates multiply, accumulate and rescale. Latency becomes two cycles after the last input, throughput stays one MAC per cycle, and the logic depth fell from 58 to 47 gates.
- A vector-file bench with corner cases caught all three planted bugs (322, 349 and 63 mismatches of 907). The guard-bit bug showed up only in long sums and one saturating corner.
- Synthesis numbers depend on the tool. Here the fused 1-stage form came out larger (1906 vs 1164 GE), a Yosys mapping effect, while the depth improvement is general.

## Check Yourself

<details class="check"><summary>The activations change to Q4.3 and the output must be Q4.3 too. What changes in the spec?</summary><p>The product becomes Q5.10 (3 + 7 fraction bits), so the rescale shifts by 10 − 3 = 7 again, adding 2⁶ to round. The clamp is still to INT8 codes, but those codes now mean values in [−16, 16), so fewer sums saturate.</p></details>
<details class="check"><summary>Why does the RTL delay <code>in_valid</code> and <code>in_last</code> by one cycle alongside the product?</summary><p>Because the product is registered, it reaches the accumulator one cycle after its inputs. The control bits that describe it must arrive in the same cycle, or the accumulator would restart or finish one pair too early.</p></details>
<details class="check"><summary>What would a K = 512 dot product do to this unit?</summary><p>The spec allows K ≤ 256: eight guard bits cover 2⁸ worst-case products. With 512 worst-case terms the 24-bit sum could overflow and wrap before the final saturation sees it. Either widen the accumulator to 25 bits or forbid such layers in the compiler.</p></details>
<details class="check"><summary>The truncating design is off by at most one LSB. Why is that still a bug?</summary><p>Because the spec says round half up, and a bit-exact design must match the spec on every output. One LSB on 35 % of outputs is also a systematic downward bias, which compounds through layers.</p></details>
<details class="check"><summary>Adding a fourth stage that splits the multiplier would shorten the critical path further. What does it cost?</summary><p>More flip-flops for the intermediate partial products and their delayed control bits, and one more cycle of latency. Throughput stays one MAC per cycle.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Pipelining, latency versus throughput, multiplier structures |
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | Integer-only MACs with 32-bit accumulation |
| Algorithmic C datatypes | Siemens EDA (HLSLibs) | [github.com/hlslibs/ac_types](https://github.com/hlslibs/ac_types) | Q-format arithmetic rules: product formats, rounding and saturation modes |
| Writing Testbenches using SystemVerilog | Bergeron, 2006 | ISBN 978-0387292212 | Self-checking benches with file-based vectors |
| Icarus Verilog · Yosys | open source | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) · [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) | Simulated the trace and the vector runs; synthesized the three versions |
| Fixed point; gate count (this guide, Chapters 11 and 7) | divine-benevolence, 2026 | [11_fixed_point](11_fixed_point.md) · [07_gate_count_and_area](07_gate_count_and_area.md) | Q formats, guard bits and rounding; how GE and logic depth are measured |
