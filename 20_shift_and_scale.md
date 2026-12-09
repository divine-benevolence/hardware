---
title: "Shifts & Scales: Dividing by Moving Wires"
description: "What << and >> do to bits, logical versus arithmetic right shifts, why a right shift rounds down and how one adder makes it round to nearest, Verilog's >> / >>> and the unsigned-operand trap (simulated), what shifts cost in gates (a fixed shift is free, a barrel shifter is not, measured with Yosys), and how every real-valued scale in a quantized network becomes an integer multiply followed by a shift."
related:
  - { id: quant-formula, why: "Scales, zero-points and integer-only inference, derived from the model side." }
  - { id: chips-quant, why: "Why low precision, and power-of-two scales in particular, save area and power." }
---

[← Back to Contents](./README.md)

# Shifts & Scales: Dividing by Moving Wires

> **The one-sentence version:** A shift moves every bit of a number left or right, which multiplies or divides by a power of two. A fixed shift costs no gates at all, only wiring. That is why hardware turns every real-valued scale in your quantized model into an integer multiply followed by a shift, and why the details (logical or arithmetic, floor or round) decide the output bits.

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“If the output scale is a power of two, <b data-t="requant">requant</b> is a fixed <b data-t="shift">shift</b> by 7: wires, zero gates. Per-layer shift amounts need a <b data-t="barrel-shifter">barrel shifter</b>, and per-channel float scales cost a 16-bit <b data-t="multiplier">multiplier</b> on every lane. Oh, and somebody wrote <code>&gt;&gt;</code> where they meant <code>&gt;&gt;&gt;</code>, so every negative output is off by a lot more than one <b data-t="lsb">LSB</b>.”</p><span class="oh-who">— an RTL lead, reviewing the post-processing unit</span></div>

## A shift multiplies or divides by a power of two

In a <span class="term" data-t="binary-number">binary number</span> each bit is worth twice the one to its right. Move every bit one place left and every bit is now worth twice as much: the number has doubled. Move them one place right and it halves. That move is a <span class="term" data-t="shift">shift</span>, written `x << k` (left by k places, multiply by 2ᵏ) and `x >> k` (right by k places, divide by 2ᵏ) in Python, C and Verilog alike.

```python
# Shifts multiply and divide by powers of two
x = 13
print(f"x      = {x:4d} = 0b{x:08b}")
for n in (1, 2, 3):
    print(f"x << {n} = {x << n:4d} = 0b{(x << n) & 0xFF:08b}   x * 2^{n} = {x * 2**n}")
for n in (1, 2, 3):
    print(f"x >> {n} = {x >> n:4d} = 0b{x >> n:08b}   x / 2^{n} = {x / 2**n}")
print(f"200 << 1 in 8 bits = {(200 << 1) & 0xFF}   (400 needs 9 bits: the top bit falls off)")
```

```text
x      =   13 = 0b00001101
x << 1 =   26 = 0b00011010   x * 2^1 = 26
x << 2 =   52 = 0b00110100   x * 2^2 = 52
x << 3 =  104 = 0b01101000   x * 2^3 = 104
x >> 1 =    6 = 0b00000110   x / 2^1 = 6.5
x >> 2 =    3 = 0b00000011   x / 2^2 = 3.25
x >> 3 =    1 = 0b00000001   x / 2^3 = 1.625
200 << 1 in 8 bits = 144   (400 needs 9 bits: the top bit falls off)
```

Two things are already visible. Shifting left fills the vacated places at the right with zeros, and if the result needs more bits than the register has, the top bits fall off: 200 << 1 in 8 bits gives 144, an <span class="term" data-t="overflow">overflow</span>. Shifting right throws the low bits away, so 13 >> 2 is 3, not 3.25. The bits that fall off the right are the fraction, and they are simply discarded.

<figure class="plate"><div class="fig" data-fig="shifts"><noscript>An 8-bit value shifted right: a logical shift fills the left with zeros, an arithmetic shift copies the sign bit, and the lowest bits fall off.</noscript></div><figcaption><b>A shift is a re-wiring.</b> Choose the kind and the amount. Bits slide; the vacated places fill with zeros or with copies of the sign bit; what slides off the right is lost, and that loss is the rounding.</figcaption></figure>

## Logical or arithmetic: what comes in from the left

Shifting right leaves empty places at the top, and something has to fill them. There are two choices:

