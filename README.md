---
title: "Home"
description: "Chip design, translated for ML engineers who sit in hardware reviews — starting from a single switch. A scroll-through Big Picture and an eighteen-step pathway introduce every idea in order, then a field guide for revision: Verilog and RTL, HLS, FPGAs, gate count, SRAM and OTP, MAC arrays and line buffers, PPA and die cost, fixed-point bit-exactness, the four-model verification ladder, simulators and emulators, SoC/SiP/CoWoS, compiler mode, and architectures beyond von Neumann. Live labs and a phrasebook. Edition of December 2026."
website: https://divine-benevolence.github.io/hardware/
---

# Hardware Engineering — A Field Guide for ML Engineers

<div class="home-hero">
<div class="hh-left">
<div class="hh-kicker">A field guide · <b>edition of December 2026</b></div>
<h1 class="hh-title">Hardware<br>Engi<span class="hl">n</span>eering</h1>
<p class="hh-dek">You train and quantize models. Down the hall, people are turning them into silicon — and every meeting is full of words like <i>RTL</i>, <i>gate count</i>, <i>bit-exact</i>, <i>CoWoS</i> and <i>compiler mode</i>. This guide starts from a single switch and builds up to all of them, one idea at a time: first a picture of the whole process you can scroll through, then an eighteen-step pathway where nothing is used before it is explained, then a twenty-five-chapter field guide for depth and revision.</p>
<div class="hh-cta">
<a class="primary" href="big_picture.html">Start with the Big Picture →</a>
<a href="pathway.html">See the pathway map</a>
<a href="01_the_room.html">Field guide</a>
<a href="phrasebook.html">Phrasebook</a>
</div>
<div class="hh-stats">
<div class="hh-stat"><b>{{ site.data.pathway.steps | size | minus: 1 }}</b><span>pathway steps</span></div>
{%- assign nch = 0 -%}{%- for item in site.navigation -%}{%- assign inum = item.n | plus: 0 -%}{%- if inum > 0 -%}{%- assign nch = nch | plus: 1 -%}{%- endif -%}{%- endfor %}
<div class="hh-stat"><b>{{ nch }}</b><span>chapters</span></div>
<div class="hh-stat"><b>{{ site.data.phrasebook.terms | size }}</b><span>phrasebook terms</span></div>
<div class="hh-stat"><b>{{ site.data.labs | size }}</b><span>live labs</span></div>
</div>
</div>
<div class="die-wrap">
<div class="die-top"><span>fig 0 · an ML SoC, floorplanned</span><b>hover or tap a block</b></div>
<div class="fig" data-fig="die"><noscript>An interactive floorplan of an ML system-on-chip. Enable JavaScript to explore it.</noscript></div>
<div class="die-info" id="dieInfo"><span class="di-k">the die</span><b>Every word you hear in a design review lives somewhere on this picture.</b>The MAC array does the math; SRAM feeds it; the line buffer streams images; the post-processor requantizes; the AP runs the software; OTP remembers its trims forever. Pick a block.</div>
</div>
</div>

<div class="hs">
<div class="hs-head"><h2 id="start-here">Start here: see it whole, then learn it in order</h2><p>new to hardware? these two come before everything else</p></div>
<div class="ways">
<a class="way" href="big_picture.html"><span class="wk">1 · See</span><b>The Big Picture</b>Scroll once through the whole process: zoom from one PyTorch layer down to a single transistor, back out to a packaged ML chip, then through how it is specified, written, simulated, synthesized, manufactured and proven bit-exact. A picture that builds as you scroll.<span class="wgo">Scroll through it →</span></a>
<a class="way" href="pathway.html"><span class="wk">2 · Learn</span><b>The Pathway</b>Eighteen steps from switches to co-design. Each idea is introduced once, highlighted where it is defined, and only after everything it depends on; each step lists what it builds on and what it adds. An interactive map shows how all {{ site.data.phrasebook.terms | size }} ideas connect.<span class="wgo">Step 1 · Switches →</span></a>
<a class="way" href="01_the_room.html"><span class="wk">3 · Revise</span><b>The field guide</b>Twenty-five reference chapters with simulated Verilog, measured gate counts and live labs. Each opens with the pathway steps it builds on, so you can always step back to the explanation.<span class="wgo">Chapter 1 — The Room →</span></a>
</div>
</div>

