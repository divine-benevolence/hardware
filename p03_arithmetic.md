---
title: "Step 3 — Arithmetic: Adders, Multipliers & the MAC"
description: "Pathway step 3. Numbers written in binary, bit-width, two's complement for negative numbers, overflow, the full adder and the ripple-carry adder, shifts (free when the amount is fixed, a barrel shifter when it is not), the array multiplier whose size grows with the square of the bit-width, and the multiply-accumulate (MAC) that every neural network reduces to."
---

[← Back to Contents](./README.md)

# Arithmetic: Adders, Multipliers & the MAC

> **The one-sentence version:** Write numbers in binary and addition becomes a chain of identical five-gate circuits, one per bit. Multiplication becomes rows of AND gates plus rows of adders, so its size grows with the square of the bit-width. Multiply-then-add, the MAC, is the one operation every layer of your model reduces to.

{% include stepkit.html %}

Step 2 gave us <span class="term" data-t="logic-gate">gates</span> that compute on single <span class="term" data-t="bit">bits</span>, and <span class="term" data-t="combinational">combinational logic</span> to combine them into any function. Your model, though, computes with *numbers*. This step turns numbers into bits, and arithmetic into gates.

## Numbers in binary

We usually write numbers in base 10: each digit counts ones, tens, hundreds. A <dfn id="c-binary-number">binary number</dfn> uses base 2: each digit is a bit, and the digits count ones, twos, fours, eights, and so on, doubling each time. So `1011` in binary is 8 + 0 + 2 + 1 = 11.

How many bits a number has is its <dfn id="c-bit-width">bit-width</dfn>. With n bits you can write 2ⁿ different patterns: 8 bits give 256 patterns, which as plain counts cover 0 to 255. This is the "8" in INT8. On a chip, an 8-bit number is eight wires side by side, called a *bus*, one wire per bit.

Bit-width is a cost knob. Every extra bit is another wire and, as you are about to see, more gates in every circuit that touches it.

## Negative numbers: two's complement

Weights and activations can be negative. The standard trick for storing a sign is <dfn id="c-twos-complement">two's complement</dfn>: the top bit counts as **minus** its usual value. In 8 bits the top bit is worth −128 instead of +128, so the patterns cover −128 to +127.

- `00000001` = 1
- `01111111` = 127, the largest
- `11111111` = −128 + 127 = −1
- `10000000` = −128, the smallest

To negate a number, flip every bit and add 1. The real reason everyone uses this scheme is that **the same adder circuit adds signed and unsigned numbers**. The bits come out right either way; only the reading differs. That is also why INT8 runs from −128 to 127 rather than −127 to 127.

## When the answer doesn't fit: overflow

An 8-bit circuit produces 8 bits of result, because there are only 8 output wires. If the true answer needs more, the extra high bit simply falls off the end and the result **wraps around**. Read as unsigned, 200 + 100 gives 44 (300 − 256). Read as signed, 127 + 1 gives −128. This is <dfn id="c-overflow">overflow</dfn>, and plain binary hardware does nothing about it unless someone adds extra logic. Step 15 covers that logic, and the choice between wrapping and clamping becomes part of the hardware spec.

## The adder

Adding binary numbers works exactly like adding by hand: go column by column from the right, and when a column's total is 2 or 3, write the low bit and carry a 1 into the next column. One column has three inputs (a bit of each number plus the carry-in) and two outputs (the sum bit and the carry-out). The circuit for one column is a **full adder**:

- sum = a XOR b XOR carry-in (two XOR gates)
- carry-out = (a AND b) OR (carry-in AND (a XOR b)) (two ANDs and an OR, reusing one XOR)

That is five gates. Chain n full adders, each one's carry-out feeding the next one's carry-in, and you have an n-bit <dfn id="c-adder">adder</dfn>. This simple version is called a *ripple-carry* adder, because the carry has to ripple from the lowest bit to the highest.

<div class="lab" data-lab="gates" id="lab-gates"><noscript>Interactive full adder: toggle a, b and carry-in to see the sum and carry-out.</noscript></div>

<figure class="plate"><div class="fig" data-fig="ripple"><noscript>A 4-bit ripple-carry adder computing 6 + 7 = 13: four full adders, with carries passing from bit 0 to bit 3.</noscript></div><figcaption><b>Four full adders make a 4-bit adder.</b> The carry passes from right to left through every stage, so this adder's <span class="term" data-t="prop-delay">propagation delay</span> grows with its bit-width. Faster adders spend extra gates to work out carries in parallel.</figcaption></figure>