- A **logical** shift fills them with zeros. That is correct for unsigned numbers.
- An **arithmetic** shift fills them with copies of the sign bit. That is correct for <span class="term" data-t="twos-complement">two's-complement</span> signed numbers, because the top bit carries a negative weight, and copying it keeps the value negative.

The other question is rounding. The discarded bits always had a non-negative value, so removing them always moves the result **down**, towards −∞. A right shift is a floor. That differs from C's integer division, which truncates towards zero, and from rounding to nearest. To round to nearest, add half of the divisor before shifting. For a shift by s that is 2ˢ⁻¹, one constant added by one adder:

```python
# Right shifts of negative numbers: what comes in from the left, and which way the result rounds
def bits8(v): return f"0b{v & 0xFF:08b}"
v = -100
code = v & 0xFF                                # -100 stored as INT8: 0b10011100
logical = code >> 2                            # zeros come in from the left
arith = ((code ^ 0x80) - 0x80) >> 2            # Python's >> on a negative int copies the sign bit
print(f"-100 as INT8       {bits8(v)}")
print(f"logical    >> 2    {bits8(logical)} = {logical:4d}   (read as signed: {(logical ^ 0x80) - 0x80})")
print(f"arithmetic >> 2    {bits8(arith)} = {arith:4d}")
print()
print("three ways to divide by 4")
print("   x | x >> 2 (floor) | C-style x / 4 (toward 0) | (x + 2) >> 2 (half up) | exact x / 4")
for v in (-7, -6, -5, -2, -1, 1, 2, 5, 6, 7):
    c_div = int(v / 4)                         # C's integer division truncates toward zero
    print(f"{v:4d} | {v >> 2:14d} | {c_div:24d} | {(v + 2) >> 2:22d} | {v / 4:11.2f}")
```

```text
-100 as INT8       0b10011100
logical    >> 2    0b00100111 =   39   (read as signed: 39)
arithmetic >> 2    0b11100111 =  -25

three ways to divide by 4
   x | x >> 2 (floor) | C-style x / 4 (toward 0) | (x + 2) >> 2 (half up) | exact x / 4
  -7 |             -2 |                       -1 |                     -2 |       -1.75
  -6 |             -2 |                       -1 |                     -1 |       -1.50
  -5 |             -2 |                       -1 |                     -1 |       -1.25
  -2 |             -1 |                        0 |                      0 |       -0.50
  -1 |             -1 |                        0 |                      0 |       -0.25
   1 |              0 |                        0 |                      0 |        0.25
   2 |              0 |                        0 |                      1 |        0.50
   5 |              1 |                        1 |                      1 |        1.25
   6 |              1 |                        1 |                      2 |        1.50
   7 |              1 |                        1 |                      2 |        1.75
```

Read the table by column. The plain shift floors: −5 >> 2 is −2, because −1.25 rounds down. C-style division truncates towards zero and gives −1. Adding half first gives the nearest integer, with ties rounding upwards: −6 / 4 = −1.5 becomes −1, and 6 / 4 = 1.5 becomes 2. Each column is a different rounding mode. All three are reasonable, and at least two of them disagree on eight of these ten inputs. Chapter 11 goes through all five common <span class="term" data-t="rounding-mode">rounding modes</span> and what each costs in gates. The point here is that the shift you write *is* a rounding mode, whether or not you meant to choose one.

## Verilog: `>>`, `>>>` and the unsigned trap

Verilog makes you choose. `>>` is always a logical shift. `>>>` is an arithmetic shift, but only if the value being shifted is **signed**. And Verilog decides signedness for a whole expression at once: if any operand is unsigned, the entire expression is evaluated as unsigned, and `>>>` quietly becomes a logical shift. Here is the trap, run in Icarus Verilog:

