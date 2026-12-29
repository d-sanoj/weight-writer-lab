import test from "node:test";
import assert from "node:assert/strict";
import { bfs, generateMaze, isFree } from "../app/model/maze.js";
import {
  PRESETS, createState, decodeWeights, encodeWeights, evaluateBatch, runToEnd, step,
} from "../app/model/network.js";

test("same seed makes the same maze, different seed differs", () => {
  const a = generateMaze({ size: 21, seed: "abc" });
  const b = generateMaze({ size: 21, seed: "abc" });
  const c = generateMaze({ size: 21, seed: "xyz" });
  assert.deepEqual(a.cells, b.cells);
  assert.notDeepEqual(a.cells, c.cells);
});

test("generated mazes are always solvable by plain search", () => {
  for (const size of [11, 15, 21, 31, 41]) {
    for (let i = 0; i < 10; i++) {
      const maze = generateMaze({ size, seed: `solvable-${size}-${i}`, braid: 0 });
      assert.ok(bfs(maze).path.length > 0, `size ${size} seed ${i}`);
    }
  }
});

test("correct hand-written weights solve every measured maze", () => {
  for (const size of [11, 21, 31]) {
    const result = evaluateBatch({
      weights: PRESETS.correct.weights, params: PRESETS.correct.params,
      count: 30, size, seedBase: "test-correct",
    });
    assert.equal(result.solved, 30, `size ${size}`);
    assert.ok(Math.abs(result.avgPath - result.avgOptimal) < 0.6, "path is (near-)shortest");
  }
});

test("blank weights solve nothing", () => {
  const result = evaluateBatch({
    weights: PRESETS.blank.weights, params: PRESETS.blank.params,
    count: 10, size: 21, seedBase: "test-blank",
  });
  assert.equal(result.solved, 0);
});

test("broken presets fail, as labelled", () => {
  for (const key of ["brokenEast", "brokenSouth"]) {
    const result = evaluateBatch({
      weights: PRESETS[key].weights, params: PRESETS[key].params,
      count: 20, size: 21, seedBase: "test-broken",
    });
    assert.ok(result.solveRate < 0.2, `${key} solved ${result.solved}/20`);
  }
});

test("uneven and diagonal presets still solve, diagonal in fewer loops", () => {
  const uneven = evaluateBatch({
    weights: PRESETS.uneven.weights, params: PRESETS.uneven.params,
    count: 30, size: 21, seedBase: "test-presets",
  });
  const diagonal = evaluateBatch({
    weights: PRESETS.diagonal.weights, params: PRESETS.diagonal.params,
    count: 30, size: 21, seedBase: "test-presets",
  });
  assert.equal(uneven.solved, 30);
  assert.equal(diagonal.solved, 30);
  assert.ok(diagonal.avgLoops < diagonal.avgOptimal, "diagonal leak skips geometry");
});

test("extracted path is valid: adjacent free cells, start to goal", () => {
  const maze = generateMaze({ size: 21, seed: "path-check" });
  const result = runToEnd(maze, PRESETS.correct.weights, PRESETS.correct.params);
  assert.equal(result.solved, true);
  assert.deepEqual(result.path[0], maze.start);
  assert.deepEqual(result.path[result.path.length - 1], maze.goal);
  for (let i = 0; i < result.path.length; i++) {
    const p = result.path[i];
    assert.ok(isFree(maze, p.x, p.y), `cell ${i} is free`);
    if (i > 0) {
      const q = result.path[i - 1];
      assert.equal(Math.abs(p.x - q.x) + Math.abs(p.y - q.y), 1, `step ${i} is adjacent`);
    }
  }
});

test("muting every cell around the goal stops the wave", () => {
  const maze = generateMaze({ size: 15, seed: "mute-check", braid: 0.25 });
  const gains = new Map();
  for (let y = 0; y < maze.size; y++) {
    for (let x = 0; x < maze.size; x++) {
      if (isFree(maze, x, y) && !(x === maze.goal.x && y === maze.goal.y)) {
        gains.set(y * maze.size + x, 0);
      }
    }
  }
  const result = runToEnd(maze, PRESETS.correct.weights, PRESETS.correct.params, gains);
  assert.equal(result.solved, false);
});

test("stepping manually reaches the same result as running to the end", () => {
  const maze = generateMaze({ size: 15, seed: "step-check" });
  const state = createState(maze, PRESETS.correct.weights, PRESETS.correct.params);
  let guard = 0;
  while (!state.done && guard++ < 10000) step(state);
  const direct = runToEnd(maze, PRESETS.correct.weights, PRESETS.correct.params);
  assert.equal(state.solved, direct.solved);
  assert.equal(state.loop, direct.loops);
});

test("weights survive a share-link encode/decode round trip", () => {
  const text = encodeWeights(PRESETS.uneven.weights, PRESETS.uneven.params);
  const decoded = decodeWeights(text);
  assert.deepEqual(decoded.weights, PRESETS.uneven.weights);
  assert.equal(decoded.params.gain, PRESETS.uneven.params.gain);
  assert.equal(decodeWeights("nonsense"), null);
  assert.equal(decodeWeights("1,2,3"), null);
});
