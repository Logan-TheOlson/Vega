# Vega feature tour

A test note with every kind of thing a note can hold. Scroll through it to see how each looks.

## Text styles

Plain text with **bold**, *italic*, ***bold italic***, ~~strikethrough~~, <u>underline</u>, `inline code`, and a [link to the web](https://example.com).

<span style="color:#e5484d">Red text</span>, <span style="color:#3e63dd">blue text</span>, <span style="background-color:#ffe066">highlighted text</span>, <span style="font-size:22px">bigger text</span>, <span style="font-size:12px">smaller text</span>, <span style="font-family:Georgia">a serif font</span>.

Centered line <!--center-->

Right-aligned line <!--right-->

### Heading three
#### Heading four

> A block quote, for something worth setting apart.
> It can run over a few lines.

---

## Lists

- Bullet one
- Bullet two
  - Nested bullet
  - Another nested bullet
- Bullet three

1. First
2. Second
3. Third

- [ ] An open task
- [x] A finished task
- [ ] Another open task

## Math

Inline math like $x^2 + y^2 = z^2$ sits in a sentence, and a display equation stands alone:

$$\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}$$

$$\nabla \times \vec{B} = \mu_0 \vec{J} + \mu_0 \varepsilon_0 \frac{\partial \vec{E}}{\partial t}$$

A matrix: $\begin{pmatrix} a & b \\ c & d \end{pmatrix}$ and chemistry: $\ce{2H2 + O2 -> 2H2O}$.

## Table

| Quantity | Symbol | Unit |
| --- | --- | --- |
| Force | F | newton |
| Energy | E | joule |
| Charge | q | coulomb |

## Code

```python
def fib(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a
```

## Sketch blocks

A sketch you can draw on (hover it for the tools; the bottom edge sets its height; pinch or Ctrl+scroll zooms; two-finger scroll moves the view):

```sketch
{"h":260,"s":[{"c":"accent","w":2.2,"p":[40,200,120,60,200,200,40,200]},{"c":"#4169e1","w":2.2,"p":[260,60,260,200,420,200,420,60,260,60]},{"c":"#2da36f","w":2.2,"p":[470,210,470,130.0,478,144.84423755527138,486,158.76553231625218,494,170.89832560140005,502,180.4882590884738,510,186.93907716133518,518,189.84969919624325,526,189.0391568124362,534,184.5578456095409,542,176.68439181327528,550,165.9083286462374,558,152.8996595231399,566,138.46720048359202,574,123.5082919281935,582,108.95300633862281,590,95.70632087545937,598,84.5918502815243,606,76.300638506285,614,71.34819294009418,622,70.04243266147732,630,72.46454352021169,638,78.46393039440449,646,87.66758046577648,654,99.5032553500445,662,113.23507010806445,670,128.0092470071466,678,142.90719928526892,686,157.00264442683707,694,169.41919592312735,702,179.38485274069032,710,186.27999860648433,718,189.67592674667057,726,189.3614947974029,734,185.35625261436041,742,177.9092267574094,750,167.48343722525155,758,154.7271091145054,766,140.433369122826,774,125.49093277229144,782,110.82884838266358,790,97.35873334663782]},{"c":"text","w":2.2,"p":[300,120,380,150,300,150,380,120]}]}
```

A locked sketch, which just displays (the page scrolls over it):

```sketch
{"h":140,"lock":true,"s":[{"c":"text","w":2.2,"p":[30,100,90,40,150,100,210,40,270,100,330,40]}]}
```

## Marks on text

These words carry a highlight, an underline and a circle (drawn with the pen button, "Mark up the text"): the quick brown fox jumps over the lazy dog.

The end.

<!-- vega-ink
{"v":1,"marks":[{"kind":"hl","color":"#ffe066","from":3204,"to":3219,"text":"quick brown fox"},{"kind":"ul","color":"accent","from":3220,"to":3230,"text":"jumps over"},{"kind":"circle","color":"#e5484d","from":3235,"to":3243,"text":"lazy dog"}]}
-->
