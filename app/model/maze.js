import { mulberry32, shuffle } from "./rng.js";

export const CELL = { FREE: 0, WALL: 1 };
export const DIRECTIONS = [
  { name: "north", dx: 0, dy: -1 },
  { name: "east", dx: 1, dy: 0 },
  { name: "south", dx: 0, dy: 1 },
  { name: "west", dx: -1, dy: 0 },
];

export function indexOf(maze, x, y) {
  return y * maze.size + x;
}
export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.size && y < maze.size;
}
export function isFree(maze, x, y) {
  return inBounds(maze, x, y) && maze.cells[indexOf(maze, x, y)] === CELL.FREE;
}

/**
 * Recursive-backtracker maze on an odd-sized grid.
 * braid (0..1) removes that fraction of removable inner walls, creating loops.
 */
export function generateMaze({ size = 21, seed = "lab-1", braid = 0.08 } = {}) {
  const n = Math.max(7, size % 2 === 0 ? size + 1 : size);
  const random = mulberry32(`${seed}:${n}:${braid}`);
  const cells = new Array(n * n).fill(CELL.WALL);
  const maze = { size: n, seed: String(seed), braid, cells, start: { x: 1, y: 1 }, goal: { x: n - 2, y: n - 2 } };
  const visited = new Set(["1,1"]);
  const stack = [{ x: 1, y: 1 }];
  cells[indexOf(maze, 1, 1)] = CELL.FREE;

  while (stack.length) {
    const current = stack[stack.length - 1];
    const options = shuffle(DIRECTIONS, random)
      .map((d) => ({ x: current.x + d.dx * 2, y: current.y + d.dy * 2, wx: current.x + d.dx, wy: current.y + d.dy }))
      .filter((p) => p.x > 0 && p.y > 0 && p.x < n - 1 && p.y < n - 1 && !visited.has(`${p.x},${p.y}`));
    if (!options.length) {
      stack.pop();
      continue;
    }
    const next = options[0];
    cells[indexOf(maze, next.wx, next.wy)] = CELL.FREE;
    cells[indexOf(maze, next.x, next.y)] = CELL.FREE;
    visited.add(`${next.x},${next.y}`);
    stack.push({ x: next.x, y: next.y });
  }

  if (braid > 0) {
    const removable = [];
    for (let y = 1; y < n - 1; y++) {
      for (let x = 1; x < n - 1; x++) {
        if (cells[indexOf(maze, x, y)] !== CELL.WALL) continue;
        const horizontal = isFree(maze, x - 1, y) && isFree(maze, x + 1, y);
        const vertical = isFree(maze, x, y - 1) && isFree(maze, x, y + 1);
        if (horizontal !== vertical) removable.push({ x, y });
      }
    }
    for (const wall of shuffle(removable, random)) {
      if (random() < braid) cells[indexOf(maze, wall.x, wall.y)] = CELL.FREE;
    }
  }
  return maze;
}

/** Plain breadth-first search: the exact, non-neural comparison. */
export function bfs(maze, from = maze.start, to = maze.goal) {
  const dist = new Array(maze.size * maze.size).fill(-1);
  const parent = new Array(maze.size * maze.size).fill(-1);
  const queue = [from];
  dist[indexOf(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (current.x === to.x && current.y === to.y) break;
    for (const d of DIRECTIONS) {
      const x = current.x + d.dx;
      const y = current.y + d.dy;
      if (!isFree(maze, x, y)) continue;
      const i = indexOf(maze, x, y);
      if (dist[i] !== -1) continue;
      dist[i] = dist[indexOf(maze, current.x, current.y)] + 1;
      parent[i] = indexOf(maze, current.x, current.y);
      queue.push({ x, y });
    }
  }
  const goalIndex = indexOf(maze, to.x, to.y);
  if (dist[goalIndex] === -1) return { path: [], dist, steps: Infinity };
  const path = [];
  for (let i = goalIndex; i !== -1; i = parent[i]) {
    path.push({ x: i % maze.size, y: Math.floor(i / maze.size) });
  }
  path.reverse();
  return { path, dist, steps: dist[goalIndex] };
}

export function freeCellCount(maze) {
  return maze.cells.reduce((sum, c) => sum + (c === CELL.FREE ? 1 : 0), 0);
}