Here is the same thing in Python, written gate by gate, and checked against Python's own `+` for every pair of 8-bit numbers:

```python
# Binary numbers, two's complement and a ripple-carry adder built from gates
def full_adder(a, b, cin):
    s = a ^ b ^ cin                      # two XOR gates
    cout = (a & b) | (cin & (a ^ b))     # two AND gates and an OR (reusing a ^ b)
    return s, cout

def ripple_add(x, y, n=8):
    """Add two n-bit codes with n full adders and keep n bits, like the hardware."""
    carry, out = 0, 0
    for i in range(n):
        s, carry = full_adder((x >> i) & 1, (y >> i) & 1, carry)
        out |= s << i
    return out, carry

def signed(code, n=8):                   # two's complement: the top bit weighs -2**(n-1)
    return code - (1 << n) if code >> (n - 1) else code

for v in (11, 100, 255):
    print(f"{v:4d} = 0b{v:08b}")
print("-1 is stored as", f"0b{(-1) & 0xFF:08b}", "  -128 as", f"0b{(-128) & 0xFF:08b}")

# exhaustive check: the gate-level adder agrees with + for all 65,536 pairs of 8-bit codes
ok = all(ripple_add(x, y)[0] == (x + y) % 256 for x in range(256) for y in range(256))
print("ripple adder == (x + y) mod 256 for every 8-bit pair:", ok)

for x, y in ((127, 1), (200, 100), ((-5) & 0xFF, 3)):
    s, c = ripple_add(x, y)
    print(f"codes {x:3d} + {y:3d} -> {s:3d}   as signed: {signed(x):4d} + {signed(y):2d} = {signed(s):4d}   carry out {c}")

# gates in an n-bit array multiplier: n*n ANDs for the partial products + n*(n-1) full adders (5 gates each)
for n in (4, 8, 16):
    ands, fas = n * n, n * (n - 1)
    print(f"{n:2d}-bit multiplier: {ands:3d} AND + {fas:3d} full adders = {ands + 5 * fas:5d} simple gates")
```

```text
  11 = 0b00001011
 100 = 0b01100100
 255 = 0b11111111
-1 is stored as 0b11111111   -128 as 0b10000000
ripple adder == (x + y) mod 256 for every 8-bit pair: True
codes 127 +   1 -> 128   as signed:  127 +  1 = -128   carry out 0
codes 200 + 100 ->  44   as signed:  -56 + 100 =   44   carry out 1
codes 251 +   3 -> 254   as signed:   -5 +  3 =   -2   carry out 0
 4-bit multiplier:  16 AND +  12 full adders =    76 simple gates
 8-bit multiplier:  64 AND +  56 full adders =   344 simple gates
16-bit multiplier: 256 AND + 240 full adders =  1456 simple gates
```

Notice the third sum: the codes 251 + 3 give 254, which is correct as unsigned and also correct as signed (−5 + 3 = −2). One adder, two readings. Try the same cases yourself:

<div class="lab" data-lab="binary" id="lab-binary"><noscript>Interactive 8-bit adder: flip bits of A and B and see unsigned and signed sums, carries and overflow.</noscript></div>

## Shifts: multiplying and dividing by moving wires

In decimal, multiplying by 10 moves every digit one place left and puts a 0 on the end. Binary has the same trick for 2. A <dfn id="c-shift">shift</dfn> moves every bit of a number k places left or right. Shifting **left** by k multiplies by 2ᵏ, and zeros fill the vacated places at the right. Shifting **right** by k divides by 2ᵏ, and the k lowest bits fall off the end and are lost. Python, C and Verilog all write the two directions as `x << k` and `x >> k`.

Two details turn this from a party trick into something you have to get right.

- **What enters at the left on a right shift.** A *logical* shift brings in zeros. That is right for unsigned numbers and wrong for negative two's-complement ones: −100 shifted right by 2 that way comes out as +39. An *arithmetic* shift copies the sign bit into the vacated places instead, and gives −25, which is −100 ÷ 4. Python's `>>` on integers is arithmetic. Verilog has both: `>>` is always logical, and `>>>` is arithmetic when the value is signed.
- **Which way it rounds.** The bits that fall off are thrown away, so a right shift always rounds **down**, towards −∞: 13 >> 2 is 3 (13 ÷ 4 = 3.25), and −5 >> 2 is −2 (−5 ÷ 4 = −1.25). To get the *nearest* integer instead, add half the divisor first: (−5 + 2) >> 2 = −1. That one extra adder is how hardware rounds.

