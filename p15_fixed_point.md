---
title: "Step 15 — Fixed Point: Integers With a Point"
description: "Pathway step 15. Hardware has only integers, so your quantized model's arithmetic must be spelled out in them: fixed-point numbers and Q formats, the LSB, five rounding modes and why ties matter, saturation versus wrap-around, requantization from a 32-bit accumulator to INT8, a fixed-point MAC unit followed bit by bit (exact multiply, guard bits, one rounding shift at the end), and lookup tables for non-linear functions like sigmoid."
---

[← Back to Contents](./README.md)

# Fixed Point: Integers With a Point

> **The one-sentence version:** The MAC array has no real numbers, only integers with an agreed binary point. So every scale, every rounding and every overflow in your quantized model has to become an exact integer operation. Two implementations that disagree about one tie-breaking rule will disagree in their output bits.

{% include stepkit.html %}

This is the last leg of the pathway, and the one where the ML team matters most. You have seen 8-bit numbers go into the <span class="term" data-t="mac-array">MAC array</span>, 32-bit sums build up in the <span class="term" data-t="accumulator">accumulator</span>, and a mysterious `REQUANT` command in Step 14's command stream turn them back into 8 bits. Here is exactly what happens to the numbers.

## Integers with an agreed point

Your quantized model thinks of a weight as a real number such as 0.7316, stored as an INT8 code times a scale. The chip only ever sees the code: a <span class="term" data-t="binary-number">binary number</span> in <span class="term" data-t="twos-complement">two's complement</span>. The idea that turns integers back into fractions is to agree on where the binary point sits. If the bottom 7 bits count as the fraction, the code 94 means 94 / 2⁷ = 0.7344. This way of representing numbers is <dfn id="c-fixed-point">fixed point</dfn>: integers plus a fixed, agreed scale, with all arithmetic done on the integers.

Engineers write the agreement as a <dfn id="c-q-format">Q format</dfn>: Qm.n means m integer bits and n fraction bits (plus a sign bit, by the most common convention). Q0.7 is an INT8 holding values in [−1, 1); Q3.4 holds values in [−8, 8) in steps of 1/16. Your quantizer's power-of-two scales are Q formats in disguise; arbitrary float scales get handled by requantization, below.

The value of the lowest bit is the <dfn id="c-lsb">LSB</dfn> (least significant bit). With 7 fraction bits it's 1/128 ≈ 0.0078. The LSB is the step size of the format, the smallest change it can represent, and the unit in which hardware people measure numeric differences: "the outputs are off by one LSB".

## Rounding: five ways to break a tie

Whenever a result has more fraction bits than its destination, the extra bits must be rounded away, and exactly halfway cases (ties) need a rule. The rule is the <dfn id="c-rounding-mode">rounding mode</dfn>, and there are at least five in common use. They give different answers for the same tie, as the code below shows. PyTorch's `torch.round` rounds half to even; a hardware designer's quickest circuit, "add half and shift right", rounds half up. Neither is wrong. They are just *different*, and that difference is enough to break a comparison that should be exact.

## Overflow: wrap or saturate