<div class="hs">
<div class="hs-head"><h2 id="the-words-you-hear">The words you hear</h2><p>every term from the meeting notes, and the chapter that decodes it</p></div>
<div class="wordmap">
<a class="c1" href="03_verilog_and_rtl.html">Verilog <span>03</span></a>
<a class="c1" href="03_verilog_and_rtl.html">RTL <span>03</span></a>
<a class="c1" href="06_fpgas.html">FPGA <span>06</span></a>
<a class="c1" href="05_hand_hls_generators.html">C to RTL (HLS) <span>05</span></a>
<a class="c1" href="05_hand_hls_generators.html">compiler-generated RTL <span>05</span></a>
<a class="c1" href="05_hand_hls_generators.html">manual design <span>05</span></a>
<a class="c4" href="12_the_four_models.html">bit exactness <span>12</span></a>
<a class="c2" href="25_c_to_rtl_and_systemc.html">SystemC <span>25</span></a>
<a class="c2" href="14_simulators_and_emulators.html">Verilator <span>14</span></a>
<a class="c2" href="14_simulators_and_emulators.html">emulator vs simulator <span>14</span></a>
<a class="c3" href="07_gate_count_and_area.html">gate count <span>07</span></a>
<a class="c3" href="04_clocks_registers_pipelines.html">registers <span>04</span></a>
<a class="c3" href="08_memory_on_the_die.html">OTP memory <span>08</span></a>
<a class="c3" href="08_memory_on_the_die.html">SRAM <span>08</span></a>
<a class="c5" href="16_soc_sip_cowos.html">AP <span>16</span></a>
<a class="c3" href="08_memory_on_the_die.html">compute · memory · registers in the die? <span>08</span></a>
<a class="c3" href="07_gate_count_and_area.html">MAC area ↔ gate count <span>07</span></a>
<a class="c3" href="09_accelerator_anatomy.html">MAC · memory · line buffer <span>09</span></a>
<a class="c3" href="10_ppa_and_die_economics.html">die 2× or 3× <span>10</span></a>
<a class="c6" href="19_codesign.html">quantizer framework → PPA → RTL <span>19</span></a>
<a class="c4" href="12_the_four_models.html">reference · QM · fixed-point kernel · RTL <span>12</span></a>
<a class="c4" href="13_comparing_models.html">model level vs layer level <span>13</span></a>
<a class="c4" href="13_comparing_models.html">random tensors: Gauss, uniform <span>13</span></a>
<a class="c4" href="13_comparing_models.html">uniform in, Gaussian out <span>13</span></a>
<a class="c4" href="13_comparing_models.html">RRMSE vs FP32, dequant at the kernel boundary <span>13</span></a>
<a class="c5" href="16_soc_sip_cowos.html">CoWoS <span>16</span></a>
<a class="c5" href="16_soc_sip_cowos.html">SiP <span>16</span></a>
<a class="c5" href="16_soc_sip_cowos.html">SoC <span>16</span></a>
<a class="c3" href="10_ppa_and_die_economics.html">PPA analysis <span>10</span></a>
<a class="c6" href="17_compiler_modes.html">compiler vs non-compiler mode <span>17</span></a>
<a class="c6" href="18_architecture_zoo.html">von Neumann, dataflow — and what else? <span>18</span></a>
<a class="c4" href="20_shift_and_scale.html">shift &gt;&gt; and scale <span>20</span></a>
<a class="c3" href="21_mac_unit.html">make a MAC unit <span>21</span></a>
<a class="c4" href="21_mac_unit.html">fixed-point MAC <span>21</span></a>
<a class="c1" href="22_streaming_interfaces.html">streaming interface · AXI4-Stream <span>22</span></a>
<a class="c2" href="23_testbench_dut_vectors.html">testbench · DUT · test vector <span>23</span></a>
<a class="c2" href="23_testbench_dut_vectors.html">Verilator lint and benches <span>23</span></a>
<a class="c2" href="24_uvm_flow.html">UVM flow <span>24</span></a>
<a class="c1" href="25_c_to_rtl_and_systemc.html">RTL straight from C, or by refinement? <span>25</span></a>
</div>
</div>