The surprise is the cost. Shifting by a **fixed** amount needs no gates at all: output bit i is simply a wire from input bit i + k. Shifting by an amount that is only known while the chip runs needs real logic, a <dfn id="c-barrel-shifter">barrel shifter</dfn>: log₂ n layers of <span class="term" data-t="mux">multiplexers</span>, where the first layer shifts by 1 or doesn't, the next by 2 or doesn't, the next by 4, and so on. Every amount from 0 to n − 1 is some combination of those layers, and the bits of the amount pick the combination.

<figure class="plate"><div class="fig" data-fig="shifts"><noscript>An 8-bit value shifted right by two: a logical shift fills the left with zeros, an arithmetic shift copies the sign bit, and the two lowest bits fall off.</noscript></div><figcaption><b>A shift is a re-wiring.</b> Pick logical or arithmetic and the amount. The bits slide over; the vacated places fill with zeros or with copies of the sign bit, and whatever slides off the right is gone. That loss is the rounding.</figcaption></figure>

Here are both kinds of right shift on −100, the rounding trick, and a barrel shifter built from two-way muxes and checked against `>>` for every 8-bit value and every amount:

```python
# Shifts: << multiplies by 2**k, >> divides by 2**k and rounds down; a barrel shifter built from muxes
def signed(code, n=8):                     # read an n-bit code as two's complement
    return code - (1 << n) if code >> (n - 1) else code

for k in (1, 2, 3):
    print(f"13 << {k} = {13 << k:3d} (13 * {2**k})     13 >> {k} = {13 >> k} (13 / {2**k} = {13 / 2**k})")

code = (-100) & 0xFF
logical = code >> 2                        # zeros come in from the left
arithmetic = (signed(code) >> 2) & 0xFF    # Python's >> copies the sign bit
print(f"-100 as 8 bits  0b{code:08b}")
print(f"logical    >> 2 0b{logical:08b} = {signed(logical):4d}")
print(f"arithmetic >> 2 0b{arithmetic:08b} = {signed(arithmetic):4d}")
print(f"-5 >> 2 = {-5 >> 2} (floor of {-5 / 4}),   (-5 + 2) >> 2 = {(-5 + 2) >> 2} (nearest)")

def mux(sel, a, b):                        # a two-way multiplexer: a when sel = 0, b when sel = 1
    return b if sel else a

def barrel_shift_right(code, amount, n=8):
    # arithmetic right shift as log2(n) layers of n muxes; layer j shifts by 2**j or passes through
    bits, layers, step = [(code >> i) & 1 for i in range(n)], 0, 1
    while step < n:
        sel = (amount >> layers) & 1
        bits = [mux(sel, bits[i], bits[min(i + step, n - 1)]) for i in range(n)]   # the top bit copies the sign
        layers, step = layers + 1, step * 2
    return sum(b << i for i, b in enumerate(bits)), layers * n

ok = all(barrel_shift_right(c, a)[0] == (signed(c) >> a) & 0xFF for c in range(256) for a in range(8))
print("barrel shifter == >> for all 256 values x 8 amounts:", ok, "  using", barrel_shift_right(0, 0)[1], "two-way muxes")
```

```text
13 << 1 =  26 (13 * 2)     13 >> 1 = 6 (13 / 2 = 6.5)
13 << 2 =  52 (13 * 4)     13 >> 2 = 3 (13 / 4 = 3.25)
13 << 3 = 104 (13 * 8)     13 >> 3 = 1 (13 / 8 = 1.625)
-100 as 8 bits  0b10011100
logical    >> 2 0b00100111 =   39
arithmetic >> 2 0b11100111 =  -25
-5 >> 2 = -2 (floor of -1.25),   (-5 + 2) >> 2 = -1 (nearest)
barrel shifter == >> for all 256 values x 8 amounts: True   using 24 two-way muxes
```

A shift is also how hardware multiplies by a fraction. To compute x × 0.75 with integers only, multiply by 3 and shift right by 2: (x × 3) >> 2. Step 15 uses exactly this pattern, an integer multiply followed by a shift, to rescale every result of a quantized layer.

