---
title: "Sources & Further Reading"
description: "The last page of the guide, always: every GitHub repository and open-source tool, book, paper, standard, vendor document and article used to write this site, grouped by kind — plus where to go next to keep learning hardware engineering."
wide: true
---

[← Back to Contents](./README.md)

# Sources & Further Reading

> **The one-sentence version:** Everything this guide was built from — repositories and tools that produced its outputs, books, papers, standards, vendor documents and dated reporting — so any claim can be traced and any topic taken further.

Each chapter and each pathway step also ends with its own References table naming exactly what it took from each source. This page collects them by kind; “S1”–“S18” are pathway steps, “Ch” are field-guide chapters. Facts that change — process densities, packaging sizes, emulator capacities, memory standards — are dated to the edition (December 2026) and marked as vendor or press figures where that is what they are.

## GitHub repositories and open-source tools

These produced the outputs printed in the chapters or define the semantics the chapters implement.

<div class="src-grid">
<div class="src c1"><span class="sk">simulator</span><b>Icarus Verilog</b>Event-driven Verilog simulation of every <code>// run: iverilog</code> block and of the RTL driven from Python (Ch 3, 4, 5, 12, 15; S6, S16, S17). <a href="https://github.com/steveicarus/iverilog">github.com/steveicarus/iverilog</a></div>
<div class="src c1"><span class="sk">simulator</span><b>Verilator</b>Verilog → C++ compiled simulation built and run in Ch 14; introduced in S17. <a href="https://github.com/verilator/verilator">github.com/verilator/verilator</a></div>
<div class="src c1"><span class="sk">synthesis</span><b>Yosys</b>Gate counts, netlists, iCE40 and Xilinx mappings (Ch 2, 6, 7, 8); synthesized the MAC and the three-gate netlist in S7. <a href="https://github.com/YosysHQ/yosys">github.com/YosysHQ/yosys</a></div>
<div class="src c1"><span class="sk">cell library</span><b>OpenROAD-flow-scripts (Nangate 45 nm library)</b>Real standard-cell areas: NAND2 0.798, AND2/OR2 1.064, FA 4.256, DFF 4.522 µm² (Ch 7; S7). <a href="https://github.com/The-OpenROAD-Project/OpenROAD-flow-scripts">github.com/The-OpenROAD-Project/OpenROAD-flow-scripts</a></div>
<div class="src c1"><span class="sk">logic synthesis</span><b>ABC</b>Technology mapping inside Yosys (<code>abc -g cmos2</code>) for the netlists in S7. <a href="https://github.com/berkeley-abc/abc">github.com/berkeley-abc/abc</a></div>
<div class="src c4"><span class="sk">runtime</span><b>Python 3</b>Runs every <code>```python</code> block before its output is printed (Ch 2–19; S3, S4, S7, S11, S14–S17). <a href="https://www.python.org/">python.org</a></div>
<div class="src c2"><span class="sk">verification</span><b>cocotb</b>Python testbench run against Icarus in Ch 15; introduced in S17. <a href="https://github.com/cocotb/cocotb">github.com/cocotb/cocotb</a></div>
<div class="src c4"><span class="sk">numerics</span><b>gemmlowp</b>Reference integer requantization semantics (SRDHM, RoundingDivideByPOT) implemented in Ch 11–12; S15. <a href="https://github.com/google/gemmlowp">github.com/google/gemmlowp</a></div>
<div class="src c4"><span class="sk">numerics</span><b>Algorithmic C datatypes</b>Bit-accurate fixed-point types with rounding and saturation modes (Ch 5, 11; S15). <a href="https://github.com/hlslibs/ac_types">github.com/hlslibs/ac_types</a></div>
<div class="src c6"><span class="sk">generators</span><b>Chisel</b>Hardware construction language (Ch 5; S9). <a href="https://github.com/chipsalliance/chisel">github.com/chipsalliance/chisel</a></div>
<div class="src c6"><span class="sk">generators</span><b>Gemmini</b>Systolic-array generator (Ch 5; S9). <a href="https://github.com/ucb-bar/gemmini">github.com/ucb-bar/gemmini</a></div>
<div class="src c6"><span class="sk">ML → hardware</span><b>hls4ml</b>Network-to-HLS compilation (Ch 5; S9). <a href="https://github.com/fastmachinelearning/hls4ml">github.com/fastmachinelearning/hls4ml</a></div>
<div class="src c6"><span class="sk">ML → hardware</span><b>FINN</b>Dataflow accelerators for quantized networks on FPGAs (Ch 5, 6; S9). <a href="https://github.com/Xilinx/finn">github.com/Xilinx/finn</a></div>
<div class="src c6"><span class="sk">compiler infra</span><b>CIRCT</b>MLIR-based hardware compiler infrastructure (Ch 5). <a href="https://github.com/llvm/circt">github.com/llvm/circt</a></div>
<div class="src c3"><span class="sk">open NPU</span><b>NVDLA hardware and software</b>An open NPU with a C model, compiler and runtime (Ch 9, 12, 17). <a href="https://github.com/nvdla/hw">github.com/nvdla/hw</a> · <a href="https://github.com/nvdla/sw">github.com/nvdla/sw</a></div>
<div class="src c3"><span class="sk">NPU compiler</span><b>Arm Ethos-U Vela</b>Open NPU compiler, TFLite to command stream (Ch 17). <a href="https://review.mlplatform.org/plugins/gitiles/ml/ethos-u/ethos-u-vela">review.mlplatform.org — ethos-u-vela</a></div>
<div class="src c3"><span class="sk">ML compilers</span><b>Apache TVM · IREE</b>Graph compilers (Ch 17). <a href="https://github.com/apache/tvm">github.com/apache/tvm</a> · <a href="https://github.com/iree-org/iree">github.com/iree-org/iree</a></div>
<div class="src c2"><span class="sk">comparison</span><b>Polygraphy · PyTorch Numeric Suite</b>Layer-level comparison tooling (Ch 13). <a href="https://github.com/NVIDIA/TensorRT/tree/main/tools/Polygraphy">NVIDIA/TensorRT — Polygraphy</a></div>
<div class="src c2"><span class="sk">site</span><b>Black-body colour temperature to RGB</b>Tanner Helland’s fit, used by the Sepia warmth slider to tint the page along the same white points as Apple’s Night Shift. <a href="https://tannerhelland.com/2012/09/18/convert-temperature-rgb-algorithm-code.html">tannerhelland.com — temperature to RGB</a></div>
<div class="src c5"><span class="sk">companion</span><b>Chips — The Complete Guide</b>The companion guide this one links to for design flow, verification and packaging depth. <a href="https://github.com/divine-benevolence/chips">github.com/divine-benevolence/chips</a></div>
<div class="src c5"><span class="sk">companion</span><b>Quantization — The Deep Guide</b>The model-side view of every numeric format discussed here. <a href="https://github.com/karam-nus/quantization">github.com/karam-nus/quantization</a></div>
<div class="src c5"><span class="sk">companion</span><b>Model Optimization — The Field Atlas</b>The design system and conventions this site follows; dataflow-vs-NPU chapter. <a href="https://github.com/karam-nus/model-optimization">github.com/karam-nus/model-optimization</a></div>
</div>

## Books

| Book | Authors, year | Used for |
|---|---|---|
| **CMOS VLSI Design: A Circuits and Systems Perspective**, 4th ed. | Weste & Harris, 2010 | Design flow, abstraction levels, sequential timing; transistors as switches, CMOS, standard cells, physical design (Ch 1, 2, 4; S1–S5, S7, S8, S10, S11) |
| **Digital Design and Computer Architecture**, 2nd ed. | Harris & Harris, 2012 | Verilog/VHDL idioms, combinational and sequential logic; binary arithmetic, latches, FSMs (Ch 3; S1–S6) |
| **Computer Architecture: A Quantitative Approach**, 6th ed. | Hennessy & Patterson, 2017 | Die cost and dies-per-wafer formulas; domain-specific architectures; SIMD and VLIW (Ch 1, 10; S10, S13, S18) |
| **Efficient Processing of Deep Neural Networks** | Sze, Chen, Yang & Emer, 2020 | Dataflows, reuse, accelerator design (Ch 1, 9; S12) |
| **Digital Integrated Circuits**, 2nd ed. | Rabaey, Chandrakasan & Nikolić, 2003 | Dynamic and leakage power (Ch 4, 10; S1, S8) |
| **Static Timing Analysis for Nanometer Designs** | Bhasker & Chadha, 2009 | Slack, critical paths, corners (Ch 4; S8) |
| **Writing Testbenches using SystemVerilog** | Bergeron, 2006 | Self-checking testbenches, coverage (Ch 12, 13, 15; S16, S17) |
| **Formal Verification: An Essential Toolkit for Modern VLSI Design**, 2nd ed. | Seligman, Schubert & Kumar, 2023 | Property and equivalence checking (Ch 15; S17) |
| **All of Statistics** | Wasserman, 2004 | Central limit theorem for the random-tensor check (Ch 13; S16) |
| **The Elements of Computing Systems**, 2nd ed. (Nand2Tetris) | Nisan & Schocken, 2021 | Building every gate from NAND (S2) |

## Papers

| Paper | Authors, venue, year | Used for |
|---|---|---|
| A Symbolic Analysis of Relay and Switching Circuits | Shannon, Trans. AIEE 1938 | Switching circuits as Boolean algebra (S2) |
| Computing’s Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | Area and energy per operation and per memory access (Ch 7, 8, 10, 19; S8, S11, S12) |
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 · arXiv:1712.05877 | Integer requantization, zero-points (Ch 11–13, 15, 19; S15, S16) |
| A White Paper on Neural Network Quantization | Nagel et al., 2021 · arXiv:2106.08295 | Per-channel and symmetric choices, SQNR (Ch 13, 19; S16) |
| Eyeriss: A Spatial Architecture for Energy-Efficient Dataflow for CNNs | Chen, Emer & Sze, ISCA 2016 | Dataflow taxonomy and normalized data-movement energy (Ch 8, 9, 18; S11, S12) |
| In-Datacenter Performance Analysis of a Tensor Processing Unit | Jouppi et al., ISCA 2017 · arXiv:1704.04760 | Systolic ML accelerator (Ch 1, 9, 18; S12) |
| Measuring the Gap Between FPGAs and ASICs | Kuon & Rose, IEEE TCAD 2007 | FPGA vs ASIC area, speed and power (Ch 6; S9) |
| FPGA Architecture: Principles and Progression | Boutros & Betz, IEEE CAS Magazine 2021 | FPGA fabric (Ch 6; S9) |
| Chisel: Constructing Hardware in a Scala Embedded Language | Bachrach et al., DAC 2012 | Generators (Ch 5; S9) |
| Gemmini | Genc et al., DAC 2021 · arXiv:1911.09925 | Generator-based design-space exploration (Ch 5; S9) |
| hls4ml | Duarte et al., 2018 · arXiv:1804.06913 | Network-to-hardware compilation (Ch 5; S9) |
| FINN | Umuroglu et al., 2017 · arXiv:1612.07119 | LUT-based low-bit dataflow accelerators (Ch 5, 6; S9) |
| VerilogEval | Liu et al., 2023 · arXiv:2309.07544 | LLM-generated RTL (Ch 5) |
| A Signed Binary Multiplication Technique | Booth, 1951 | Booth encoding (Ch 7; S3) |
| A Suggestion for a Fast Multiplier | Wallace, 1964 | Tree multipliers (Ch 7) |
| Yield of Integrated Circuits | Murphy, Proc. IEEE 1964 | Yield model (Ch 10; S10) |
| The Use and Evaluation of Yield Models in IC Manufacturing | Cunningham, IEEE TSM 1990 | Yield models compared (Ch 10) |
| 2nm Platform Technology … Nanosheet Transistors … Co-Optimized with 3DIC | Yeap et al. (TSMC), IEDM 2024 | N2 SRAM density (Ch 8) |
| TVM: An Automated End-to-End Optimizing Compiler for Deep Learning | Chen et al., OSDI 2018 · arXiv:1802.04799 | Graph compilers (Ch 17; S14) |
| MLIR: A Compiler Infrastructure for the End of Moore’s Law | Lattner et al., 2020 · arXiv:2002.11054 | Compiler infrastructure (Ch 17; S14) |
| First Draft of a Report on the EDVAC | von Neumann, 1945 | Stored-program architecture (Ch 18; S12) |
| Can Programming Be Liberated from the von Neumann Style? | Backus, CACM 1978 | The von Neumann bottleneck (Ch 18) |
| Why Systolic Architectures? | Kung, IEEE Computer 1982 | Systolic arrays (Ch 18; S12) |
| Data Flow Supercomputers | Dennis, IEEE Computer 1980 | Dataflow execution (Ch 18; S18) |
| Plasticine | Prabhakar et al., ISCA 2017 | Reconfigurable dataflow (Ch 18; S18) |
| Think Fast: A Tensor Streaming Processor | Abts et al., ISCA 2020 | Compiler-scheduled streaming (Ch 18) |
| Cerebras Architecture Deep Dive | Lie, IEEE Micro 2023 | Wafer-scale (Ch 18; S18) |
| Hardware Architecture and Software Stack for PIM Based on Commercial DRAM | Lee et al., ISCA 2021 | HBM-PIM (Ch 18; S18) |
| Memory devices and applications for in-memory computing | Sebastian et al., Nature Nanotechnology 2020 | Analog compute-in-memory (Ch 18; S18) |
| Loihi: A Neuromorphic Manycore Processor | Davies et al., IEEE Micro 2018 | Neuromorphic (Ch 18; S18) |
| Deep learning with coherent nanophotonic circuits | Shen et al., Nature Photonics 2017 | Photonic compute (Ch 18) |
| Microscaling Data Formats for Deep Learning | Rouhani et al., 2023 · arXiv:2310.10537 | MX block formats (Ch 19) |
| HAQ: Hardware-Aware Automated Quantization with Mixed Precision | Wang et al., CVPR 2019 · arXiv:1811.08886 | Hardware-in-the-loop bit-width choice (Ch 19; S18) |
| Deep Residual Learning · MobileNets · Searching for Activation Functions | He et al. 2015; Howard et al. 2017; Ramachandran et al. 2017 | Workloads and SiLU used in examples (Ch 2, 9, 10, 19) |

## Standards and specifications

| Standard | Body, year | Used for |
|---|---|---|
| IEEE 1800-2023 SystemVerilog | IEEE, 2024 | Language semantics, assertions, coverage, DPI (Ch 3, 15; S6, S17) |
| IEEE 1076-2019 VHDL | IEEE, 2019 | The alternative HDL (Ch 3; S6) |
| IEEE 1666-2023 SystemC | IEEE / Accellera, 2023 | SystemC and TLM-2.0 (Ch 2, 14; S17) |
| IEEE 1800.2-2020 UVM | IEEE, 2020 | Verification methodology (Ch 15; S17) |
| IEEE 754-2019 Floating-Point Arithmetic | IEEE, 2019 | Float rounding and FMA (Ch 11; S15) |
| JEDEC JESD270-4 (HBM4) | JEDEC, April 2025 | 2,048-bit interface, ~2 TB/s per stack (Ch 16; S11, S13) |
| JEDEC JESD209-5 (LPDDR5 / LPDDR5X) | JEDEC | Data rates up to 8,533 MT/s for the bandwidth calculation (S11) |
| AMBA AXI Protocol Specification | Arm | The standard on-chip interface between IP blocks (S13) |
| UCIe 3.0 | UCIe Consortium, August 2025 | 48 and 64 GT/s die-to-die links (Ch 16; S13) |
| OCP Microscaling Formats (MX) v1.0 | Open Compute Project, 2023 | Block-scaled formats (Ch 19; S18) |
| LiteRT (TFLite) 8-bit quantization spec · ONNX QuantizeLinear | Google; ONNX | Quantized-model semantics (Ch 11, 12) |

## Vendor documentation, reports and dated reporting

| Source | Used for |
|---|---|
| AMD Vitis HLS User Guide (UG1399); 7 Series DSP48E1 User Guide (UG479) | HLS pragmas; DSP slice structure (Ch 5, 6; S9) |
| Cadence Palladium Z3 product pages (2024) | Emulator capacity, 48 billion gates — vendor figure (Ch 14; S17) |
| Synopsys HAPS-200 / ZeBu-200 announcement (Feb 2025) | Prototype and emulator capacity and speed — vendor figures (Ch 14) |
| TSMC 3DFabric CoWoS overview; Tom’s Hardware coverage of the 2026 Technology Symposium | CoWoS-S/R/L; 5.5-reticle volume production and 9.5-reticle plan — reported (Ch 16; S13) |
| Tom’s Hardware, “SRAM scaling isn’t dead after all” (2024) | Reported N5/N3E/N2 bitcell areas (Ch 8; S11) |
| WikiChip process pages (7, 5, 3 nm) | Reported contacted poly pitches and cell heights — estimates (Ch 7) |
| CSET, “AI Chips: What They Are and Why They Matter” (Khan & Mann, 2020) | Modelled wafer prices by node (Ch 10, 16; S10) |
| Synopsys and Semiconductor Engineering articles on antifuse OTP | OTP and eFuse mechanisms and uses (Ch 8) |
| 2024 Wilson Research Group IC/ASIC Functional Verification Trend Report (Siemens EDA) | 14 % first-silicon success (Ch 15; S10, S17) |
| NVIDIA TensorRT Developer Guide; NVIDIA NVFP4 technical blog (2025) | Production compiler behaviour; NVFP4 format (Ch 17, 19; S14) |
| NVIDIA H100 Tensor Core GPU Architecture whitepaper (2022) | 80 billion transistors on an 814 mm² die — vendor figure (S1) |
| PyTorch documentation, `torch.round` | Rounds half to even — the tie rule that differs from add-half-and-shift hardware (S15) |
| AMD 3D V-Cache product pages | SRAM stacked on logic (Ch 16) |

## Where to go next

Not used as sources for specific claims, but the best next steps for an ML engineer who wants to go deeper:

<div class="src-grid">
<div class="src c1"><span class="sk">course</span><b>MIT 6.5930/1 — Hardware Architecture for Deep Learning</b>Sze and Emer’s course: dataflows, sparsity, numerics, accelerator design. <a href="https://csg.csail.mit.edu/6.5930/">csg.csail.mit.edu/6.5930</a></div>
<div class="src c1"><span class="sk">course</span><b>Berkeley EECS 151/251A — Digital Design and Integrated Circuits</b>RTL to silicon, with labs on FPGAs and ASIC flows. <a href="https://inst.eecs.berkeley.edu/~eecs151/">inst.eecs.berkeley.edu/~eecs151</a></div>
<div class="src c2"><span class="sk">practice</span><b>HDLBits</b>Hundreds of small Verilog exercises checked in the browser — the fastest way to learn to read RTL. <a href="https://hdlbits.01xz.net/">hdlbits.01xz.net</a></div>
<div class="src c2"><span class="sk">practice</span><b>Tiny Tapeout</b>Design a tiny block and get it manufactured on a shared chip. <a href="https://tinytapeout.com/">tinytapeout.com</a></div>
<div class="src c4"><span class="sk">book</span><b>Nand2Tetris — The Elements of Computing Systems</b>Build a computer from NAND gates up. <a href="https://www.nand2tetris.org/">nand2tetris.org</a></div>
<div class="src c4"><span class="sk">lectures</span><b>Onur Mutlu — Computer Architecture lectures</b>Memory systems, PIM and architecture in depth (ETH Zürich, free videos). <a href="https://safari.ethz.ch/architecture/">safari.ethz.ch/architecture</a></div>
<div class="src c6"><span class="sk">open flow</span><b>OpenROAD</b>A complete open-source RTL-to-GDSII flow — run the back end yourself. <a href="https://theopenroadproject.org/">theopenroadproject.org</a></div>
<div class="src c6"><span class="sk">reference</span><b>cocotb documentation</b>Start writing Python testbenches against your own models. <a href="https://docs.cocotb.org/">docs.cocotb.org</a></div>
</div>
