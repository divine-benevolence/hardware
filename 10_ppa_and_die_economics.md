---
title: "PPA & Die Economics: Power, Performance, Area — and Why 2× the Die Costs More Than 2×"
description: "The three numbers every hardware decision trades: power (dynamic, leakage, energy per operation), performance (peak TOPS, utilization, memory-boundedness) and area (mm², dies per wafer, yield, cost per good die). Computed examples: die cost at 5 nm from 100 to 800 mm², where the energy of an inference goes for a CNN and an LLM, and a PPA comparison of INT8 versus INT4 weights."
related:
  - { id: chips-made, why: "Wafers, lithography, yield and binning in depth." }
  - { id: chips-power, why: "Dynamic and leakage power, thermals and DVFS." }
  - { id: chips-asic, why: "NRE, volume and when an ASIC pays off." }
---

[← Back to Contents](./README.md)

# PPA & Die Economics: Power, Performance, Area

> **The one-sentence version:** Every hardware choice is priced in power, performance and area; area turns into money non-linearly — doubling a die more than doubles the cost of each good chip — and for ML workloads power is dominated not by arithmetic but by moving data from DRAM.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“Doubling the SRAM takes the die from 150 to 300 mm². That’s not 2× the cost — with <b data-t="yield">yield</b> it’s nearly 2.5× per good die, and we’re a third of the way to the <b data-t="reticle">reticle limit</b>. Run the <b data-t="ppa">PPA</b> on INT4 weights first: if it halves DRAM traffic, the <b data-t="tops-w">TOPS/W</b> story might be better than the extra SRAM.”</p><span class="oh-who">— a product architect</span></div>

## The three numbers

<figure class="plate"><div class="fig" data-fig="ppa"><noscript>A triangle with Performance at the top, Power at the bottom left, Area at the bottom right; more MACs and higher clocks pull toward performance, more SRAM and wider datapaths toward area, lower voltage and fewer bits toward power.</noscript></div><figcaption><b>The PPA triangle.</b> You can buy any corner with the other two. A review that reports one number without the other two is not a PPA analysis.</figcaption></figure>

| | Measured as | What moves it |
|---|---|---|
| **Power** | watts; better, **energy per operation** (pJ/MAC) or per inference | voltage, frequency, activity, bits per operand, **data movement** |
| **Performance** | peak TOPS, delivered TOPS (× utilization), latency, frames or tokens per second | MAC count, clock, dataflow, memory bandwidth |
| **Area** | mm² (logic in GE, SRAM in MB) | MACs, bit-widths, SRAM, PHYs, IO |

Two derived metrics dominate marketing slides: **TOPS/W** (efficiency) and **TOPS/mm²** (density). Read them carefully — one MAC is counted as two operations, “TOPS” is usually peak at the lowest supported precision, and power is often for the NPU alone at a favourable voltage.

<div class="callout ml"><span class="ct">ML brain</span>PPA is the hardware version of the trade-off you already know between accuracy, latency and memory. And like “accuracy at what batch size and sequence length?”, every PPA number needs its conditions: node, voltage, clock, precision, utilization, workload.</div>

## Power: arithmetic is cheap, moving data is not

Dynamic power in CMOS is

$$P_{dyn} \approx \alpha \, C \, V^2 f$$

— activity (fraction of nodes switching) × switched capacitance × voltage² × clock. Add **leakage** (current that flows even when nothing switches), which grows with temperature and with the amount of silicon powered on. The V² term is why lowering voltage (and with it the clock) is the strongest efficiency lever, and why idle blocks are clock-gated or power-gated.

For ML the more useful view is **energy per operation**. With Horowitz’s 45 nm numbers — an INT8 multiply plus a 32-bit add ≈ 0.3 pJ, a DRAM access ≈ 20 pJ per bit — here is where the energy of one inference goes if weights stream from DRAM at batch 1:

