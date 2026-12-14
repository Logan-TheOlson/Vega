# Figures

Vega draws figures from a fenced `figure` block (Insert → Figure). Each line is a GeoGebra-style command; the text is the source of truth. A line with a mistake shows a note under the figure, and the rest still draws.

## Using a figure

- Click out of the block to see the drawing, click in to edit.
- Scroll with two fingers (or the wheel) over a figure to pan it; Ctrl+wheel or pinch to zoom.
- Drag free points and the line in the text follows. In 3D, drag to turn the figure.
- A figure is as wide as the note and as tall as the note is wide, but never taller than what shows of the app.
- The grid is always uniform (one scale for both axes). The ranges on the `view:` line set where it starts, and a bigger area just shows more of the plane.

The bar at the top right (hover to see it) has the code button, the zoom (center on the origin, out, fit everything but functions in the view, back to the original view, in) and the lock. The lock holds the figure still so the page scrolls over it; it is written as `locked` on the view line.

## The list of elements

Over the left of each figure is a list with one row per command. The "Elements" button at the top left folds it (folded, it leaves only sliders).

**Working with rows**
- Edit a row to change the figure.
- Click its colored dot to hide or show it, press × to remove it.
- Rows stay in the order you wrote them.
- A row being edited shows how its command is written in a note over the list (it does not move the rows), and a wrong one says what is wrong in red under it.
- Typing a command name in a row suggests the matching commands. Tab fills it in with empty fields (their names shown lighter, commas already there), and Tab moves between them.

**Adding an element:** use the box at the bottom, "Add an Element".
- Focus it for a list of what can be added (Function, Point, Slider and every command), and type to search it.
- ↑ ↓ or Tab choose, Enter adds.
- A line typed with `=` or `(` is added as written.

**What each row shows**
- A little picture in the object's color and, under its text, what it works out to: a point's position, a segment's length, a circle's center, radius and area, an ellipse's axes and eccentricity, a polygon's area and perimeter. These follow the object as you drag it.
- Equations show as math until you click them. They may be typed as LaTeX or with braces (`f(x) = \frac{x^{2}}{4}`, `g(x) = 2x/3^{5}`). A formula that cannot be drawn still shows as math with the error under it, and your snippets expand as you type in an equation.
- A slider line (`a = Slider(0, 3, 1)`) turns into a draggable slider in the list; click its name to edit the line.
- Points, segments, circles and the other shapes show their arguments as labeled fields you can edit, grouped by meaning (`Circle: Position (x, y) Radius (r)`, `Segment: From … To …`; ↑ ↓ step a number). Click the name for the raw line.

**Writing points:** a point can be written where it is used, as `(x, y)`: `Segment((0, 0), (1, 1))`, `Circle((1, 2), 3)`, `Circle(1, 2, 3)` for a center and radius, or `Segment(0, 0, 1, 1)` with plain numbers. Slider names work as coordinates, as in `Circle(a, b, 1)`, and the fields offer the figure's point names.

**Groups**
- Make your own groups with the folder button (or a `# Name` line).
- Rename a group by typing in its heading, and fold it with its arrow.
- Drag rows by their grip onto a heading, or between rows, to move them in. Dragging a heading takes its group along.

## Settings, view and commands

Settings go after a command in braces: `{color=red, dashed, width=3, size=5, fill=blue, nolabel, hidden, name="legend text"}`. The first line may be `view: -6..6, -6..6, equal, title="…", xlabel="…", ylabel="…", legend`.

**Commands:** `f(x) = …`, `y = …`, `(x, y)`, `Slider`, `Segment`, `Line`, `Ray`, `Vector`, `Circle`, `Polygon`, `Midpoint`, `Perpendicular`, `Parallel`, `Intersect`, `Angle`, `Bisector`, `Glider`, `Curve`, `Text`, `Scatter`, `Plot`, `Bars`, `Histogram`, `Fill`, `Riemann`; in 3D also `z = f(x, y)`, `Surface`, `ParamSurface`, `Curve3`, `Sphere`, `Plane`.

Examples:

A graph with two functions, a slider and a curve:

```figure
view: -6..6, -6..6
a = Slider(0, 3, 1)
f(x) = a*sin(x)
g(x) = x^2/4 - 2
Curve(2cos(t), 1.5sin(t), 0, 2pi)
```

Geometry you can drag (move A or B, the line in the file follows):

```figure
view: -2..8, -2..6, equal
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

Constructions, with colors and styles in braces (drag A, B or C; the glider slides round the circle):

```figure
view: -2..8, -2..6, equal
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
view: xlabel="time (s)", ylabel="height (m)", title="Measurements"
d = [(1, 2.1), (2, 3.9), (3, 6.2), (4, 7.8), (5, 10.1)]
Scatter(d) {name="data", color=red}
Plot(d) {name="line", color=blue, dashed}
```

A histogram, and bars from plain numbers:

```figure
view: title="Scores"
Histogram([1, 2, 2, 3, 3, 3, 4, 4, 5, 6, 6, 7, 7, 7, 7, 8], 5) {name="counts"}
```

```figure
view: -1..5, -1..5
f(x) = x^2/2 {name="f"}
Fill(f, 0, 2) {color=green}
Riemann(f, 6, 2, 3.8)
```

3D: add `3d` and a third range to the view, then drag the figure to turn it.

```figure
view: 3d, -3..3, -3..3, -2..2
z = sin(x)*cos(y) {color=blue}
A = (1, 1, 1)
B = (-2, 1, 0.5)
s = Segment(A, B)
c = Sphere(A, 0.6) {color=green}
```

```figure
view: 3d, -3..3, -3..3, -3..3
ParamSurface(2cos(u)sin(v), 2sin(u)sin(v), 2cos(v), 0, 2pi, 0, pi) {color=orange}
Curve3(cos(t)*2.5, sin(t)*2.5, t/3, -6, 6) {color=red, width=4}
```