<div class="callout ml"><span class="ct">ML brain</span>Power-of-two scales are a gift to the hardware: multiplying by 2⁻⁷ is a fixed right shift by 7, which costs only wires. A scale that is an arbitrary float costs a small multiplier per output. And if the shift amount changes from layer to layer, the chip needs a barrel shifter: a few dozen muxes at 8 bits. That isn't free, but it is far smaller than a multiplier.</div>

## The multiplier

Binary long multiplication is simpler than decimal because each digit is 0 or 1. To multiply a by b, take a copy of a for every 1-bit in b, shifted into that bit's position, and add the copies up. Each shifted copy is a **partial product**, and making one bit of it takes a single AND gate (a's bit AND b's bit).

So an n-bit <dfn id="c-multiplier">multiplier</dfn> needs n × n AND gates for the partial products, plus roughly n × (n − 1) full adders to sum the n rows. Its size grows with the **square** of the bit-width. Doubling the bit-width roughly quadruples the multiplier, as the printed counts show: 76 simple gates at 4 bits, 344 at 8 bits, 1,456 at 16 bits. An adder only doubles. The product of two n-bit numbers needs 2n bits to hold it, so an INT8 × INT8 product is 16 bits wide.

<figure class="plate"><div class="fig" data-fig="pparray"><noscript>An n-by-n grid of partial-product bits for a multiplier, versus a single row of n bits for an adder.</noscript></div><figcaption><b>n² versus n.</b> Slide the bit-width: the multiplier's partial products form an n × n grid, while an adder is a single row of n. This one picture is most of the hardware argument for quantization.</figcaption></figure>

<div class="callout ml"><span class="ct">ML brain</span>When you quantize weights from INT8 to INT4, the multipliers that consume them shrink about 4–4.5×, and the adders and wires about 2×. In the counts above, 344 → 76 simple gates for the multiplier. That's why bit-width is a hardware decision as much as an accuracy decision, and why the hardware team will ask you about it.</div>

## Multiply, then accumulate: the MAC

Look again at what a neural-network layer does. Each output of a `Linear` layer is a dot product, w₀x₀ + w₁x₁ + … + wₖ₋₁xₖ₋₁. Convolutions and attention are made of the same dot products. Hardware computes one the obvious way: multiply one pair, add the product to a running total, move on to the next pair.

That combined step, *total ← total + w × x*, is a **multiply-accumulate**, or <dfn id="c-mac">MAC</dfn>. In hardware it is a multiplier feeding an adder. It is the single most important circuit in an ML accelerator, and a `Linear` layer with `in` inputs and `out` outputs costs in × out MACs for every token or pixel it processes.

One thing is missing. The running total must be **kept** between one pair and the next. Combinational logic cannot keep anything: it forgets the moment its inputs change. The MAC needs memory, and memory needs a way to know *when* to remember. That is the next step.

<div class="recap"><span class="rk">So far</span>
<ol>
<li>A <b>binary number</b> writes a value in powers of two; its <b>bit-width</b> n allows 2ⁿ patterns.</li>
<li><b>Two's complement</b> stores negatives by giving the top bit a negative weight; the same adder works for both.</li>
<li><b>Overflow</b>: a result that needs more bits than it has wraps around.</li>
<li>An <b>adder</b> is a chain of five-gate full adders — size and delay grow with n.</li>
<li>A <b>shift</b> by k multiplies or divides by 2ᵏ; a right shift rounds down, and negative numbers need the arithmetic kind. A fixed shift is free wiring; a run-time amount needs a <b>barrel shifter</b> of log₂ n mux layers.</li>
<li>A <b>multiplier</b> is n² AND gates plus about n² full adders — size grows with n².</li>
<li>A <b>MAC</b> multiplies and adds to a running total — the atom of every layer.</li>
</ol></div>

## Checkpoint: now you can decode this

<div class="overheard"><span class="oh-k">Overheard in the design review</span><p class="oh-q">“Every <b data-t="mac">MAC</b> is one <b data-t="multiplier">multiplier</b> and one <b data-t="adder">adder</b>, and the multiplier grows with the square of the <b data-t="bit-width">bit-width</b> — so INT4 weights buy us a lot. Just remember it’s <b data-t="twos-complement">two’s complement</b>: in eight bits, 127 + 1 is an <b data-t="overflow">overflow</b> that wraps to −128, and the <b data-t="binary-number">binary</b> result won’t warn anyone. And keep the rescale a fixed <b data-t="shift">shift</b>: wires are free, but the moment the amount varies per layer we’re paying for a <b data-t="barrel-shifter">barrel shifter</b>.”</p><span class="oh-who">— an architect, pricing a lower-precision option</span></div>

