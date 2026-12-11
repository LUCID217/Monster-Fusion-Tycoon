# Faux 3D: one depth system (brief 091)

Monster Fusion's art is flat 2D vinyl. "Faux 3D" adds depth around it without new art: gradients, edges and shadows, moved only by `transform` and `opacity`. The showcase card (brief 090) and the menus (brief 091) share one set of tokens, so everything is lit the same way.

## The light
- **One light, from the top left.** A raised surface is lighter at its top left and shades towards its bottom right (`--light-angle: 165deg`), with a thin lit lip along its top (`--light-hi`, an inset 1 px highlight).
- **An edge below, a hair to the right.** A solid offset shadow, no blur: `--depth-edge-x` (1 px) right, `--depth-edge` (4 px) down for panels, windows and the card; `--depth-edge-sm` (3 px) for buttons, tabs and chips.
- **A soft shadow down and right.** `--depth-shadow` for panels, `--depth-shadow-lg` for windows; plum (`--depth-shadow-rgb`), like the art outline.
- **The tab bar** sits at the bottom of the screen and is lit from above, so its lip is on top and its shadow falls up onto the page.

## Tokens (`:root` in `css/style.css`)
| Token | Value | Used for |
|---|---|---|
| `--light-angle` | 165deg | every depth gradient, and the card's face |
| `--light-hi` / `--light-lo` | white 90% / warm 7% | the lit lip / the shaded end |
| `--depth-edge` / `--depth-edge-sm` / `--depth-edge-x` | 4 / 3 / 1 px | edge thickness (panels, windows, card / buttons, tabs, chips) and its lean right |
| `--depth-edge-color` / `--depth-edge-accent` / `--depth-edge-tab` | cream / deep violet / light violet | the edge of a cream surface / a primary button / the open tab and the Ring rope |
| `--surface-lo` / `--card-lo` | plain colours | the shaded end of a white panel / a cream card (no `color-mix`: it is newer than the Chrome 89 floor) |
| `--depth-shadow` / `--depth-shadow-lg` / `--depth-shadow-rgb` | | soft shadows |
| `--depth-press-ms` / `--depth-lift-ms` | 90 / 160 ms | a button pressing down / a tab rising, a window arriving |

## Where it applies
Scoped to `html.faux3d`, set at boot by `applyLook()` (ui.js) from **`CONFIG.ui.faux3d`** (on). Set it to `false` and the flat look comes back everywhere: one line.
- **Panels** (`.section`, shop items, objectives, the menu): raised, with an edge and soft shadow. Panels inside a window sit one step flatter.
- **Windows** (`#modal`): raised higher, and rise into place (`depth-rise`, transform only).
- **Primary buttons:** stand on a 3 px edge; a tap presses them down onto it (`translate`), and they come back up on release.
- **Currency bar:** an opaque raised strip (its old `backdrop-filter: blur` is switched off) with raised coin, essence and relic chips.
- **Tab bar:** raised, lit from above; the open tab stands up as a raised key; a pressed tab goes down.
- **The Ring:** the fight sits on a sunken floor framed by a raised rope edge; the fighters stand raised on it; the Ring screen's first panel carries the rope colour.
- **The shop:** its items are raised like panels (the eggs' Buy button presses down).
- **The card:** its edge rests below it and a hair to the right, so a still card is lit like the menus; tilting moves the edge as before (brief 090).
- **Not here:** habitats (brief 092 makes them islands), new art, balance.

## Rules
- Only `transform` and `opacity` animate. Edges and shadows change instantly (a press swaps them in one frame) and never transition.
- No blur filter, no `backdrop-filter`, no static `will-change`; nothing runs per frame.
- Under `prefers-reduced-motion` nothing animates: the depth stays, still (no window rise, no button or tab transition).
- A test reads the marked block (`/* faux3d:start */` … `/* faux3d:end */`) and fails on blur, backdrop-filter, `color-mix`, `will-change`, or any transition or keyframe that isn't transform/opacity.

## Cost
Measured by `tools/measure_menus.cjs` on the shipped build, 390×844 at 3×, touch, CPU 4× slower (report 111): a tab switch's build and first painted frame are level with faux 3D off and on, and tapping through the tabs keeps 16.6 ms frames with none over 20 ms either way.
