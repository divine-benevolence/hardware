---
title: "Verification for ML Accelerators"
description: "Why verification is the largest front-end team, the anatomy of a self-checking testbench, a runnable cocotb test that checks RTL against a Python model, functional coverage measured for random versus constrained-random versus directed stimulus, assertions and formal proof (including C-to-RTL equivalence), UVM in one page, regression sign-off and silicon bring-up."
related:
  - { id: chips-verif, why: "SystemVerilog testbenches, SVA, UVM and formal in more depth." }
  - { id: quant-debug, why: "The ML-side debugging playbook that complements hardware verification." }
---

[← Back to Contents](./README.md)

# Verification for ML Accelerators

> **The one-sentence version:** Verification proves the RTL does what the spec says by driving it with directed and random stimulus, checking every output against a reference model, measuring which situations were exercised (coverage), and proving the most critical properties formally — and the ML team’s fixed-point model and test vectors are the reference it all rests on.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“The <b data-t="scoreboard">scoreboard</b> flagged transaction 4,012 — the <b data-t="dut">DUT</b> saturated where the C model didn’t. Functional <b data-t="coverage">coverage</b> on the requant bins is only 61 %: we never hit a negative tie at the maximum shift. Add a constraint, rerun the <b data-t="regression">regression</b>, and let <b data-t="formal">formal</b> prove the FIFO can’t overflow.”</p><span class="oh-who">— a DV lead at the weekly bug review</span></div>

## Why verification is the biggest team

A bug found in simulation costs an afternoon; a bug found in silicon costs a re-spin — new masks, months of delay — or a permanent workaround in software. The 2024 Wilson Research Group study found that only **14 % of ASIC/SoC projects achieved first-silicon success**, the lowest in more than twenty years of the survey. Verification engineers typically outnumber designers, and verification consumes the largest share of a front-end schedule.

For an ML accelerator the hardest part to verify is often the arithmetic: millions of input combinations, rare rounding ties, saturation at extremes, numerical behaviour that must match a software model bit for bit. That is the part where the ML team’s work is load-bearing.

## Anatomy of a self-checking testbench

<figure class="plate"><div class="fig" data-fig="tb"><noscript>Testbench: stimulus generates random tensors; a driver turns them into pin activity on the DUT; a monitor turns DUT outputs back into transactions; a scoreboard compares them with a reference model; a coverage collector records what was exercised.</noscript></div><figcaption><b>A self-checking testbench.</b> Stimulus becomes pin activity (driver), the DUT computes, outputs become transactions again (monitor) and the scoreboard compares them with the reference model. Coverage records what the stimulus actually exercised. Click any part.</figcaption></figure>

The key word is **self-checking**: nobody looks at waveforms to decide whether a test passed. The scoreboard compares every output with the reference model automatically, so tens of thousands of random tests can run every night. For a bit-exact datapath the comparison is plain equality.

## A testbench in Python: cocotb

Traditional testbenches are written in SystemVerilog, often with UVM. Increasingly — and especially where the reference model already lives in Python — teams use **cocotb**, an open-source framework that drives any supported simulator from Python coroutines. For an ML engineer it is the most natural way into hardware verification: the reference can be your own NumPy or PyTorch code.

Here is a complete cocotb test of the MAC from Chapter 3: 200 random dot products of random length, each checked against a Python model, simulated with Icarus Verilog:

```python
import os, tempfile, textwrap, json
from cocotb_tools.runner import get_runner

RTL = """`timescale 1ns/1ps
module mac(input clk, input clr, input signed [7:0] a, input signed [7:0] b,
           output reg signed [31:0] acc);
  always @(posedge clk) acc <= clr ? 32'sd0 : acc + a * b;
