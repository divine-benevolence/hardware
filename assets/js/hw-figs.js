/* ==========================================================================
   Hardware Engineering — figure plates (SVG, theme-aware through CSS vars).
   <div class="fig" data-fig="NAME"></div> is drawn by F[NAME](el).
   <div class="wave" data-wave='{"signal":[...]}'></div> is a timing diagram.
   Figures with clickable parts write their explanation into a .fig-note.
   ========================================================================== */
(function () {
  'use strict';
  var HW = window.HW || { base: '' };
  var F = {};
  var uid = 0;
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function svg(w, h, inner, label) { return '<svg class="fg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" role="img" aria-label="' + esc(label || '') + '">' + inner + '</svg>'; }
  function t(x, y, s, c) { return '<text x="' + x + '" y="' + y + '"' + (c ? ' class="' + c + '"' : '') + '>' + esc(s) + '</text>'; }
  function r(x, y, w, h, c, rx) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (rx == null ? 4 : rx) + '" class="' + (c || 'bx') + '"/>'; }
  function p(d, c) { return '<path d="' + d + '" class="' + (c || 'ln') + '"/>'; }
  function arrow(x1, y1, x2, y2, c) {
    var a = Math.atan2(y2 - y1, x2 - x1), s = 6;
    var h = 'M' + x2 + ' ' + y2 + ' L' + (x2 - s * Math.cos(a - .45)) + ' ' + (y2 - s * Math.sin(a - .45)) + ' L' + (x2 - s * Math.cos(a + .45)) + ' ' + (y2 - s * Math.sin(a + .45)) + 'Z';
    return '<path d="M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2 + '" class="' + (c || 'ln') + '"/><path d="' + h + '" class="' + ((c || 'ln').indexOf('ac') !== -1 ? 'acf' : 'ahd') + '" style="fill:' + ((c || '').indexOf('ac') !== -1 ? 'var(--acc)' : 'var(--ink-3)') + '"/>';
  }
  function box(x, y, w, h, title, sub, k, key) {
    return '<g class="hot" data-k="' + (key || '') + '">' + r(x, y, w, h, k || 'bx', 6) + t(x + w / 2, y + h / 2 - (sub ? 3 : -4), title, 'h mid') + (sub ? t(x + w / 2, y + h / 2 + 12, sub, 'sm mid') : '') + '</g>';
  }
  function note(el, html) { var n = el.querySelector('.fig-note'); if (!n) { n = document.createElement('div'); n.className = 'fig-note'; el.appendChild(n); } n.innerHTML = html; }
  function hot(el, notes, intro) {
    note(el, intro || 'Click a block to see what it is.');
    el.querySelectorAll('.hot').forEach(function (g) {
      g.setAttribute('tabindex', '0');
      var go = function () { el.querySelectorAll('.hot.on').forEach(function (x) { x.classList.remove('on'); }); g.classList.add('on'); var k = g.getAttribute('data-k'); if (notes[k]) note(el, notes[k]); };
      g.addEventListener('click', go); g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }
  function link(ch, txt) { return ' <a href="' + HW.base + '/' + ch + '.html">' + (txt || 'Read the chapter →') + '</a>'; }

  // ============================================================== HOME: the die
  var DIE = {
    ap: ['Application processor (AP)', 'The CPU cluster that runs Linux or an RTOS, the driver and the runtime. On an ML SoC it is the boss that tells the NPU what to do.', 'It plays the role of the Python process that launches kernels; it is not where the MACs happen.', '16_soc_sip_cowos'],
    mac: ['MAC array', 'Thousands of multiply-accumulate units in a grid. This is where your matmuls and convolutions physically happen — and the block whose area scales with bits².', 'Every Linear and Conv2d in your model ends up as a schedule of work on this grid.', '09_accelerator_anatomy'],
    sram: ['On-chip SRAM', 'Megabytes of fast static RAM in “macros” that a memory compiler generates. Usually the largest single consumer of die area on an ML chip.', 'Your activations and weights live here between DRAM and the MACs — the chip’s equivalent of GPU shared memory and L2.', '08_memory_on_the_die'],
    lb: ['Line buffer', 'A small SRAM that keeps the last K−1 image rows so a K×K convolution can stream pixels once instead of re-reading them.', 'A sliding-window cache — like a KV cache, but for image rows.', '09_accelerator_anatomy'],
    ppu: ['Post-processing unit', 'Takes 32-bit accumulators and applies bias, requantization (multiply + shift + round), activation and pooling before writing 8-bit results back.', 'This is where the scale and zero-point from your quantizer become integer arithmetic — and where bit-exactness is usually won or lost.', '11_fixed_point'],
    noc: ['Network-on-chip (NoC)', 'The on-die roads: packet-switched interconnect that moves data between the AP, NPU, memory controller and IO.', 'The NCCL of a single die — bandwidth and contention matter here too.', '16_soc_sip_cowos'],
    ddr: ['DDR / LPDDR PHY + controller', 'The analog and digital IP that talks to off-chip DRAM. Sits on the die edge because it needs pins.', 'Where “memory-bound” becomes physical: every byte your model reads from DRAM crosses this block.', '08_memory_on_the_die'],
    otp: ['OTP (one-time programmable) memory', 'A few kilobits of antifuse or eFuse memory, written once at test: trim values, chip ID, secure-boot keys, which cores are enabled.', 'Not for weights — think of it as the chip’s burned-in config.json.', '08_memory_on_the_die'],
    isp: ['ISP / DSP', 'Fixed-function and programmable blocks for camera pipelines and signal processing that often feed the NPU.', 'The pre-processing you wrote in torchvision transforms, hardened into silicon.', '18_architecture_zoo'],
    pll: ['PLL & clocks', 'Phase-locked loops make the GHz clocks; a clock tree delivers them to every flip-flop.', 'The clock is the heartbeat that every “cycle” count in a design review refers to.', '04_clocks_registers_pipelines'],
    io: ['PCIe / SerDes / IO ring', 'High-speed serial links and pads at the die edge — how the chip talks to a host or to other chips.', 'The pipe a host uses to send tensors to an accelerator card.', '16_soc_sip_cowos'],
    dft: ['DFT & debug', 'Scan chains, JTAG and BIST: structures that let a tester check every flip-flop and memory after manufacture.', 'Unit tests that ship inside the chip.', '15_verification']
  };
  F.die = function (el) {
    var W = 640, H = 460, s = '';
    s += r(6, 6, W - 12, H - 12, 'bk', 14);
    // pad ring
    for (var i = 0; i < 30; i++) { s += r(22 + i * 20, 12, 10, 8, 'ln2', 1) + r(22 + i * 20, H - 20, 10, 8, 'ln2', 1); }
    for (var j = 0; j < 20; j++) { s += r(12, 30 + j * 20, 8, 10, 'ln2', 1) + r(W - 20, 30 + j * 20, 8, 10, 'ln2', 1); }
    s += r(28, 28, W - 56, H - 56, 'bx', 8);
    // NoC ring
    s += '<path id="nocp" d="M60 240 H580 M320 60 V420" class="ln2"/>';
    s += p('M60 240 H580 M320 64 V416', 'ln dash');
    // blocks
    function blk(x, y, w, h, k, lab, cls) { return '<g class="hot" data-k="' + k + '">' + r(x, y, w, h, cls, 5) + t(x + 8, y + 15, lab, 'h') + '</g>'; }
    s += blk(44, 44, 150, 120, 'ap', 'AP cluster', 'k1');
    for (var c = 0; c < 4; c++) s += r(56 + (c % 2) * 66, 66 + Math.floor(c / 2) * 46, 58, 38, 'bx', 3) + t(85 + (c % 2) * 66, 89 + Math.floor(c / 2) * 46, 'core ' + c, 'sm mid');
    s += blk(214, 44, 330, 180, 'mac', 'NPU · MAC array', 'k4');
    for (var a = 0; a < 12; a++) for (var b = 0; b < 6; b++) s += '<rect x="' + (232 + a * 24) + '" y="' + (70 + b * 24) + '" width="18" height="18" rx="2" class="acb pulse" style="animation-delay:' + ((a + b) * 0.08).toFixed(2) + 's"/>';
    s += blk(214, 236, 160, 34, 'lb', 'line buffer', 'k3');
    s += blk(384, 236, 160, 34, 'ppu', 'post-proc · requant', 'k6');
    s += blk(214, 282, 330, 70, 'sram', 'SRAM macros · global buffer', 'k2');
    for (var m = 0; m < 8; m++) s += r(224 + m * 40, 306, 34, 38, 'bx', 2);
    s += blk(44, 178, 150, 80, 'isp', 'ISP / DSP', 'k5');
    s += blk(44, 272, 72, 46, 'otp', 'OTP', 'k3');
    s += blk(122, 272, 72, 46, 'pll', 'PLL', 'k1');
    s += blk(44, 332, 150, 40, 'dft', 'DFT · JTAG · BIST', 'bx');
    s += blk(44, 386, 500, 34, 'ddr', 'LPDDR / DDR PHY + memory controller', 'k5');
    s += blk(556, 44, 40, 376, 'io', 'IO', 'k1');
    s += '<g class="hot" data-k="noc">' + r(300, 226, 40, 12, 'acb', 3) + t(320, 235, 'NoC', 'sm mid') + '</g>';
    // packets
    s += '<circle r="4" class="flowdot"><animateMotion dur="3.2s" repeatCount="indefinite" path="M60 240 H580"/></circle>';
    s += '<circle r="4" class="flowdot"><animateMotion dur="2.6s" repeatCount="indefinite" path="M320 416 V64"/></circle>';
    s += '<circle r="3.5" class="flowdot"><animateMotion dur="4s" begin="1s" repeatCount="indefinite" path="M580 240 H60"/></circle>';
    el.innerHTML = svg(W, H, s, 'An interactive die floorplan of an ML SoC');
    var info = document.getElementById('dieInfo');
    function show(k) {
      var d = DIE[k]; if (!d || !info) return;
      info.innerHTML = '<span class="di-k">block · ' + k + '</span><b>' + d[0] + '</b>' + d[1] + '<span class="di-ml">' + d[2] + '</span> <a href="' + HW.base + '/' + d[3] + '.html">Chapter ' + (+d[3].slice(0, 2)) + ' →</a>';
    }
    el.querySelectorAll('.hot').forEach(function (g) {
      g.setAttribute('tabindex', '0');
      var go = function () { el.querySelectorAll('.hot.on').forEach(function (x) { x.classList.remove('on'); }); g.classList.add('on'); show(g.getAttribute('data-k')); };
      g.addEventListener('click', go); g.addEventListener('mouseenter', go); g.addEventListener('focus', go);
    });
  };

  // ============================================================== Ch 1: the room
  F.room = function (el) {
    var W = 720, H = 330, s = '';
    var lanes = [['ML / algorithms', 'k6', 30], ['Front-end (logic)', 'k1', 130], ['Back-end (physical)', 'k3', 230]];
    lanes.forEach(function (l) { s += r(10, l[2], W - 20, 86, 'bk', 8) + t(22, l[2] + 16, l[0], 'sm'); });
    var B = [
      ['algo', 40, 50, 'Model + QM', 'quantizer, golden', 'k6'], ['cmod', 170, 50, 'C / fixed-pt model', 'bit-accurate', 'k6'], ['comp', 300, 50, 'Compiler / SW', 'graph → commands', 'k6'], ['fw', 560, 50, 'Firmware / driver', 'runs on the AP', 'k6'],
      ['arch', 40, 150, 'Architecture', 'spec, PPA targets', 'k1'], ['rtl', 170, 150, 'RTL design', 'Verilog / SV', 'k1'], ['dv', 300, 150, 'Verification', 'testbench, coverage', 'k1'], ['emu', 430, 150, 'Emulation / FPGA', 'run real workloads', 'k1'],
      ['syn', 170, 250, 'Synthesis', 'RTL → gates', 'k3'], ['dft', 300, 250, 'DFT', 'scan, BIST', 'k3'], ['pd', 430, 250, 'Physical design', 'place, route, timing', 'k3'], ['to', 560, 250, 'Sign-off → tape-out', 'GDSII to the fab', 'k3']
    ];
    B.forEach(function (b) { s += box(b[1], b[2], 118, 52, b[3], b[4], b[5], b[0]); });
    s += arrow(158, 76, 168, 76) + arrow(288, 76, 298, 76) + arrow(418, 76, 556, 76, 'ln dash');
    s += arrow(158, 176, 168, 176) + arrow(288, 176, 298, 176) + arrow(418, 176, 428, 176);
    s += arrow(229, 202, 229, 248) + arrow(288, 276, 298, 276) + arrow(418, 276, 428, 276) + arrow(548, 276, 558, 276);
    s += arrow(229, 102, 229, 148, 'ac') + t(236, 130, 'bit-exact reference', 'sm acc');
    s += arrow(359, 102, 359, 148, 'ac') + t(366, 130, 'test vectors', 'sm acc');
    el.innerHTML = svg(W, H, s, 'Who builds an ML chip: three swim lanes');
    hot(el, {
      algo: '<b>Model + quantized model (QM).</b> Your team. You own the FP32 reference and the fake-quant model, and you decide the number formats that become a hardware spec.' + link('12_the_four_models'),
      cmod: '<b>Bit-accurate C/C++ model.</b> Integer-only re-implementation of each kernel that must match the RTL bit for bit. Often owned jointly by the algorithm and architecture teams.' + link('12_the_four_models'),
      comp: '<b>Compiler / software.</b> Turns your graph into the command stream the chip executes: tiling, scheduling, memory allocation.' + link('17_compiler_modes'),
      fw: '<b>Firmware and driver.</b> Code on the application processor (AP) that loads programs, starts the NPU and handles interrupts.' + link('16_soc_sip_cowos'),
      arch: '<b>Architecture.</b> Decides how many MACs, how much SRAM, which datatypes, which dataflow — and writes the spec with PPA targets.' + link('10_ppa_and_die_economics'),
      rtl: '<b>RTL design.</b> Writes the Verilog/SystemVerilog that describes registers and the logic between them.' + link('03_verilog_and_rtl'),
      dv: '<b>Design verification (DV).</b> Usually the biggest front-end team. Builds testbenches that compare RTL against reference models until coverage closes.' + link('15_verification'),
      emu: '<b>Emulation / FPGA prototyping.</b> Maps the RTL onto special hardware to run real networks and firmware before silicon exists.' + link('14_simulators_and_emulators'),
      syn: '<b>Synthesis.</b> Turns RTL into a netlist of standard cells. This is where gate count and area first become real numbers.' + link('07_gate_count_and_area'),
      dft: '<b>Design for test.</b> Inserts scan chains and memory BIST so every manufactured die can be tested.' + link('15_verification'),
      pd: '<b>Physical design.</b> Floorplan, placement, clock tree, routing, timing closure — turning the netlist into geometry.' + link('10_ppa_and_die_economics'),
      to: '<b>Sign-off and tape-out.</b> Final timing, power, DRC and LVS checks; the GDSII database goes to the foundry.' + link('02_abstraction_ladder')
    }, 'Click any box to see who owns it and where you plug in. The copper arrows are your two hand-offs.');
  };

  // ============================================================== Ch 2: the ladder
  F.ladder = function (el) {
    var R = [
      ['PyTorch / FP32', 'reference model', 'tensors, FP32', 'GPU: ~10¹² MAC/s', 'k6'],
      ['Quantized model (QM)', 'fake-quant in float', 'INT8 values held in FP32', 'GPU: ~10¹² MAC/s', 'k6'],
      ['Fixed-point C model', 'bit-accurate kernels', 'int8 / int32, exact rounding', 'CPU: ~10⁹ MAC/s', 'k4'],
      ['SystemC / TLM', 'transactions + timing', 'messages, approximate cycles', '~10⁶–10⁸ events/s', 'k4'],
      ['RTL (Verilog)', 'registers + logic', 'bits, every clock cycle', 'sim: ~10²–10⁶ cycles/s', 'k1'],
      ['Gate netlist', 'standard cells', 'NAND, NOR, flip-flops', 'sim: slower than RTL', 'k1'],
      ['Layout (GDSII)', 'polygons on masks', 'shapes, metal layers', 'not simulated — checked', 'k3']
    ];
    var W = 720, H = 40 + R.length * 50, s = '';
    s += t(260, 22, 'what it is', 'sm') + t(420, 22, 'what a number is', 'sm') + t(590, 22, 'how fast it runs', 'sm');
    R.forEach(function (row, i) {
      var y = 32 + i * 50, x = 10 + i * 18;
      s += '<g class="hot" data-k="' + i + '">' + r(x, y, 220 - i * 18 + 18, 40, row[4], 6) + t(x + 10, y + 25, row[0], 'h') + '</g>';
      s += t(260, y + 25, row[1], 'ui') + t(420, y + 25, row[2], 'ui sm') + t(590, y + 25, row[3], 'sm');
      if (i) s += p('M' + (x - 8) + ' ' + (y - 10) + ' v14 h6', 'ln2');
    });
    el.innerHTML = svg(W, H, s, 'The abstraction ladder from PyTorch to layout');
    hot(el, {
      0: '<b>The reference.</b> Float everything. It defines “correct” for the whole project, and it is the only rung that knows nothing about hardware.',
      1: '<b>QM — quantized model.</b> Same graph with quantize/dequantize inserted. Values are restricted to the INT8 grid, but arithmetic is still float, so accumulation order and rounding are not yet the hardware’s.',
      2: '<b>Fixed-point kernel.</b> Integer-only C/C++ (or NumPy with int64) that reproduces exactly what the silicon computes: accumulator width, rounding, saturation, lookup tables. The golden model for RTL.',
      3: '<b>SystemC / TLM.</b> C++ modules that exchange transactions with timing annotations. Used for architecture exploration and to give software teams a virtual chip years early.',
      4: '<b>RTL.</b> Register-transfer level: Verilog that says what each register holds on the next clock edge. The first rung that describes hardware rather than computation.',
      5: '<b>Netlist.</b> The RTL after synthesis: thousands to billions of standard-cell instances wired together. Gate count is measured here.',
      6: '<b>Layout.</b> Geometry. Physical design turns the netlist into polygons on ~15–20 metal layers; the file that goes to the foundry is the GDSII (or OASIS).'
    }, 'Each step down trades speed of simulation for faithfulness to the silicon. Click a rung.');
  };

  // ============================================================== Ch 3: MAC schematic
  F.macsch = function (el) {
    var W = 660, H = 220, s = '';
    s += r(20, 40, 60, 40, 'k1', 5) + t(50, 65, 'a[7:0]', 'mid') + r(20, 120, 60, 40, 'k1', 5) + t(50, 145, 'b[7:0]', 'mid');
    s += arrow(80, 60, 150, 90) + arrow(80, 140, 150, 110);
    s += '<circle cx="180" cy="100" r="28" class="k4"/>' + t(180, 106, '×', 'lg mid');
    s += arrow(208, 100, 290, 100) + t(250, 92, '16 b', 'sm mid');
    s += '<circle cx="320" cy="100" r="28" class="k4"/>' + t(320, 106, '+', 'lg mid');
    s += arrow(348, 100, 430, 100) + t(390, 92, '32 b', 'sm mid');
    s += r(430, 70, 90, 60, 'acb', 5) + t(475, 96, 'acc', 'h mid') + t(475, 112, 'register', 'sm mid');
    s += p('M460 130 l15 -12 l15 12', 'ac');
    s += arrow(520, 100, 600, 100, 'ac') + t(610, 104, 'out', '');
    s += p('M475 130 V190 H320 V128', 'ln') + t(400, 204, 'feedback: acc ← acc + a·b', 'sm mid');
    s += p('M475 30 V70', 'ln dash') + t(475, 24, 'clk ↑', 'acc mid');
    el.innerHTML = svg(W, H, s, 'A multiply-accumulate unit as a schematic');
  };

  // ============================================================== Ch 4: critical path & pipeline
  F.critpath = function (el) {
    var W = 680, H = 230, s = '';
    function ff(x, y) { return r(x, y, 26, 44, 'acb', 3) + p('M' + (x + 4) + ' ' + (y + 44) + ' l9 -8 l9 8', 'ac'); }
    s += t(10, 20, 'one stage: the clock must wait for the slowest path', 'h');
    s += ff(20, 40) + ff(620, 40);
    s += '<path d="M60 62 C 150 20, 250 100, 330 50 S 520 90, 612 62" class="ln"/>' + '<path d="M60 62 C 160 120, 360 10, 612 62" class="ln2"/>';
    s += '<path d="M60 62 C 200 100, 420 30, 612 62" class="ac"/>' + t(330, 108, 'critical path = 3.0 ns  →  f_max ≈ 330 MHz', 'acc mid');
    s += t(10, 150, 'three stages: registers cut the path; each piece only needs 1.0 ns + overhead', 'h');
    s += ff(20, 166) + ff(226, 166) + ff(432, 166) + ff(620, 166);
    s += p('M50 188 H222', 'ac') + p('M256 188 H428', 'ac') + p('M462 188 H616', 'ac');
    s += t(136, 222, '1.0 ns', 'sm mid') + t(342, 222, '1.0 ns', 'sm mid') + t(540, 222, '1.0 ns', 'sm mid');
    el.innerHTML = svg(W, H, s, 'Critical path and pipelining');
  };

  // ============================================================== Ch 5: three routes to RTL
  F.routes = function (el) {
    var W = 720, H = 270, s = '';
    var L = [
      ['hand', 'Hand-written RTL', ['spec + whiteboard', 'Verilog / SV by an engineer', 'RTL'], 'k1', 'max control · max effort'],
      ['hls', 'High-level synthesis (C-to-RTL)', ['C++ / SystemC + pragmas', 'HLS scheduler & binder', 'RTL'], 'k4', 'fast iteration · less control'],
      ['gen', 'Generator / compiler-generated', ['parameters or a model graph', 'Chisel · SpinalHDL · in-house generator', 'RTL'], 'k2', 'one source → many chips']
    ];
    L.forEach(function (l, i) {
      var y = 24 + i * 82;
      s += '<g class="hot" data-k="' + l[0] + '">' + r(10, y, 700, 68, 'bk', 8) + t(22, y + 18, l[1], 'h') + t(698, y + 18, l[4], 'sm end') + '</g>';
      l[2].forEach(function (b, j) { s += r(22 + j * 236, y + 28, j === 2 ? 70 : 200, 30, j === 2 ? 'acb' : l[3], 5) + t(22 + j * 236 + (j === 2 ? 35 : 100), y + 47, b, 'ui mid sm'); if (j < 2) s += arrow(224 + j * 236, y + 43, 256 + j * 236, y + 43); });
    });
    el.innerHTML = svg(W, H, s, 'Three routes from an idea to RTL');
    hot(el, {
      hand: '<b>Hand-written RTL.</b> An engineer writes every register and every mux. Best area and timing for a given block when done well — and the slowest to change. Still the norm for MAC arrays, interfaces and anything timing-critical.',
      hls: '<b>HLS (C-to-RTL).</b> You write an untimed C++ function and pragmas (unroll, pipeline, partition). The tool schedules operations into clock cycles and allocates hardware. Great for exploring datapaths; quality depends heavily on how the C is written.',
      gen: '<b>Generators and compiler-generated RTL.</b> A program writes the RTL: Chisel or SpinalHDL code elaborates parameterized hardware, or an in-house compiler emits RTL straight from a network description. One source yields many configurations — the basis of most accelerator “design-space exploration”.'
    }, 'Click a route.');
  };

  // ============================================================== Ch 6: FPGA fabric + LUT
  F.fpga = function (el) {
    var W = 660, H = 300, s = '', cols = 18, rows = 10;
    s += r(6, 6, W - 12, H - 12, 'bk', 10);
    for (var c = 0; c < cols; c++) for (var rr = 0; rr < rows; rr++) {
      var x = 30 + c * 34, y = 24 + rr * 26, k = (c === 5 || c === 12) ? 'dsp' : (c === 8 || c === 15) ? 'bram' : 'clb';
      s += '<g class="hot" data-k="' + k + '">' + r(x, y, 28, 20, k === 'dsp' ? 'k4' : k === 'bram' ? 'k2' : 'bx', 2) + '</g>';
    }
    for (var i = 0; i < 18; i++) s += '<g class="hot" data-k="io">' + r(30 + i * 34, 12, 28, 6, 'k1', 1) + r(30 + i * 34, 288, 28, 6, 'k1', 1) + '</g>';
    el.innerHTML = svg(W, H, s, 'An FPGA fabric: logic blocks, DSP columns, block RAM columns, IO');
    hot(el, {
      clb: '<b>Configurable logic block.</b> A handful of 6-input lookup tables (LUTs) and flip-flops. A LUT is a tiny 64-bit memory: the configuration bits <i>are</i> the truth table, so any 6-input function costs the same.',
      dsp: '<b>DSP slice.</b> A hardened multiplier + adder (for example 27×18 bits in recent AMD parts). Your INT8 MACs map here first; when DSPs run out, multipliers spill into LUTs and get expensive.',
      bram: (window.HW && window.HW.step != null) ? '<b>Block RAM.</b> Hardened on-chip memory columns (36 Kb blocks in AMD fabrics, plus larger UltraRAM). Data the design must keep close, such as weights, lives here.' : '<b>Block RAM.</b> Hardened SRAM columns (36 Kb blocks in AMD fabrics, plus larger UltraRAM). On-chip weights and line buffers live here.',
      io: '<b>IO and transceivers.</b> Pins and high-speed serial links around the edge.'
    }, 'Click a tile: grey = logic (LUT+FF), ochre = DSP column, teal = block RAM, blue = IO.');
  };

  // ============================================================== Ch 7: partial-product array
  F.pparray = function (el) {
    el.innerHTML = '<div class="fig-ctl"><label>operand bits n <input type="range" min="2" max="16" value="8" class="pp-n"></label><b class="pp-v"></b></div><div class="pp-svg"></div>';
    var inp = el.querySelector('.pp-n'), out = el.querySelector('.pp-svg'), v = el.querySelector('.pp-v');
    function draw() {
      var n = +inp.value, cs = Math.min(18, 300 / n), W = 680, H = 60 + n * cs + 70, s = '';
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) s += '<rect x="' + (330 - (j + i) * cs * 0.98 + n * cs * .4) + '" y="' + (30 + i * cs) + '" width="' + (cs - 3) + '" height="' + (cs - 3) + '" rx="2" class="k4"/>';
      s += t(10, 20, 'multiplier: n × n partial-product bits', 'h');
      var ay = 40 + n * cs + 20;
      s += t(10, ay, 'adder: n bits', 'h');
      for (var a = 0; a < n; a++) s += '<rect x="' + (330 - a * cs * .98 + n * cs * .4) + '" y="' + (ay + 8) + '" width="' + (cs - 3) + '" height="' + (cs - 3) + '" rx="2" class="k2"/>';
      out.innerHTML = svg(W, ay + 8 + cs + 6, s, 'Partial-product bits of an n-bit multiplier');
      v.textContent = n * n + ' partial-product bits vs ' + n + ' adder bits  →  ×' + n + ' more';
    }
    inp.addEventListener('input', draw); draw();
  };

  // ============================================================== Ch 8: memory hierarchy
  F.memhier = function (el) {
    var rows = [
      ['flop', 'Flip-flops / registers', 'in the datapath', 'k4', 1, 'bits to a few KB'],
      ['rf', 'Register files', 'multi-ported SRAM-ish', 'k4', 2, 'KB'],
      ['sram', 'SRAM macros', 'compiler-generated', 'k2', 3, 'MB to hundreds of MB'],
      ['rom', 'ROM / OTP / eFuse', 'boot code, trims, keys', 'k3', 2, 'bits to KB'],
      ['dram', 'DRAM: LPDDR / DDR / GDDR', 'off-die, on the board', 'k5', 4, 'GB'],
      ['hbm', 'HBM stacks', 'off-die, in the package', 'k5', 4, 'tens to hundreds of GB'],
      ['flash', 'Flash', 'off-die, non-volatile', 'k1', 5, 'GB to TB']
    ];
    var W = 700, H = 40 + rows.length * 40, s = '';
    s += r(8, 28, 400, 4 * 40 + 2, 'bk', 8) + t(16, 22, 'ON THE DIE', 'sm acc');
    s += t(16, 22 + 4 * 40 + 22, 'OFF THE DIE', 'sm');
    rows.forEach(function (row, i) {
      var y = 34 + i * 40 + (i > 3 ? 14 : 0);
      s += '<g class="hot" data-k="' + row[0] + '">' + r(18, y, 380, 30, row[3], 5) + t(28, y + 19, row[1], 'h') + t(388, y + 19, row[2], 'sm end') + '</g>';
      s += t(420, y + 19, row[5], 'ui sm');
      s += r(560, y + 6, row[4] * 26, 18, 'k5', 3) + t(560 + row[4] * 26 + 6, y + 19, ['', 'fast', 'fast', 'medium', 'slow', 'slowest'][row[4]], 'sm');
    });
    s += t(560, 22 + 4 * 40 + 22 + 14, '', 'sm');
    el.innerHTML = svg(W, H + 20, s, 'Where memory lives: on the die and off it');
    hot(el, {
      flop: '<b>Flip-flops.</b> Single bits built from ~20–24 transistors each; the fastest, most flexible and most expensive storage per bit. Pipeline registers, accumulators and state machines.' + link('04_clocks_registers_pipelines'),
      rf: '<b>Register files.</b> Small multi-ported arrays (several reads and writes per cycle) feeding compute units, like the vector registers in a CPU or the operand buffers in a PE.',
      sram: '<b>SRAM.</b> 6-transistor cells, read in about a cycle, kept alive by power. Generated as “macros” by a memory compiler in fixed sizes. Most of an ML chip’s on-die capacity.',
      rom: '<b>ROM, OTP and eFuse.</b> Non-volatile or fixed storage: boot ROM holds the first code the chip’s CPU runs; OTP holds things written once at test (trim, keys, IDs, disabled cores).',
      dram: '<b>DRAM.</b> One transistor + one capacitor per bit — dense and cheap, but a different manufacturing process, so it lives on separate chips. Every access costs ~100× an SRAM access in energy.',
      hbm: ((window.HW && window.HW.step != null) ? '<b>HBM.</b> DRAM dies stacked on top of each other and placed right beside the processor, inside its package: a 1024- or 2048-bit-wide bus instead of 32 or 64.' : '<b>HBM.</b> DRAM dies stacked with through-silicon vias and placed beside the processor on an interposer: a 1024- or 2048-bit-wide bus instead of 32 or 64.') + link('16_soc_sip_cowos'),
      flash: '<b>Flash.</b> Non-volatile storage for firmware and model files; read at boot, never used as working memory.'
    }, 'Bars show access cost (energy and latency grow left to right). Click a row.');
  };

  // ============================================================== Ch 8: 6T SRAM cell
  F.sram6t = function (el) {
    var W = 520, H = 220, s = '';
    s += p('M40 40 H480', 'ln') + t(484, 44, 'WL (word line)', 'sm');
    s += p('M80 40 V200', 'ln') + t(64, 214, 'BL', 'sm') + p('M440 40 V200', 'ln') + t(426, 214, 'BL̄', 'sm');
    s += r(110, 80, 40, 24, 'k1', 3) + t(130, 96, 'M5', 'sm mid') + p('M80 92 H110 M150 92 H190', 'ln') + p('M130 40 V80', 'ln dash');
    s += r(370, 80, 40, 24, 'k1', 3) + t(390, 96, 'M6', 'sm mid') + p('M410 92 H440 M370 92 H330', 'ln') + p('M390 40 V80', 'ln dash');
    s += '<path d="M200 80 L240 100 L200 120 Z" class="k4"/><circle cx="244" cy="100" r="4" class="k4"/>' + t(205, 140, 'inverter', 'sm');
    s += '<path d="M320 130 L280 150 L320 170 Z" class="k4"/><circle cx="276" cy="150" r="4" class="k4"/>' + t(285, 190, 'inverter', 'sm');
    s += p('M190 92 V100 H200 M248 100 H330 V92', 'ac') + p('M330 92 V150 H320 M272 150 H190 V100', 'ac');
    s += t(200, 64, 'two cross-coupled inverters (4 transistors) hold one bit', 'ui sm');
    el.innerHTML = svg(W, H, s, 'A 6-transistor SRAM cell');
  };

  // ============================================================== Ch 9: accelerator block diagram
  F.accel = function (el) {
    var W = 720, H = 330, s = '';
    s += box(10, 140, 90, 50, 'DRAM', 'off-chip', 'k5', 'dram') + arrow(100, 165, 128, 165);
    s += box(130, 140, 80, 50, 'DMA', 'moves tiles', 'bx', 'dma');
    s += arrow(210, 155, 240, 90) + arrow(210, 175, 240, 240);
    s += box(240, 60, 130, 56, 'Weight buffer', 'SRAM', 'k2', 'wbuf');
    s += box(240, 214, 130, 56, 'Activation buffer', 'SRAM (IFM)', 'k2', 'abuf');
    s += box(390, 214, 100, 56, 'Line buffer', 'K−1 rows', 'k3', 'lb');
    s += arrow(370, 242, 388, 242);
    s += '<g class="hot" data-k="mac">' + r(400, 50, 150, 140, 'k4', 6) + t(475, 68, 'MAC array', 'h mid');
    for (var i = 0; i < 6; i++) for (var j = 0; j < 5; j++) s += r(414 + i * 22, 78 + j * 21, 16, 15, 'acb', 2);
    s += '</g>';
    s += arrow(370, 88, 398, 88) + arrow(440, 214, 440, 192);
    s += box(570, 60, 140, 46, 'Accumulators', 'INT32 partial sums', 'k6', 'acc') + arrow(550, 100, 568, 84);
    s += box(570, 126, 140, 56, 'Post-processing', 'bias · requant · act', 'k6', 'ppu') + arrow(640, 106, 640, 124);
    s += box(570, 214, 140, 46, 'Output buffer', 'SRAM (OFM)', 'k2', 'obuf') + arrow(640, 182, 640, 212);
    s += p('M640 260 V300 H170 V192', 'ln dash') + t(400, 316, 'write back to DRAM or feed the next layer', 'sm mid');
    s += box(130, 20, 220, 30, 'Controller / sequencer', '', 'k1', 'ctl');
    el.innerHTML = svg(W, H, s, 'Block diagram of an ML accelerator');
    hot(el, {
      dram: '<b>DRAM.</b> Where the full model and big activations live. The accelerator’s job is to touch it as rarely as possible.',
      dma: '<b>DMA engine.</b> Copies tiles between DRAM and on-chip SRAM while the MACs compute — double buffering hides the transfer time.',
      wbuf: '<b>Weight buffer.</b> SRAM holding the weights of the current layer or tile. Sized by the largest tile the compiler wants to keep resident.',
      abuf: '<b>Activation buffer.</b> Input feature maps (IFM) for the current layer.',
      lb: '<b>Line buffer.</b> For convolutions on streaming images: keeps the last K−1 rows so each new pixel completes a K×K window without re-reading memory.',
      mac: '<b>MAC array.</b> The compute. Its shape (e.g. 32×32) and dataflow (weight-, output- or row-stationary) decide which loops of the convolution run in parallel.',
      acc: '<b>Accumulators.</b> Wide registers (often 32-bit for INT8 inputs) so that sums over thousands of products never overflow.',
      ppu: '<b>Post-processing unit.</b> Bias add, requantization (integer multiply + shift + round), activation, pooling, sometimes a lookup table for SiLU/GELU. Your quantizer’s scales live here.',
      obuf: '<b>Output buffer.</b> Output feature maps (OFM), 8-bit again, ready for the next layer or for DRAM.',
      ctl: '<b>Controller.</b> A sequencer or small CPU that steps through the command stream written by the compiler (or hand-written firmware).'
    }, 'Click a block — follow a tile from DRAM to the MACs and back.');
  };

  // ============================================================== Ch 9: stationarity
  F.stationary = function (el) {
    var W = 720, H = 200, s = '';
    var D = [['Weight stationary', 'weights stay in each PE; inputs flow →, partial sums flow ↓', 'k4', 'TPU v1, NVDLA-style'], ['Output stationary', 'each PE owns one output; inputs → and weights ↓ flow past', 'k2', 'many CNN NPUs'], ['Row stationary', 'a row of filter × a row of input per PE; mixes reuse', 'k6', 'Eyeriss']];
    D.forEach(function (d, i) {
      var x = 10 + i * 238;
      s += r(x, 10, 226, 180, 'bk', 8) + t(x + 10, 30, d[0], 'h');
      for (var a = 0; a < 4; a++) for (var b = 0; b < 4; b++) s += r(x + 54 + a * 30, 44 + b * 26, 24, 20, d[2], 3);
      if (i === 0) for (var c = 0; c < 4; c++) { s += arrow(x + 30, 54 + c * 26, x + 50, 54 + c * 26, 'ac'); s += arrow(x + 66 + c * 30, 150, x + 66 + c * 30, 160); }
      if (i === 1) for (var e = 0; e < 4; e++) { s += arrow(x + 30, 54 + e * 26, x + 50, 54 + e * 26, 'ac'); s += arrow(x + 66 + e * 30, 34, x + 66 + e * 30, 42, 'ac'); }
      if (i === 2) for (var f = 0; f < 4; f++) s += p('M' + (x + 52) + ' ' + (44 + f * 26) + ' l120 20', 'ln2');
      s += t(x + 10, 174, d[1].slice(0, 36), 'sm') + t(x + 10, 186, d[1].slice(36), 'sm');
      s += t(x + 216, 30, d[3], 'sm end');
    });
    el.innerHTML = svg(W, H, s, 'Three dataflows for a MAC array');
  };

  // ============================================================== Ch 10: PPA triangle
  F.ppa = function (el) {
    var W = 520, H = 280, s = '';
    s += '<path d="M260 30 L470 250 L50 250 Z" class="acb"/>';
    s += t(260, 20, 'PERFORMANCE', 'h mid') + t(260, 268 + 8, '', '') + t(40, 270, 'POWER', 'h') + t(480, 270, 'AREA', 'h end');
    s += '<circle cx="260" cy="180" r="7" class="acf"/>' + t(270, 176, 'your design', 'sm');
    s += t(150, 140, 'more MACs, higher clock', 'sm end') + t(372, 140, 'more SRAM, wider datapaths', 'sm') + t(260, 238, 'lower voltage, clock gating, fewer bits', 'sm mid');
    el.innerHTML = svg(W, H, s, 'The PPA triangle');
  };

  // ============================================================== Ch 11: bit-width river
  F.bitriver = function (el) {
    var W = 720, H = 200, s = '';
    var st = [['input x', 8, 'k1'], ['weight w', 8, 'k1'], ['product x·w', 16, 'k4'], ['sum of K=1024', 26, 'k4'], ['acc register', 32, 'k6'], ['× M (int32) ≫ shift', 32, 'k6'], ['round + saturate', 8, 'k3']];
    st.forEach(function (q, i) {
      var x = 10 + i * 101, h = q[1] * 4.2, y = 100 - h / 2;
      s += r(x, y, 86, h, q[2], 4) + t(x + 43, 100 + 4, q[1] + ' b', 'h mid') + t(x + 43, 186, q[0], 'sm mid');
      if (i) s += arrow(x - 14, 100, x - 2, 100);
    });
    el.innerHTML = svg(W, H, s, 'How bit-width grows and shrinks through a MAC and requantization');
  };

  // ============================================================== Ch 12: the four models
  F.four = function (el) {
    var W = 720, H = 300, s = '';
    var M = [['ref', 'Reference', 'FP32 · PyTorch', 'k6'], ['qm', 'QM', 'fake-quant, float math', 'k6'], ['fxp', 'Fixed-point kernel', 'C/C++ · int only', 'k4'], ['rtl', 'RTL', 'Verilog · simulated', 'k1']];
    M.forEach(function (m, i) { s += box(20 + i * 178, 90, 148, 64, m[1], m[2], m[3], m[0]); if (i) s += arrow(20 + i * 178 - 30, 122, 20 + i * 178 - 2, 122); });
    s += p('M94 88 C 94 30, 272 30, 272 88', 'ln dash') + t(183, 42, 'quantization error: RRMSE, cosine, task accuracy', 'sm mid');
    s += p('M272 156 C 272 200, 450 200, 450 156', 'ac') + t(361, 206, 'within rounding (≤ 1 LSB, rare)', 'sm mid acc');
    s += p('M450 88 C 450 30, 628 30, 628 88', 'ac') + t(539, 42, 'must match bit for bit', 'h mid acc');
    s += p('M94 156 C 94 300, 628 300, 628 156', 'ln2') + t(361, 280, 'end-to-end sanity: dequantized RTL output vs FP32', 'sm mid');
    el.innerHTML = svg(W, H, s, 'The four models and how they are compared');
    hot(el, {
      ref: '<b>Reference.</b> The trained network in FP32 (or BF16). Defines the task accuracy everything else is judged against.',
      qm: '<b>QM — the quantized model.</b> The reference with quantize→dequantize pairs inserted (fake quantization). It predicts the accuracy you will get, but its arithmetic is still floating point.',
      fxp: '<b>Fixed-point kernel.</b> Integer-only code that reproduces the hardware exactly: int8 inputs, int32 accumulator, the exact requant multiplier and shift, the exact rounding and saturation, the exact lookup table for non-linear functions.',
      rtl: '<b>RTL.</b> The hardware itself, in simulation. Its outputs must equal the fixed-point kernel’s outputs bit for bit, on every test vector.'
    }, 'Click a model. Arrows show the comparisons a team runs.');
  };

  // ============================================================== Ch 13: kernel boundary
  F.boundary = function (el) {
    var W = 720, H = 210, s = '';
    s += r(150, 30, 420, 120, 'bk', 10) + t(160, 48, 'one fused hardware kernel', 'sm acc');
    var k = [['conv', 'int8 × int8'], ['+ bias', 'int32'], ['requant', 'int32 → int8'], ['ReLU / LUT', 'int8']];
    k.forEach(function (q, i) { s += r(166 + i * 100, 64, 88, 50, i < 2 ? 'k4' : 'k6', 5) + t(210 + i * 100, 88, q[0], 'h mid') + t(210 + i * 100, 104, q[1], 'sm mid'); if (i) s += arrow(156 + i * 100, 89, 164 + i * 100, 89); });
    s += r(20, 64, 100, 50, 'k1', 5) + t(70, 88, 'IFM', 'h mid') + t(70, 104, 'int8 + scale', 'sm mid') + arrow(120, 89, 164, 89);
    s += r(600, 64, 100, 50, 'k1', 5) + t(650, 88, 'OFM', 'h mid') + t(650, 104, 'int8 + scale', 'sm mid') + arrow(556, 89, 598, 89, 'ac');
    s += p('M650 116 V170', 'ac') + t(650, 186, 'dequantize here: ŷ = s·(q − z)', 'acc mid') + t(650, 200, 'compare with FP32 at the same point', 'sm mid');
    s += p('M360 116 V170', 'ln dash') + t(360, 186, 'no tap: intermediate int32 is internal', 'sm mid');
    el.innerHTML = svg(W, H, s, 'Where to compare: at the kernel boundary');
  };

  // ============================================================== Ch 14: speed ladder
  F.speeds = function (el) {
    var H0 = window.HWC, rows = H0 ? H0.SIMS : [];
    var W = 720, H = 40 + rows.length * 34, s = '', x0 = 270, span = 420;
    var lg = function (v) { return x0 + (Math.log10(v) - 1) / 8 * span; };
    for (var d = 1; d <= 9; d++) { var x = lg(Math.pow(10, d)); s += p('M' + x + ' 24 V' + (H - 8), 'ln2 dash') + t(x, 18, d === 3 ? 'kHz' : d === 6 ? 'MHz' : d === 9 ? 'GHz' : '10^' + d, 'sm mid'); }
    rows.forEach(function (q, i) {
      var y = 30 + i * 34;
      s += t(10, y + 15, q.name, 'ui sm') + r(x0, y + 2, lg(q.hz) - x0, 20, ['k5', 'k4', 'k6', 'k1', 'k2', 'k3'][i], 3) + t(lg(q.hz) + 6, y + 16, fmtHz(q.hz), 'sm');
    });
    el.innerHTML = svg(W, H, s, 'Simulation, emulation and prototyping speeds on a log scale');
  };
  function fmtHz(h) { return h >= 1e9 ? (h / 1e9) + ' GHz' : h >= 1e6 ? (h / 1e6) + ' MHz' : h >= 1e3 ? (h / 1e3) + ' kHz' : h + ' Hz'; }

  // ============================================================== Ch 15: testbench
  F.tb = function (el) {
    var W = 720, H = 250, s = '';
    s += r(10, 10, 700, 230, 'bk', 10) + t(22, 28, 'testbench (Python with cocotb, or SystemVerilog/UVM)', 'sm');
    s += box(30, 90, 110, 50, 'Stimulus', 'random tensors', 'k6', 'seq');
    s += box(170, 90, 100, 50, 'Driver', 'pins ← data', 'k1', 'drv');
    s += box(300, 70, 120, 90, 'DUT', 'the RTL', 'k4', 'dut');
    s += box(450, 90, 100, 50, 'Monitor', 'pins → data', 'k1', 'mon');
    s += box(580, 120, 110, 56, 'Scoreboard', 'compare', 'k3', 'sb');
    s += box(300, 180, 250, 44, 'Reference model (fixed-point kernel)', '', 'k6', 'ref');
    s += box(580, 40, 110, 50, 'Coverage', 'what was tested', 'k2', 'cov');
    s += arrow(140, 115, 168, 115) + arrow(270, 115, 298, 115) + arrow(420, 115, 448, 115) + arrow(550, 120, 578, 140) + arrow(85, 140, 85, 200) + p('M85 200 H298', 'ln') + arrow(550, 202, 600, 178, 'ac') + arrow(550, 104, 578, 70);
    s += '<circle r="4" class="flowdot"><animateMotion dur="2.4s" repeatCount="indefinite" path="M140 115 H578"/></circle>';
    el.innerHTML = svg(W, H, s, 'A self-checking testbench');
    hot(el, {
      seq: '<b>Stimulus / sequences.</b> Generates inputs: directed corner cases (max values, all zeros, saturating sums) plus constrained-random tensors from several distributions.',
      drv: '<b>Driver.</b> Converts a transaction (“here is a 16×16 tile”) into pin wiggles on the DUT’s interface, cycle by cycle.',
      dut: '<b>DUT — device under test.</b> The RTL block, compiled by a simulator (Verilator, Icarus, VCS, Xcelium, Questa).',
      mon: '<b>Monitor.</b> Watches the output pins and reassembles transactions.',
      sb: '<b>Scoreboard.</b> Compares DUT outputs with the reference model’s. For bit-exact designs, the comparison is equality — any difference is a bug in one of the two.',
      ref: '<b>Reference model.</b> Usually the fixed-point C/C++ kernel called through DPI-C (from SystemVerilog) or directly from Python (cocotb).',
      cov: '<b>Coverage.</b> Records which situations were exercised: every opcode, every rounding tie, saturation in both directions, every FIFO full/empty. Verification is “done” when coverage closes, not when tests pass.'
    }, 'Click a part. The dot is one transaction travelling through.');
  };

  // ============================================================== Ch 16: SoC + CoWoS cross-section
  F.cowos = function (el) {
    var W = 720, H = 270, s = '';
    s += '<g class="hot" data-k="pcb">' + r(10, 236, 700, 24, 'bk', 3) + t(20, 252, 'PCB / board', 'sm') + '</g>';
    for (var i = 0; i < 26; i++) s += '<circle cx="' + (60 + i * 24) + '" cy="230" r="6" class="k3"/>';
    s += '<g class="hot" data-k="sub">' + r(40, 196, 640, 28, 'k3', 3) + t(50, 214, 'organic package substrate', 'sm') + '</g>';
    for (var j = 0; j < 40; j++) s += '<circle cx="' + (90 + j * 14) + '" cy="190" r="3.5" class="k4"/>';
    s += '<g class="hot" data-k="int">' + r(80, 164, 560, 22, 'k2', 3) + t(90, 179, 'silicon interposer (or RDL / bridge for CoWoS-R/-L)', 'sm') + '</g>';
    for (var k = 0; k < 12; k++) s += p('M' + (120 + k * 44) + ' 166 V186', 'ln2');
    s += '<g class="hot" data-k="soc">' + r(230, 96, 260, 60, 'k4', 4) + t(360, 130, 'logic die (SoC / GPU / NPU)', 'h mid') + '</g>';
    for (var h = 0; h < 2; h++) {
      var x = h ? 520 : 100;
      s += '<g class="hot" data-k="hbm">';
      for (var l = 0; l < 6; l++) s += r(x, 146 - l * 16, 100, 13, l === 0 ? 'k6' : 'k5', 2);
      s += t(x + 50, 40, 'HBM stack', 'sm mid') + p('M' + (x + 30) + ' 64 V156 M' + (x + 70) + ' 64 V156', 'ln dash') + '</g>';
    }
    for (var m = 0; m < 18; m++) s += '<circle cx="' + (240 + m * 14) + '" cy="160" r="2.2" class="acf"/>';
    s += t(360, 86, 'micro-bumps (~tens of µm pitch)', 'sm mid acc');
    el.innerHTML = svg(W, H, s, 'Cross-section of a 2.5D CoWoS-style package');
    hot(el, {
      soc: '<b>Logic die.</b> The compute chip — or several chiplets. Reticle-limited to ~858 mm² each, which is why big accelerators use two or more.',
      hbm: '<b>HBM stack.</b> 8–16 DRAM dies plus a base logic die, connected vertically by through-silicon vias (TSVs). HBM4 (JEDEC JESD270-4, 2025) widens each stack’s interface to 2048 bits.',
      int: '<b>Interposer.</b> A slab of silicon (CoWoS-S) or a redistribution layer with embedded silicon bridges (CoWoS-L) carrying thousands of fine wires between the logic die and HBM. It can be several reticles in size: 5.5× was in volume production in 2026, and 9.5× is on TSMC’s roadmap for 2027.',
      sub: '<b>Package substrate.</b> Organic laminate that fans the fine interposer pitch out to board-scale balls; it also routes power.',
      pcb: '<b>Board.</b> The accelerator card or server board.'
    }, 'Click a layer. Not to scale.');
  };
  F.soc = function (el) {
    var W = 720, H = 250, s = '';
    s += r(8, 8, 704, 234, 'bk', 10) + t(20, 26, 'one die = one SoC', 'sm acc');
    var B = [['ap', 20, 40, 150, 70, 'AP cluster', 'Arm / RISC-V cores', 'k1'], ['gpu', 20, 120, 150, 50, 'GPU', 'graphics/compute', 'k1'], ['npu', 190, 40, 170, 130, 'NPU', 'MAC array + SRAM', 'k4'], ['isp', 380, 40, 100, 60, 'ISP', 'camera', 'k5'], ['dsp', 380, 110, 100, 60, 'DSP', 'audio, radar', 'k5'], ['sec', 500, 40, 100, 60, 'Security', 'crypto, keys', 'k3'], ['otp', 500, 110, 100, 60, 'OTP / eFuse', 'trims, IDs', 'k3'], ['pmu', 620, 40, 80, 130, 'PMU', 'power, clocks', 'k2'], ['noc', 20, 180, 580, 22, 'Network-on-chip / AXI interconnect', '', 'k6'], ['mc', 20, 208, 300, 26, 'DDR controller + PHY', '', 'k5'], ['io', 330, 208, 370, 26, 'PCIe · USB · MIPI · Ethernet', '', 'k1']];
    B.forEach(function (b) { s += '<g class="hot" data-k="' + b[0] + '">' + r(b[1], b[2], b[3], b[4], b[7], 5) + t(b[1] + 8, b[2] + 17, b[5], 'h') + (b[6] ? t(b[1] + 8, b[2] + 32, b[6], 'sm') : '') + '</g>'; });
    el.innerHTML = svg(W, H, s, 'Blocks of a system-on-chip');
    hot(el, {
      ap: '<b>AP — application processor.</b> The general-purpose CPU cluster (Cortex-A or RISC-V) running Linux/Android/an RTOS, the NPU driver and the runtime. “AP” distinguishes it from small real-time MCUs elsewhere on the die.',
      gpu: '<b>GPU.</b> Present on phone and automotive SoCs for graphics; sometimes used for ML layers the NPU cannot run.',
      npu: '<b>NPU.</b> The ML accelerator: MAC array, SRAM, line buffers, post-processing, its own sequencer.',
      isp: '<b>ISP.</b> Image signal processor: demosaic, denoise, tone-map — turns raw sensor data into images for the NPU.',
      dsp: (window.HW && window.HW.step != null) ? '<b>DSP.</b> A programmable signal processor for audio, radar and the odd layer the NPU can’t run.' : '<b>DSP.</b> Programmable vector processor (VLIW/SIMD) for audio, radar and odd layers.',
      sec: '<b>Security island.</b> Root of trust, crypto engines, secure boot.',
      otp: '<b>OTP / eFuse.</b> One-time-programmable bits written at test: analog trim values, unique IDs, keys, feature enables.',
      pmu: '<b>Power management.</b> Voltage domains, power gating, DVFS, PLLs.',
      noc: '<b>Interconnect.</b> AXI/CHI buses or a packet NoC linking every block to memory.',
      mc: '<b>Memory controller + PHY.</b> Schedules DRAM accesses; the PHY is the mixed-signal circuit at the pins.',
      io: '<b>IO.</b> PCIe to a host, MIPI from cameras, Ethernet, USB.'
    }, 'Click a block.');
  };

  // ============================================================== Ch 17: compiler mode vs non-compiler mode
  F.modes = function (el) {
    var W = 720, H = 250, s = '';
    s += t(10, 20, 'compiler mode', 'h acc');
    var A = ['ONNX / graph', 'graph compiler', 'command stream', 'runtime + driver', 'NPU'];
    A.forEach(function (a, i) { s += r(10 + i * 142, 32, 124, 44, i === 1 ? 'acb' : 'k1', 6) + t(72 + i * 142, 59, a, 'ui mid sm'); if (i) s += arrow(i * 142 - 6, 54, 8 + i * 142, 54); });
    s += t(72 + 142, 96, 'partition · tile · schedule · allocate', 'sm mid');
    s += t(10, 140, 'non-compiler mode', 'h');
    var B = ['fixed network', 'hand-written FW / register table', 'NPU'];
    B.forEach(function (b, i) { s += r(10 + i * 237, 152, i === 1 ? 260 : 200, 44, i === 1 ? 'k4' : 'k1', 6) + t(10 + i * 237 + (i === 1 ? 130 : 100), 179, b, 'ui mid sm'); if (i) s += arrow(10 + i * 237 - (i === 2 ? -30 : 26), 174, 8 + i * 237 + (i === 2 ? 30 : 0), 174); });
    s += t(10 + 237 + 130, 216, 'engineers configure each layer’s registers directly', 'sm mid');
    el.innerHTML = svg(W, H, s, 'Compiler mode versus non-compiler mode');
  };

  // ============================================================== Ch 18: the zoo
  F.zoo = function (el) {
    var Z = [
      ['vn', 'von Neumann CPU', 60, 60, 'k1'], ['harv', 'Harvard / DSP', 120, 92, 'k1'], ['simd', 'SIMD / vector', 170, 120, 'k1'], ['vliw', 'VLIW', 200, 150, 'k1'],
      ['simt', 'GPU (SIMT)', 240, 120, 'k4'], ['sys', 'Systolic array', 360, 210, 'k4'], ['df', 'Spatial dataflow', 300, 250, 'k6'], ['cgra', 'CGRA', 220, 200, 'k6'],
      ['pim', 'Near / in-memory', 420, 260, 'k2'], ['cim', 'Analog compute-in-memory', 520, 300, 'k2'], ['neuro', 'Neuromorphic', 470, 330, 'k5'], ['opt', 'Photonic', 560, 340, 'k5'], ['ws', 'Wafer-scale', 380, 290, 'k6'], ['fixed', 'Hardwired ASIC', 600, 250, 'k3']
    ];
    var W = 700, H = 380, s = '';
    s += arrow(40, 360, 680, 360) + arrow(40, 360, 40, 20);
    s += t(680, 376, 'efficiency for ML (ops/J) →', 'sm end') + '<text x="16" y="200" class="sm" transform="rotate(-90 16 200)">← flexibility</text>';
    Z.forEach(function (z) { var x = z[2] + 40, y = 380 - z[3]; s += '<g class="hot" data-k="' + z[0] + '"><rect x="' + (x - 4) + '" y="' + (y - 13) + '" width="' + (z[1].length * 6.6 + 16) + '" height="20" rx="10" class="' + z[4] + '"/>' + t(x + 4, y + 1, z[1], 'ui sm') + '</g>'; });
    el.innerHTML = svg(W, H, s, 'A map of compute architectures');
    hot(el, {
      vn: '<b>von Neumann.</b> One memory for instructions and data, a CPU that fetches an instruction, fetches operands, computes, writes back. Flexible; every operand crosses the memory bus — the “von Neumann bottleneck”.',
      harv: '<b>Harvard.</b> Separate instruction and data memories (and buses) so fetch and load happen together. Classic in DSPs and microcontrollers.',
      simd: '<b>SIMD / vector.</b> One instruction operates on many lanes (NEON, AVX-512, RISC-V V). Amortizes instruction fetch over 4–64 operations.',
      vliw: '<b>VLIW.</b> The compiler packs several independent operations into one very long instruction; the hardware issues them together with no dynamic scheduling. Common in DSPs and some NPUs.',
      simt: '<b>SIMT (GPU).</b> Thousands of threads in warps of 32, each warp executing one instruction; huge register files and caches keep them fed. Tensor cores add systolic-like matrix units inside.',
      sys: '<b>Systolic array.</b> A grid of PEs where data pulses neighbour-to-neighbour each cycle; each operand fetched from SRAM is reused across a whole row or column. Google’s TPU is the best-known example.',
      df: '<b>Spatial dataflow.</b> The network is laid out across the chip: each layer (or part) gets its own PEs and its weights stay put; activations stream from layer to layer without round-tripping to DRAM. Execution is triggered by data arriving, not by a program counter.',
      cgra: '<b>CGRA.</b> Coarse-grained reconfigurable array: a grid of ALUs and switches whose configuration changes per kernel, between an FPGA’s bit-level flexibility and an ASIC’s fixed datapath.',
      pim: '<b>Near-/in-memory processing.</b> Put simple compute inside DRAM or HBM (e.g. Samsung HBM-PIM, UPMEM) so bandwidth-bound operations never leave the memory.',
      cim: '<b>Analog compute-in-memory.</b> Store weights as conductances in an array; apply inputs as voltages; Ohm’s and Kirchhoff’s laws compute the dot product as a current. Very efficient, noisy, and needs ADCs.',
      neuro: '<b>Neuromorphic.</b> Event-driven spiking neurons and synapses (Intel Loihi, IBM TrueNorth): compute only when a spike arrives.',
      opt: '<b>Photonic.</b> Matrix multiplies done with interfering light; optical interconnect is the nearer-term use.',
      ws: '<b>Wafer-scale.</b> One accelerator per wafer (Cerebras) — hundreds of thousands of cores and tens of GB of SRAM on a single piece of silicon, a dataflow machine at extreme scale.',
      fixed: '<b>Hardwired ASIC.</b> One model family baked into silicon (e.g. a transformer-only chip): the most efficient and the least flexible point on the map.'
    }, 'Placement is qualitative. Click a bubble for one paragraph on each idea.');
  };

  // ============================================================== Ch 18: systolic animation
  F.systolic = function (el) {
    el.innerHTML = '<div class="fig-ctl"><button type="button" class="lb sy-step">step ▶</button><button type="button" class="lb sy-play">play</button><button type="button" class="lb sy-reset">reset</button><b class="sy-c"></b></div><div class="sy-svg"></div>';
    var N = 3, tcy = 0, timer = null, out = el.querySelector('.sy-svg'), cnt = el.querySelector('.sy-c');
    var A = [[1, 2, 3], [4, 5, 6], [7, 8, 9]], Wt = [[1, 0, 2], [0, 1, 1], [1, 1, 0]];
    function draw() {
      var W = 560, H = 300, s = '', cs = 64;
      s += t(10, 18, 'weight-stationary 3×3: W stays in the PEs; rows of X enter skewed from the left; partial sums flow down', 'sm');
      var res = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
        var x = 150 + j * (cs + 14), y = 40 + i * (cs + 14);
        s += r(x, y, cs, cs, 'k4', 6) + t(x + 6, y + 14, 'w=' + Wt[i][j], 'sm');
        // input row r reaches PE(i,j) at cycle r + i + j; it carries A[r][i]
        for (var rr = 0; rr < N; rr++) if (tcy === rr + i + j + 1) s += '<circle cx="' + (x + cs / 2) + '" cy="' + (y + cs / 2 + 4) + '" r="16" class="acb"/>' + t(x + cs / 2, y + cs / 2 + 8, String(A[rr][i]), 'h mid');
      }
      for (var r2 = 0; r2 < N; r2++) for (var c = 0; c < N; c++) for (var k = 0; k < N; k++) if (r2 + k + c + 1 <= tcy) res[r2][c] += A[r2][k] * Wt[k][c];
      for (var q = 0; q < N; q++) { var px = 150 + q * (cs + 14) + cs / 2; s += t(px, 290, 'y[:,' + q + ']', 'sm mid'); }
      s += t(10, 60, 'inputs enter', 'sm') + t(10, 74, 'one column', 'sm') + t(10, 88, 'later per row', 'sm');
      s += t(400, 60, 'outputs so far (Y = X·W)', 'sm');
      res.forEach(function (row, i2) { s += t(400, 80 + i2 * 18, '[' + row.join(', ') + ']', 'ui'); });
      s += t(400, 150, tcy >= 3 * N - 2 ? 'Y = X·W complete' : 'cycle ' + tcy, 'acc');
      out.innerHTML = svg(W, H, s, 'Systolic array animation');
      cnt.textContent = 'cycle ' + tcy + ' · ' + (tcy >= 3 * N - 2 ? 'done: 9 outputs, 27 MACs in 3N−2 = 7 cycles' : 'wavefront moving');
    }
    function step() { tcy = tcy >= 3 * N ? 0 : tcy + 1; draw(); }
    el.querySelector('.sy-step').addEventListener('click', function () { step(); });
    el.querySelector('.sy-reset').addEventListener('click', function () { tcy = 0; draw(); });
    el.querySelector('.sy-play').addEventListener('click', function (e) {
      if (timer) { clearInterval(timer); timer = null; e.target.textContent = 'play'; return; }
      e.target.textContent = 'pause'; timer = setInterval(step, 900);
    });
    draw();
  };

  // ============================================================== Ch 19: the co-design loop
  F.loop = function (el) {
    var W = 640, H = 300, s = '';
    var N = [['q', 'Quantizer choice', 'bits · granularity · rounding', 320, 40, 'k6'], ['fx', 'Bit-accurate model', 'accuracy at this config', 540, 150, 'k6'], ['rtl', 'RTL cost estimate', 'gates · SRAM · cycles', 320, 260, 'k4'], ['ppa', 'PPA + accuracy', 'is it worth it?', 100, 150, 'k3']];
    N.forEach(function (n) { s += box(n[3] - 90, n[4] - 26, 180, 52, n[1], n[2], n[5], n[0]); });
    s += p('M410 52 C 500 60, 540 90, 540 122', 'ac') + p('M540 178 C 540 230, 480 260, 412 260', 'ac') + p('M228 260 C 160 260, 100 230, 100 178', 'ac') + p('M100 122 C 100 80, 160 50, 228 46', 'ac');
    s += t(320, 160, 'co-design loop', 'lg mid acc');
    el.innerHTML = svg(W, H, s, 'The quantizer–hardware co-design loop');
    hot(el, {
      q: '<b>Quantizer choice.</b> Per-tensor vs per-channel scales, symmetric vs asymmetric, power-of-two scales, INT8 vs INT4 vs FP8, rounding mode, how non-linear functions are approximated.',
      fx: '<b>Bit-accurate model.</b> Run the candidate scheme as integer arithmetic on real data: does accuracy hold?',
      rtl: '<b>RTL cost.</b> Each choice has a price: per-channel scales need a scale SRAM and a multiplier per output channel; asymmetric weights add zero-point correction terms; FP8 needs exponent alignment logic.',
      ppa: '<b>Decide.</b> Weigh area, power and throughput against accuracy, and either freeze the spec or go around again.'
    }, 'Click a node.');
  };

  // ============================================================== Ch 20 (and Step 3): shifts
  F.shifts = function (el) {
    var st = { code: 0x9C, s: 2, op: 'asr' };
    var btn = function (a, v, lab) { return '<button type="button" class="lb" data-' + a + '="' + v + '">' + lab + '</button>'; };
    el.innerHTML = '<div class="fig-ctl"><span>kind</span>' + btn('op', 'shl', '&lt;&lt; left') + btn('op', 'lsr', '&gt;&gt; logical') + btn('op', 'asr', '&gt;&gt;&gt; arithmetic') +
      '<span>by</span>' + [1, 2, 3, 4, 5, 6, 7].map(function (k) { return btn('s', k, String(k)); }).join('') + '</div><div class="fig-svg"></div>';
    var out = el.querySelector('.fig-svg');
    function sg(c) { return c >= 128 ? c - 256 : c; }
    function draw() {
      var c = st.code, s = st.s, op = st.op, res, W = 680, H = 236, x0 = 150, cw = 46, sv = '', i;
      res = op === 'shl' ? (c << s) & 255 : op === 'lsr' ? c >> s : (sg(c) >> s) & 255;
      var cx = function (bit) { return x0 + (7 - bit) * cw; };
      sv += t(20, 46, 'x', 'lg') + t(20, 64, 'unsigned ' + c, 'sm') + t(20, 78, 'signed ' + sg(c), 'sm');
      for (i = 7; i >= 0; i--) { var b = (c >> i) & 1; sv += '<g class="hot" data-bit="' + i + '">' + r(cx(i), 30, cw - 8, 38, b ? 'acb' : 'bx', 5) + t(cx(i) + (cw - 8) / 2, 54, String(b), 'lg mid') + '</g>'; }
      for (i = 7; i >= 0; i--) {
        var from = op === 'shl' ? i - s : i + s, ob = (res >> i) & 1, fillBit = from < 0 || from > 7;
        sv += r(cx(i), 160, cw - 8, 38, fillBit ? 'k3' : ob ? 'acb' : 'bx', 5) + t(cx(i) + (cw - 8) / 2, 184, String(ob), 'lg mid');
        if (!fillBit) sv += p('M' + (cx(from) + (cw - 8) / 2) + ' 70 L' + (cx(i) + (cw - 8) / 2) + ' 158', 'ln');
      }
      for (i = 0; i < 8; i++) {   // the bits that fall off, drawn faint beside the result
        var lost = op === 'shl' ? i > 7 - s : i < s;
        if (!lost) continue;
        var gx = op === 'shl' ? x0 - (i - (7 - s)) * cw : x0 + (8 + (s - 1 - i)) * cw;
        if (gx < 70 || gx > W - 40) continue;
        sv += '<rect x="' + gx + '" y="160" width="' + (cw - 8) + '" height="38" rx="5" class="ln2 dash"/>' + t(gx + (cw - 8) / 2, 184, String((c >> i) & 1), 'mid sm');
      }
      var name = op === 'shl' ? 'x << ' + s : op === 'lsr' ? 'x >> ' + s : 'x >>> ' + s;
      sv += t(20, 176, name, 'lg') + t(20, 194, 'unsigned ' + res, 'sm') + t(20, 208, 'signed ' + sg(res), 'sm');
      var why = op === 'shl' ? 'left: zeros fill the right; ' + s + ' bit' + (s > 1 ? 's' : '') + ' fall off the top. Value × 2^' + s + ', if it still fits.'
        : op === 'lsr' ? 'logical right: zeros fill the left. Right for unsigned numbers; a negative number comes out positive.'
        : 'arithmetic right: copies of the sign bit fill the left, so the sign survives. Value ÷ 2^' + s + ', rounded down.';
      sv += t(20, 228, why, 'ui');
      sv += t(x0 + 8 * cw + 4, 54, '← click a bit', 'sm');
      out.innerHTML = svg(W, H, sv, 'An 8-bit value and its shifted copy');
      el.querySelectorAll('[data-op]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-op') === op); });
      el.querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-s') === s); });
    }
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-op],[data-s],[data-bit]'); if (!b) return;
      if (b.hasAttribute('data-op')) st.op = b.getAttribute('data-op');
      else if (b.hasAttribute('data-s')) st.s = +b.getAttribute('data-s');
      else st.code ^= 1 << +b.getAttribute('data-bit');
      draw();
    });
    draw();
  };

  // ============================================================== Ch 20: the barrel shifter
  F.barrel = function (el) {
    var st = { s: 5, arith: true, pick: 0, code: 0x9C };
    el.innerHTML = '<div class="fig-ctl"><span>shift amount bits</span><button type="button" class="lb" data-k="2">s₂ · by 4</button><button type="button" class="lb" data-k="1">s₁ · by 2</button><button type="button" class="lb" data-k="0">s₀ · by 1</button>' +
      '<button type="button" class="lb" data-a="1">arithmetic (sign fill)</button><b class="br-s"></b></div><div class="fig-svg"></div>';
    var out = el.querySelector('.fig-svg');
    function draw() {
      var W = 700, H = 392, x0 = 120, cw = 66, sv = '', rows = [st.code], sign = (st.code >> 7) & 1, k, j;
      for (k = 0; k < 3; k++) { var prev = rows[k], sh = 1 << k, on = (st.s >> k) & 1, nx = 0; for (j = 0; j < 8; j++) { var src = on ? j + sh : j, b = src > 7 ? (st.arith ? sign : 0) : (prev >> src) & 1; nx |= b << j; } rows.push(nx); }
      var X = function (bit) { return x0 + (7 - bit) * cw + 24; }, Y = function (row) { return 40 + row * 96; };
      // the traced path, from the picked output bit back to the input bit it came from
      var path = [st.pick], cur = st.pick;
      for (k = 2; k >= 0; k--) { cur = (st.s >> k) & 1 ? cur + (1 << k) : cur; path.unshift(cur); }
      for (var row = 0; row < 4; row++) {
        sv += t(20, Y(row) + 18, row === 0 ? 'input' : row === 3 ? 'output' : 'after layer ' + row, 'sm');
        for (j = 7; j >= 0; j--) {
          var bb = (rows[row] >> j) & 1, hit = path[row] === j;
          sv += '<g' + (row === 3 ? ' class="hot" data-pick="' + j + '"' : '') + '>' + r(X(j) - 15, Y(row), 30, 26, hit ? 'acb' : bb ? 'k4' : 'bx', 4) + t(X(j), Y(row) + 18, String(bb), 'h mid') + '</g>';
        }
        if (row < 3) {
          var sh2 = 1 << row, on2 = (st.s >> row) & 1;
          sv += t(20, Y(row) + 60, 'layer ' + (row + 1) + ': ' + (on2 ? 'shift by ' + sh2 : 'pass'), (on2 ? 'acc ' : '') + 'sm');
          for (j = 7; j >= 0; j--) {
            var my = Y(row) + 46;
            sv += r(X(j) - 13, my, 26, 18, 'bx', 3) + t(X(j), my + 13, 'mux', 'sm mid');
            var srcS = j + sh2, traced = path[row + 1] === j;
            sv += p('M' + X(j) + ' ' + (Y(row) + 26) + ' L' + X(j) + ' ' + my, !on2 ? (traced ? 'ac' : 'ln') : 'ln2');
            if (srcS <= 7) sv += p('M' + X(srcS) + ' ' + (Y(row) + 26) + ' L' + (X(j) + 8) + ' ' + my, on2 ? (traced ? 'ac' : 'ln') : 'ln2');
            else if (on2) sv += t(X(j) + 12, my - 4, st.arith ? 'sign' : '0', 'sm');
            sv += p('M' + X(j) + ' ' + (my + 18) + ' L' + X(j) + ' ' + Y(row + 1), traced ? 'ac' : 'ln');
          }
        }
      }
      sv += t(20, H - 6, '3 layers × 8 muxes = 24 muxes make every shift from 0 to 7. Click an output bit to trace where it came from.', 'ui');
      out.innerHTML = svg(W, H, sv, 'An 8-bit barrel shifter: three layers of muxes');
      el.querySelectorAll('[data-k]').forEach(function (b) { b.classList.toggle('on', !!((st.s >> +b.getAttribute('data-k')) & 1)); });
      el.querySelector('[data-a]').classList.toggle('on', st.arith);
      el.querySelector('.br-s').textContent = 'shift by ' + st.s;
    }
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-k],[data-a],[data-pick]'); if (!b) return;
      if (b.hasAttribute('data-k')) st.s ^= 1 << +b.getAttribute('data-k');
      else if (b.hasAttribute('data-a')) st.arith = !st.arith;
      else st.pick = +b.getAttribute('data-pick');
      draw();
    });
    draw();
  };

  // ============================================================== Ch 21 (and Step 15): the fixed-point MAC
  F.fxmac = function (el) {
    var W = 720, H = 264, s = '';
    function ribbon(x, y, bits, ib, lab, sub, cls, key) {   // ib = integer bits incl. sign; the dot is the binary point
      var w = Math.min(13, 150 / bits), g = '<g class="hot" data-k="' + key + '">' + r(x - 6, y - 18, bits * w + 12, 52, 'bk', 6);
      for (var i = 0; i < bits; i++) g += r(x + i * w, y, w - 1.5, 16, cls, 2);
      g += '<circle cx="' + (x + ib * w - .8) + '" cy="' + (y + 20) + '" r="2.4" class="acf"/>';
      return g + t(x, y - 6, lab, 'h') + t(x, y + 30, sub, 'sm') + '</g>';
    }
    s += ribbon(16, 40, 8, 4, 'x · INT8', 'Q3.4: 4 fraction bits', 'k1', 'x');
    s += ribbon(16, 150, 8, 1, 'w · INT8', 'Q0.7: 7 fraction bits', 'k1', 'w');
    s += '<g class="hot" data-k="mul">' + '<circle cx="160" cy="105" r="20" class="k4"/>' + t(160, 111, '×', 'lg mid') + '</g>';
    s += arrow(124, 56, 146, 92) + arrow(124, 160, 146, 120);
    s += ribbon(200, 98, 16, 5, 'x·w · 16 bits', 'Q4.11 · exact', 'k4', 'prod');
    s += arrow(180, 105, 196, 105);
    s += '<g class="hot" data-k="acc">' + r(410, 70, 140, 70, 'k4', 8) + t(480, 92, '+  and  acc', 'h mid') + t(480, 110, '24 bits: 16 + 8 guard', 'sm mid') + t(480, 126, 'Q12.11 · K ≤ 256, exact', 'sm mid') + '</g>';
    s += arrow(358, 105, 408, 105) + p('M480 140 V160 H430 V142', 'ln') + t(455, 174, 'feedback', 'sm mid');
    s += '<g class="hot" data-k="rnd">' + r(574, 40, 130, 34, 'k6', 6) + t(639, 61, '+ 64  (half an LSB)', 'sm mid') + '</g>';
    s += '<g class="hot" data-k="shift">' + r(574, 88, 130, 34, 'k6', 6) + t(639, 109, '>>> 7: drop 7 bits', 'sm mid') + '</g>';
    s += '<g class="hot" data-k="sat">' + r(574, 136, 130, 34, 'k3', 6) + t(639, 157, 'saturate to INT8', 'sm mid') + '</g>';
    s += arrow(550, 90, 572, 60) + arrow(639, 74, 639, 86) + arrow(639, 122, 639, 134) + arrow(639, 170, 639, 184);
    s += ribbon(588, 202, 8, 4, 'y · INT8', 'Q3.4 again', 'acb', 'y');
    s += t(16, 256, 'The point moves, the bits don’t: × adds fraction bits, + needs guard bits, and the one rounding happens at the end.', 'ui');
    el.innerHTML = svg(W, H, s, 'A fixed-point MAC: Q3.4 times Q0.7, a 24-bit accumulator, round, shift and saturate');
    hot(el, {
      x: '<b>Activation x, Q3.4.</b> An INT8 code whose last 4 bits are fraction: code 21 means 21/16 = 1.3125. Range −8 … 7.9375 in steps of 1/16.',
      w: '<b>Weight w, Q0.7.</b> An INT8 code with 7 fraction bits: code 64 means 64/128 = 0.5. Range −1 … 0.992.',
      mul: '<b>The multiplier.</b> It multiplies the integer codes and knows nothing about binary points: 21 × 64 = 1344. 8 × 8 bits gives a 16-bit product, always exact.',
      prod: '<b>Product, Q4.11.</b> Fraction bits add (4 + 7 = 11), so 1344 means 1344/2048 = 0.65625 = 1.3125 × 0.5. No rounding has happened yet.',
      acc: '<b>Accumulator with guard bits.</b> Adding K products can grow the sum by log₂K bits. 8 extra (guard) bits make 24, so up to 256 terms can never overflow. Every step is exact integer addition.',
      rnd: '<b>Round half up.</b> Add half of the last kept bit, 2⁶ = 64, before shifting, so the shift rounds to nearest instead of always down. A tie (exactly half) goes up.',
      shift: '<b>Arithmetic shift right by 7.</b> Drops 11 − 4 = 7 fraction bits to get back to Q3.4. It has to be <code>&gt;&gt;&gt;</code> on a signed value: a logical shift would turn negative sums into large positive ones.',
      sat: '<b>Saturate.</b> If the result doesn’t fit in INT8, clamp it to 127 or −128 instead of letting it wrap to the wrong sign.',
      y: '<b>Output y, Q3.4.</b> One rounding and one clamp for the whole dot product — the only places the hardware and the exact maths can differ.'
    }, 'Click a part: the dot under each word marks its binary point.');
  };

  // ============================================================== Ch 22: valid/ready through a chain
  F.handshake = function (el) {
    var skid = [false, false, false];
    el.innerHTML = '<div class="fig-ctl"><span>skid buffer at</span><button type="button" class="lb" data-b="0">A → B</button><button type="button" class="lb" data-b="1">B → C</button><button type="button" class="lb" data-b="2">C → out</button><b class="hs-n"></b></div><div class="fig-svg"></div>';
    var out = el.querySelector('.fig-svg');
    function draw() {
      var W = 720, H = 236, s = '', xs = [20, 206, 392], sw = 110;
      s += t(10, 20, 'valid and data flow right →', 'sm') + t(W - 10, 20, '← ready flows left', 'sm end');
      for (var k = 0; k < 3; k++) s += box(xs[k], 60, sw, 70, 'stage ' + 'ABC'[k], 'holds one item', 'k4', 's' + k);
      s += box(578, 60, 120, 70, 'consumer', 'drives m_ready', 'k2', 'cons');
      // Stages 0..2 (A, B, C). A ready path starts at the consumer or at a skid buffer's registered ready and runs left,
      // through combinational stages, until it reaches the next skid buffer. Skids at boundaries 0 and 1 split the chain;
      // a skid at boundary 2 only registers the consumer's ready.
      var cuts = [-1], segOf = [], segLen = [], i;
      for (i = 0; i < 2; i++) if (skid[i]) cuts.push(i);
      cuts.push(2);
      for (var c = 1; c < cuts.length; c++) for (i = cuts[c - 1] + 1; i <= cuts[c]; i++) { segOf[i] = c; segLen[c] = cuts[c] - cuts[c - 1]; }
      var longest = Math.max.apply(null, segLen.filter(function (v) { return v != null; }));
      for (i = 0; i < 3; i++) {
        var xa = xs[i] + sw, xb = i < 2 ? xs[i + 1] : 578, hotPath = segLen[segOf[i]] === longest;
        s += arrow(xa, 82, xb - 2, 82) + t((xa + xb) / 2, 76, 'valid·data', 'sm mid');
        if (skid[i]) s += '<g class="hot" data-k="skid">' + r(xa + 6, 120, xb - xa - 12, 34, 'acb', 5) + t((xa + xb) / 2, 136, 'skid', 'sm mid') + t((xa + xb) / 2, 148, 'registered ready', 'sm mid') + '</g>';
        s += arrow(xb - 2, 110, xa + 2, 110, hotPath ? 'ac' : 'ln') + t((xa + xb) / 2, 104, 'ready', 'sm mid' + (hotPath ? ' acc' : ''));
      }
      var msg = !skid.some(Boolean) ? 'Without skid buffers, m_ready ripples back through all three stages in the same clock cycle: one long combinational path.'
        : longest === 3 ? 'The output skid registers the consumer’s ready, but its own ready still ripples through all three stages. Cut the chain in the middle too.'
        : 'The longest ready path (accent) now crosses ' + longest + ' stage' + (longest > 1 ? 's' : '') + ' in one cycle: each skid buffer starts a new path from a register.';
      s += t(10, 186, msg, 'ui');
      s += t(10, 206, 'Every stage: ready_in = !valid || ready_out, so its ready depends on the next one’s in the same cycle.', 'sm');
      s += t(10, 222, 'A skid buffer: two data registers (34 flip-flops, 58 GE at 16 bits, measured above), no loss of throughput.', 'sm');
      out.innerHTML = svg(W, H, s, 'Valid forward, ready backward through three pipeline stages');
      el.querySelectorAll('[data-b]').forEach(function (b) { b.classList.toggle('on', skid[+b.getAttribute('data-b')]); });
      el.querySelector('.hs-n').textContent = skid.filter(Boolean).length + ' of 3';
      hot(el, {
        s0: '<b>A pipeline stage.</b> It can accept a new item if it is empty or if its own item is leaving this cycle: <code>ready_in = !valid_out || ready_out</code>. That makes its ready depend combinationally on the next stage’s ready.',
        s1: '<b>A pipeline stage.</b> Same rule as every stage — which is why one stall at the end must reach every stage in the same cycle unless something registers ready.',
        s2: '<b>The last stage.</b> Its ready depends directly on the consumer’s m_ready.',
        cons: '<b>The consumer.</b> When it drops ready, every full stage behind it must hold its data in the same cycle (rule 1: hold until taken).',
        skid: '<b>Skid buffer.</b> Its ready comes from a flip-flop. When the downstream stalls, the one beat already in flight “skids” into a spare register, so the stall reaches upstream one cycle later without losing data — and the long ready path is cut here.'
      }, 'Toggle skid buffers; click a block.');
    }
    el.querySelector('.fig-ctl').addEventListener('click', function (e) { var b = e.target.closest('[data-b]'); if (!b) return; var k = +b.getAttribute('data-b'); skid[k] = !skid[k]; draw(); });
    draw();
  };

  // ============================================================== Ch 23: one set of vectors, many benches
  F.benches = function (el) {
    var W = 720, H = 300, s = '';
    s += box(20, 30, 150, 54, 'Golden model', 'C or Python, the spec', 'k6', 'gold');
    s += box(20, 120, 150, 40, 'stim.hex', 'inputs, one per line', 'k3', 'stim') + box(20, 176, 150, 40, 'expect.hex', 'answers', 'k3', 'exp');
    s += arrow(95, 84, 95, 118) + p('M170 57 H186 V196 H172', 'ln') + arrow(186, 196, 172, 196);
    s += r(214, 20, 330, 220, 'bk', 10) + t(226, 38, 'testbench', 'sm');
    s += box(230, 60, 90, 46, 'driver', '$readmemh', 'k1', 'drv') + box(340, 52, 90, 62, 'DUT', 'the RTL', 'k4', 'dut') + box(450, 60, 80, 46, 'monitor', '', 'k1', 'mon');
    s += box(340, 150, 190, 44, 'checker', 'compare with expect.hex', 'k3', 'chk');
    s += arrow(170, 140, 228, 84) + arrow(320, 83, 338, 83) + arrow(430, 83, 448, 83) + arrow(490, 106, 470, 148) + arrow(172, 205, 338, 180);
    s += box(230, 130, 90, 34, 'watchdog', '', 'bx', 'wd');
    s += t(570, 38, 'runs unchanged on', 'sm');
    [['icarus', 'Icarus Verilog', 'k2'], ['verilator', 'Verilator', 'k2'], ['cocotb', 'cocotb (Python)', 'k2'], ['tester', 'the chip tester', 'k5']].forEach(function (b, i) { s += box(570, 48 + i * 46, 136, 36, b[1], '', b[2], b[0]); s += p('M544 ' + (66 + i * 46) + ' H568', 'ln2 dash'); });
    s += box(214, 252, 330, 38, 'DPI-C bench: the testbench calls the C model directly', '', 'k6', 'dpi');
    s += p('M20 70 H10 V271 H212', 'ln dash');
    el.innerHTML = svg(W, H, s, 'Test vectors from the golden model feed one testbench on many simulators');
    hot(el, {
      gold: '<b>Golden model.</b> The spec as code — the bit-accurate C or Python model. It writes the inputs and the expected answers once.',
      stim: '<b>Stimulus vectors.</b> One input per line, in hex, read by <code>$readmemh</code>. End the file with a newline: Verilator 5.020 silently drops an unterminated last line.',
      exp: '<b>Expected vectors.</b> The golden model’s answers for the same inputs, in the same order.',
      drv: '<b>Driver.</b> Plays one vector per cycle (or per handshake) onto the DUT’s input pins.',
      dut: '<b>DUT, the device under test.</b> The RTL, and nothing else: the bench is everything around it.',
      mon: '<b>Monitor.</b> Watches the output pins and collects each result as it appears.',
      chk: '<b>Checker.</b> Compares each result with the next expected vector and counts mismatches. Exact equality: the design is bit-exact or it is wrong.',
      wd: '<b>Watchdog.</b> Ends the simulation after a time limit, so a hang becomes a failure instead of a stuck regression.',
      icarus: '<b>Icarus Verilog.</b> Event-driven, four-state, compiles in milliseconds: good for debugging.',
      verilator: '<b>Verilator.</b> Compiles the design and bench to C++; seconds to build, about ten times faster on this block, two-state. Also the best free linter.',
      cocotb: '<b>cocotb.</b> The same vectors driven from Python — the ML team’s natural habitat.',
      tester: '<b>The chip tester.</b> After manufacture, the same vectors (as scan and functional patterns) check real silicon.',
      dpi: '<b>DPI-C.</b> Instead of reading files, a SystemVerilog bench calls the C model as a function for every input, so it can generate unlimited random tests and check them on the fly.'
    }, 'Click a box.');
  };

  // ============================================================== Ch 24 (and Step 17): the UVM tree
  F.uvmtree = function (el) {
    var W = 720, H = 364, s = '';
    var N = {
      test: [290, 12, 140, 34, 'test', 'WithCorners', 'k6'], env: [290, 66, 140, 34, 'env', 'the environment', 'k6'],
      inp: [20, 126, 230, 34, 'input agent', 'active', 'k1'], out: [270, 126, 150, 34, 'output agent', '', 'k1'], sb: [440, 126, 150, 34, 'scoreboard', '', 'k3'], cov: [606, 126, 100, 34, 'coverage', '', 'k2'],
      sqr: [20, 186, 70, 34, 'sequencer', '', 'bx'], drv: [100, 186, 70, 34, 'driver', '', 'bx'], mon: [180, 186, 70, 34, 'monitor', '', 'bx'],
      rdy: [270, 186, 70, 34, 'ready drv', '', 'bx'], omon: [350, 186, 70, 34, 'monitor', '', 'bx'], fin: [440, 186, 70, 34, 'in FIFO', '', 'bx'], fout: [520, 186, 70, 34, 'out FIFO', '', 'bx']
    };
    var kids = { test: ['env'], env: ['inp', 'out', 'sb', 'cov'], inp: ['sqr', 'drv', 'mon'], out: ['rdy', 'omon'], sb: ['fin', 'fout'] };
    Object.keys(kids).forEach(function (a) { var A = N[a]; kids[a].forEach(function (b) { var B = N[b]; s += p('M' + (A[0] + A[2] / 2) + ' ' + (A[1] + A[3]) + ' V' + (A[1] + A[3] + 10) + ' H' + (B[0] + B[2] / 2) + ' V' + B[1], 'ln2'); }); });
    Object.keys(N).forEach(function (k) { var b = N[k]; s += box(b[0], b[1], b[2], b[3], b[4], b[5], b[6], k); });
    s += box(20, 246, 110, 30, 'sequences', '', 'k5', 'seq') + arrow(55, 246, 55, 222);
    s += box(150, 316, 300, 38, 'DUT  ·  AXI4-Stream MAC', '', 'k4', 'dut');
    s += arrow(128, 220, 230, 314) + arrow(260, 314, 205, 222) + arrow(298, 220, 330, 314) + arrow(400, 314, 372, 222);
    s += p('M225 220 V232 H470 V222', 'ac dash') + p('M395 220 V244 H560 V222', 'ac dash') + p('M240 220 V256 H662 V162', 'ac dash');
    s += t(600, 286, 'accent dashes:', 'sm') + t(600, 300, 'analysis ports', 'sm acc');
    el.innerHTML = svg(W, H, s, 'A UVM testbench as a tree of components');
    hot(el, {
      test: '<b>Test.</b> The top of the tree. It builds the environment, sets configuration, picks the sequences, and may override component types through the factory. Tests differ; the environment doesn’t.',
      env: '<b>Environment.</b> Holds the agents, the scoreboard and coverage, and connects them in its connect phase. Reused unchanged by every test.',
      inp: '<b>Input agent (active).</b> Sequencer + driver + monitor for one interface: everything needed to drive and watch an AXI4-Stream input. Reusable on any block with that interface.',
      out: '<b>Output agent.</b> Drives only TREADY (randomly, to create backpressure) and monitors the results.',
      sb: '<b>Scoreboard.</b> Buffers input and output transactions in analysis FIFOs, computes the expected result from each input with the reference model, and compares in order.',
      cov: '<b>Coverage collector.</b> Subscribes to the input monitor and records which bins were hit: short and long dot products, signs, saturation in both directions.',
      sqr: '<b>Sequencer.</b> Hands items from running sequences to the driver, one at a time, arbitrating if several sequences run at once.',
      drv: '<b>Driver.</b> Turns each transaction into pin activity, following the protocol: hold each beat until ready, idle at random.',
      mon: '<b>Monitor.</b> Only watches. Samples the pins every clock edge, rebuilds whole transactions from accepted beats, and broadcasts each one on its analysis port.',
      rdy: '<b>Ready driver.</b> Drives m_tready at random — the consumer’s backpressure.',
      omon: '<b>Output monitor.</b> Captures each result that the DUT hands over (TVALID and TREADY both high) and broadcasts it.',
      fin: '<b>Analysis FIFO.</b> Queues the transactions the input monitor broadcasts until the scoreboard compares them.',
      fout: '<b>Analysis FIFO.</b> Queues the DUT’s results.',
      seq: '<b>Sequences.</b> Generate transactions — 300 random dot products, or the corner cases — without knowing anything about pins or clocks. The part that changes most from test to test.',
      dut: '<b>DUT.</b> The RTL. Drivers write its inputs; monitors read its pins. Nothing else in the tree touches it.'
    }, 'Click a component.');
  };

  // ============================================================== Ch 24: the UVM phases
  F.uvmphases = function (el) {
    var PH = [
      ['build', 'Create children and read configuration, top-down: a parent decides which children exist (and the factory may swap their types) before they are built.', 'down'],
      ['connect', 'Connect ports to exports — drivers to sequencers, monitors to scoreboard FIFOs — bottom-up, once every component exists.', 'up'],
      ['end_of_elaboration', 'Last adjustments and the printed topology. The tree is complete and wired.', 'all0'],
      ['start_of_simulation', 'Final setup just before time starts: banners, opening files.', 'all0'],
      ['run', 'Simulated time flows. Every component’s run phase starts at once as a concurrent thread: drivers drive, monitors watch, the test starts its sequences. The phase ends when every objection has been dropped.', 'run'],
      ['extract', 'Gather the results: drain FIFOs, collect coverage.', 'all0'],
      ['check', 'Judge them: the scoreboard compares every output with its expected value and counts lost results.', 'sb'],
      ['report', 'Print the results and the coverage holes.', 'sb'],
      ['final', 'Close files, last words. Then the simulation ends.', 'all0']
    ], cur = 0;
    el.innerHTML = '<div class="fig-ctl"><button type="button" class="lb" data-d="-1">◀ previous</button><button type="button" class="lb" data-d="1">next phase ▶</button><b class="up-n"></b></div><div class="fig-svg"></div>';
    var out = el.querySelector('.fig-svg');
    var T = [['test', 0, 360, ''], ['env', 1, 360, 'test'], ['inp', 2, 132, 'env'], ['out', 2, 326, 'env'], ['sb', 2, 470, 'env'], ['cov', 2, 600, 'env'], ['sqr', 3, 60, 'inp'], ['drv', 3, 132, 'inp'], ['mon', 3, 204, 'inp'], ['rdy', 3, 290, 'out'], ['omon', 3, 362, 'out'], ['fifos', 3, 470, 'sb']];
    var SHORT = { end_of_elaboration: 'end of elab.', start_of_simulation: 'start of sim.' };
    function draw() {
      var W = 720, H = 300, s = '', ph = PH[cur], i;
      PH.forEach(function (q, k) {
        var x = 10 + k * 78, w = 74;
        s += r(x, 10, w, 30, k === cur ? 'acb' : q[0] === 'run' ? 'k4' : 'bx', 5) + t(x + w / 2, 29, SHORT[q[0]] || q[0], 'sm mid');
      });
      s += p('M' + (10 + 4 * 78) + ' 48 H' + (10 + 5 * 78 - 4), 'ac') + t(10 + 4.5 * 78, 60, 'simulated time passes only here', 'sm mid acc');
      s += t(10, 60, '0 time', 'sm') + t(W - 10, 60, '0 time', 'sm end');
      T.forEach(function (n) {   // tree edges first
        if (!n[3]) return;
        var par = T.filter(function (m) { return m[0] === n[3]; })[0];
        s += p('M' + par[2] + ' ' + (82 + par[1] * 44 + 28) + ' V' + (82 + par[1] * 44 + 36) + ' H' + n[2] + ' V' + (82 + n[1] * 44), 'ln2');
      });
      T.forEach(function (n) {
        var y = 82 + n[1] * 44, lvl = n[1], order = ph[2] === 'down' ? lvl + 1 : ph[2] === 'up' ? 4 - lvl : 0;
        var active = ph[2] === 'down' || ph[2] === 'up' || ph[2] === 'run' || (ph[2] === 'sb' && (n[0] === 'sb' || n[0] === 'cov' || n[0] === 'test')) || (ph[2] === 'all0');
        var cls = ph[2] === 'run' ? 'acb' : active ? 'k4' : 'bx';
        s += r(n[2] - 34, y, 68, 28, cls, 5) + t(n[2], y + 18, n[0], 'sm mid');
        if (order) s += '<circle cx="' + (n[2] + 32) + '" cy="' + (y + 2) + '" r="9" class="acb"/>' + t(n[2] + 32, y + 6, String(order), 'sm mid');
      });
      if (ph[2] === 'run') s += t(360, 270, 'all components run concurrently · the test holds an objection while its sequences run', 'sm mid acc');
      s += t(10, 292, ph[2] === 'down' ? 'numbers: the order, level by level — parents first' : ph[2] === 'up' ? 'numbers: the order, level by level — children first' : '', 'sm');
      out.innerHTML = svg(W, H, s, 'The UVM phases');
      note(el, '<b>' + ph[0] + ' phase.</b> ' + ph[1]);
      el.querySelector('.up-n').textContent = (cur + 1) + ' of ' + PH.length;
    }
    el.querySelector('.fig-ctl').addEventListener('click', function (e) { var b = e.target.closest('[data-d]'); if (!b) return; cur = (cur + +b.getAttribute('data-d') + PH.length) % PH.length; draw(); });
    draw();
  };

  // ============================================================== Ch 25 (and Step 16): two routes from C to RTL
  F.c2rtl = function (el) {
    var W = 720, H = 300, s = '';
    s += box(260, 12, 200, 44, 'C model', 'the algorithm, bit-accurate', 'k6', 'c');
    s += '<g class="hot" data-k="direct">' + r(20, 76, 320, 168, 'bk', 10) + t(34, 96, 'direct: high-level synthesis', 'h') + '</g>';
    s += '<g class="hot" data-k="indirect">' + r(380, 76, 320, 168, 'bk', 10) + t(394, 96, 'indirect, general: refinement', 'h') + '</g>';
    s += box(40, 108, 280, 34, 'C++ written for HLS + pragmas', 'fixed widths, fixed loop bounds', 'k1', 'direct');
    s += box(40, 152, 280, 34, 'HLS tool', 'schedule · allocate · bind', 'k4', 'direct');
    s += box(40, 196, 280, 34, 'RTL, generated', '', 'acb', 'direct');
    s += box(400, 108, 280, 34, 'architecture, chosen by people', 'pipeline, widths, ports', 'k1', 'indirect');
    s += box(400, 152, 280, 34, 'faster timed models (optional)', 'rough, then exact cycles', 'k2', 'indirect');
    s += box(400, 196, 280, 34, 'RTL, written by hand', '', 'acb', 'indirect');
    s += arrow(300, 56, 180, 106) + arrow(420, 56, 540, 106);
    s += arrow(180, 142, 180, 150) + arrow(180, 186, 180, 194) + arrow(540, 142, 540, 150) + arrow(540, 186, 540, 194);
    s += '<g class="hot" data-k="vec">' + r(220, 258, 280, 34, 'k3', 6) + t(360, 279, 'same test vectors · bit-exact check', 'h mid') + '</g>';
    s += p('M180 230 V275 H218', 'ac dash') + p('M540 230 V275 H502', 'ac dash');
    el.innerHTML = svg(W, H, s, 'Two routes from a C model to RTL');
    hot(el, {
      c: '<b>The C model.</b> Written first, usually by the algorithm or ML team: exactly what the block computes, in the integer arithmetic of the hardware.',
      direct: '<b>Direct: HLS.</b> The C <i>is</i> the design. A tool schedules its operations into clock cycles, decides how many multipliers to build, and writes the RTL. You steer with pragmas (unroll, pipeline, II). It needs C written for hardware — fixed-width types, fixed loop bounds, no dynamic memory — and works best on regular datapaths.',
      indirect: '<b>Indirect: refinement, the general method.</b> The C is the <i>spec</i>. People choose the architecture, may try it in faster timed models, and write the RTL by hand. Works for anything, including control-heavy blocks, and gives full control over area and timing. The C never becomes the RTL; it becomes its answer key.',
      vec: '<b>The common check.</b> Whichever route made it, the RTL is run on the same test vectors as the C model and must match bit for bit. That comparison is what makes either route trustworthy.'
    }, 'Click a route or the check.');
  };

  // ============================================================== Ch 25: the refinement ladder
  F.refine = function (el) {
    var W = 720, H = 330, s = '';
    var L = [
      ['alg', 'Untimed algorithm', 'NumPy / PyTorch, float', 'k6', 'fastest: a GPU'],
      ['bit', 'Bit-accurate C model', 'integer, exact rounding', 'k6', '~10⁹ MACs/s on a CPU'],
      ['lt', 'Loosely-timed model', 'SystemC: transactions + delays', 'k2', '~10⁷ cycles/s'],
      ['ca', 'Cycle-accurate model', 'every cycle, every stall', 'k2', 'slower'],
      ['rtl', 'RTL', 'Verilog: every wire, every edge', 'k4', '~10⁵ cycles/s (Verilator, a block)'],
      ['gates', 'Gates', 'the synthesized netlist', 'k5', 'slowest']
    ];
    L.forEach(function (l, i) {
      var y = 12 + i * 52, x = 40 + i * 34;
      s += box(x, y, 300, 40, l[1], l[2], l[3], l[0]) + t(x + 312, y + 25, l[4], 'sm');
      if (i) s += arrow(x - 18, y - 12, x - 4, y + 4, 'ln') + t(x - 22, y - 2, i === 1 ? 'tolerance' : 'bit-exact', 'sm end' + (i === 1 ? '' : ' acc'));
    });
    s += t(W - 10, 320, 'each step: same vectors, checked against the level above', 'sm end acc');
    el.innerHTML = svg(W, H, s, 'The refinement ladder');
    hot(el, {
      alg: '<b>Untimed algorithm.</b> What the block computes, in floating point. For an ML block, the PyTorch layer. Checked against: nothing — it is the reference. For: deciding what to build.',
      bit: '<b>Bit-accurate C model.</b> The same computation in the hardware’s integer arithmetic, with its rounding and saturation. Checked against the algorithm with a tolerance (that is quantization error); from here down, every comparison is exact. For: the spec and the golden model.',
      lt: '<b>Loosely-timed model.</b> The architecture as SystemC modules exchanging whole transactions, with a delay annotated on each. Checked bit-exactly against the C model; its timing is an estimate. For: architecture studies, and software development long before RTL.',
      ca: '<b>Cycle-accurate model.</b> Exactly how many cycles everything takes, stalls and backpressure included — often the RTL itself wrapped by <code>verilator --sc</code>. For: performance numbers you can quote.',
      rtl: '<b>RTL.</b> The design itself, written by hand (or partly by HLS), linted and verified with testbenches and UVM against the same vectors.',
      gates: '<b>Gates.</b> The netlist after synthesis, checked against the RTL by equivalence checking and some gate-level simulation.'
    }, 'Click a level.');
  };

  // ============================================================== PATHWAY figures
  // Step 1: a CMOS inverter you can switch
  F.inverter = function (el) {
    var st = 0;
    el.innerHTML = '<div class="chips-row fig-ctl"><button type="button" class="lb" data-b="in">flip the input</button></div><div class="fig-svg"></div>';
    var box = el.querySelector('.fig-svg');
    function sw(x, y1, y2, on, lab, sub) {
      var g = p(on ? 'M' + x + ' ' + y1 + ' V' + y2 : 'M' + x + ' ' + y1 + ' L' + (x + 24) + ' ' + (y2 - 12), on ? 'ac' : 'ln');
      g += '<circle cx="' + x + '" cy="' + y1 + '" r="3" class="acb"/><circle cx="' + x + '" cy="' + y2 + '" r="3" class="acb"/>';
      g += r(x + 40, (y1 + y2) / 2 - 22, 196, 44, on ? 'acb' : 'bx', 6) + t(x + 50, (y1 + y2) / 2 - 4, lab, 'h') + t(x + 50, (y1 + y2) / 2 + 13, sub + (on ? ' → closed' : ' → open'), 'sm');
      return g;
    }
    function draw() {
      var out = st ? 0 : 1, s = '';
      s += p('M120 30 H420', 'ln') + t(430, 34, 'supply ≈ 0.7 V  (a 1)', 'sm');
      s += p('M120 290 H420', 'ln') + t(430, 294, 'ground 0 V  (a 0)', 'sm');
      s += p('M200 30 V80 M200 140 V180 M200 240 V290', 'ln');
      s += sw(200, 80, 140, !st, 'p-type transistor', 'gate = ' + st) + sw(200, 180, 240, !!st, 'n-type transistor', 'gate = ' + st);
      s += p('M40 160 H120 M120 110 V210 M120 110 H170 M120 210 H170', st ? 'ac' : 'ln') + t(30, 150, 'input = ' + st, 'lg' + (st ? ' acc' : ''));
      s += p('M200 160 H160', 'ln2') + p('M200 160 H520', out ? 'ac' : 'ln') + '<circle cx="200" cy="160" r="4" class="acb"/>' + t(526, 165, 'output = ' + out, 'lg' + (out ? ' acc' : ''));
      s += t(30, 322, out ? 'The p-switch connects the output to the supply: output is 1.' : 'The n-switch connects the output to ground: output is 0.', 'ui');
      box.innerHTML = svg(680, 334, s, 'A CMOS inverter made of two transistors');
      el.querySelector('[data-b]').textContent = 'flip the input (now ' + st + ')';
    }
    el.querySelector('[data-b]').addEventListener('click', function () { st ^= 1; draw(); });
    draw();
  };

  // Step 2: the gate gallery — toggle A and B (and S for the mux)
  F.gatezoo = function (el) {
    var st = { a: 1, b: 0, s: 0 };
    el.innerHTML = '<div class="chips-row fig-ctl"><button type="button" class="lb" data-b="a">A</button><button type="button" class="lb" data-b="b">B</button><button type="button" class="lb" data-b="s">S (mux only)</button></div><div class="fig-svg"></div>';
    var box = el.querySelector('.fig-svg');
    el.querySelector('.fig-ctl').addEventListener('click', function (e) { var k = e.target.getAttribute('data-b'); if (!k) return; st[k] ^= 1; draw(); });
    function shape(kind, x, y) {
      var w = 'ln', s = '';
      if (kind === 'not') s = '<path d="M' + x + ' ' + y + ' L' + (x + 40) + ' ' + (y + 20) + ' L' + x + ' ' + (y + 40) + ' Z" class="bx"/>';
      else if (kind === 'and' || kind === 'nand') s = '<path d="M' + x + ' ' + y + ' H' + (x + 22) + ' A20 20 0 0 1 ' + (x + 22) + ' ' + (y + 40) + ' H' + x + ' Z" class="bx"/>';
      else if (kind === 'mux') s = '<path d="M' + x + ' ' + (y - 6) + ' L' + (x + 38) + ' ' + (y + 6) + ' L' + (x + 38) + ' ' + (y + 34) + ' L' + x + ' ' + (y + 46) + ' Z" class="bx"/>';
      else {
        s = '<path d="M' + x + ' ' + y + ' Q' + (x + 14) + ' ' + (y + 20) + ' ' + x + ' ' + (y + 40) + ' Q' + (x + 30) + ' ' + (y + 40) + ' ' + (x + 44) + ' ' + (y + 20) + ' Q' + (x + 30) + ' ' + y + ' ' + x + ' ' + y + ' Z" class="bx"/>';
        if (kind === 'xor') s += '<path d="M' + (x - 7) + ' ' + y + ' Q' + (x + 7) + ' ' + (y + 20) + ' ' + (x - 7) + ' ' + (y + 40) + '" class="' + w + '"/>';
      }
      if (kind === 'not' || kind === 'nand' || kind === 'nor') s += '<circle cx="' + (x + (kind === 'not' ? 45 : 49)) + '" cy="' + (y + 20) + '" r="4.5" class="bx"/>';
      return s;
    }
    function draw() {
      var A = st.a, B = st.b, S = st.s;
      var G = [
        ['not', 'NOT', 'flips its input', A ? 0 : 1, 1],
        ['and', 'AND', '1 only if both are 1', A & B, 2],
        ['or', 'OR', '1 if either is 1', A | B, 2],
        ['nand', 'NAND', 'NOT of AND', (A & B) ? 0 : 1, 2],
        ['nor', 'NOR', 'NOT of OR', (A | B) ? 0 : 1, 2],
        ['xor', 'XOR', '1 if they differ', A ^ B, 2],
        ['mux', 'MUX', 'S picks: S=0 → A, S=1 → B', S ? B : A, 3]
      ];
      var s = '';
      G.forEach(function (g, i) {
        var col = i % 4, row = Math.floor(i / 4), x = 14 + col * 172, y = 14 + row * 148;
        s += r(x, y, 160, 136, 'bk', 10);
        var gx = x + 62, gy = y + 34, wi = function (v) { return v ? 'ac' : 'ln2'; };
        if (g[4] === 1) s += p('M' + (x + 14) + ' ' + (gy + 20) + ' H' + gx, wi(A)) + t(x + 10, gy + 16, 'A', 'sm');
        else { s += p('M' + (x + 14) + ' ' + (gy + 10) + ' H' + (gx + 4), wi(A)) + p('M' + (x + 14) + ' ' + (gy + 30) + ' H' + (gx + 4), wi(B)) + t(x + 8, gy + 8, 'A', 'sm') + t(x + 8, gy + 41, 'B', 'sm'); }
        if (g[4] === 3) s += p('M' + (gx + 19) + ' ' + (gy + 58) + ' V' + (gy + 40), wi(S)) + t(gx + 24, gy + 60, 'S', 'sm');
        s += shape(g[0], gx, gy);
        s += p('M' + (gx + 54) + ' ' + (gy + 20) + ' H' + (x + 150), wi(g[3])) + '<circle cx="' + (x + 146) + '" cy="' + (gy + 20) + '" r="6" class="' + (g[3] ? 'acb' : 'bx') + '"/>';
        s += t(x + 12, y + 20, g[1], 'h') + t(x + 154, y + 20, 'out = ' + g[3], 'sm end' + (g[3] ? ' acc' : ''));
        s += t(x + 12, y + 122, g[2], 'sm');
      });
      s += t(14 + 3 * 172 + 4, 14 + 148 + 40, 'Lit wires carry a 1.', 'ui') + t(14 + 3 * 172 + 4, 14 + 148 + 60, 'Each gate is a few', 'sm') + t(14 + 3 * 172 + 4, 14 + 148 + 76, 'transistors; NAND is 4.', 'sm');
      box.innerHTML = svg(700, 310, s, 'Seven logic gates responding to the same inputs');
      el.querySelectorAll('[data-b]').forEach(function (b) { b.classList.toggle('on', !!st[b.getAttribute('data-b')]); b.textContent = b.getAttribute('data-b').toUpperCase() + (b.getAttribute('data-b') === 's' ? ' (mux select)' : '') + ' = ' + st[b.getAttribute('data-b')]; });
    }
    draw();
  };

  // Step 3: a 4-bit ripple-carry adder
  F.ripple = function (el) {
    var a = 6, b = 7, W = 700, H = 250, s = '', c = 0, bits = [];
    for (var i = 0; i < 4; i++) { var ai = (a >> i) & 1, bi = (b >> i) & 1, sum = ai + bi + c; bits.push([ai, bi, c, sum & 1, sum >> 1]); c = sum >> 1; }
    s += t(20, 24, 'a = 6 = 0110   b = 7 = 0111   →   a + b = 13 = 1101', 'h');
    for (var k = 0; k < 4; k++) {
      var x = 520 - k * 160, d = bits[k];
      s += r(x, 80, 110, 64, k === 0 ? 'acb' : 'k4', 8) + t(x + 55, 106, 'full adder', 'h mid') + t(x + 55, 124, 'bit ' + k + ' (' + (1 << k) + 's)', 'sm mid');
      s += p('M' + (x + 35) + ' 50 V80', d[0] ? 'ac' : 'ln2') + p('M' + (x + 75) + ' 50 V80', d[1] ? 'ac' : 'ln2') + t(x + 35, 46, 'a' + k + '=' + d[0], 'sm mid') + t(x + 75, 46, 'b' + k + '=' + d[1], 'sm mid');
      s += p('M' + (x + 55) + ' 144 V176', d[3] ? 'ac' : 'ln2') + t(x + 55, 192, 's' + k + ' = ' + d[3], 'lg mid' + (d[3] ? ' acc' : ''));
      if (k < 3) s += arrow(x, 112, x - 48, 112, d[4] ? 'ac' : 'ln') + t(x - 25, 104, 'carry ' + d[4], 'sm mid');
    }
    s += t(650, 106, 'carry in', 'sm') + t(650, 120, '= 0', 'sm');
    s += t(20, 112, 'carry', 'sm') + t(20, 126, 'out = ' + bits[3][4], 'sm');
    s += t(20, 228, 'The carry has to ripple from bit 0 to bit 3 before the top bit is final: the delay grows with the width.', 'ui');
    el.innerHTML = svg(W, H, s, 'A 4-bit ripple-carry adder adding 6 and 7');
  };

  // Step 4: a latch you can set and reset — memory from feedback
  F.latch = function (el) {
    var q = 0, sIn = 0, rIn = 0;
    el.innerHTML = '<div class="chips-row fig-ctl"><button type="button" class="lb" data-b="s">pulse SET</button><button type="button" class="lb" data-b="r">pulse RESET</button></div><div class="fig-svg"></div>';
    var box = el.querySelector('.fig-svg');
    function nor(x, y) { return '<path d="M' + x + ' ' + y + ' Q' + (x + 14) + ' ' + (y + 22) + ' ' + x + ' ' + (y + 44) + ' Q' + (x + 32) + ' ' + (y + 44) + ' ' + (x + 48) + ' ' + (y + 22) + ' Q' + (x + 32) + ' ' + y + ' ' + x + ' ' + y + ' Z" class="bx"/><circle cx="' + (x + 53) + '" cy="' + (y + 22) + '" r="4.5" class="bx"/>'; }
    function draw(msg) {
      var nq = q ? 0 : 1, w = function (v) { return v ? 'ac' : 'ln'; }, s = '';
      s += nor(220, 50) + nor(220, 190) + t(244, 40, 'NOR', 'sm mid') + t(244, 252, 'NOR', 'sm mid');
      s += p('M60 60 H222', w(rIn)) + t(20, 64, 'RESET = ' + rIn, 'h');
      s += p('M60 224 H222', w(sIn)) + t(20, 228, 'SET = ' + sIn, 'h');
      s += p('M278 72 H460', w(q)) + t(470, 77, 'Q = ' + q, 'lg' + (q ? ' acc' : ''));
      s += p('M278 212 H360', w(nq)) + t(370, 216, 'not Q = ' + nq, 'sm');
      s += p('M330 72 V110 L180 170 V202 H222', w(q)) + p('M330 212 V180 L180 120 V84 H222', w(nq));
      s += t(360, 140, 'each gate’s output feeds', 'sm') + t(360, 154, 'the other’s input: a loop', 'sm');
      s += t(20, 290, msg || 'With SET and RESET both 0, the loop keeps whatever it last held. That is one bit of memory.', 'ui');
      box.innerHTML = svg(640, 304, s, 'A set-reset latch made of two NOR gates');
    }
    el.querySelector('.fig-ctl').addEventListener('click', function (e) {
      var k = e.target.getAttribute('data-b'); if (!k) return;
      if (k === 's') { sIn = 1; q = 1; } else { rIn = 1; q = 0; }
      draw(k === 's' ? 'SET is 1: the loop is forced to Q = 1…' : 'RESET is 1: the loop is forced to Q = 0…');
      setTimeout(function () { sIn = 0; rIn = 0; draw('…and back to 0. Q stays ' + q + ': the loop remembers it with no input holding it there.'); }, 900);
    });
    draw();
  };

  // Step 5: the RTL picture — registers, logic clouds, a clock, a datapath and its control
  F.rtlpic = function (el) {
    var W = 720, H = 300, s = '';
    function reg(x, y, h, lab, k) { return '<g class="hot" data-k="' + k + '">' + r(x, y, 26, h, 'acb', 3) + p('M' + (x + 5) + ' ' + (y + h) + ' l8 -8 l8 8', 'ac') + t(x + 13, y - 6, lab, 'sm mid') + '</g>'; }
    function cloud(x, y, lab, sub, k) { return '<g class="hot" data-k="' + k + '"><path d="M' + x + ' ' + (y + 30) + ' q 0 -26 30 -26 q 16 -20 46 -4 q 34 -4 32 26 q 18 20 -6 40 q 4 30 -32 26 q -24 22 -50 4 q -26 6 -26 -26 q -16 -22 6 -40z" class="k4"/>' + t(x + 54, y + 44, lab, 'h mid') + t(x + 54, y + 60, sub, 'sm mid') + '</g>'; }
    s += reg(20, 60, 110, 'w, x', 'in') + cloud(70, 70, 'multiply', 'combinational', 'mul') + reg(210, 60, 110, 'product', 'p1') + cloud(260, 70, 'add', 'combinational', 'add') + reg(400, 60, 110, 'acc', 'acc');
    s += arrow(46, 115, 76, 115) + arrow(186, 115, 208, 115) + arrow(236, 115, 266, 115) + arrow(376, 115, 398, 115) + arrow(426, 115, 470, 115, 'ac') + t(476, 119, 'result', 'sm');
    s += p('M413 170 V190 H320 V176', 'ac');
    s += '<g class="hot" data-k="mux">' + r(300, 136, 40, 24, 'k2', 4) + t(320, 152, 'mux', 'sm mid') + '</g>';
    s += '<g class="hot" data-k="fsm">' + r(520, 50, 180, 120, 'k6', 8) + t(610, 72, 'control: an FSM', 'h mid') + t(610, 90, 'state register + logic', 'sm mid') + t(610, 114, 'IDLE → RUN → DONE', 'code mid') + t(610, 138, 'decides each cycle:', 'sm mid') + t(610, 152, 'clear acc? keep adding?', 'sm mid') + '</g>';
    s += p('M520 148 H340', 'ln dash') + t(430, 142, 'select', 'sm mid');
    s += p('M20 230 H700', 'ln') + t(20, 250, 'clock: every register captures on the rising edge', 'sm');
    for (var i = 0; i < 12; i++) s += p('M' + (60 + i * 54) + ' 230 v-12 h27 v12', 'ln');
    s += p('M33 172 V218 M223 172 V218 M413 192 V218 M535 172 V218', 'ln2 dash');
    s += t(20, 284, 'datapath: the registers, arithmetic and muxes that carry the numbers  ·  control: the logic that tells them what to do', 'sm');
    el.innerHTML = svg(W, H, s, 'Registers, logic and a clock: the RTL picture');
    hot(el, {
      in: '<b>Input register.</b> Holds this cycle’s weight and input. It changes only at a clock edge.',
      mul: '<b>Combinational logic: the multiplier.</b> No memory. Its output settles a short time after its inputs change, and must settle before the next edge.',
      p1: '<b>Pipeline register.</b> Captures the product at the edge, so the multiply and the add each get a whole clock period.',
      add: '<b>Combinational logic: the adder.</b> Adds the product to the current accumulator value.',
      acc: '<b>The accumulator register.</b> At every edge it takes in the adder’s output. Its own output feeds back into the adder: acc ← acc + product.',
      mux: '<b>A mux on the feedback path.</b> Chooses between “keep adding” and “start from zero”. The choice comes from the control logic.',
      fsm: '<b>Control: a finite-state machine.</b> A small register holding a state (IDLE, RUN, DONE) plus logic that picks the next state and drives the select lines of the datapath.'
    }, 'Click any part. Every block is either a register (it remembers) or logic (it computes) — that is the whole vocabulary of RTL.');
  };

  // Step 6: how a simulator runs Verilog
  F.simloop = function (el) {
    var W = 720, H = 240, s = '';
    s += r(10, 20, 220, 200, 'bk', 10) + t(22, 40, 'testbench (also Verilog)', 'sm');
    s += '<g class="hot" data-k="tb">' + r(26, 52, 188, 50, 'k6', 6) + t(120, 74, 'drives inputs', 'h mid') + t(120, 90, 'clock, reset, w, x', 'sm mid') + '</g>';
    s += '<g class="hot" data-k="dut">' + r(26, 116, 188, 50, 'k4', 6) + t(120, 138, 'DUT: the mac module', 'h mid') + t(120, 154, 'the design being tested', 'sm mid') + '</g>';
    s += '<g class="hot" data-k="chk">' + r(26, 176, 188, 34, 'k3', 6) + t(120, 197, 'checks + prints results', 'sm mid') + '</g>';
    s += arrow(232, 120, 290, 120, 'ac');
    s += '<g class="hot" data-k="sim">' + r(292, 40, 200, 160, 'acb', 10) + t(392, 62, 'simulator', 'h mid') + t(392, 86, '1. advance time to the', 'sm mid') + t(392, 100, 'next event (a clock edge…)', 'sm mid') + t(392, 122, '2. evaluate every block', 'sm mid') + t(392, 136, 'whose inputs changed', 'sm mid') + t(392, 158, '3. update registers', 'sm mid') + t(392, 180, '4. repeat', 'sm mid') + '</g>';
    s += p('M470 190 C 520 230, 300 240, 300 200', 'ac dash');
    s += arrow(494, 90, 540, 70) + arrow(494, 150, 540, 170);
    s += '<g class="hot" data-k="wave">' + r(542, 36, 168, 64, 'k1', 8) + t(626, 58, 'waveform file', 'h mid') + t(626, 76, 'every signal, every', 'sm mid') + t(626, 90, 'moment (VCD)', 'sm mid') + '</g>';
    s += '<g class="hot" data-k="log">' + r(542, 140, 168, 64, 'k3', 8) + t(626, 162, 'printed log', 'h mid') + t(626, 180, '$display(...) lines,', 'sm mid') + t(626, 194, 'pass / fail', 'sm mid') + '</g>';
    el.innerHTML = svg(W, H, s, 'A simulator runs a testbench around the design');
    hot(el, {
      tb: '<b>Testbench.</b> Code that exists only in simulation: it makes the clock, applies inputs and never becomes hardware.',
      dut: '<b>DUT — device under test.</b> The module you actually intend to build.',
      chk: '<b>Checks.</b> Compare the DUT’s outputs with expected values and print a result.',
      sim: '<b>The simulator.</b> A program (Icarus Verilog, Verilator, or a commercial tool) that computes, event by event, what every wire would carry.',
      wave: '<b>Waveform.</b> A file you open in a viewer to see every signal over time — the main debugging view.',
      log: '<b>Log.</b> Whatever the testbench printed. CI runs read the log to decide pass or fail.'
    }, 'Click a part. Nothing here is hardware yet: the simulator computes what the hardware would do.');
  };

  // Step 7: synthesis — from a line of RTL to cells, count and area
  F.synth = function (el) {
    var W = 720, H = 250, s = '';
    s += r(10, 30, 190, 120, 'bk', 8) + t(20, 50, 'RTL (what)', 'sm') + t(22, 78, 'assign y =', 'code') + t(22, 96, '  (a & b) | c;', 'code') + t(22, 130, 'a behaviour, no gates yet', 'sm');
    s += arrow(204, 90, 252, 90, 'ac') + t(228, 80, 'synthesis', 'sm mid acc');
    s += r(256, 30, 230, 120, 'bk', 8) + t(266, 50, 'netlist (which cells, how wired)', 'sm');
    s += r(300, 70, 64, 28, 'k1', 6) + t(332, 89, 'AND2_X1', 'sm mid') + r(400, 92, 64, 28, 'k1', 6) + t(432, 111, 'OR2_X1', 'sm mid');
    s += p('M266 78 H300 M266 92 H300 M364 84 H382 V100 H400 M266 128 H382 V112 H400 M464 106 H484', 'ln') + t(270, 74, 'a', 'sm') + t(270, 106, 'b', 'sm') + t(270, 124, 'c', 'sm') + t(476, 100, 'y', 'sm');
    s += arrow(490, 90, 530, 90, 'ac') + t(510, 80, 'count', 'sm mid acc');
    s += r(534, 30, 176, 120, 'bk', 8) + t(544, 50, 'size', 'sm') + t(544, 76, 'AND2 1.064 µm²', 'code') + t(544, 94, 'OR2  1.064 µm²', 'code') + t(544, 118, '= 2.67 GE', 'h acc') + t(544, 136, '(1 GE = one NAND2)', 'sm');
    s += t(10, 186, 'A standard-cell library lists every gate the foundry offers for a process, with its area, delay and power.', 'ui');
    s += t(10, 206, 'Synthesis picks cells from it; gate count = total cell area ÷ the area of one 2-input NAND (0.798 µm² in the 45 nm library).', 'sm');
    s += t(10, 228, 'Areas shown are from the open Nangate 45 nm library used in Chapter 7.', 'sm');
    el.innerHTML = svg(W, H, s, 'Synthesis: RTL to netlist to gate count');
  };

  // Step 10: the chip project, front end and back end
  F.flow = function (el) {
    var W = 720, H = 300, s = '';
    var S = [
      ['spec', 'Spec', 'what to build', 'k6', 0], ['rtl', 'RTL + verify', 'write it, prove it', 'k1', 1], ['frz', 'RTL freeze', 'milestone', 'acb', 2], ['syn', 'Synthesis', 'RTL → netlist', 'k3', 3],
      ['pd', 'Place & route', 'netlist → layout', 'k3', 4], ['so', 'Sign-off', 'timing, power, rules', 'k3', 5], ['to', 'Tape-out', 'GDSII to the fab', 'acb', 6], ['fab', 'Fab', 'masks + wafers', 'k5', 7], ['bu', 'Bring-up', 'first silicon', 'k5', 8]
    ];
    S.forEach(function (x, i) {
      var col = i % 5, row = Math.floor(i / 5), xx = 10 + col * 142, yy = 50 + row * 110;
      s += box(xx, yy, 128, 54, x[1], x[2], x[3], x[0]);
      if (i % 5) s += arrow(xx - 14, yy + 27, xx - 2, yy + 27);
    });
    s += p('M650 104 V132 H74 V158', 'ln') + '<path d="M74 160 l-4 -7 h8z" style="fill:var(--ink-3)"/>';
    s += p('M10 34 H410', 'k1 ln') + t(10, 26, 'FRONT END · what the logic does', 'sm');
    s += p('M296 270 H710', 'ln') + t(296, 288, 'BACK END · where the transistors go (after RTL freeze)', 'sm');
    el.innerHTML = svg(W, H, s, 'A chip project from spec to first silicon');
    hot(el, {
      spec: '<b>Specification.</b> Architects decide what to build: number of MACs, memory sizes, clock, number formats, power and area budgets.',
      rtl: '<b>RTL design and verification</b>, in parallel and for most of the project. Designers write Verilog; verification engineers try to prove it wrong.',
      frz: '<b>RTL freeze.</b> After this date only bug fixes are allowed, because the back end has started building on the RTL.',
      syn: '<b>Synthesis.</b> RTL becomes a netlist of standard cells (Step 7).',
      pd: '<b>Place and route.</b> Every cell gets a location; every wire gets a path on the metal layers. Timing is fixed up until every path meets the clock.',
      so: '<b>Sign-off.</b> Final checks: timing in every corner of voltage and temperature, power, and thousands of manufacturing rules.',
      to: '<b>Tape-out.</b> The final geometry file (GDSII) is sent to the foundry. The design is now fixed.',
      fab: '<b>Fabrication.</b> Masks are made and wafers are processed — typically a few months.',
      bu: '<b>Bring-up.</b> First chips come back, are powered, booted and tested against everything used before silicon.'
    }, 'Click a stage. The two milestones in copper are the ones that freeze decisions.');
  };

  // ============================================================== Pathway map: the concept graph
  F.cmap = function (el) {
    var src = document.getElementById('pwData'); if (!src) return;
    var D = JSON.parse(src.textContent), T = {}, stepOf = {}, needs = {}, kids = {}, core = {}, file = {};
    D.terms.forEach(function (t) { T[t.id] = t; });
    D.steps.forEach(function (s) { (s.concepts || []).forEach(function (c) { stepOf[c.id] = s.n; file[c.id] = s.file; needs[c.id] = c.needs || []; core[c.id] = !!c.core; (c.needs || []).forEach(function (n) { (kids[n] = kids[n] || []).push(c.id); }); }); });
    var name = function (id) { return (T[id] ? T[id].term : id).split(' (')[0]; };
    var h = '<div class="cmap" id="cmap">';
    D.steps.forEach(function (s) {
      if (!s.concepts || !s.concepts.length) return;
      h += '<div class="cm-row"><h4><a href="' + HW.base + '/' + s.file + '.html"><span>step ' + s.n + '</span>' + esc(s.short) + '</a></h4><div class="cm-chips">';
      s.concepts.forEach(function (c) { h += '<button type="button" class="cm-chip' + (c.core ? ' core' : '') + '" data-id="' + c.id + '" title="' + esc(T[c.id] ? T[c.id].means : '') + '">' + esc(name(c.id)) + '</button>'; });
      h += '</div></div>';
    });
    el.innerHTML = h + '</div>';
    var map = el.querySelector('.cmap'), info = document.getElementById('cmInfo');
    function walk(id, graph) { var seen = {}, st = [id]; while (st.length) { var x = st.pop(); (graph[x] || []).forEach(function (y) { if (!seen[y]) { seen[y] = 1; st.push(y); } }); } return Object.keys(seen); }
    function link(id) { return '<a href="' + HW.base + '/' + file[id] + '.html#c-' + id + '">' + esc(name(id)) + '</a>'; }
    function select(id) {
      var anc = walk(id, needs), dsc = walk(id, kids), A = {}, Dd = {}, P = {};
      anc.forEach(function (x) { A[x] = 1; }); dsc.forEach(function (x) { Dd[x] = 1; }); needs[id].forEach(function (x) { P[x] = 1; });
      map.classList.add('sel');
      map.querySelectorAll('.cm-chip').forEach(function (b) {
        var k = b.getAttribute('data-id');
        b.classList.toggle('me', k === id); b.classList.toggle('anc', !!A[k]); b.classList.toggle('par', !!P[k]); b.classList.toggle('dsc', !!Dd[k]);
      });
      var byStep = function (list) { return list.slice().sort(function (a, b) { return stepOf[a] - stepOf[b]; }); };
      var direct = needs[id].length ? byStep(needs[id]).map(link).join(', ') : 'nothing — it is a starting point';
      info.innerHTML = '<b>' + esc(name(id)) + '</b> · introduced in <a href="' + HW.base + '/' + file[id] + '.html#c-' + id + '">step ' + stepOf[id] + '</a>' + (core[id] ? ' · must-know' : '') +
        '<br>' + esc(T[id] ? T[id].means : '') +
        '<br><span class="ci-k ci-need">needs directly</span> ' + direct + ' <span class="ci-k ci-need">· ' + anc.length + ' ideas in all, back to step 1</span>' +
        '<br><span class="ci-k ci-unl">unlocks</span> ' + (dsc.length ? dsc.length + ' later ideas, first: ' + byStep(kids[id] || []).slice(0, 6).map(link).join(', ') : 'nothing further on the pathway');
    }
    map.addEventListener('click', function (e) { var b = e.target.closest('.cm-chip'); if (b) select(b.getAttribute('data-id')); });
    var q = document.getElementById('cmQ'), coreBox = document.getElementById('cmCore');
    if (q) q.addEventListener('input', function () {
      var v = q.value.trim().toLowerCase(), first = null;
      map.querySelectorAll('.cm-chip').forEach(function (b) { var k = b.getAttribute('data-id'), hit = v && (name(k).toLowerCase().indexOf(v) !== -1 || k.indexOf(v) !== -1); b.classList.toggle('hit', !!hit); if (hit && !first) first = b; });
      if (first) { select(first.getAttribute('data-id')); first.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    });
    if (coreBox) coreBox.addEventListener('change', function () { map.classList.toggle('coreonly', coreBox.checked); });
    if (location.hash && location.hash.indexOf('#cm-') === 0 && needs[location.hash.slice(4)]) select(location.hash.slice(4));
  };

  // ============================================================== waveforms
  function drawWave(el) {
    var spec; try { spec = JSON.parse(el.getAttribute('data-wave')); } catch (e) { el.textContent = 'bad waveform spec'; return; }
    var sig = spec.signal || [], cw = spec.cw || 36, rh = 30, nameW = spec.nameW || 92, n = 0;
    sig.forEach(function (q) { n = Math.max(n, (q.wave || '').length); });
    var W = nameW + n * cw + 10, H = sig.length * rh + 16 + (spec.marks ? 18 : 0), s = '', id = 'wvhatch';
    s += '<defs><pattern id="' + id + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--sunk)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--rule-2)" stroke-width="2"/></pattern></defs>';
    for (var g = 0; g <= n; g++) s += '<line class="grid" x1="' + (nameW + g * cw) + '" y1="4" x2="' + (nameW + g * cw) + '" y2="' + (sig.length * rh + 6) + '"/>';
    sig.forEach(function (q, i) {
      var y0 = 8 + i * rh, hi = y0 + 4, lo = y0 + rh - 10, mid = (hi + lo) / 2, w = q.wave || '', data = q.data || [], di = 0;
      s += '<text class="nm" x="' + (nameW - 8) + '" y="' + (mid + 4) + '" text-anchor="end">' + esc(q.name || '') + '</text>';
      if (/^[pn]/.test(w)) {
        var d = '', pos = w[0] === 'p';
        for (var c = 0; c < w.length; c++) { var x = nameW + c * cw; d += (c ? ' L' : 'M') + x + ' ' + (pos ? lo : hi) + ' L' + x + ' ' + (pos ? hi : lo) + ' L' + (x + cw / 2) + ' ' + (pos ? hi : lo) + ' L' + (x + cw / 2) + ' ' + (pos ? lo : hi) + ' L' + (x + cw) + ' ' + (pos ? lo : hi); }
        s += '<path class="clk" d="' + d + '"/>'; return;
      }
      // segment the wave into runs
      var runs = [], cur = null;
      for (var k = 0; k < w.length; k++) { var ch = w[k]; if (ch === '.' && cur) cur.len++; else { cur = { ch: ch, start: k, len: 1 }; runs.push(cur); } }
      var prevY = null;
      runs.forEach(function (ru) {
        var x0 = nameW + ru.start * cw, x1 = x0 + ru.len * cw;
        if (ru.ch === '0' || ru.ch === '1') {
          var yy = ru.ch === '1' ? hi : lo;
          s += '<path class="sig" d="M' + x0 + ' ' + (prevY === null ? yy : prevY) + ' L' + (x0 + 2) + ' ' + yy + ' L' + x1 + ' ' + yy + '"/>'; prevY = yy;
        } else if (ru.ch === 'x') {
          s += '<path class="xx" d="M' + x0 + ' ' + mid + ' L' + (x0 + 4) + ' ' + hi + ' L' + (x1 - 4) + ' ' + hi + ' L' + x1 + ' ' + mid + ' L' + (x1 - 4) + ' ' + lo + ' L' + (x0 + 4) + ' ' + lo + 'Z"/>'; prevY = null;
        } else if (ru.ch === 'z') {
          s += '<path class="sig" d="M' + x0 + ' ' + mid + ' L' + x1 + ' ' + mid + '" style="stroke-dasharray:3 3"/>'; prevY = mid;
        } else {
          var hl = ru.ch === '3' || ru.ch === '4' ? ' hl' : '';
          s += '<path class="bus' + hl + '" d="M' + x0 + ' ' + mid + ' L' + (x0 + 4) + ' ' + hi + ' L' + (x1 - 4) + ' ' + hi + ' L' + x1 + ' ' + mid + ' L' + (x1 - 4) + ' ' + lo + ' L' + (x0 + 4) + ' ' + lo + 'Z"/>';
          var lab = data[di++]; if (lab != null) s += '<text x="' + ((x0 + x1) / 2) + '" y="' + (mid + 4) + '" text-anchor="middle">' + esc(lab) + '</text>';
          prevY = null;
        }
      });
    });
    (spec.marks || []).forEach(function (m) { var x = nameW + m.at * cw; s += '<line class="mk" x1="' + x + '" y1="4" x2="' + x + '" y2="' + (sig.length * rh + 8) + '"/><text class="mkt" x="' + (x + 3) + '" y="' + (sig.length * rh + 22) + '">' + esc(m.t) + '</text>'; });
    el.innerHTML = '<svg class="wv" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" role="img" aria-label="Timing diagram">' + s + '</svg>';
  }

  // ============================================================== boot
  function boot() {
    document.querySelectorAll('.fig[data-fig]').forEach(function (el) {
      var f = F[el.getAttribute('data-fig')];
      if (f) { try { f(el); } catch (e) { el.textContent = 'Figure failed to draw: ' + e.message; } }
    });
    document.querySelectorAll('.wave[data-wave]').forEach(drawWave);
  }
  window.HWFigs = F;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
