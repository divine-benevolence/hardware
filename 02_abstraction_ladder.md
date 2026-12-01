---
title: "The Abstraction Ladder: From PyTorch to Polygons"
description: "Seven representations of the same chip — FP32 model, quantized model, fixed-point C model, SystemC/TLM, RTL, gate netlist, layout — what time and numbers mean at each, how fast each runs, and a real two-bit adder taken from RTL to a netlist with Yosys."
related:
  - { id: chips-flow, why: "Synthesis, place-and-route and sign-off in detail, below the rungs this chapter covers." }
  - { id: quant-qdq, why: "How fake quantization (the QM rung) relates to what an integer accelerator executes." }
---

[← Back to Contents](./README.md)

# The Abstraction Ladder: From PyTorch to Polygons

> **The one-sentence version:** The same computation is written seven times on the way to silicon, and each rewrite adds one thing the previous one ignored — integer rules, then timing, then wires, then gates, then geometry — at the price of running a thousand times slower.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="systemc">SystemC</b> model says 2.1 ms per frame, but it’s loosely timed. The real number comes from <b data-t="rtl">RTL</b> sim, and we only trust timing after <b data-t="gate-level-sim">gate-level sim</b> on the <b data-t="netlist">netlist</b>. Don’t quote 2.1 to the customer.”</p><span class="oh-who">— a performance architect</span></div>

## Seven rungs

<figure class="plate"><div class="fig" data-fig="ladder"><noscript>Seven rungs from top to bottom: PyTorch FP32 reference, quantized model, fixed-point C model, SystemC/TLM, RTL, gate netlist, layout. Each lists what it is, what a number is, and how fast it runs.</noscript></div><figcaption><b>The ladder.</b> Going down adds faithfulness to the hardware and costs speed. ML engineers live on the top three rungs; chip engineers on the bottom four. The fixed-point model is where the two meet. Click a rung.</figcaption></figure>

Each rung answers a different question:

| Rung | Answers | Who writes it | Typical language |
|---|---|---|---|
| **Reference (FP32)** | Is the network right? | ML team | PyTorch, JAX |
| **Quantized model (QM)** | Is the network still right with low-bit numbers? | ML / quantization team | PyTorch with fake-quant, ONNX Q/DQ |
| **Fixed-point (bit-accurate) model** | Exactly which bits will the chip output? | Algorithm + architecture | C/C++, NumPy with integer types |
| **SystemC / TLM** | How long will it take, roughly, and does the software work? | Architecture, virtual-platform team | C++ with the SystemC library |
| **RTL** | What happens in every register on every clock edge? | RTL designers | Verilog / SystemVerilog / VHDL |
| **Gate netlist** | Which standard cells, wired how? | Synthesis tool | Structural Verilog |
| **Layout** | Where is every transistor and wire? | Place-and-route tool + PD engineers | GDSII / OASIS |

## What changes on the way down

Three things change as you descend, and they explain most misunderstandings between the two halves of the room.

**Time appears.** PyTorch has no notion of time: `y = x @ w` simply *is*. A SystemC transaction-level model adds approximate durations (“this DMA takes about 1,200 cycles”). RTL is exact to the clock cycle. A gate netlist with timing annotations knows delays in picoseconds. Layout knows the physics that produce those picoseconds.

**Numbers get rules.** In FP32, rounding and overflow are handled by IEEE 754 and you rarely think about them. In the QM, values sit on an INT8 grid but the arithmetic is still float. In the fixed-point model every operation has an explicit width, rounding mode and overflow rule — the rules that RTL then implements as circuits.

**Parallelism becomes physical.** In software, parallelism is something a runtime finds. In RTL, a thousand MACs are a thousand copies of a circuit, and they all operate on every clock edge whether you use them or not.

<div class="callout ml"><span class="ct">ML brain</span>The ladder is a lowering pipeline, like PyTorch → FX graph → Triton → PTX → SASS. Each lowering commits to more detail. And just as you debug a wrong result by finding the first lowering where outputs diverge, chip teams debug by comparing adjacent rungs.</div>

## Untimed, loosely timed, cycle-accurate

Hardware people classify models by how much time they know about. You will hear these words in performance discussions:

