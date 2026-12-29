import { bfs, freeCellCount, generateMaze, indexOf, isFree, DIRECTIONS } from "./maze.js";

// A small looped weight network, written by hand for this lab.
// It is NOT the MBZUAI model from the Dec 28 post and does not run it.
// Every free maze cell is one unit. The same 3x3 set of weights is applied
// at every cell, loop after loop: a cell listens to its neighbours through
// the weights, so a signal wave spreads out from the goal. The loop number
// when the wave first reaches a cell is remembered; following smaller loop
// numbers from the start walks back to the goal.
//
// Kernel layout (row-major). Each weight means "signal arriving FROM that
// neighbour":  [ NW, N, NE,  W, self, E,  SW, S, SE ]

export const KERNEL_LABELS = [
  "from north-west", "from north", "from north-east",
  "from west", "itself", "from east",
  "from south-west", "from south", "from south-east",
];

export const DEFAULT_PARAMS = { gain: 1.8, threshold: 0.05, bias: 0, retention: 1 };

export const PRESETS = {
  correct: {
    label: "Hand-written, correct",
    note: "Equal signal from the four side neighbours, nothing from corners. The wave spreads one cell per loop.",
    weights: [0, 0.6, 0, 0.6, 0, 0.6, 0, 0.6, 0],
    params: { ...DEFAULT_PARAMS },
  },
  uneven: {
    label: "Uneven weights (trained-style preset)",
    note: "A preset with lopsided weights, like imperfect training might leave behind. It is a preset, not a trained model. Some directions carry a weaker signal.",
    weights: [0.05, 0.58, 0.03, 0.74, 0.04, 0.57, 0.02, 0.66, 0.04],
    params: { ...DEFAULT_PARAMS },
  },
  brokenEast: {
    label: "Broken: deaf from the east",
    note: "No signal arrives from the east neighbour, so the wave cannot travel westward. Mazes that need a westward leg will fail.",
    weights: [0, 0.6, 0, 0.6, 0, 0, 0, 0.6, 0],
    params: { ...DEFAULT_PARAMS },
  },
  brokenSouth: {
    label: "Broken: negative from the south",
    note: "Signal from the south subtracts instead of adding. The wave stalls wherever it must travel northward.",
    weights: [0, 0.6, 0, 0.6, 0, 0.6, 0, -0.6, 0],
    params: { ...DEFAULT_PARAMS },
  },
  diagonal: {
    label: "Diagonal leak",
    note: "Corner weights let the signal slip diagonally around wall corners. It still solves, but the wave no longer respects the maze geometry.",
    weights: [0.18, 0.6, 0.18, 0.6, 0, 0.6, 0.18, 0.6, 0.18],
    params: { ...DEFAULT_PARAMS },
  },
  blank: {
    label: "Blank slate",
    note: "Every weight is zero. Nothing spreads. Write the weights yourself.",
    weights: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    params: { ...DEFAULT_PARAMS },
  },
};

export const CHALLENGES = [
  {
    id: "deaf-east",
    title: "Challenge 1 — The deaf ear",
    preset: "brokenEast",
    target: 10,
    brief: "One direction carries no signal. Find it, fix the weight, then prove it on 10 fresh mazes.",
  },
  {
    id: "negative-south",
    title: "Challenge 2 — The subtracting wire",
    preset: "brokenSouth",
    target: 10,
    brief: "One weight has the wrong sign. Repair it and solve 10 fresh mazes.",
  },
  {
    id: "blank-page",
    title: "Challenge 3 — The blank page",
    preset: "blank",
    target: 20,
    brief: "No weights at all. Write a working set from scratch and solve 20 fresh mazes.",
  },
];

const OFFSETS = [];
for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) OFFSETS.push({ dx, dy });

export function createState(maze, weights, params = DEFAULT_PARAMS, localGains = null) {
  const total = maze.size * maze.size;
  const activation = new Float64Array(total);
  const arrival = new Int32Array(total).fill(-1);
  const goalIndex = indexOf(maze, maze.goal.x, maze.goal.y);
  activation[goalIndex] = 1;
  arrival[goalIndex] = 0;
  return {
    maze,
    weights: [...weights],
    params: { ...DEFAULT_PARAMS, ...params },
    localGains: localGains ? new Map(localGains) : new Map(),
    activation,
    arrival,
    loop: 0,
    reached: 1,
    done: false,
    solved: false,
    path: [],
  };
}