```python
E_MAC = 0.2 + 0.1        # pJ: 8-bit multiply + 32-bit add (Horowitz, 45 nm)
E_DRAM_BIT = 20.0        # pJ per bit: 1.3 nJ per 64-bit DRAM access (Horowitz, 45 nm, lower end)

workloads = [  # name, MACs per inference, weight bytes at INT8
    ("ResNet-50, 1 image", 4.1e9, 25.6e6),
    ("7B LLM, 1 decode token", 7.0e9, 7.0e9),
]
print("workload                  weights  batch   MAC mJ   DRAM mJ   DRAM share")
for name, macs, wbytes in workloads:
    for wbits, batch in [(8, 1), (4, 1), (8, 8)]:
        mac_mj = macs * E_MAC * 1e-9
        dram_mj = wbytes * (wbits / 8) * 8 * E_DRAM_BIT * 1e-9 / batch   # weights fetched once per batch
        print(f"{name:25s}  INT{wbits:<3d}  {batch:5d}  {mac_mj:7.2f}  {dram_mj:8.2f}  {dram_mj / (mac_mj + dram_mj):9.0%}")
```

```text
workload                  weights  batch   MAC mJ   DRAM mJ   DRAM share
ResNet-50, 1 image         INT8        1     1.23      4.10        77%
ResNet-50, 1 image         INT4        1     1.23      2.05        62%
ResNet-50, 1 image         INT8        8     1.23      0.51        29%
7B LLM, 1 decode token     INT8        1     2.10   1120.00       100%
7B LLM, 1 decode token     INT4        1     2.10    560.00       100%
7B LLM, 1 decode token     INT8        8     2.10    140.00        99%
```

Two lessons the hardware team already knows and the ML team should: **for LLM decode, essentially all the energy is DRAM traffic**, so 4-bit weights halve the energy per token while doing nothing for the MACs; and **batching amortizes weight traffic**, which is why the same chip looks efficient on throughput benchmarks and inefficient at batch 1. (Modern DRAM and HBM are several times cheaper per bit than these 45 nm figures, and so are modern MACs; the ratio is what survives.) Chapter 18 shows how dataflow architectures attack exactly this term.

## Performance: peak is a promise, utilization is the truth

$$\text{peak TOPS} = 2 \times \text{MACs} \times f_{clk} \qquad \text{delivered TOPS} = \text{peak} \times \text{utilization}$$

4,096 MACs at 1 GHz is 8.2 TOPS peak. Utilization is lost to array shapes that do not match the layer (Chapter 9), to waiting for memory (layers whose data cannot be loaded as fast as it is consumed), to pipeline fill and to control overhead. A layer is **memory-bound** when

$$\frac{\text{MACs in the layer}}{\text{MACs per cycle}} < \frac{\text{bytes it must move}}{\text{bytes per cycle}}$$

and no number of extra MACs makes it faster. Reviews often ask for delivered fps or tokens/s on a named set of networks precisely because peak TOPS says so little.

## Area: from mm² to dollars

A 300 mm wafer costs the same however you slice it; what you pay per chip depends on how many **good** dies come out of it. Two effects compound:

1. **Dies per wafer** fall faster than 1/area, because big rectangles waste more of the round edge: $\text{DPW} \approx \frac{\pi (d/2)^2}{A} - \frac{\pi d}{\sqrt{2A}}$.
2. **Yield** falls with area. Random killer defects land with density D₀ per cm²; a die survives if none lands on it. Murphy’s model: $Y = \left(\frac{1-e^{-AD_0}}{AD_0}\right)^2$.

At 5 nm — CSET’s modelled wafer price of $16,988, D₀ = 0.1 /cm²:

```python
from math import pi, sqrt, exp, floor

def dies_per_wafer(a_mm2, d=300):
    return floor(pi * (d / 2) ** 2 / a_mm2 - pi * d / sqrt(2 * a_mm2))

def murphy(a_mm2, d0_cm2):
    ad = a_mm2 / 100 * d0_cm2
    return ((1 - exp(-ad)) / ad) ** 2

WAFER, D0, RETICLE = 16988, 0.10, 858        # USD (CSET 2020, 5 nm), defects/cm^2, mm^2
base = None
print("  area mm^2   dies/wafer   yield   $ per good die   vs 150 mm^2")
for a in (100, 150, 300, 450, 600, 800):
    dpw, y = dies_per_wafer(a), murphy(a, D0)
    cost = WAFER / (dpw * y)
    if a == 150: base = cost
    print(f"{a:10d} {dpw:12d} {y:7.1%} {cost:16.0f}   " + (f"x{cost / base:.2f}" if base else ""))
print(f"\nreticle limit: {RETICLE} mm^2 — no single die can be larger")
```