```verilog
// run: iverilog
module tb;
    reg  signed [7:0] a = -102;               // 8'b10011010
    reg         [7:0] u = 8'd4;               // an unsigned 8-bit value
    reg  signed [7:0] r1, r2, r3, r4, r5;
    initial begin
        r1 = a >> 2;                           // logical shift: zeros enter from the left
        r2 = a >>> 2;                          // arithmetic shift: copies of the sign bit enter
        r3 = (a + 2) >>> 2;                    // add half an LSB first: round half up
        r4 = (a + u) >>> 2;                    // one unsigned operand makes the whole expression unsigned!
        r5 = (a + $signed(u)) >>> 2;           // cast it, and the shift is arithmetic again
        $display("a              = %4d  %b", a, a);
        $display("a >> 2         = %4d  %b   logical: wrong for negatives", r1, r1);
        $display("a >>> 2        = %4d  %b   arithmetic: floor(-102/4) = floor(-25.5)", r2, r2);
        $display("(a + 2) >>> 2  = %4d  %b   floor(-25.5 + 0.5): round half up", r3, r3);
        $display("(a + u) >>> 2  = %4d  %b   unsigned context: floor(-98/4) should be -25", r4, r4);
        $display("(a + $signed(u)) >>> 2 = %4d", r5);
        $display("a << 1         = %4d  %b   overflow: -204 does not fit in 8 bits", a <<< 1, a <<< 1);
    end
endmodule
```

```text
a              = -102  10011010
a >> 2         =   38  00100110   logical: wrong for negatives
a >>> 2        =  -26  11100110   arithmetic: floor(-102/4) = floor(-25.5)
(a + 2) >>> 2  =  -25  11100111   floor(-25.5 + 0.5): round half up
(a + u) >>> 2  =   39  00100111   unsigned context: floor(-98/4) should be -25
(a + $signed(u)) >>> 2 =  -25
a << 1         =   52  00110100   overflow: -204 does not fit in 8 bits
```

The arithmetic shift of −102 by 2 gives −26, which is floor(−25.5); adding 2 first gives −25, which is round-half-up. The fourth line is the trap. `u` is an ordinary unsigned 4, so `a + u` is evaluated as an unsigned 8-bit sum, and `>>>` shifts in a zero: the result is +39 where −25 was meant. Nothing warns you. A single `$signed()` fixes it. The last line shows the left-shift overflow: −204 doesn't fit in 8 bits and wraps to +52.

<div class="callout pitfall"><span class="ct">Pitfall</span>Software has its own version. In C, right-shifting a negative signed value is <i>implementation-defined</i> (C17 §6.5.7): GCC and Clang do an arithmetic shift, but the language doesn't promise it. C++20 settled the matter and made it arithmetic (P0907R4). Python's <code>&gt;&gt;</code> on integers is always arithmetic, and NumPy's is arithmetic on signed dtypes. When a C model and the RTL disagree on negative values only, check every right shift first.</div>

## What a shift costs

A shift by a **constant** has no logic in it. Output bit i of `a >>> 5` is input bit i + 5, and the top five outputs are all the sign bit. Synthesis turns that into wires and nothing else. A shift by an amount that changes at run time is different: each output bit must *choose* its input, and choosing takes <span class="term" data-t="mux">multiplexers</span>. The standard structure is the <span class="term" data-t="barrel-shifter">barrel shifter</span>, with log₂ n layers of n two-way muxes. Layer j shifts by 2ʲ or passes through, controlled by bit j of the amount.

<figure class="plate"><div class="fig" data-fig="barrel"><noscript>An 8-bit barrel shifter: three layers of eight two-way muxes that shift by 1, 2 and 4, each controlled by one bit of the shift amount.</noscript></div><figcaption><b>Three layers make every shift from 0 to 7.</b> Set the amount: each bit of it switches one layer between "pass" and "shift by 1, 2 or 4". The highlighted path shows where one output bit comes from.</figcaption></figure>

Here are five ways of dividing or scaling a value, synthesized with Yosys at three widths and counted in gate equivalents (GE, Chapter 7):