export function step(state) {
  if (state.done) return state;
  const { maze, weights, params } = state;
  const next = new Float64Array(state.activation);
  let changed = false;
  state.loop += 1;

  for (let y = 0; y < maze.size; y++) {
    for (let x = 0; x < maze.size; x++) {
      if (!isFree(maze, x, y)) continue;
      const i = indexOf(maze, x, y);
      if (x === maze.goal.x && y === maze.goal.y) continue;
      let sum = params.bias;
      for (let k = 0; k < 9; k++) {
        const w = weights[k];
        if (w === 0) continue;
        const nx = x + OFFSETS[k].dx;
        const ny = y + OFFSETS[k].dy;
        if (!isFree(maze, nx, ny)) continue;
        sum += w * state.activation[indexOf(maze, nx, ny)];
      }
      const local = state.localGains.has(i) ? state.localGains.get(i) : 1;
      const candidate = Math.max(0, Math.min(1, params.gain * local * sum));
      const kept = state.activation[i] * params.retention;
      const value = Math.max(kept, candidate);
      next[i] = value;
      if (Math.abs(value - state.activation[i]) > 1e-9) changed = true;
      if (state.arrival[i] === -1 && value >= params.threshold) {
        state.arrival[i] = state.loop;
        state.reached += 1;
      }
    }
  }
  state.activation = next;
  const startIndex = indexOf(maze, maze.start.x, maze.start.y);
  if (state.arrival[startIndex] !== -1) {
    state.path = extractPath(state);
    state.solved = state.path.length > 0;
    state.done = true;
  } else if (!changed || state.loop >= maze.size * maze.size) {
    state.done = true;
    state.solved = false;
  }
  return state;
}

/** Walk from start to goal by always stepping to the earliest-arriving neighbour. */
export function extractPath(state) {
  const { maze, arrival } = state;
  const startIndex = indexOf(maze, maze.start.x, maze.start.y);
  if (arrival[startIndex] === -1) return [];
  const path = [{ ...maze.start }];
  const seen = new Set([startIndex]);
  let current = { ...maze.start };
  for (let guard = 0; guard < maze.size * maze.size; guard++) {
    if (current.x === maze.goal.x && current.y === maze.goal.y) return path;
    const here = arrival[indexOf(maze, current.x, current.y)];
    let best = null;
    for (const d of DIRECTIONS) {
      const x = current.x + d.dx;
      const y = current.y + d.dy;
      if (!isFree(maze, x, y)) continue;
      const a = arrival[indexOf(maze, x, y)];
      if (a === -1 || a > here || seen.has(indexOf(maze, x, y))) continue;
      if (!best || a < best.a) best = { x, y, a };
    }
    if (!best) return [];
    current = { x: best.x, y: best.y };
    seen.add(indexOf(maze, current.x, current.y));
    path.push(current);
  }
  return [];
}

export function runToEnd(maze, weights, params = DEFAULT_PARAMS, localGains = null) {
  const state = createState(maze, weights, params, localGains);
  while (!state.done) step(state);
  const optimal = bfs(maze);
  return {
    solved: state.solved,
    loops: state.loop,
    reached: state.reached,
    freeCells: freeCellCount(maze),
    pathLength: state.path.length ? state.path.length - 1 : null,
    optimalSteps: optimal.steps,
    path: state.path,
    arrival: state.arrival,
  };
}

/** Run the same weights over many seeded mazes and summarise honestly. */
export function evaluateBatch({ weights, params = DEFAULT_PARAMS, count = 50, size = 21, braid = 0.08, seedBase = "batch" }) {
  let solved = 0;
  let loopsTotal = 0;
  let optimalTotal = 0;
  let pathTotal = 0;
  const failures = [];
  for (let i = 0; i < count; i++) {
    const maze = generateMaze({ size, seed: `${seedBase}-${i}`, braid });
    const result = runToEnd(maze, weights, params);
    if (result.solved) {
      solved += 1;
      loopsTotal += result.loops;
      optimalTotal += result.optimalSteps;
      pathTotal += result.pathLength;
    } else {
      failures.push(`${seedBase}-${i}`);
    }
  }
  return {
    count,
    solved,
    solveRate: count ? solved / count : 0,
    avgLoops: solved ? loopsTotal / solved : null,
    avgOptimal: solved ? optimalTotal / solved : null,
    avgPath: solved ? pathTotal / solved : null,
    failures,
  };
}

export function encodeWeights(weights, params) {
  const parts = weights.map((w) => Number(w).toFixed(2)).join(",");
  return `${parts}|${params.gain},${params.threshold},${params.bias},${params.retention}`;
}

export function decodeWeights(text) {
  try {
    const [weightPart, paramPart] = String(text).split("|");
    const weights = weightPart.split(",").map(Number);
    if (weights.length !== 9 || weights.some((w) => !Number.isFinite(w))) return null;
    const [gain, threshold, bias, retention] = (paramPart || "").split(",").map(Number);
    const params = { ...DEFAULT_PARAMS };
    if (Number.isFinite(gain)) params.gain = gain;
    if (Number.isFinite(threshold)) params.threshold = threshold;
    if (Number.isFinite(bias)) params.bias = bias;
    if (Number.isFinite(retention)) params.retention = retention;
    return { weights, params };
  } catch {
    return null;
  }
}