endmodule
"""
TEST = textwrap.dedent('''
    import random, json, os
    import cocotb
    from cocotb.clock import Clock
    from cocotb.triggers import RisingEdge, ReadOnly

    def reference(pairs):                         # the reference model: plain Python integers
        return sum(a * b for a, b in pairs)

    @cocotb.test()
    async def random_dot_products(dut):
        cocotb.start_soon(Clock(dut.clk, 10, unit="ns").start())
        rng = random.Random(1234)
        passed = 0
        for trial in range(200):
            pairs = [(rng.randint(-128, 127), rng.randint(-128, 127)) for _ in range(rng.randint(1, 64))]
            dut.clr.value = 1
            await RisingEdge(dut.clk)
            dut.clr.value = 0
            for a, b in pairs:                    # drive one pair per clock cycle
                dut.a.value, dut.b.value = a, b
                await RisingEdge(dut.clk)
            await ReadOnly()
            got, want = dut.acc.value.to_signed(), reference(pairs)
            assert got == want, f"trial {trial}: DUT {got} != model {want}"   # the scoreboard
            passed += 1
            await RisingEdge(dut.clk)
        json.dump({"trials": 200, "passed": passed}, open(os.environ["RESULT_FILE"], "w"))
''')
with tempfile.TemporaryDirectory() as d:
    open(f"{d}/mac.v", "w").write(RTL)
    open(f"{d}/test_mac.py", "w").write(TEST)
    os.environ["RESULT_FILE"] = f"{d}/result.json"
    runner = get_runner("icarus")
    saved = os.dup(1), os.dup(2)                      # keep the simulator's log out of this output
    with open(f"{d}/sim.log", "w") as log:
        os.dup2(log.fileno(), 1); os.dup2(log.fileno(), 2)
        try:
            runner.build(sources=[f"{d}/mac.v"], hdl_toplevel="mac", build_dir=f"{d}/build")
            runner.test(hdl_toplevel="mac", test_module="test_mac", test_dir=d, build_dir=f"{d}/build")
        finally:
            os.dup2(saved[0], 1); os.dup2(saved[1], 2)
    r = json.load(open(f"{d}/result.json"))
    print(f"cocotb + Icarus Verilog: {r['passed']} of {r['trials']} random dot products match the Python model")
```

```text
cocotb + Icarus Verilog: 200 of 200 random dot products match the Python model
```

Swap `reference()` for your fixed-point kernel and `random_dot_products` for tensors drawn from the six distributions of Chapter 13, and you have the core of a real numerics testbench. cocotb also runs on Verilator and on commercial simulators, so the same Python test scales from a laptop to the simulation farm.

## Coverage: are we done?

Passing tests tell you nothing about the tests you did not run. **Coverage** measures what was exercised:

- **Code coverage** — which lines, branches, conditions and signal toggles were hit. Automatic, necessary, not sufficient.
- **Functional coverage** — which *situations from the spec* occurred, defined by the verification team as **bins**: “requantization with a negative tie”, “accumulator saturated high”, “a layer whose width is not a multiple of the tile”.

Here is why constrained-random stimulus exists. Below, three stimulus strategies feed the gemmlowp requantizer from Chapter 11, and we count how often each hits five coverage bins:

```python
import numpy as np

K = 64
sigma_acc = np.sqrt(K) * ((256 ** 2 - 1) / 12)      # predicted std of a K-term INT8 dot product (Ch 13)
M = 127 / (4 * sigma_acc)                            # calibrated: +-4 sigma maps to +-127
e = int(np.floor(np.log2(M))) + 1
m0, shift = int(round(M / 2.0 ** e * 2 ** 31)), e   # integer requantizer (Chapter 11)

def srdhm(a, b):
    q = a * b + ((1 << 30) if a * b >= 0 else 1 - (1 << 30))
    return q // (1 << 31) if q >= 0 else -((-q) // (1 << 31))

def bins_hit(accs):
    hits = dict.fromkeys(["positive saturation", "negative saturation", "tie, positive", "tie, negative", "|acc| > 2^24"], 0)
    half, mask = 1 << (-shift - 1), (1 << -shift) - 1
    for a in accs:
        h = srdhm(int(a), m0)
        rem, thr = h & mask, (mask >> 1) + (1 if h < 0 else 0)
        y = (h >> -shift) + (1 if rem > thr else 0)
        hits["positive saturation"] += y > 127
        hits["negative saturation"] += y < -128
        hits["tie, positive"] += rem == half and h >= 0
        hits["tie, negative"] += rem == half and h < 0
        hits["|acc| > 2^24"] += abs(int(a)) > 2 ** 24
    return hits

rng = np.random.default_rng(7)
N = 20_000
edge = int(127.5 / M)                                # accumulator value where saturation starts
strategies = {
    "random INT8 tensors, K=64": (rng.integers(-128, 128, (N, K)) * rng.integers(-128, 128, (N, K))).sum(axis=1),
    "uniform random INT32 acc":  rng.integers(-2 ** 31, 2 ** 31, N),
    "constrained random":        np.concatenate([                          # steer into the interesting regions
        rng.integers(-2 ** 31, 2 ** 31, N // 4),                           # full range, incl. huge sums
        rng.integers(edge - 5_000, edge + 5_000, N // 4),                  # around positive saturation
        rng.integers(-edge - 5_000, -edge + 5_000, N // 4),                # around negative saturation
        np.round((rng.integers(-128, 128, N // 4) + 0.5) / M).astype(np.int64)]),   # near rounding ties
}
print(f"M = {M:.3e} (m0 = {m0}, shift = {shift}); saturation starts near |acc| = {edge:,}")
names = list(bins_hit([0]).keys())
print(f"{'stimulus':27s}" + "".join(f"{n:>21s}" for n in names))
for name, accs in strategies.items():
    h = bins_hit(accs)
    print(f"{name:27s}" + "".join(f"{h[n]:>21d}" for n in names))
```

```text
M = 7.267e-04 (m0 = 1598054208, shift = -10); saturation starts near |acc| = 175,448
stimulus                     positive saturation  negative saturation        tie, positive        tie, negative         |acc| > 2^24
random INT8 tensors, K=64                      0                    0                   11                    9                    0
uniform random INT32 acc                   10039                 9960                    9                   11                19850
constrained random                          5054                 4269                 2504                 2513                 4967
```

Random INT8 tensors — the most “realistic” stimulus — never saturate the requantizer and never produce a large accumulator, because sums of random products stay near √K (Chapter 13). Uniform random 32-bit accumulators hit saturation constantly but rarely produce exact ties. **Constrained random** — random values steered into the regions the spec cares about — fills every bin. Real testbenches declare these bins in SystemVerilog `covergroup`s or Python coverage libraries, track them across the whole regression, and add constraints or directed tests until every bin is hit. “Coverage closure” is a tape-out criterion.

<div class="callout ml"><span class="ct">ML brain</span>Coverage is the hardware version of asking whether your evaluation set contains the long tail. A model evaluated only on typical images looks perfect; a datapath tested only with typical tensors looks perfect too. Constrained random is deliberate long-tail sampling.</div>

## Assertions and formal proof

**Assertions** (SystemVerilog Assertions, SVA) are properties checked on every cycle of every simulation:

```verilog
// no-run — two SVA properties a DV engineer might add to an NPU stream interface
property hold_until_accepted;      // once valid is raised, data must stay stable until ready
  @(posedge clk) disable iff (!rst_n) (valid && !ready) |=> (valid && $stable(data));
endproperty
assert property (hold_until_accepted);
assert property (@(posedge clk) disable iff (!rst_n) !(fifo_full && push));   // never push into a full FIFO
```

**Formal verification** goes further: a tool proves such properties for *all* possible input sequences rather than sampling them. It excels at control logic — FIFOs, arbiters, handshakes, deadlock freedom — where the state space is huge but the properties are crisp.

Two formal techniques matter directly to the ML team:

- **Equivalence checking** proves that two representations implement the same function — RTL versus synthesized netlist after every synthesis run, so gate-level simulation is rarely needed.
- **C-to-RTL (sequential) equivalence**, sometimes called datapath validation, proves that an RTL datapath computes exactly what a C/C++ model computes, for every input. Applied to a requantizer or a MAC lane against the fixed-point kernel, it is the strongest possible form of bit-exactness: not “no mismatch in ten million vectors” but “no mismatch exists”. Commercial tools from all three major EDA vendors offer it.

## UVM in one page

The **Universal Verification Methodology** (IEEE 1800.2) is a SystemVerilog class library that standardizes testbench structure so components can be reused across projects:

<div class="stack">
<div class="c6"><b>sequence / sequencer</b><span>generates transactions (constrained-random tensors, register writes)</span></div>
<div class="c1"><b>driver</b><span>turns transactions into pin activity</span></div>
<div class="c1"><b>monitor</b><span>observes pins and reconstructs transactions</span></div>
<div class="c4"><b>agent</b><span>bundles sequencer, driver and monitor for one interface</span></div>
<div class="c3"><b>scoreboard</b><span>compares with the reference model, often called through DPI-C</span></div>
<div class="c2"><b>environment + test</b><span>wires agents and scoreboards; a test selects sequences and configuration</span></div>
</div>

UVM is powerful and verbose. It dominates large SoC teams; cocotb and plain SystemVerilog testbenches are common for smaller teams and datapath-heavy blocks. Either way, the reference model is called through an interface — DPI-C from SystemVerilog, a direct import from Python — and that model is yours.

## Regression, sign-off and silicon

A **regression** is the full test suite — directed tests, thousands of random seeds, formal runs — rerun on every change, usually nightly on a farm of simulators and periodically on the emulator. Tape-out readiness is judged on a short list: all tests passing, coverage closed (or every hole explained), the bug-discovery rate flattened, formal properties proven, RTL and netlist equivalent.

After fabrication the same assets are reused for **silicon validation**: manufacturing test uses the scan chains and memory BIST inserted by DFT; bring-up replays the golden vectors through the real chip; and any difference from the fixed-point model sends engineers back to the waveforms captured on the emulator. A golden-vector suite that was maintained carefully before tape-out turns weeks of bring-up into days.

## Key Takeaways

- Verification is the largest front-end effort because silicon bugs are re-spins; only 14 % of ASIC/SoC projects hit first-silicon success in the 2024 Wilson study.
- A self-checking testbench drives stimulus, monitors outputs and compares them with a reference model automatically; for bit-exact datapaths the check is equality.
- cocotb lets you write testbenches in Python and use your own models as the reference — the most direct way for an ML team to contribute.
- Coverage measures what was exercised; realistic random tensors miss saturation and ties, so constrained-random and directed tests are needed to close functional coverage.
- Assertions check properties every cycle; formal tools prove them for all inputs, and C-to-RTL equivalence can prove a datapath bit-exact against the fixed-point model.
- The same golden vectors run in simulation, on the emulator and on first silicon.

## Check Yourself

<details class="check"><summary>All 50,000 random tests pass but functional coverage is 61 %. Is the design verified?</summary><p>No. The uncovered bins are situations the spec cares about that no test produced; a bug there would pass every test. Add constraints or directed tests until the bins are hit or formally argued unreachable.</p></details>
<details class="check"><summary>Why did random INT8 tensors never saturate the requantizer in the coverage experiment?</summary><p>Their dot products grow like √K, so accumulators stayed far below the values that requantize beyond ±127 at this scale. Saturation needs deliberately large accumulators — constrained stimulus.</p></details>
<details class="check"><summary>What does C-to-RTL equivalence checking prove that a million random vectors cannot?</summary><p>That no input exists for which the RTL and the C model differ. Random simulation can only show that no difference was found among the inputs tried.</p></details>
<details class="check"><summary>Where does the ML team’s fixed-point model plug into a UVM testbench?</summary><p>As the reference model behind the scoreboard, usually compiled as C and called through DPI-C, so every DUT output is compared with its prediction.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| 2024 Wilson Research Group IC/ASIC Functional Verification Trend Report | Foster / Siemens EDA, 2024 | [resources.sw.siemens.com](https://resources.sw.siemens.com/en-US/white-paper-2024-wilson-research-group-ic-asic-functional-verification-trend-report/) | 14 % first-silicon success; verification effort trends |
| cocotb | cocotb project (2.0 released Sept 2025) | [cocotb.org](https://www.cocotb.org/) / [docs.cocotb.org](https://docs.cocotb.org/) | Python testbenches; the runnable test in this chapter |
| IEEE 1800.2-2020 Standard for Universal Verification Methodology | IEEE, 2020 | [standards.ieee.org/ieee/1800.2/7567](https://standards.ieee.org/ieee/1800.2/7567/) | UVM components |
| IEEE 1800-2023 SystemVerilog (assertions, coverage, DPI) | IEEE, 2024 | [standards.ieee.org/ieee/1800/7743](https://standards.ieee.org/ieee/1800/7743/) | SVA, covergroups, DPI-C |
| Writing Testbenches using SystemVerilog | Bergeron, 2006 | ISBN 978-0387292212 | Self-checking testbenches, constrained random, coverage-driven verification |
| Formal Verification: An Essential Toolkit for Modern VLSI Design, 2nd ed. | Seligman, Schubert & Kumar, 2023 | ISBN 978-0323956123 | Property checking and equivalence checking |
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | The requantizer whose coverage is measured |
