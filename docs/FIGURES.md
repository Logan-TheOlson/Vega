# Figures

Vega draws figures from a fenced `figure` block (Insert → Figure). Each line is a GeoGebra-style command; the text is the source of truth. Scroll with two fingers (or the wheel) over a figure to pan it, Ctrl+wheel or pinch to zoom, or use the buttons at its bottom right (centre on the points, zoom, back to the original view, and a lock that holds the figure still so the page scrolls over it; the lock is written as `locked` on the view line). Click out of the block to see the drawing, click in to edit. Drag free points and the line in the text follows; drag the grip under a figure to resize it; in 3D, drag to turn it.

Beside each figure is a list with one row per command: edit a row to change the figure, click its coloured dot to hide or show it, press × to remove it, or type in the empty row at the bottom to add one (the list icon in the tools hides it). The tools along the top of a figure (hover to see them) write the commands for you: pick Point, Segment, Line, Circle, Polygon or Midpoint and click the board (click an existing point to use it; for a polygon click the first point again to close), or press f(x) and type a formula. Ctrl+Z undoes what a tool added.

Settings go after a command in braces: `{color=red, dashed, width=3, size=5, fill=blue, nolabel, hidden, name="legend text"}`. A line with a mistake shows a note under the figure and the rest still draws. The first line may be `view: -6..6, -4..4, h=320, equal, title="…", xlabel="…", ylabel="…", legend`.

**Commands:** `f(x) = …`, `y = …`, `(x, y)`, `Slider`, `Segment`, `Line`, `Ray`, `Vector`, `Circle`, `Polygon`, `Midpoint`, `Perpendicular`, `Parallel`, `Intersect`, `Angle`, `Bisector`, `Glider`, `Curve`, `Text`, `Scatter`, `Plot`, `Bars`, `Histogram`, `Fill`, `Riemann`; in 3D also `z = f(x, y)`, `Surface`, `ParamSurface`, `Curve3`, `Sphere`, `Plane`.

Examples:

A graph with two functions, a slider and a curve:

```figure
view: -6..6, -4..4, h=320
a = Slider(0, 3, 1)
f(x) = a*sin(x)
g(x) = x^2/4 - 2
Curve(2cos(t), 1.5sin(t), 0, 2pi)
```

Geometry you can drag (move A or B, the line in the file follows):

```figure
view: -2..8, -2..6, h=300, equal
A = (1, 1)
B = (6, 1)
C = (3, 4.5)
t = Polygon(A, B, C)
M = Midpoint(A, B)
c = Circle(M, A)
v = Vector(M, C)
Text(5, 5, "$a^2 + b^2 = c^2$")
```

A figure with a mistake shows the problem and still draws the rest:

```figure
A = (1, 2)
s = Segment(A, Z)
f(x) = x^2
```

Constructions, with colours and styles in braces (drag A, B or C; the glider slides round the circle):

```figure
view: -2..8, -2..6, h=320, equal
A = (0, 0) {color=red}
B = (6, 0)
C = (2, 4)
s = Segment(A, B) {width=3}
p = Perpendicular(C, s) {dashed, color=gray}
q = Parallel(C, s) {color=green}
X = Intersect(p, s)
c = Circle(C, X) {color=purple, fill=purple}
a = Angle(A, B, C)
b = Bisector(A, B, C) {color=orange}
G = Glider(c)
t = Polygon(A, B, C) {color=blue}
```

Plotting data, with labels, a legend and a title (no ranges given, so it fits itself to the data):

```figure
view: xlabel="time (s)", ylabel="height (m)", title="Measurements", h=320
d = [(1, 2.1), (2, 3.9), (3, 6.2), (4, 7.8), (5, 10.1)]
Scatter(d) {name="data", color=red}
Plot(d) {name="line", color=blue, dashed}
```

A histogram, and bars from plain numbers:

```figure
view: title="Scores", h=260
Histogram([1, 2, 2, 3, 3, 3, 4, 4, 5, 6, 6, 7, 7, 7, 7, 8], 5) {name="counts"}
```

```figure
view: -1..5, -1..5, h=280
f(x) = x^2/2 {name="f"}
Fill(f, 0, 2) {color=green}
Riemann(f, 6, 2, 3.8)
```

3D: add `3d` and a third range to the view, then drag the figure to turn it.

```figure
view: 3d, -3..3, -3..3, -2..2, h=380
z = sin(x)*cos(y) {color=blue}
A = (1, 1, 1)
B = (-2, 1, 0.5)
s = Segment(A, B)
c = Sphere(A, 0.6) {color=green}
```

```figure
view: 3d, -3..3, -3..3, -3..3, h=340
ParamSurface(2cos(u)sin(v), 2sin(u)sin(v), 2cos(v), 0, 2pi, 0, pi) {color=orange}
Curve3(cos(t)*2.5, sin(t)*2.5, t/3, -6, 6) {color=red, width=4}
```