```python
# What does a shift cost in gates? Synthesize with Yosys and count gate equivalents (GE = transistors / 4, as in Chapter 7)
import os, re, subprocess, tempfile, math

RTL = """
module const_shift #(parameter N=16) (input signed [N-1:0] a, output signed [N-1:0] y);
  assign y = a >>> 5;                                   // shift by a constant
endmodule
module round_shift #(parameter N=16) (input signed [N-1:0] a, output signed [N-1:0] y);
  assign y = (a + 16) >>> 5;                            // constant shift with rounding: one adder
endmodule
module barrel #(parameter N=16) (input signed [N-1:0] a, input [$clog2(N)-1:0] s, output signed [N-1:0] y);
  assign y = a >>> s;                                   // shift by a run-time amount: a barrel shifter
endmodule
module mul_const #(parameter N=16) (input signed [N-1:0] a, output signed [N+5:0] y);
  assign y = a * 6'sd29;                                // multiply by a constant that is not a power of two
endmodule
module mul_var #(parameter N=16) (input signed [N-1:0] a, input signed [N-1:0] b, output signed [2*N-1:0] y);
  assign y = a * b;                                     // a full multiplier, for scale
endmodule
"""
def ge(top, n):
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "x.v"), "w").write(RTL)
        subprocess.run(["yosys", "-q", "-p", f"read_verilog -sv x.v; chparam -set N {n} {top}; synth -flatten -top {top}; "
                        "abc -g cmos2; opt_clean; tee -o st.txt stat -tech cmos"], cwd=d, check=True, capture_output=True)
        st = open(os.path.join(d, "st.txt")).read()
        m = re.search(r"transistors:\s+(\d+)", st)
        return int(m.group(1)) / 4 if m else 0.0

print("width | >>> 5 (wires) | (a+16) >>> 5 | a >>> s (barrel) | a * 29 | a * b")
for n in (8, 16, 32):
    row = [ge(t, n) for t in ("const_shift", "round_shift", "barrel", "mul_const", "mul_var")]
    print(f"{n:5d} | {row[0]:13.0f} | {row[1]:12.0f} | {row[2]:16.0f} | {row[3]:6.0f} | {row[4]:5.0f}")
print()
for n in (8, 16, 32):
    print(f"{n:2d}-bit barrel shifter: log2({n}) = {int(math.log2(n))} layers of {n} two-way muxes = {n * int(math.log2(n)):3d} muxes")
```

```text
width | >>> 5 (wires) | (a+16) >>> 5 | a >>> s (barrel) | a * 29 | a * b
    8 |             0 |           13 |               64 |    268 |   898
   16 |             0 |           47 |              174 |    603 |  3636
   32 |             0 |          114 |              444 |   1283 | 14393

 8-bit barrel shifter: log2(8) = 3 layers of 8 two-way muxes =  24 muxes
16-bit barrel shifter: log2(16) = 4 layers of 16 two-way muxes =  64 muxes
32-bit barrel shifter: log2(32) = 5 layers of 32 two-way muxes = 160 muxes
```

The constant shift is 0 GE at every width: pure wiring. Making it round costs one adder (13 GE at 8 bits). A barrel shifter costs 64 GE at 8 bits and 444 at 32. It grows as n log₂ n, so it is real logic, but it stays far below a full multiplier (898 GE at 8 bits, and 14,393 at 32, growing as n²). Multiplying by a constant like 29 sits in between: synthesis turns it into a few shifted copies of `a` added together (29 = 16 + 8 + 4 + 1), and that is what the 268 GE pays for.

Try it yourself: pick a value, an amount and the kind of shift, and watch the bits and the rounding.

<div class="lab" data-lab="shifter" id="lab-shifter"><noscript>Interactive shifter: an 8-bit value shifted left or right, logical or arithmetic, with and without rounding; shows the bits, the value, the exact quotient and the error.</noscript></div>

## A scale is a multiply followed by a shift

Every quantized layer ends with a scale. Its 32-bit <span class="term" data-t="accumulator">accumulator</span> holds the sum in units of (input scale × weight scale), and the next layer wants INT8 in its own output scale. So each output is multiplied by M = (input scale × weight scale) / output scale. M is a real number such as 0.0123, and the chip has no floating point. This is <span class="term" data-t="requant">requantization</span>. The hardware's answer is to write M as an integer over a power of two:

  M ≈ m₀ / 2ˢ, so y = round(acc × M) becomes y = (acc × m₀ + 2ˢ⁻¹) >> s, then saturate.

That is one integer multiplier, one adder for the rounding, and one fixed shift, which is free. The engineering question is how many bits m₀ needs. Too few, and M itself is stored wrongly, so outputs drift away from the float recipe:

```python
# A scale is a multiply followed by a shift:  y = round(acc * M)  becomes  (acc * m0 + 2^(s-1)) >> s,  M ~ m0 / 2^s.
import math

def to_m0_shift(M, bits):
    """Pick the shift s so that m0 = round(M * 2^s) uses exactly `bits` bits: 2^(bits-1) <= m0 < 2^bits."""
    s = bits - 1 - math.floor(math.log2(M))
    m0 = round(M * 2 ** s)
    if m0 >= 2 ** bits: m0, s = m0 // 2, s - 1
    return m0, s

def sat8(v): return max(-128, min(127, v))

M = 0.0123456                                      # (input scale x weight scale) / output scale
accs = range(-10000, 10001)                        # INT32 accumulators whose outputs land in INT8
exact = [sat8(math.floor(a * M + 0.5)) for a in accs]   # the float recipe, round half up

print(f"M = {M}")
print("m0 bits | m0         shift | M as stored      rel. error | outputs that differ from float | worst")
for bits in (4, 8, 12, 16, 24, 31):
    m0, s = to_m0_shift(M, bits)
    hw = [sat8((a * m0 + (1 << (s - 1))) >> s) for a in accs]
    diff = [abs(h - e) for h, e in zip(hw, exact)]
    bad = sum(d > 0 for d in diff)
    print(f"{bits:7d} | {m0:<10d} {s:5d} | {m0 / 2**s:.10f} {abs(m0 / 2**s - M) / M:10.1e} | "
          f"{bad:6d} of {len(exact)} ({100 * bad / len(exact):5.2f} %) | {max(diff)} LSB")

print()
for M2 in (1 / 128, 3 / 1024):
    m0, s = to_m0_shift(M2, 8)
    while m0 % 2 == 0 and s > 0: m0, s = m0 // 2, s - 1          # strip trailing zeros
    print(f"M = {M2:<10.7f} is exactly {m0} / 2^{s}" + ("  -> a pure shift, no multiplier" if m0 == 1 else "  -> a tiny multiply, then a shift"))
```

```text
M = 0.0123456
m0 bits | m0         shift | M as stored      rel. error | outputs that differ from float | worst
      4 | 13            10 | 0.0126953125    2.8e-02 |  17141 of 20001 (85.70 %) | 4 LSB
      8 | 202           14 | 0.0123291016    1.3e-03 |   1645 of 20001 ( 8.22 %) | 1 LSB
     12 | 3236          18 | 0.0123443604    1.0e-04 |    130 of 20001 ( 0.65 %) | 1 LSB
     16 | 51781         22 | 0.0123455524    3.9e-06 |      0 of 20001 ( 0.00 %) | 0 LSB
     24 | 13255987      30 | 0.0123455999    4.7e-09 |      0 of 20001 ( 0.00 %) | 0 LSB
     31 | 1696766344    37 | 0.0123456000    9.5e-12 |      0 of 20001 ( 0.00 %) | 0 LSB

M = 0.0078125  is exactly 1 / 2^7  -> a pure shift, no multiplier
M = 0.0029297  is exactly 3 / 2^10  -> a tiny multiply, then a shift
```

With a 4-bit m₀, M is stored 2.8 % too large and 86 % of the outputs are wrong, by up to 4 <span class="term" data-t="lsb">LSB</span>. With 8 bits, 8 % are off by one; with 12 bits, under 1 %; from 16 bits on, none of these 20,001 outputs differ from the float formula. Real requantizers use 31-bit m₀ (gemmlowp and TensorFlow Lite do, and so do many NPUs) so that M is never the source of a mismatch. The multiplier then costs real area, so designers share one per output lane, not one per MAC.

The last two lines show the cheap special cases. If M is exactly a power of two, m₀ is 1 and the whole scale is a fixed shift: no multiplier at all. If M is a small integer over a power of two, the multiplier is tiny. This is why NPUs either offer power-of-two scales or take m₀ and s as a pair from a register: the "scale and shift" fields you see in NPU documentation.

<div class="callout ml"><span class="ct">ML brain</span>When your quantizer exports a scale, the compiler turns it into exactly this (m₀, s) pair. TensorFlow Lite's <code>QuantizeMultiplier</code> does it in software for every layer. Power-of-two scales (some QAT recipes force them) make the requantizer a shifter. Per-channel scales need one (m₀, s) pair per output channel, stored next to the requantizer. And if the hardware's m₀ is narrower than 31 bits, your QM should round M the same way, or it will disagree with the chip before a single MAC runs.</div>

## Key Takeaways

- `x << k` multiplies by 2ᵏ and drops the top bits if they don't fit; `x >> k` divides by 2ᵏ and drops the low bits, so it rounds towards −∞.
- A logical right shift fills with zeros (unsigned); an arithmetic one copies the sign bit (signed). Using the wrong one turns −100 / 4 into +39.
- Round to nearest by adding 2ˢ⁻¹ before shifting by s: one adder. Floor, truncation and round-half-up don't all agree on eight of the ten small inputs tried here.
- In Verilog, `>>>` is arithmetic only if the whole expression is signed; one unsigned operand silently makes it logical. In C, right-shifting a negative value is implementation-defined; C++20 made it arithmetic.
- A shift by a constant is free wiring (0 GE measured). A run-time shift needs a barrel shifter, n log₂ n muxes (64 GE at 8 bits), still far below a multiplier (898 GE).
- Every real-valued scale becomes y = (acc × m₀ + 2ˢ⁻¹) >> s with saturation. m₀ needs about 16 bits before outputs stop changing in this example; real designs use 31. A power-of-two scale needs no multiplier at all.

