# Vega test note

A note to paste into Vega to check the formatting, math and figures (the figures need the Figure module installed). #testing

## Text

Plain text with **bold**, *italic*, ***both***, ~~strikethrough~~, `inline code` and a [link](https://example.com).

> A block quote.
> It runs over two lines.

---

### Lists

- First
- Second
  - Nested
  - Nested again
- Third

1. One
2. Two
3. Three

- [ ] An open task
- [x] A finished task

### Table

| Name   | Value | Note        |
| ------ | ----- | ----------- |
| alpha  | 1     | the first   |
| beta   | 2     | the second  |
| gamma  | 3     | the third   |

### Code

```python
def fib(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a
```

## Math

Inline: $e^{i\pi} + 1 = 0$, and $\frac{a}{b} + \sqrt{x^2 + y^2}$.

Display:

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

$$
\sum_{n=1}^{\infty} \frac{1}{n^2} = \frac{\pi^2}{6}, \qquad
\begin{pmatrix} a & b \\ c & d \end{pmatrix}
\begin{pmatrix} x \\ y \end{pmatrix}
$$

## Figures

A function:

```figure
view: -6..6, -4..4
f(x) = sin(x)
g(x) = x^2/4
```

Points, a segment and a circle:

```figure
view: -6..6, -4..4
A = (0, 0)
B = (3, 2)
Segment(A, B)
Circle(A, B)
M = Midpoint(A, B)
```

A circle moved by sliders, with a formula in braces:

```figure
view: -6..6, -4..4
a = Slider(-3, 3, 1, 0.1)
b = Slider(-3, 3, 1, 0.1)
Circle(a, b, 1)
h(x) = 2x/3^{2}
```

## Checklist

- Headings, lists, table and code render
- Inline and display math render
- Each figure draws, and the sliders move the circle
- The Elements button folds the list; the add box offers Function, Point, Slider and commands
