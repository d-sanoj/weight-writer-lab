# Weight Writer Lab

**Write the weights. Watch the wave find the way out.**

An interactive lab where you set a small looped neural network's weights by
hand — nine weights, cell by cell — and watch its signal wave solve mazes.
No training, no server, no accounts, no API keys. Everything runs in the
browser, and mazes plus weights travel in the share link.

![Weight Writer Lab on desktop](assets/screenshot-desktop.png)

| Mobile |  |
| --- | --- |
| ![Weight Writer Lab on mobile](assets/screenshot-mobile.png) | The wave mid-spread, 18 loops in. |

## Honest label

This is an original, small, hand-written weight network built for this lab.
It is *inspired by* MBZUAI's Looped Weight-Space Programming research
(Dec 2026), where a model writes network weights directly instead of training
them. **This project does not run, copy, or reproduce that model.** The
"trained-style" preset is also just a preset with uneven weights — nothing is
trained anywhere in this repo.

## What you can do

- **Generate mazes** — 11×11 to 41×41, four difficulty levels (perfect maze to
  very open), seeded so the same seed always makes the same maze.
- **Write the nine weights** — a 3×3 grid where each weight says how much
  signal a cell accepts *from that neighbour*, plus gain, threshold, bias and
  retention controls.
- **Step, play, or run** the loops at your own speed and watch the wave spread
  from the goal; arrival-loop numbers can be shown on every cell.
- **Load presets** — correct hand-written weights, uneven weights, two broken
  sets, a diagonal-leak set, and a blank slate.
- **Paint local gains cell by cell** — boost a corridor or mute individual
  cells and see whether the wave finds another way.
- **Take the challenges** — fix broken weights and prove the fix on fresh
  mazes you have not seen. Progress is remembered in your browser.
- **Run the scoreboard** — your weights vs the uneven preset vs plain
  breadth-first search, on identical seeded batches of 20–200 mazes.
- **Share** — the copy-link button encodes seed, size, difficulty and weights
  in the URL. Weights also export/import as JSON.
- **Keyboard friendly** — focus the maze, move the inspection cursor with
  arrow keys, paint with Enter, play/pause with Space. Reduced-motion
  preferences slow the default playback.

## How it works, in plain words

Every free maze cell is one unit. The goal starts with a full signal; every
other cell starts silent; walls carry nothing. Each loop, every cell adds up
its neighbours' signals multiplied by the nine weights, amplifies the sum by
the gain, and keeps the strongest signal it has seen. The lab remembers the
loop when the wave first reached each cell. Walking from the start to
ever-earlier neighbours traces a path back to the goal — the network's answer
comes from arrival times, not from a separate pathfinding search.

Break the "from east" weight and the wave can never travel westward, so
nearly every maze fails. Add diagonal weights and signal leaks around wall
corners: fewer loops, slightly worse paths. Raise bias above zero and cells
light up with no wave at all.

## Measured results

Measured with the code in this repo (`evaluateBatch`, seed base `"batch"`,
braid 0.08 — the same batch reported in the blog post about this lab):

Presets on 100 mazes, 21×21:

| Preset | Solved | Avg loops | Avg path | Shortest possible |
| --- | ---: | ---: | ---: | ---: |
| Hand-written, correct | 100/100 | 51.0 | 51.0 | 51.0 |
| Uneven (trained-style preset) | 100/100 | 45.9 | 51.0 | 51.0 |
| Diagonal leak | 100/100 | 40.5 | 51.0 | 51.0 |
| Broken: deaf from the east | 0/100 | — | — | — |
| Broken: negative from the south | 0/100 | — | — | — |
| Blank slate | 0/100 | — | — | — |

Correct preset by maze size, 50 mazes each: 11×11 → 50/50 (21.3 avg loops),
15×15 → 50/50 (35.7), 21×21 → 50/50 (49.1), 31×31 → 50/50 (76.4),
41×41 → 50/50 (106.7). The correct weights find a shortest path, because the
wave arrives one cell per loop in every direction equally.

## Run it locally

No build step and no dependencies. Any static file server works:

```sh
python3 -m http.server 4173
# then open http://127.0.0.1:4173/
```

or `npm run serve`. Opening `index.html` directly from disk also works in
most browsers, but a local server is the reliable route for ES modules.

## Test

```sh
npm test
```

Ten tests on Node's built-in test runner: seed determinism, maze solvability,
correct/broken/blank preset behaviour, path validity, painted-cell muting,
step-vs-run equivalence, and share-link round-tripping. CI runs the same
command on every push and pull request.

## Deploy

It is a plain static site. On Cloudflare Pages: connect the repo, no build
command, output directory `/` (the repo root). Netlify, GitHub Pages, or any
static host work the same way.

## Project structure

Static MVC, adapted to the browser:

```
index.html                  page structure and copy
app/
  model/
    rng.js                  seeded random numbers
    maze.js                 maze generation + plain breadth-first search
    network.js              the looped weight network, presets, challenges, batches
  view/
    render.js               canvas drawing (maze, wave heat, path, markers)
  controller/
    main.js                 wiring: controls, playback, painting, scoreboard, share links
  styles/
    main.css                dark palette, Josefin Sans, responsive layout
assets/
  fonts/                    bundled Josefin Sans (SIL OFL 1.1)
  screenshot-desktop.png
  screenshot-mobile.png
tests/
  lab.test.js
.github/workflows/ci.yml
```

No external CDN dependencies: the font is bundled, and all code is local.

## License

MIT — see [LICENSE](LICENSE). The bundled Josefin Sans font is under the
SIL Open Font License 1.1.
