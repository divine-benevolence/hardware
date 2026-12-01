---
title: "Simulators, Emulators & Prototypes"
description: "Every way to run hardware before it exists: event-driven RTL simulators, Verilator’s compiled C++ models (built and run here), SystemC/TLM virtual platforms, hardware emulators such as Palladium and ZeBu, FPGA prototypes such as HAPS, and gate-level simulation — how fast each is, what it shows you, and which job each one does."
related:
  - { id: chips-verif, why: "Emulation and FPGA prototyping inside the verification flow." }
  - { id: chips-flow, why: "Where gate-level simulation and sign-off fit in the back end." }
---

[← Back to Contents](./README.md)

# Simulators, Emulators & Prototypes

> **The one-sentence version:** A simulator runs your RTL as software — exact, fully visible and slow; an emulator runs it on special hardware — a million times faster, still debuggable, and expensive; an FPGA prototype runs it on FPGAs — faster again, less visible; and a SystemC model runs a rough version of it early enough for software to start.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“<b data-t="verilator">Verilator</b> runs the NPU block at maybe a hundred kHz, so a full ResNet in <b data-t="simulator">RTL sim</b> is an overnight job. Use the <b data-t="systemc">SystemC</b> virtual platform for firmware, book the <b data-t="emulator">Palladium</b> for end-to-end networks — or the <b data-t="fpga-proto">HAPS</b> if you don’t need waveforms.”</p><span class="oh-who">— a verification manager allocating time</span></div>

## Simulate, emulate, prototype

The three words are often used loosely; in a chip team they mean different machines:

<div class="cards">
<div class="card c5"><span class="k">simulate</span><h4>Software runs the RTL</h4><p>A program on ordinary servers evaluates the design. Every signal visible, any change recompiles in minutes. Slow: hertz to hundreds of kilohertz for big designs.</p></div>
<div class="card c1"><span class="k">emulate</span><h4>Special hardware runs the RTL</h4><p>Racks of custom processors or FPGAs built for the purpose (Cadence Palladium, Synopsys ZeBu, Siemens Veloce). Around a megahertz, billions of gates, deep debug. Shared, scheduled, expensive.</p></div>
<div class="card c2"><span class="k">prototype</span><h4>FPGAs run the RTL</h4><p>The design partitioned onto boards of large FPGAs (Synopsys HAPS, Cadence Protium, in-house). Tens of MHz — fast enough to boot Linux — with limited visibility and long builds.</p></div>
<div class="card c6"><span class="k">model</span><h4>C++ approximates the design</h4><p>SystemC/TLM virtual platforms run long before RTL exists, fast enough for firmware and drivers, with approximate timing.</p></div>
</div>

<figure class="plate"><div class="fig" data-fig="speeds"><noscript>Log-scale bar chart of typical speeds: event-driven full-SoC simulation ~100 Hz, Verilator on a block ~100 kHz, emulator ~1.5 MHz, FPGA prototype ~30 MHz, SystemC TLM ~50 MHz, silicon ~1 GHz.</noscript></div><figcaption><b>Seven orders of magnitude.</b> Typical speeds (cycles per second of the design), on a log scale. These are rules of thumb that vary with design size and tooling; the gaps between categories are what matter.</figcaption></figure>

## Event-driven simulators

The classic RTL simulators — Synopsys **VCS**, Cadence **Xcelium**, Siemens **Questa**, and the open-source **Icarus Verilog** used throughout this guide — are **event-driven**: whenever a signal changes, they evaluate every process sensitive to it, in simulated time. They model **four-state logic** (0, 1, X for unknown, Z for undriven), support the whole of SystemVerilog including classes, constraints, assertions and coverage, and record waveforms of every signal for debugging.

That generality costs speed. A single block simulates at thousands to hundreds of thousands of cycles per second; a full SoC at tens to hundreds. They are where unit-level verification lives, because every signal can be inspected and every test can be rerun with a different random seed in minutes.

<div class="callout ml"><span class="ct">ML brain</span>An event-driven simulator is eager-mode PyTorch on CPU with every hook enabled: exact, introspectable, slow. You develop and debug there, then move to compiled or hardware execution for scale.</div>

## Compiled simulation: Verilator

**Verilator** takes a different approach: it compiles synthesizable (System)Verilog into optimized, optionally multithreaded C++ — a **cycle-based, two-state** model (no X or Z) that you link with your own C++ or Python test harness. It is open source, often much faster than event-driven simulators on large designs, and the engine behind many startup and open-source flows (and behind cocotb tests, Chapter 15).

Here is the MAC from Chapter 3 turned into C++ by Verilator, compiled and run:

```python
import subprocess, tempfile

V = """module mac(input clk, input clr, input signed [7:0] a, input signed [7:0] b,
               output reg signed [31:0] acc);
  always @(posedge clk) acc <= clr ? 32'sd0 : acc + a * b;
endmodule
"""
HARNESS = r"""
#include "Vmac.h"
#include "verilated.h"
#include <cstdio>
int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  Vmac* m = new Vmac;                                    // the design, as a C++ object
  auto tick = [&] { m->clk = 0; m->eval(); m->clk = 1; m->eval(); };
  m->clr = 1; tick(); m->clr = 0;
  const int A[4] = {3, -7, 127, -128}, B[4] = {5, 6, -128, -128};
  for (int i = 0; i < 4; i++) {
    m->a = A[i]; m->b = B[i]; tick();
    std::printf("cycle %d: a=%4d b=%4d  acc=%d\n", i + 1, A[i], B[i], (int)m->acc);
  }
  delete m;
  return 0;
}
"""
with tempfile.TemporaryDirectory() as d:
    open(f"{d}/mac.v", "w").write(V)
    open(f"{d}/tb.cpp", "w").write(HARNESS)
    subprocess.run(["verilator", "--cc", "--exe", "--build", "-j", "2", "-Wno-fatal", "mac.v", "tb.cpp"],
                   cwd=d, check=True, capture_output=True)              # Verilog -> C++ -> executable
    print(subprocess.run([f"{d}/obj_dir/Vmac"], capture_output=True, text=True, check=True).stdout, end="")
```

```text
cycle 1: a=   3 b=   5  acc=15
cycle 2: a=  -7 b=   6  acc=-27
cycle 3: a= 127 b=-128  acc=-16283
cycle 4: a=-128 b=-128  acc=101
```

Same design, same answers as the Icarus run in Chapter 3 — produced by a completely different engine. The design is now a C++ class with `eval()`; the testbench is ordinary code that sets inputs and toggles the clock. That is the whole idea, and it is why Verilator scales: there is no event queue, just compiled logic evaluated once per cycle.

| | Event-driven (VCS, Xcelium, Questa, Icarus) | Verilator |
|---|---|---|
| Logic values | 4-state: 0, 1, X, Z | 2-state: 0, 1 |
| Language support | full SystemVerilog, incl. UVM classes | synthesizable subset + growing testbench support (v5) |
| Speed on large designs | slower | often much faster, multithreaded |
| Cost | commercial licences (Icarus is free) | free, open source |
| Typical use | UVM testbenches, X-propagation, sign-off sims | fast regressions, C++/Python harnesses, startups |

## SystemC and transaction-level models

Long before RTL exists — and long after, for software teams — architects build **SystemC** models: C++ classes (using the IEEE 1666 SystemC library) for each block, connected by **TLM** (transaction-level modelling) interfaces. A DMA transfer is a function call carrying a payload and a delay, not thousands of bus cycles:

```cpp
// no-run — SystemC/TLM-2.0 sketch of a loosely timed NPU target
struct Npu : sc_core::sc_module, tlm::tlm_fw_transport_if<> {
  tlm_utils::simple_target_socket<Npu> socket;
  void b_transport(tlm::tlm_generic_payload& tx, sc_core::sc_time& delay) {
    if (tx.get_address() == REG_START) {                 // firmware wrote the "go" register
      auto cycles = estimate_cycles(current_layer);       // from an analytical performance model
      delay += cycles * sc_core::sc_time(1, sc_core::SC_NS);
    }
    tx.set_response_status(tlm::TLM_OK_RESPONSE);
  }
};
```

Plugged together with a CPU model (QEMU or a vendor’s instruction-set simulator), these form a **virtual platform** that boots the real firmware and runs the real driver tens of millions of transactions per second. Timing is approximate — the “loosely timed” 2.1 ms of Chapter 2 — but software development can start a year before silicon.

## Emulators

An **emulator** maps the RTL onto purpose-built hardware: arrays of custom Boolean processors (Cadence Palladium) or of FPGAs designed for emulation (Synopsys ZeBu, Siemens Veloce). Vendor figures from 2024–25: Palladium Z3 scales to **48 billion gates**; ZeBu-200 to **15.4 billion gates**. They run around a megahertz — slow by silicon standards, but a million times faster than event-driven simulation of the same design — and keep deep debug: capture waveforms over millions of cycles, trigger on events, save and restore state.

Emulators are where full networks run on the full chip before tape-out: “ResNet-50 on the emulator matches the C model, end to end” is a classic pre-tape-out milestone. They are also used to capture switching activity for **power estimation** on real workloads. Because they cost millions, time on them is booked like a shared GPU cluster — hence “book the Palladium.”

## FPGA prototypes

An **FPGA prototype** partitions the RTL across one or many large FPGAs on dedicated boards. Synopsys’s HAPS-200 (2025) scales to 10.8 billion gates across racks and runs designs at tens of MHz (AMD has cited 50 MHz). That is fast enough to boot an operating system in minutes and run long software tests and camera pipelines in close to real time. The trade-offs: builds take hours to days, internal visibility is limited to what you instrument in advance, and ASIC-specific blocks need FPGA replacements (Chapter 6).

