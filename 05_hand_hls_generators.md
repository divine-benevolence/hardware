---
title: "Three Ways to Write RTL: By Hand, From C, From a Generator"
description: "Manual RTL design, high-level synthesis (C-to-RTL) with pragmas and bit-accurate datatypes, and hardware generators and compilers that emit RTL — with a working Python generator whose Verilog is simulated, and a table for choosing between the three."
related:
  - { id: chips-fpga, why: "Where HLS and generator flows are most common: FPGAs." }
  - { id: mo-graph, why: "The software twin of hardware generators: graph compilers that emit kernels." }
---

[← Back to Contents](./README.md)

# Three Ways to Write RTL: By Hand, From C, From a Generator

> **The one-sentence version:** RTL can be written line by line by an engineer (maximum control), generated from C++ by a high-level-synthesis tool (fast to change, less control), or emitted by a program from parameters or a network description (one source, many chips) — and most ML accelerators use all three for different blocks.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The post-processor was done in <b data-t="hls">C-to-RTL</b> — <b data-t="pragma">PIPELINE</b> with <b data-t="ii">II=1</b> — so it’s bit-exact with the C model by construction. The MAC array is <b data-t="rtl">manual design</b>; the conv-engine variants are <b data-t="compiler-rtl">compiler-generated</b> from the network spec by our <b data-t="chisel">generator</b>.”</p><span class="oh-who">— an NPU design lead</span></div>

<figure class="plate"><div class="fig" data-fig="routes"><noscript>Three lanes: hand-written RTL (spec → engineer → RTL), high-level synthesis (C++ with pragmas → HLS scheduler → RTL), and generators (parameters or a model graph → generator → RTL).</noscript></div><figcaption><b>Three routes to the same RTL.</b> All three end in Verilog that is simulated, synthesized and verified the same way. They differ in what a human writes and what a tool decides. Click a lane.</figcaption></figure>

## Route 1 — manual design

An engineer writes every register, every pipeline stage and every mux, as in Chapters 3 and 4. This is still how most of a chip is built, and for good reasons:

- **Quality of results (QoR).** A skilled designer knows exactly where the critical path is and which operands can share a multiplier. Hand-written datapaths are usually the smallest and fastest.
- **Predictability.** The RTL that is reviewed is the RTL that is synthesized; no tool makes surprising choices.
- **Interfaces and control.** Bus protocols, clock-domain crossings, reset logic and anything with tight cycle-level contracts are almost always hand-written.

The cost is time: changing a hand-written datapath — say from INT8 to INT8+INT4 — means re-designing and re-verifying it. That cost is why the other two routes exist.

## Route 2 — high-level synthesis (C-to-RTL)

**High-level synthesis** compiles an untimed C++ (or SystemC) function into RTL. The tool decides which operations happen in which clock cycle (*scheduling*), which hardware units execute them (*binding*), and how many units to build (*allocation*). The engineer steers it with **pragmas**:

```cpp
// no-run — AMD Vitis HLS style; Siemens Catapult and Cadence Stratus use similar directives
#include <ap_int.h>
typedef ap_int<8>  i8;
typedef ap_int<32> i32;

void dot64(const i8 x[64], const i8 w[64], i32 &y) {
#pragma HLS ARRAY_PARTITION variable=x complete   // 64 separate registers, not one 1-port SRAM
#pragma HLS ARRAY_PARTITION variable=w complete
#pragma HLS PIPELINE II=1                          // accept a new (x, w) every clock cycle
  i32 acc = 0;
  for (int k = 0; k < 64; k++) {
#pragma HLS UNROLL                                 // 64 multipliers side by side + an adder tree
    acc += x[k] * w[k];
  }
  y = acc;
}
```

| Pragma | What it builds | Cost |
|---|---|---|
| `UNROLL` | N copies of the loop body in parallel | N× multipliers |
| `PIPELINE II=1` | a pipelined datapath accepting a new input every cycle | registers between stages |
| `ARRAY_PARTITION` | splits an array into banks or registers so many elements can be read per cycle | more SRAM macros or flip-flops |
| no pragma | one multiplier reused 64 times in a loop | 64 cycles per result, tiny area |