## Key Takeaways

- Binary numbers use one bit per power of two; n bits give 2ⁿ values. Bit-width is both a range and a cost.
- Two's complement gives the top bit a negative weight, so INT8 covers −128 … 127 and one adder handles signed and unsigned numbers.
- Results that don't fit their bit-width overflow and wrap around silently.
- A full adder is five gates; n of them chained make an n-bit adder whose size and delay grow with n.
- A shift by k multiplies or divides by 2ᵏ. Right shifts round down; use the arithmetic kind for signed numbers, and add half the divisor first to round to nearest. A fixed shift costs only wires; a variable one needs a barrel shifter.
- A multiplier needs about n² ANDs and n² full adders, so INT8 → INT4 shrinks it about 4×.
- A MAC (total ← total + w·x) is the operation every layer reduces to, and it needs memory to keep its running total.

## Check Yourself

<details class="check"><summary>What is 0b00010110 in decimal?</summary><p>16 + 4 + 2 = 22.</p></details>
<details class="check"><summary>What is −1 in 8-bit two's complement, and why?</summary><p>11111111. The top bit is worth −128 and the other seven sum to 127, giving −1. Equivalently, flip the bits of 00000001 (giving 11111110) and add 1.</p></details>
<details class="check"><summary>An 8-bit adder adds 0b10000000 and 0b10000000. What comes out?</summary><p>00000000 with a carry-out of 1. As unsigned that is 128 + 128 = 256, which wraps to 0. As signed it is −128 + −128 = −256, also an overflow, which wraps to 0.</p></details>
<details class="check"><summary>What is −20 &gt;&gt; 3 with an arithmetic shift, and what does rounding to nearest give?</summary><p>−20 ÷ 8 = −2.5. The shift rounds down, giving −3. Adding half the divisor first gives (−20 + 4) &gt;&gt; 3 = −16 &gt;&gt; 3 = −2: the tie rounds upwards.</p></details>
<details class="check"><summary>Why does a shift by a constant cost no gates, while a shift by a variable amount does?</summary><p>With a constant amount, every output bit always comes from the same input bit, so the circuit is just wires. With a variable amount, each output bit has to choose between several inputs while the chip runs, and choosing takes multiplexers: log₂ n layers of them in a barrel shifter.</p></details>
<details class="check"><summary>Roughly how much smaller is a 4-bit multiplier than an 8-bit one, and why?</summary><p>About 4× (4.5× in the gate count above): the number of partial-product bits and of full adders both scale with n², and (8/4)² = 4.</p></details>
<details class="check"><summary>How many bits does the product of two INT8 numbers need?</summary><p>16 bits. Two n-bit numbers multiply to at most 2n bits.</p></details>

<div class="bridge"><span class="bk">Where this goes next</span>The MAC has to remember its running total from one multiply to the next, and gates can't remember. Step 4 builds memory out of gates with feedback, adds a <i>clock</i> that tells all the memory when to update, and gives the MAC its accumulator.</div>

## References

| Source | Author / Org, Year | Link | What this step takes from it |
|---|---|---|---|
| Digital Design and Computer Architecture, 2nd ed. | Harris & Harris, 2012 | ISBN 978-0123944245 | Binary and two's complement; full adders; ripple-carry and array multipliers |
| CMOS VLSI Design, 4th ed. | Weste & Harris, 2010 | ISBN 978-0321547743 | Adder and multiplier structures and their delay |
| IEEE 1800-2023 SystemVerilog | IEEE, 2024 | [standards.ieee.org/ieee/1800/7743](https://standards.ieee.org/ieee/1800/7743/) | `>>` is a logical shift and `>>>` an arithmetic one on signed values |
| Shifts and scales (this guide, Chapter 20) | divine-benevolence, 2026 | [20_shift_and_scale](20_shift_and_scale.md) | Shifts, rounding and the barrel shifter at reference depth, with measured gate counts |
| A Signed Binary Multiplication Technique | Booth, 1951 | doi:10.1093/qjmam/4.2.236 | How real multipliers reduce the number of partial products |
| Gate count & area (this guide, Chapter 7) | divine-benevolence, 2026 | [07_gate_count_and_area](07_gate_count_and_area.md) | Multiplier n² vs adder n scaling, measured with Yosys |
| Python 3 | Python Software Foundation | [python.org](https://www.python.org/) | Runs the gate-level adder check printed above |