## Gate-level simulation

After synthesis, the **netlist** can be simulated too — optionally with delays from an SDF (standard delay format) file produced by timing analysis. Gate-level simulation is much slower than RTL simulation and is used sparingly: to confirm that synthesis preserved behaviour, to check reset and initialization (X-propagation), and to cross-check timing-critical paths. Formal **equivalence checking** (Chapter 15) does most of the RTL-versus-netlist work without simulation.

## Which machine for which job

How long one workload takes on each platform — try different workloads:

<div class="lab" data-lab="simspeed" id="lab-simspeed"><noscript>Simulation speed calculator: workloads (a ResNet inference, an LLM token, booting Linux, a regression) and their wall-clock time on simulators, emulators, FPGA prototypes and silicon.</noscript></div>

| Job | Best platform | Why |
|---|---|---|
| Unit tests of a block, debug | event-driven simulator or Verilator | full visibility, fast turnaround |
| Numerical correctness over datasets | the fixed-point C model | bit-accurate at CPU speed (Chapter 12) |
| Kernel ↔ RTL equality on many vectors | Verilator, or simulator farms | many seeds in parallel |
| Firmware and driver bring-up, early | SystemC/TLM virtual platform | available before RTL |
| Full networks on the full chip | emulator | fast enough, still debuggable |
| Long software runs, real-time IO | FPGA prototype | fastest pre-silicon platform |
| Power on real workloads | emulator activity + power tools | realistic switching |
| Post-synthesis sanity | gate-level sim + equivalence checking | catches synthesis and reset issues |

<div class="callout practice"><span class="ct">In practice</span>The ML team’s golden vectors flow through every one of these platforms: generated from the fixed-point model, checked on the simulator, rerun at scale on the emulator, and finally replayed on first silicon. Ask early which file format each platform needs, and keep one source of truth.</div>

## Key Takeaways

- Simulators run RTL in software (exact, visible, slow); emulators on special hardware (~MHz, debuggable, expensive); FPGA prototypes on FPGAs (tens of MHz, less visible); SystemC/TLM models approximate the design early.
- Event-driven simulators model 4-state logic and full SystemVerilog; Verilator compiles synthesizable RTL to fast 2-state C++.
- Emulators run full networks on the full chip before tape-out and capture activity for power analysis; time on them is scarce.
- FPGA prototypes are fast enough to boot operating systems and run software, at the cost of build time and visibility.
- Numerical correctness at dataset scale belongs in the bit-accurate C model; hardware platforms check that the RTL matches it.

## Check Yourself

<details class="check"><summary>A full SoC simulates at ~100 cycles/s and one inference takes 1.25 million cycles. How long in simulation, and on an emulator at 1.5 MHz?</summary><p>About 12,500 s ≈ 3.5 hours in simulation; under a second on the emulator.</p></details>
<details class="check"><summary>Why might a bug involving an uninitialized register be visible in VCS but not in Verilator?</summary><p>VCS models X (unknown) values and propagates them; Verilator is two-state and initializes values (to 0 or random), so the X never appears.</p></details>
<details class="check"><summary>What is a virtual platform for, if its timing is only approximate?</summary><p>Running real firmware, drivers and compilers against a functional model of the chip long before RTL or silicon exists, and estimating performance early.</p></details>
<details class="check"><summary>Emulator or FPGA prototype for debugging a hang that happens 30 million cycles into a network?</summary><p>Usually the emulator: it can capture waveforms around a trigger deep into a run. An FPGA prototype reaches the point faster but shows only the signals you instrumented beforehand.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Verilator | Wilson Snyder et al. | [verilator.org](https://www.verilator.org/) | Compiled two-state simulation; the build used in this chapter |
| Icarus Verilog | Stephen Williams et al. | [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Event-driven open-source simulation |
| IEEE 1666-2023 SystemC Language Reference Manual | IEEE / Accellera, 2023 | [standards.ieee.org/ieee/1666/10835](https://standards.ieee.org/ieee/1666/10835/) | SystemC and TLM-2.0 |
| Cadence Palladium Z3 Emulation Platform | Cadence, 2024 | [cadence.com — Palladium](https://www.cadence.com/en_US/home/tools/system-design-and-verification/emulation-and-prototyping/palladium.html) | Capacity up to 48 billion gates (vendor figure) |
| Synopsys HAPS-200 and ZeBu-200 | Synopsys, Feb 2025 | [synopsys.com/blogs/chip-design/introducing-zebu-200-haps-200.html](https://www.synopsys.com/blogs/chip-design/introducing-zebu-200-haps-200.html) | ZeBu-200 up to 15.4 BG; HAPS-200 up to 10.8 BG and tens of MHz (vendor figures) |
| QEMU | QEMU project | [qemu.org](https://www.qemu.org/) | CPU models in virtual platforms |