The **initiation interval (II)** is the number of cycles between starting successive iterations. II=1 is fully pipelined; a single-port memory that must be read twice per iteration forces II=2. Reading HLS reports — latency, II, resource counts — is a skill of its own.

The killer feature for ML teams is **bit-accurate datatypes**. HLS libraries provide integers and fixed-point numbers of arbitrary width with explicit rounding and overflow modes — `ap_fixed<W,I,AP_RND_INF,AP_SAT>` in AMD’s library, `ac_fixed<W,I,true,AC_RND_INF,AC_SAT>` in the open-source [Algorithmic C datatypes](https://github.com/hlslibs/ac_types) used by Catapult. Write the fixed-point model with them and **the same source** is both the bit-accurate reference and the input to RTL generation. That is what “bit-exact by construction” in the quote means.

<div class="callout pitfall"><span class="ct">Pitfall</span>HLS output quality depends on how the C is written. Data-dependent loop bounds, pointer aliasing, dynamic memory and recursion either fail to synthesize or produce slow hardware. “It compiles in g++” is not the same as “it synthesizes well”.</div>

<div class="callout ml"><span class="ct">ML brain</span>HLS is to RTL what Triton is to CUDA: you write the algorithm with hints about tiling and parallelism; the compiler fills in the schedule. You give up some peak performance and gain iteration speed.</div>

## Route 3 — generators and compiler-generated RTL

A **generator** is a program whose output is RTL. Instead of writing one MAC array, you write the code that writes any MAC array: rows, columns, bit-widths, dataflow, buffer sizes are parameters. Common tools:

<div class="cards">
<div class="card c2"><span class="k">Scala</span><h4>Chisel</h4><p>A hardware construction language from UC Berkeley. Builds the Rocket RISC-V cores and the Gemmini systolic-array generator.</p></div>
<div class="card c2"><span class="k">Scala</span><h4>SpinalHDL</h4><p>Similar idea, popular for FPGA and RISC-V projects.</p></div>
<div class="card c2"><span class="k">Python</span><h4>Amaranth, PyMTL3, MyHDL</h4><p>Python-embedded hardware description and generation.</p></div>
<div class="card c4"><span class="k">ML → hardware</span><h4>hls4ml, FINN</h4><p>Take a trained (quantized) network and emit HLS/RTL for an FPGA, layer by layer.</p></div>
<div class="card c6"><span class="k">compiler infra</span><h4>CIRCT, XLS</h4><p>MLIR-based hardware compiler infrastructure (CIRCT) and Google’s XLS — compilers whose target is RTL.</p></div>
<div class="card c1"><span class="k">in-house</span><h4>Company generators</h4><p>Most ML-ASIC teams have one: a script or compiler that emits NPU variants from an architecture config or a network.</p></div>
</div>

Here is the idea in miniature: a Python function that **generates** Verilog for an N-lane dot product with an adder tree and a registered output, then simulates the generated code and checks it against NumPy.

```python
import subprocess, tempfile, os
import numpy as np

def gen_dot(lanes, bits):
    """Emit Verilog for y = sum(x_i * w_i): lanes multipliers + an adder tree + an output register."""
    ins = ", ".join(f"input signed [{bits-1}:0] x{i}, input signed [{bits-1}:0] w{i}" for i in range(lanes))
    body, names, width, depth = [], [f"p{i}" for i in range(lanes)], 2 * bits, 0
    body += [f"  wire signed [{2*bits-1}:0] p{i} = x{i} * w{i};" for i in range(lanes)]
    while len(names) > 1:                                  # each tree level adds one bit of growth
        width, depth = width + 1, depth + 1
        nxt = [f"s{depth}_{j}" for j in range(len(names) // 2)]
        body += [f"  wire signed [{width-1}:0] {n} = {names[2*j]} + {names[2*j+1]};" for j, n in enumerate(nxt)]
        names = nxt
    rtl = (f"module dot{lanes}(input clk, {ins}, output reg signed [{width-1}:0] y);\n"
           + "\n".join(body) + f"\n  always @(posedge clk) y <= {names[0]};\nendmodule\n")
    return rtl, width, depth

def simulate(lanes, bits, vectors):
    rtl, width, _ = gen_dot(lanes, bits)
    regs = "\n".join(f"  reg signed [{bits-1}:0] x{i}, w{i};" for i in range(lanes))
    conn = ", ".join(f".x{i}(x{i}), .w{i}(w{i})" for i in range(lanes))
    tests = "\n".join("    " + " ".join(f"x{i} = {x[i]}; w{i} = {w[i]};" for i in range(lanes))
                      + ' #1 clk = 1; #1 clk = 0; $display("%0d", y);' for x, w in vectors)
    tb = (f"module tb;\n  reg clk = 0;\n{regs}\n  wire signed [{width-1}:0] y;\n"
          f"  dot{lanes} dut(.clk(clk), {conn}, .y(y));\n  initial begin\n{tests}\n    $finish;\n  end\nendmodule\n")
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "g.v"), "w").write(rtl + tb)
        subprocess.run(["iverilog", "-o", os.path.join(d, "sim"), os.path.join(d, "g.v")], check=True)
        out = subprocess.run(["vvp", "-n", os.path.join(d, "sim")], capture_output=True, text=True).stdout
    return [int(l) for l in out.splitlines() if l.strip().lstrip("-").isdigit()]   # one value per line

rng = np.random.default_rng(1)
for lanes in (4, 16, 64):
    rtl, width, depth = gen_dot(lanes, 8)
    vec = [(rng.integers(-128, 128, lanes), rng.integers(-128, 128, lanes)) for _ in range(50)]
    hw = simulate(lanes, 8, vec)
    sw = [int(np.dot(x.astype(np.int64), w)) for x, w in vec]
    print(f"{lanes:3d} lanes: {len(rtl.splitlines()):4d} lines of generated Verilog, "
          f"tree depth {depth}, output {width} bits, 50 random vectors match NumPy: {hw == sw}")
print("\nfirst lines generated for 4 lanes:")
print("\n".join(gen_dot(4, 8)[0].splitlines()[1:9]))
```

```text
  4 lanes:   10 lines of generated Verilog, tree depth 2, output 18 bits, 50 random vectors match NumPy: True
 16 lanes:   34 lines of generated Verilog, tree depth 4, output 20 bits, 50 random vectors match NumPy: True
 64 lanes:  130 lines of generated Verilog, tree depth 6, output 22 bits, 50 random vectors match NumPy: True

first lines generated for 4 lanes:
  wire signed [15:0] p0 = x0 * w0;
  wire signed [15:0] p1 = x1 * w1;
  wire signed [15:0] p2 = x2 * w2;
  wire signed [15:0] p3 = x3 * w3;
  wire signed [16:0] s1_0 = p0 + p1;
  wire signed [16:0] s1_1 = p2 + p3;
  wire signed [17:0] s2_0 = s1_0 + s1_1;
  always @(posedge clk) y <= s2_0;
```

About thirty lines of Python produce 130 lines of correct, parameterized hardware for 64 lanes — and changing `bits` or `lanes` produces a different chip. That is why architecture exploration in ML accelerators is usually done with generators: sweep a few hundred configurations, synthesize each, and plot PPA (Chapter 10).

“Compiler-generated RTL” goes one step further: the input is not parameters but a **network**. Tools like hls4ml and FINN read a quantized model and emit a layer-by-layer pipeline sized for that model — a fully custom dataflow accelerator (Chapter 18) per network. Do not confuse it with **compiler mode** (Chapter 17), where a compiler generates *instructions* for fixed hardware, not the hardware itself.

<aside class="side"><span class="sk">LLMs writing RTL</span>By 2026, LLM assistants write and fix plenty of RTL and testbenches. Benchmarks such as VerilogEval track progress; teams still treat generated RTL like any other — it must pass the same verification.</aside>

## Choosing a route

| | **Manual RTL** | **HLS (C-to-RTL)** | **Generator / compiler** |
|---|---|---|---|
| What a human writes | every register | untimed C++ + pragmas | the program that writes RTL |
| Control over timing and area | complete | partial — through pragmas and coding style | complete inside the template, none outside |
| Speed of change | slow | fast | fast once the generator exists |
| Bit-exactness with the C model | must be verified | by construction with ap_/ac_ types | must be verified per configuration |
| Verification burden | per design | per design, plus C↔RTL equivalence | verify the generator over its parameter space |
| Best for | MAC arrays, interfaces, CDC, anything timing-critical | post-processing, DSP-like kernels, control-light datapaths | families of accelerators, design-space exploration |

<div class="callout practice"><span class="ct">In practice</span>A typical ML NPU: hand-written MAC array and memory interfaces, HLS for the requantization/activation/pooling unit (where bit-exactness with the quantization team’s C model matters most), and a generator or script that stamps out configurations for different products. When you hear all three words in one meeting, that is why.</div>

## Key Takeaways

- Manual RTL gives the best area and timing and the slowest iteration; it still dominates timing-critical blocks.
- HLS schedules untimed C++ into clock cycles; pragmas (UNROLL, PIPELINE II, ARRAY_PARTITION) control parallelism and memory banking.
- Bit-accurate HLS datatypes (ap_fixed, ac_fixed) let the fixed-point model and the RTL share one source.
- Generators are programs that emit RTL from parameters; compiler-generated RTL emits a custom accelerator from a network.
- Compiler-generated *RTL* (new hardware) is different from compiler *mode* (new instructions for fixed hardware).

## Check Yourself

<details class="check"><summary>A loop with 64 iterations and no pragmas is synthesized by HLS. Roughly what hardware do you get?</summary><p>One multiplier and one adder reused over 64 cycles (plus control): small area, one result every ~64 cycles. UNROLL would build 64 multipliers; PIPELINE would overlap iterations.</p></details>
<details class="check"><summary>Why might an HLS loop only reach II=2?</summary><p>A resource conflict, typically a single-port memory read twice per iteration, or a loop-carried dependency whose logic takes more than one cycle. Partitioning the array or restructuring the dependency can restore II=1.</p></details>
<details class="check"><summary>In the generator demo, why is the output width 22 bits for 64 lanes?</summary><p>An 8×8 product needs 16 bits; each of the log₂64 = 6 adder-tree levels adds one bit of growth: 16 + 6 = 22.</p></details>
<details class="check"><summary>Someone says “the NPU runs in compiler mode” and someone else says “the NPU RTL is compiler-generated”. Are they saying the same thing?</summary><p>No. Compiler mode means a software compiler turns networks into instructions for fixed hardware. Compiler-generated RTL means a tool produced the hardware description itself.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Vitis High-Level Synthesis User Guide (UG1399) | AMD, 2025 | [docs.amd.com/r/en-US/ug1399-vitis-hls](https://docs.amd.com/r/en-US/ug1399-vitis-hls) | Pragmas, II, ap_int/ap_fixed semantics |
| Algorithmic C (AC) Datatypes | Siemens / hlslibs | [github.com/hlslibs/ac_types](https://github.com/hlslibs/ac_types) | Bit-accurate fixed-point types with rounding and saturation modes |
| Chisel: Constructing Hardware in a Scala Embedded Language | Bachrach et al., DAC 2012 | doi:10.1145/2228360.2228584 | Hardware generators |
| Gemmini: Enabling Systematic Deep-Learning Architecture Evaluation via Full-Stack Integration | Genc et al., DAC 2021 | arXiv:1911.09925 | A systolic-array generator for design-space exploration |
| Fast inference of deep neural networks in FPGAs for particle physics (hls4ml) | Duarte et al., 2018 | arXiv:1804.06913 | Network-to-HLS compilation |
| FINN: A Framework for Fast, Scalable Binarized Neural Network Inference | Umuroglu et al., 2017 | arXiv:1612.07119 | Compiler-generated dataflow accelerators for quantized networks |
| CIRCT — Circuit IR Compilers and Tools | LLVM project | [circt.llvm.org](https://circt.llvm.org/) | MLIR-based hardware compiler infrastructure |
| VerilogEval: Evaluating Large Language Models for Verilog Code Generation | Liu et al., 2023 | arXiv:2309.07544 | LLM-generated RTL benchmarks |