## Check Yourself

<details class="check"><summary>What does −13 &gt;&gt; 2 give with an arithmetic shift, and with round-half-up?</summary><p>−13 / 4 = −3.25. The shift floors to −4. Adding half first gives (−13 + 2) &gt;&gt; 2 = −11 &gt;&gt; 2 = −3, the nearest integer.</p></details>
<details class="check"><summary>A designer writes <code>y = (acc + bias) &gt;&gt;&gt; 7;</code> with <code>acc</code> signed and <code>bias</code> declared as a plain <code>reg [31:0]</code>. What goes wrong?</summary><p>The unsigned <code>bias</code> makes the whole expression unsigned, so <code>&gt;&gt;&gt;</code> shifts in zeros. Every negative result becomes a huge positive number. Declare <code>bias</code> signed or wrap it in <code>$signed()</code>.</p></details>
<details class="check"><summary>Why does a 32-bit barrel shifter need 160 two-way muxes?</summary><p>It needs log₂ 32 = 5 layers (shifts by 1, 2, 4, 8 and 16), and each layer has one mux per bit: 5 × 32 = 160.</p></details>
<details class="check"><summary>M = 0.75. What is the cheapest exact (m₀, s)?</summary><p>0.75 = 3 / 4, so m₀ = 3 and s = 2: y = (acc × 3 + 2) &gt;&gt; 2. Multiplying by 3 is itself just acc + (acc &lt;&lt; 1), one adder.</p></details>
<details class="check"><summary>Your QM multiplies by the float M, but the chip uses a 12-bit m₀. Roughly how often will they disagree on this chapter's example?</summary><p>On about 0.65 % of outputs, by one LSB, purely because the stored M differs from the true one. Either the QM uses the same m₀ and shift, or the chip widens m₀ (16 bits removes the disagreement here, and 31 bits is standard).</p></details>

## References

| Source | Author / Org, Year | Link | What this chapter takes from it |
|---|---|---|---|
| IEEE 1800-2023 SystemVerilog | IEEE, 2024 | [standards.ieee.org/ieee/1800/7743](https://standards.ieee.org/ieee/1800/7743/) | `>>` logical, `>>>` arithmetic on signed operands; expression signedness rules |
| ISO/IEC 9899:2018 (C17), §6.5.7 Bitwise shift operators | ISO/IEC, 2018 | [iso.org/standard/74528.html](https://www.iso.org/standard/74528.html) | Right shift of a negative value is implementation-defined |
| P0907R4: Signed Integers are Two's Complement | Bastien, 2018 (adopted for C++20) | [open-std.org/jtc1/sc22/wg21/docs/papers/2018/p0907r4.html](https://www.open-std.org/jtc1/sc22/wg21/docs/papers/2018/p0907r4.html) | C++20 defines right shift of negative values as arithmetic |
| Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference | Jacob et al., CVPR 2018 | arXiv:1712.05877 | M written as an integer multiplier and a shift |
| gemmlowp | Google | [github.com/google/gemmlowp](https://github.com/google/gemmlowp) | 31-bit fixed-point multipliers and rounding right shifts |
| TensorFlow Lite `QuantizeMultiplier` | Google | [github.com/tensorflow/tensorflow](https://github.com/tensorflow/tensorflow/blob/master/tensorflow/lite/kernels/internal/quantization_util.cc) | Turning a float scale into (m₀, shift) per layer |
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Shifters and the barrel shifter |
| Yosys · Icarus Verilog | open source | [github.com/YosysHQ/yosys](https://github.com/YosysHQ/yosys) · [github.com/steveicarus/iverilog](https://github.com/steveicarus/iverilog) | Synthesized and counted the shifters; simulated the Verilog shift semantics |
| Fixed-point the way silicon does it (this guide, Chapter 11) | divine-benevolence, 2026 | [11_fixed_point](11_fixed_point.md) | Rounding modes, their gate costs, and gemmlowp-style requantization |