<div class="hs">
<div class="hs-head"><h2 id="three-ways-in">Three more ways in</h2><p>revise a chapter, decode a meeting, or learn with your hands</p></div>
<div class="ways">
<a class="way" href="01_the_room.html"><span class="wk">Read</span><b>The field guide: {{ nch }} chapters</b>Eight parts, from who sits in the design review to why dataflow chips exist, ending with one block built and verified end to end: shifts, a fixed-point MAC, AXI4-Stream, testbenches, UVM, HLS and SystemC. Every chapter opens with design-review dialogue you can decode by tapping the jargon, lists the pathway steps it builds on, and ends with check-yourself questions.<span class="wgo">Chapter 1 — The Room →</span></a>
<a class="way" href="phrasebook.html"><span class="wk">Decode</span><b>The Phrasebook</b>{{ site.data.phrasebook.terms | size }} terms as they sound in a meeting, what they mean, the nearest idea from the ML world, and the pathway step where each is first explained. Search it, filter it, or tap any dotted word.<span class="wgo">Open the phrasebook →</span></a>
<a class="way" href="labs.html"><span class="wk">Play</span><b>The Bench</b>{{ site.data.labs | size }} live labs: flip bits, tick a clock, flip gates, pipeline a datapath, size a line buffer, cost a die on a wafer map, break bit-exactness on purpose, watch uniform noise turn Gaussian, stall a stream and unroll a loop.<span class="wgo">Open the bench →</span></a>
</div>
</div>

<div class="hs">
<div class="hs-head"><h2 id="the-course">The whole course</h2><p>the pathway first, then the field guide · four LEDs per page light up as you read · reset from the contents or the appearance menu</p></div>
<div class="curr">
{%- assign open = false -%}
{%- for item in site.navigation -%}
{%- if item.url == "" -%}
{%- if open %}</ol></div>{% endif -%}{%- assign open = true %}
<div class="cpart"><div class="cpart-h"><b>{{ item.title | split: " · " | first }}</b><span>{{ item.title | split: " · " | last }}</span></div><ol>
{%- elsif item.url != "/" -%}
{%- assign inum = item.n | plus: 0 -%}{%- assign tracked = false -%}{%- if inum > 0 or item.step != nil -%}{%- assign tracked = true -%}{%- endif -%}
<li><a href="{{ item.url | relative_url }}" data-path="{{ item.url }}"><span class="rf-addr">{% if inum > 0 %}U{{ item.n }}{% else %}{{ item.n }}{% endif %}</span><span class="ct-t">{{ item.title }}</span>{% if tracked %}<span class="rf-meter" aria-hidden="true"><i></i><i></i><i></i><i></i></span>{% endif %}</a></li>
{%- endif -%}
{%- endfor %}
</ol></div>
</div>
</div>