Step 3 showed that plain binary arithmetic **wraps** when a result doesn't fit its <span class="term" data-t="bit-width">bit-width</span>: in INT8, 200 becomes −56, a wild error. The alternative costs a few gates: detect the <span class="term" data-t="overflow">overflow</span> and clamp to the nearest representable value, so 200 becomes 127. Clamping like this is <dfn id="c-saturation">saturation</dfn>. Neural networks want saturation at their outputs, because a clipped activation is a small error and a wrapped one is a catastrophe. Inside accumulators, designers instead make the register wide enough that overflow can't happen (Step 4's 32 bits).

## Requantization: 32 bits back to 8

After a layer's MACs finish, each output sits in a 32-bit accumulator in units of (input scale × weight scale). The next layer wants INT8 in its own output scale. So every output must be multiplied by M = (input scale × weight scale) / output scale, rounded, and saturated to INT8. That is <dfn id="c-requant">requantization</dfn>. It happens in the post-processing unit of Step 12, and its exact recipe is the single most important numeric decision the ML team hands to hardware.

M is a real number like 0.0037, and the hardware has no floats. So M is written as an integer multiplier and a right shift: M ≈ m₀ / 2ˢ, with m₀ a 31-bit integer. The circuit multiplies the accumulator by m₀, adds half of 2ˢ to round, shifts right by s, and saturates. Every part of that recipe (the width of m₀, the rounding, the order of operations) changes the output bits.

Here are all of these ideas run for real, including three reasonable requantization recipes compared bit for bit over 100,001 accumulator values:

```python
import math

# 1. Fixed point: an integer code plus an agreed position for the binary point.
x = 0.7316
for frac in (4, 7):
    code = round(x * 2**frac)
    print(f"{frac} fractional bits: code {code:3d} means {code}/{2**frac} = {code / 2**frac:.4f}   (1 LSB = {1 / 2**frac:.4f})")

# 2. Five ways to round the same three ties.
modes = {
    "half up":          lambda v: math.floor(v + 0.5),
    "half away from 0": lambda v: int(math.copysign(math.floor(abs(v) + 0.5), v)),
    "half to even":     lambda v: round(v),              # Python's round() and torch.round() do this
    "toward zero":      lambda v: math.trunc(v),
    "floor":            lambda v: math.floor(v),
}
print("ties 2.5, 3.5, -2.5 ->")
for name, f in modes.items():
    print(f"   {name:17s}", [f(v) for v in (2.5, 3.5, -2.5)])

# 3. A result too big for INT8: wrap or saturate?
v = 200
print(f"200 into INT8: wrap -> {(v + 128) % 256 - 128}, saturate -> {max(-128, min(127, v))}")

# 4. Requantization: INT32 accumulator -> INT8 output, y = round(acc * M), with M = 3/1024.
def sat8(r): return max(-128, min(127, r))
recipes = {
    "float, half to even (torch.round)": lambda a: sat8(round(a * 3 / 1024)),
    "float, half away from zero":        lambda a: sat8(modes["half away from 0"](a * 3 / 1024)),
    "integer: (acc*3 + 512) >> 10":       lambda a: sat8((a * 3 + 512) >> 10),   # multiply, add half, shift
}
accs = range(-50000, 50001)
outs = {k: [f(a) for a in accs] for k, f in recipes.items()}
names = list(recipes)
for i in range(3):
    for j in range(i + 1, 3):
        n = sum(p != q for p, q in zip(outs[names[i]], outs[names[j]]))
        print(f"{n:5d} of {len(accs)} outputs differ (by 1 LSB): {names[i]}  vs  {names[j]}")

# 5. A sigmoid as a 256-entry table indexed by the INT8 input code.
s_in, s_out = 1 / 16, 1 / 256                       # input covers [-8, 8); output is UINT8 in [0, 1)
sig = lambda t: 1 / (1 + math.exp(-t))
table = [min(255, round(sig((c - 256 if c > 127 else c) * s_in) / s_out)) for c in range(256)]
err = max(abs(table[c & 255] * s_out - sig(c * s_in)) for c in range(-128, 128))
print(f"sigmoid table: 256 bytes; worst error vs the true sigmoid = {err:.4f} (1 output LSB = {s_out:.4f})")
print(f"the table is the spec: input code -3 -> {table[(-3) & 255]}, code 40 -> {table[40]}, code 127 -> {table[127]}")
```

```text
4 fractional bits: code  12 means 12/16 = 0.7500   (1 LSB = 0.0625)
7 fractional bits: code  94 means 94/128 = 0.7344   (1 LSB = 0.0078)
ties 2.5, 3.5, -2.5 ->
   half up           [3, 4, -2]
   half away from 0  [3, 4, -3]
   half to even      [2, 4, -2]
   toward zero       [2, 3, -2]
   floor             [2, 3, -3]
200 into INT8: wrap -> -56, saturate -> 127
   42 of 100001 outputs differ (by 1 LSB): float, half to even (torch.round)  vs  float, half away from zero
   43 of 100001 outputs differ (by 1 LSB): float, half to even (torch.round)  vs  integer: (acc*3 + 512) >> 10
   43 of 100001 outputs differ (by 1 LSB): float, half away from zero  vs  integer: (acc*3 + 512) >> 10
sigmoid table: 256 bytes; worst error vs the true sigmoid = 0.0035 (1 output LSB = 0.0039)
the table is the spec: input code -3 -> 116, code 40 -> 237, code 127 -> 255
```

Look at the requantization lines. Every recipe is reasonable, and the three agree on 99.96 % of inputs. Yet about 43 of every 100,001 outputs differ by one LSB: exactly the ties. A layer produces millions of outputs, so a test that demands identical bits will fail on almost any real tensor unless everyone uses **the same recipe**. That's why "round half away from zero" or "add-half-and-shift" belongs in the written spec, and why Step 16 is about pinning it down.

<figure class="plate"><div class="fig" data-fig="bitriver"><noscript>The bit-width of a value through a layer: 8-bit inputs and weights, 16-bit products, 32-bit accumulation, requantization with a 32-bit multiplier and shift, rounding and saturation back to 8 bits.</noscript></div><figcaption><b>The bit river.</b> Widths grow through the MAC (8 → 16 → 32 bits) and are brought back to 8 by requantization; rounding and saturation happen only at that last step, so that is where implementations diverge.</figcaption></figure>

Explore both ideas interactively: Q formats, rounding modes and saturation first, then a float scale turned into an integer multiplier and shift.

<div class="lab" data-lab="fixedpt" id="lab-fixedpt"><noscript>Interactive fixed point: Q format, rounding mode and saturation versus wrap.</noscript></div>

<div class="lab" data-lab="requant" id="lab-requant"><noscript>Interactive requantization: a float scale becomes an integer multiplier and a shift; count the outputs that differ by one LSB from float.</noscript></div>

## The fixed-point MAC, end to end

Put the pieces together and you can follow one dot product through a fixed-point MAC unit, bit by bit. Take activations in Q3.4 and weights in Q0.7, both INT8 codes.

1. **Multiply.** Multiplying the codes multiplies the values, and the fraction bits add: Q3.4 × Q0.7 gives Q4.11, a 16-bit product with its binary point after bit 11. Nothing is rounded. The <span class="term" data-t="multiplier">multiplier</span> simply produces every bit of the exact answer.
2. **Accumulate.** All the products share the same point, so adding them is plain integer addition, again exact. The only danger is <span class="term" data-t="overflow">overflow</span>, and it is prevented by making the <span class="term" data-t="accumulator">accumulator</span> wider than the products. Each doubling of the number of terms K can double the sum, so K terms need log₂ K extra *guard bits* on top of the 16.
3. **Rescale, once.** When the dot product is done, the Q4.11 sum must go back to Q3.4: drop 7 fraction bits. Step 3's <span class="term" data-t="shift">shift</span> does it, with half an LSB added first to round, and saturation clamps the result to 8 bits. Because the formats were chosen so that the rescale is a power of two, this step is a fixed shift. With arbitrary scales, it becomes the multiply-by-m₀-then-shift of requantization above.

<figure class="plate"><div class="fig" data-fig="fxmac"><noscript>A fixed-point MAC: Q3.4 times Q0.7 gives a Q4.11 product, which is added into a wider accumulator with guard bits; at the end a rounding shift by 7 and saturation give a Q3.4 output.</noscript></div><figcaption><b>Where the point goes.</b> The multiplier and the accumulator are exact; the point only moves. All the rounding and clamping of the whole dot product happen in one place, at the end.</figcaption></figure>

Here it is in integers, checked against ordinary real-number arithmetic:

```python
# A fixed-point MAC, bit by bit: Q3.4 activations x Q0.7 weights -> Q4.11 products -> wide sum -> Q3.4 output
xs = [1.3125, -2.75, 0.5, 3.0625]                # activations: multiples of 1/16, so exact in Q3.4
ws = [0.5, 0.25, -0.703125, 0.9921875]           # weights: multiples of 1/128, so exact in Q0.7
xq = [round(v * 2**4) for v in xs]               # the integer codes the hardware actually holds
wq = [round(v * 2**7) for v in ws]

acc = 0
for a, b in zip(xq, wq):
    p = a * b                                    # Q3.4 x Q0.7 = Q4.11: the point moves to bit 11, nothing rounded
    acc += p                                     # adding Q4.11 values is plain integer addition, also exact
    print(f"x {a:4d} * w {b:4d} = {p:6d}  (= {p / 2**11:+.8f})   acc = {acc:6d}")

print(f"real-number dot product : {sum(x * w for x, w in zip(xs, ws)):.11f}")
print(f"accumulator / 2**11     : {acc / 2**11:.11f}   <- identical: no rounding so far")

y = max(-128, min(127, (acc + 64) >> 7))         # back to Q3.4: drop 7 fraction bits (add half, shift), saturate
print(f"output code {y} = {y} / 16 = {y / 16}   error {abs(y / 16 - acc / 2**11):.5f}, at most half an LSB = {1 / 32}")

# guard bits: how wide must the accumulator be so that K worst-case products can never overflow?
for k in (16, 256, 4096):
    worst = k * (-128) * (-128)                  # every product at its largest
    print(f"K = {k:4d} terms: worst sum {worst:>10,d} needs {worst.bit_length() + 1} signed bits = 16 + log2(K)")
```

```text
x   21 * w   64 =   1344  (= +0.65625000)   acc =   1344
x  -44 * w   32 =  -1408  (= -0.68750000)   acc =    -64
x    8 * w  -90 =   -720  (= -0.35156250)   acc =   -784
x   49 * w  127 =   6223  (= +3.03857422)   acc =   5439
real-number dot product : 2.65576171875
accumulator / 2**11     : 2.65576171875   <- identical: no rounding so far
output code 42 = 42 / 16 = 2.625   error 0.03076, at most half an LSB = 0.03125
K =   16 terms: worst sum    262,144 needs 20 signed bits = 16 + log2(K)
K =  256 terms: worst sum  4,194,304 needs 24 signed bits = 16 + log2(K)
K = 4096 terms: worst sum 67,108,864 needs 28 signed bits = 16 + log2(K)
```

The accumulator equals the real-number dot product to the last digit. The multiply and add steps lost nothing, and the single rounding at the end cost 0.031, just under half an LSB of the output format. That is the whole design principle of a fixed-point MAC: **stay exact while accumulating, and round once.** Chapter 21 builds this unit in Verilog as a three-stage pipeline, drives it from test vector files, and synthesizes it.

## Non-linear functions: tables

Sigmoid, SiLU, GELU, exp and softmax can't be computed with multiply-and-add alone, and full floating-point circuits for them are expensive. The usual hardware answer is Step 2's oldest trick: a truth table stored in memory. Because the input is an INT8 code, there are only 256 possible inputs, so a 256-entry <span class="term" data-t="rom">ROM</span> or small SRAM can hold the answer for every one of them. Larger inputs are handled with a smaller table plus linear interpolation between entries. This is a <dfn id="c-lut-nonlinear">lookup table for a non-linear function</dfn>, often just called "the LUT" (not to be confused with an FPGA's LUT from Step 9).

The code above built one for sigmoid: 256 bytes, worst error 0.0035 against the true sigmoid. That's less than one output LSB, and the error is largest where values saturate at 255. The table is an *approximation* of sigmoid. That raises the obvious question, which Step 16 answers in full: if the function is approximated, what can "bit-exact" possibly mean? The short answer: the table itself is part of the spec, so every implementation must use the same table, and then they agree exactly.

<div class="callout ml"><span class="ct">ML brain</span>Your quantization framework already does fixed-point arithmetic. It just does it in float: <code>round(x / scale)</code>, <code>clamp(−128, 127)</code>, multiply by scales. Every one of those calls hides a choice the hardware must make explicit: which rounding (<code>torch.round</code> is half-to-even), saturate or wrap, the exact value of M after it becomes m₀ and a shift. Per-channel scales mean one m₀ and shift per output channel, stored in a small memory next to the requantizer. Zero-points add correction terms to every dot product. All of it costs gates, so all of it belongs in the spec.</div>

<div class="recap"><span class="rk">So far</span>
<ol>
<li><b>Fixed point</b>: integers with an agreed binary point; a <b>Q format</b> names it; the <b>LSB</b> is its step size.</li>
<li>The <b>rounding mode</b> decides ties, and five common modes disagree.</li>
<li><b>Saturation</b> clamps instead of wrapping on overflow.</li>
<li><b>Requantization</b> = multiply the 32-bit accumulator by an integer m₀, round, shift, saturate to INT8.</li>
<li>A fixed-point MAC multiplies and accumulates exactly (fraction bits add, guard bits prevent overflow) and rounds once, with a shift, at the end.</li>
<li>Non-linear functions are <b>lookup tables</b> indexed by the integer input.</li>
<li>Different but reasonable recipes differ by 1 LSB on ties, which is enough to break bit-exactness.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“Activations are <b data-t="fixed-point">fixed point</b>, <b data-t="q-format">Q3.4</b>. The <b data-t="requant">requant</b> stage is a 31-bit multiplier and a shift, with <b data-t="rounding-mode">round half away from zero</b> and <b data-t="saturation">saturation</b> to INT8. SiLU is a 256-entry <b data-t="lut-nonlinear">LUT</b>. Right now the QM and the hardware disagree by one <b data-t="lsb">LSB</b> on ties — the QM is using torch.round.”</p><span class="oh-who">— an architect, at a numerics review</span></div>

## Key Takeaways

- Hardware computes with integers only; fixed point gives them meaning through an agreed binary point (a Q format), and the LSB is the format's step size.
- Rounding modes differ on ties: half up, half away from zero, half to even (`torch.round`), toward zero, floor. The spec must name one.
- Saturation clamps out-of-range results; wrap-around is the default in plain binary and is almost always wrong at a network's outputs.
- Requantization turns 32-bit accumulators into INT8 outputs via an integer multiplier m₀, a rounding add, a right shift and saturation: the key numeric contract between the ML team and hardware.
- A fixed-point MAC is exact until the end: Q3.4 × Q0.7 products are Q4.11, the accumulator adds log₂ K guard bits, and one rounding shift plus saturation brings the sum back to the output format.
- Non-linear functions are implemented as lookup tables (often 256 entries for INT8 inputs, or smaller with interpolation). The table is an approximation, and it is part of the spec.
- Reasonable recipes disagree by one LSB on roughly one input in two thousand here, enough to fail any bit-exact comparison.

## Check Yourself

<details class="check"><summary>A value is stored in Q1.6 (sign, 1 integer bit, 6 fraction bits) with code 77. What does it represent?</summary><p>77 / 2⁶ = 1.203125. The LSB is 1/64 = 0.015625.</p></details>
<details class="check"><summary>What do round-half-up, round-half-away-from-zero and round-half-to-even give for −2.5?</summary><p>−2, −3 and −2 respectively.</p></details>
<details class="check"><summary>Why do network outputs saturate while accumulators are simply made wide?</summary><p>Clipping an output is a small, bounded error, while wrapping flips its sign. Inside an accumulator any clipping would corrupt the sum, so it's sized (e.g. 32 bits) so that overflow can't occur at all.</p></details>
<details class="check"><summary>A MAC multiplies Q2.5 activations by Q1.6 weights and must output Q2.5. What is the product's format, and how far must the final sum be shifted?</summary><p>Fraction bits add: 5 + 6 = 11, so the product is Q4.11 (2 + 1 integer bits, plus 1 more because the product of two signed numbers can need it). To return to 5 fraction bits, shift right by 11 − 5 = 6, adding 2⁵ = 32 first to round half up, then saturate.</p></details>
<details class="check"><summary>How many guard bits does an accumulator of 16-bit products need for a 1,024-term dot product?</summary><p>log₂ 1024 = 10, so 26 bits in all. Fewer, and a worst-case input can overflow the sum before the final rescale ever sees it.</p></details>
<details class="check"><summary>Why can't the requantizer just multiply by the float scale M?</summary><p>The datapath has no floating-point hardware, and adding it would cost area and power. M is represented as an integer m₀ and a shift (M ≈ m₀ / 2ˢ), and the rounding happens in integers.</p></details>
<details class="check"><summary>Your QM uses torch.round; the hardware uses add-half-and-shift. Will their INT8 outputs match exactly?</summary><p>No. They differ on ties (here 43 of 100,001 values), by one LSB. Either the hardware's rounding goes into the reference, or the hardware is changed to match.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>You've seen how easily two implementations differ by one LSB. Step 16 sets up the defence: four models of the same network, from your FP32 reference to the RTL, each compared with its neighbour by the right rule. It also answers the LUT question properly: what "bit-exact" means when the function is approximated.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | Integer requantization with m₀ and a shift; zero-points |
| gemmlowp | Google | [github.com/google/gemmlowp](https://github.com/google/gemmlowp) | Reference integer requantization semantics |
| Algorithmic C datatypes | Siemens EDA (HLSLibs) | [github.com/hlslibs/ac_types](https://github.com/hlslibs/ac_types) | Fixed-point types with named rounding and saturation modes |
| IEEE 754-2019 Floating-Point Arithmetic | IEEE, 2019 | [standards.ieee.org](https://standards.ieee.org/ieee/754/6210/) | Round-half-to-even as the default float rounding |
| PyTorch `torch.round` documentation | PyTorch | [pytorch.org/docs](https://pytorch.org/docs/stable/generated/torch.round.html) | `torch.round` rounds half to even |
| The fixed-point MAC unit (this guide, Chapter 21) | divine-benevolence, 2026 | [21_mac_unit](21_mac_unit.md) | The pipelined Verilog MAC, its test vectors and its synthesis |
| Fixed-point the way silicon does it (this guide, Chapter 11) | divine-benevolence, 2026 | [11_fixed_point](11_fixed_point.md) | The reference treatment and both labs |