```text
  area mm^2   dies/wafer   yield   $ per good die   vs 150 mm^2
       100          640   90.6%               29   
       150          416   86.2%               47   x1.00
       300          197   74.6%              116   x2.44
       450          125   64.8%              210   x4.43
       600           90   56.5%              334   x7.05
       800           64   47.4%              560   x11.83

reticle limit: 858 mm^2 — no single die can be larger
```

Doubling the die from 150 to 300 mm² multiplies the cost of each good die by about 2.4×; tripling it, by about 4.4×. That is the arithmetic behind “the die would be 2× or 3×” in a review — and it is before packaging, test and the cost of the bigger board. It also explains two industry habits: **harvesting** (fusing off a broken core and selling the die as a smaller part, which raises effective yield) and **chiplets** (several small dies in one package instead of one big one, Chapter 16).

<div class="lab" data-lab="diecost" id="lab-diecost"><noscript>Interactive die cost: die area, wafer price, defect density and yield model give dies per wafer, yield and cost per good die, with a wafer map of random defects.</noscript></div>

## A PPA analysis, in miniature

“Run the PPA on INT4 weights” means: estimate what changes in each column, with the same assumptions, and put it in one table. Here is a toy version for an NPU with 4,096 MACs and an 8 MiB weight buffer at 5 nm, running a 7B-parameter LLM decode step:

```python
def mul_ge(a, b):                    # array multiplier from library cells: a*b AND2 + full adders
    return 1.333 * a * b + 5.333 * min(a, b) * (max(a, b) - 1)

NAND2_UM2, UTIL, SRAM_MM2_PER_MIB = 0.032, 0.70, 0.29    # 5 nm estimates from chapters 7-8
MACS, WBUF_MIB, K = 4096, 8, 1024
E_DRAM_BIT, WEIGHTS = 20.0, 7.0e9                          # pJ/bit (45 nm figure); 7B parameters

rows = []
for name, wb, ab in [("W8A8 (INT8)", 8, 8), ("W4A8 (INT4 weights)", 4, 8)]:
    acc = wb + ab + 10                                     # product bits + log2(1024) growth bits
    mac = mul_ge(wb, ab) + 5.333 * acc + 5.67 * acc        # multiplier + adder + accumulator flops
    mac_mm2 = MACS * mac * NAND2_UM2 / UTIL / 1e6
    sram_mm2 = WBUF_MIB * SRAM_MM2_PER_MIB                 # same buffer: holds 2x the weights at INT4
    dram_mj = WEIGHTS * wb * E_DRAM_BIT * 1e-9             # weight traffic per token, batch 1
    rows.append((name, mac, mac_mm2, sram_mm2, dram_mj))
print("scheme                GE/MAC  MAC array mm^2  weight buf mm^2  DRAM mJ/token  weights per buffer")
for (name, mac, a1, a2, e), cap in zip(rows, ("8 M", "16 M")):
    print(f"{name:20s} {mac:7.0f} {a1:15.3f} {a2:16.2f} {e:14.0f}  {cap:>12s}")
print(f"\nINT4 weights: MAC area x{rows[1][2] / rows[0][2]:.2f}, DRAM energy x{rows[1][4] / rows[0][4]:.2f}, same buffer holds 2x the weights")
```

```text
scheme                GE/MAC  MAC array mm^2  weight buf mm^2  DRAM mJ/token  weights per buffer
W8A8 (INT8)              670           0.125             2.32           1120           8 M
W4A8 (INT4 weights)      434           0.081             2.32            560          16 M

INT4 weights: MAC area x0.65, DRAM energy x0.50, same buffer holds 2x the weights
```