<div class="hs">
<div class="hs-head"><h2 id="ten-things">Ten things a chip designer assumes you know</h2><p>the whole guide, compressed — each card links to its chapter</p></div>
<div class="cards">
<div class="card c1"><span class="k">RTL</span><h4>Hardware is written as wires, not steps</h4><p>Verilog describes registers and the logic between them; everything runs at once, every clock edge, forever. <a href="p05_rtl.html">Step 5</a> · <a href="03_verilog_and_rtl.html">Ch 3</a></p></div>
<div class="card c1"><span class="k">timing</span><h4>The slowest path sets the clock</h4><p>Registers cut long logic into pipeline stages: faster clock, more latency, more flip-flops. <a href="04_clocks_registers_pipelines.html">Ch 4</a></p></div>
<div class="card c3"><span class="k">area</span><h4>Multipliers grow with bits², adders with bits</h4><p>An INT8 multiplier is about four times an INT4 one; that is why bit-width is a hardware decision. <a href="07_gate_count_and_area.html">Ch 7</a></p></div>
<div class="card c3"><span class="k">memory</span><h4>SRAM, not arithmetic, fills the die</h4><p>Registers, SRAM, ROM and OTP live on the die; DRAM and HBM do not. On ML chips, memory is usually the bigger block. <a href="08_memory_on_the_die.html">Ch 8</a></p></div>
<div class="card c3"><span class="k">cost</span><h4>2× the area costs more than 2× per chip</h4><p>Fewer dies per wafer and lower yield compound — and nothing can exceed the ~858 mm² reticle. <a href="10_ppa_and_die_economics.html">Ch 10</a></p></div>
<div class="card c4"><span class="k">numerics</span><h4>“Close” is not a word in verification</h4><p>The fixed-point C model and the RTL must agree bit for bit. Rounding mode, accumulator width and saturation all have to be specified. <a href="12_the_four_models.html">Ch 12</a></p></div>
<div class="card c4"><span class="k">testing</span><h4>Uniform in, Gaussian out</h4><p>Random tensors from many distributions exercise the datapath; the central limit theorem tells you what the outputs should look like. <a href="13_comparing_models.html">Ch 13</a></p></div>
<div class="card c2"><span class="k">pre-silicon</span><h4>Simulators are exact and slow; emulators are fast and expensive</h4><p>Six orders of magnitude separate an RTL simulator from silicon — the C model is how you test numerics at speed. <a href="14_simulators_and_emulators.html">Ch 14</a></p></div>
<div class="card c5"><span class="k">package</span><h4>Bandwidth is a packaging problem</h4><p>HBM needs a 2.5D interposer — CoWoS — and the interposer, not the die, now sets the size of the biggest accelerators. <a href="16_soc_sip_cowos.html">Ch 16</a></p></div>
<div class="card c6"><span class="k">co-design</span><h4>Your quantizer is a hardware spec</h4><p>Per-channel scales, zero-points, rounding and LUTs each cost gates or SRAM. Price them before you freeze the format. <a href="19_codesign.html">Ch 19</a></p></div>
</div>
</div>

<div class="hs">
<div class="hs-head"><h2 id="companions">Companion guides</h2><p>chapters link to these where they go deeper</p></div>
<div class="rel-grid">
{%- assign picks = "chips,chips-flow,chips-verif,chips-pack,quantization,quant-qdq,model-optimization,mo-dataflow" | split: "," -%}
{%- for p in picks -%}{%- assign g = site.data.related[p] %}
<a class="rel-card" href="{{ g.url }}" rel="noopener"><span class="rel-k">guide</span><span class="rel-n">{{ g.name }}</span><span class="rel-d">{{ g.about }}</span><span class="rel-u">{{ g.url | remove: "https://" }} ↗</span></a>
{%- endfor %}
</div>
</div>

<div class="hs">
<div class="hs-head"><h2 id="sources">Where this came from</h2><p>the last page of the guide lists every repository, book, paper and standard used</p></div>
<p>Facts in this guide are dated to December 2026 and carry sources; Verilog was simulated with Icarus Verilog, gate counts were measured with Yosys, and every Python block was run before its output was printed. The full list of repositories, books, papers, specifications and courses is on the final page: <a href="sources.html">Sources &amp; Further Reading</a>. Agents can start at <a href="llms.txt"><code>llms.txt</code></a>.</p>
</div>