<div class="cards">
<div class="card c6"><span class="k">untimed</span><h4>Functional / algorithmic</h4><p>Computes the right answer with no notion of time. Your QM and the fixed-point model are untimed. Fastest to run.</p></div>
<div class="card c4"><span class="k">loosely / approximately timed</span><h4>Transaction-level (TLM)</h4><p>Whole transfers (“read a 4 KB tile”) are function calls annotated with a delay. Good for software bring-up and rough performance, ±20–30 % typical.</p></div>
<div class="card c1"><span class="k">cycle-accurate</span><h4>RTL, or a cycle-accurate C model</h4><p>Every clock cycle is modelled. Performance numbers are exact for the design, but simulation is slow.</p></div>
<div class="card c3"><span class="k">timing-accurate</span><h4>Gate-level with delays</h4><p>The netlist annotated with cell and wire delays (an SDF file). Used to catch timing and reset problems, sparingly — it is slower still.</p></div>
</div>

The overheard warning makes sense now: a loosely timed model’s 2.1 ms is a planning number, not a promise.

## One adder, three rungs

Here is a two-bit adder as RTL — a single line — and what the synthesis tool turns it into. The netlist below was produced by running [Yosys](https://github.com/YosysHQ/yosys), an open-source synthesis tool, mapping to simple AND/OR/XOR gates:

```python
import subprocess, tempfile, os

rtl = "module add2(input [1:0] a, input [1:0] b, output [2:0] s); assign s = a + b; endmodule\n"
with tempfile.TemporaryDirectory() as d:
    open(os.path.join(d, "add2.v"), "w").write(rtl)
    subprocess.run(["yosys", "-q", "-p",
                    "read_verilog add2.v; synth -top add2; abc -g AND,OR,XOR; opt_clean; "
                    "write_verilog -noattr -noexpr net.v"], cwd=d, check=True)
    net = open(os.path.join(d, "net.v")).read()
import re
flat = " ".join(net.split())                       # one long line, then pick out each gate instance
gates = re.findall(r"\\\$_(\w+)_ \S+ \( (.*?) \);", flat)
print("RTL:     ", rtl.strip())
print("netlist: ", len(gates), "gate instances")
for kind, pins in gates:
    pins = dict(re.findall(r"\.(\w+)\(([^)]*)\)", pins))
    ins = ", ".join(v for k, v in pins.items() if k != "Y")
    print(f"    {kind:3s}({ins}) -> {pins['Y']}")
```

```text
RTL:      module add2(input [1:0] a, input [1:0] b, output [2:0] s); assign s = a + b; endmodule
netlist:  7 gate instances
    AND(a[1], b[1]) -> _02_
    AND(a[0], b[0]) -> _03_
    XOR(a[1], b[1]) -> _00_
    AND(_03_, _00_) -> _01_
    OR (_02_, _01_) -> s[2]
    XOR(_03_, _00_) -> s[1]
    XOR(a[0], b[0]) -> s[0]
```

Read the netlist like a computation graph: each line is one gate instance; the wires between them are the edges. The RTL said *what* to compute (`a + b`); the netlist says *which physical gates* compute it. A real flow maps to a foundry’s standard-cell library instead of abstract AND/XOR gates, but the idea is identical — and counting those instances is where [gate count](07_gate_count_and_area.md) comes from.

The rung below — layout — turns each instance into a placed standard cell and each wire into metal. Nobody reads layout by eye; it is checked by tools (design-rule checks and layout-versus-schematic) and shipped to the foundry as a GDSII or OASIS file.

## Fidelity costs speed

Each step down the ladder costs orders of magnitude in simulation speed. Here is what one ResNet-50 inference (about 4.1 billion MACs) costs at different rungs, assuming an accelerator that does 4,096 MACs per cycle at 80 % utilization:

```python
macs = 4.1e9                       # ResNet-50, one 224x224 image
cycles = macs / (4096 * 0.8)       # accelerator: 4096 MACs/cycle, 80 % utilization
rungs = [                          # simulation speed of each rung (order of magnitude)
    ("QM on a GPU (MAC/s)",                 1e13, "mac"),
    ("fixed-point model on a CPU (MAC/s)",  2e9,  "mac"),
    ("SystemC TLM (cycles/s)",              5e7,  "cyc"),
    ("RTL, Verilator, block (cycles/s)",    1e5,  "cyc"),
    ("RTL, event-driven, full SoC (cyc/s)", 1e2,  "cyc"),
    ("silicon at 1 GHz (cycles/s)",         1e9,  "cyc"),
]
print(f"accelerator cycles per inference: {cycles:,.0f}")
for name, speed, unit in rungs:
    t = (macs if unit == "mac" else cycles) / speed
    pretty = f"{t*1e3:9.2f} ms" if t < 1 else f"{t:9.1f} s " if t < 3600 else f"{t/3600:9.1f} h "
    print(f"  {name:38s} {pretty}")
```

```text
accelerator cycles per inference: 1,251,221
  QM on a GPU (MAC/s)                         0.41 ms
  fixed-point model on a CPU (MAC/s)           2.0 s 
  SystemC TLM (cycles/s)                     25.02 ms
  RTL, Verilator, block (cycles/s)            12.5 s 
  RTL, event-driven, full SoC (cyc/s)          3.5 h 
  silicon at 1 GHz (cycles/s)                 1.25 ms
```

The speeds are typical orders of magnitude rather than measurements of any one tool, but the shape is robust: **the fixed-point model is the only cycle-free rung that is faithful to the bits**, which is why it is the workhorse for numerical verification, while RTL simulation is reserved for checking that the hardware matches it.

## Where each team lives

<div class="compare">
<div><h4>The ML side mostly works on…</h4><ul><li>Reference and QM: accuracy, calibration, format choice</li><li>The fixed-point model: making the integer kernel match the QM closely and the RTL exactly</li><li>Test vectors and comparison metrics</li></ul></div>
<div><h4>The hardware side mostly works on…</h4><ul><li>SystemC/TLM: architecture exploration and software enablement</li><li>RTL: design and verification</li><li>Netlist and layout: area, timing, power, manufacturability</li></ul></div>
</div>

The fixed-point model is shared territory. When it is owned by nobody, it drifts from the RTL and from the QM at the same time, and every later comparison becomes an argument. Chapter 12 is about keeping it honest.

<div class="callout ponder"><span class="ct">Open question</span>High-level synthesis and generators (Chapter 5) try to collapse rungs — writing the fixed-point model once and getting RTL from it. How far can that go before the generated hardware is too big or too slow to ship?</div>

## Key Takeaways

- The same computation exists as reference, QM, fixed-point model, SystemC/TLM, RTL, netlist and layout.
- Going down adds time (none → transactions → cycles → picoseconds), numeric rules (float → integer with explicit rounding and overflow) and physical parallelism.
- Models are untimed, loosely timed, cycle-accurate or timing-accurate; quote performance only with the timing level attached.
- Synthesis turns one line of RTL into gate instances; counting them gives gate count.
- Each rung down is orders of magnitude slower to simulate, which is why the fixed-point model carries numerical verification.

## Check Yourself

<details class="check"><summary>A SystemC model predicts 2.1 ms per frame. What do you need to know before believing it?</summary><p>Its timing level. A loosely or approximately timed TLM is a planning estimate, often within tens of percent; only cycle-accurate models (RTL or a cycle-accurate C model) give exact cycle counts for the design.</p></details>
<details class="check"><summary>Which rung is the first to have explicit rounding and overflow rules?</summary><p>The fixed-point (bit-accurate) model. The QM restricts values to an integer grid but still computes in floating point.</p></details>
<details class="check"><summary>What does a gate netlist contain that RTL does not?</summary><p>The specific cells (from a standard-cell library) that implement the logic and the wires connecting them. RTL describes behaviour; the netlist is a structural implementation of it.</p></details>
<details class="check"><summary>Why is the fixed-point model, not RTL simulation, used to evaluate accuracy on whole datasets?</summary><p>It reproduces the hardware’s bits exactly but runs at CPU speed with no clock cycles to simulate — millions of times faster than RTL simulation of a full chip.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| IEEE 1666-2023 Standard SystemC Language Reference Manual | IEEE / Accellera, 2023 | [standards.ieee.org/ieee/1666/10835](https://standards.ieee.org/ieee/1666/10835/) | SystemC and TLM-2.0 definitions, loosely/approximately timed styles |
| Yosys Open SYnthesis Suite | YosysHQ, 2012– | [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) | The synthesis run shown in this chapter |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | Levels of design abstraction |
| Deep Residual Learning for Image Recognition | He et al., 2015 | arXiv:1512.03385 | ResNet-50 workload used for the speed estimate |
| Chips — The Design Flow (companion guide) | divine-benevolence, 2026 | [chips/31_chip_design_flow](https://divine-benevolence.github.io/chips/31_chip_design_flow.html) | The lower rungs in depth |