The answer has the shape most real PPA studies have: the **arithmetic saving is modest** (the MAC array shrinks by about a third, and it was small to begin with), while the **memory-system saving is large** (half the DRAM energy per token, twice the weights per buffer). Real studies replace each line of this script with a synthesis run, a memory-compiler query and a power simulation on real activity — but the table they produce looks the same, and it is what the overheard architect was asking for.

<div class="callout practice"><span class="ct">In practice</span>When you propose a numeric change, bring its PPA table: area delta (MACs, SRAM, extra logic like scale multipliers), energy delta per inference on the target networks (MACs and DRAM traffic separately), and performance delta (utilization, cycles). Then attach the accuracy delta from the bit-accurate model. That single table usually decides the question.</div>

## Key Takeaways

- PPA = power, performance, area; every number needs its conditions (node, voltage, clock, precision, utilization, workload).
- Dynamic power ≈ αCV²f; voltage is the strongest lever; energy per operation is the useful unit for ML.
- For batch-1 inference, and overwhelmingly for LLM decode, DRAM traffic — not MACs — dominates energy; fewer weight bits and batching are the big levers.
- Delivered TOPS = peak × utilization; memory-bound layers do not get faster with more MACs.
- Cost per good die grows faster than area: fewer dies per wafer and lower yield compound — 2× area ≈ 2.4× cost, 3× ≈ 4.4× at 5 nm with D₀ = 0.1.
- No die can exceed the ~858 mm² reticle; harvesting and chiplets are the industry’s answers to big-die economics.

## Check Yourself

<details class="check"><summary>An NPU has 8,192 MACs at 800 MHz. What is its peak INT8 TOPS?</summary><p>2 × 8,192 × 0.8 × 10⁹ ≈ 13.1 TOPS. Delivered TOPS depends on utilization for each network.</p></details>
<details class="check"><summary>Why does INT4 weight quantization cut energy per token for LLM decode almost in half, even though the MACs barely change?</summary><p>At batch 1 every weight is fetched from DRAM once per token and used once, so DRAM traffic dominates energy. Halving weight bits halves that traffic.</p></details>
<details class="check"><summary>The die grows from 200 to 400 mm². Name two reasons the cost per good die more than doubles.</summary><p>Fewer dies fit on the wafer (and more are lost at the edge), and the probability that a die has no killer defect drops with area, so yield falls.</p></details>
<details class="check"><summary>A vendor claims 50 TOPS/W. What do you ask?</summary><p>At which precision (INT4? INT8? sparse?), at what utilization and on which networks, at what voltage and clock, and whether power includes SRAM, DRAM and the rest of the SoC or only the MAC array.</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| Computing’s Energy Problem (and what we can do about it) | Horowitz, ISSCC 2014 | doi:10.1109/ISSCC.2014.6757323 | Energy per MAC and per DRAM access (45 nm) |
| AI Chips: What They Are and Why They Matter | Khan & Mann, CSET, 2020 | [cset.georgetown.edu/publication/ai-chips-what-they-are-and-why-they-matter](https://cset.georgetown.edu/publication/ai-chips-what-they-are-and-why-they-matter/) | Modelled foundry wafer prices by node ($16,988 at 5 nm) |
| Computer Architecture: A Quantitative Approach, 6th ed., §1.6 | Hennessy & Patterson, 2017 | ISBN 978-0128119051 | Dies-per-wafer and die-cost formulas |
| Yield of Integrated Circuits | Murphy, Proc. IEEE 1964 | doi:10.1109/PROC.1964.3442 | The Murphy yield model |
| The Use and Evaluation of Yield Models in Integrated Circuit Manufacturing | Cunningham, IEEE Trans. Semiconductor Manufacturing 1990 | doi:10.1109/66.53188 | Poisson, Murphy and negative-binomial yield models |
| Digital Integrated Circuits, 2nd ed. | Rabaey, Chandrakasan & Nikolić, 2003 | ISBN 978-0130909961 | Dynamic and leakage power |
| Deep Residual Learning for Image Recognition | He et al., 2015 | arXiv:1512.03385 | ResNet-50 MACs and parameters |
