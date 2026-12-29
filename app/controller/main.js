import { bfs, generateMaze, indexOf, isFree, freeCellCount } from "../model/maze.js";
import {
  CHALLENGES, DEFAULT_PARAMS, KERNEL_LABELS, PRESETS,
  createState, decodeWeights, encodeWeights, evaluateBatch, runToEnd, step,
} from "../model/network.js";
import { canvasCell, drawMaze } from "../view/render.js";

const $ = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const PARAM_DEFS = [
  { key: "gain", label: "Gain (amplifier)", min: 0.2, max: 3, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
  { key: "threshold", label: "Threshold (reached when signal ≥)", min: 0.01, max: 0.6, step: 0.01, format: (v) => v.toFixed(2) },
  { key: "bias", label: "Bias (signal from nowhere)", min: -0.2, max: 0.2, step: 0.01, format: (v) => v.toFixed(2) },
  { key: "retention", label: "Retention (memory of last loop)", min: 0.8, max: 1, step: 0.01, format: (v) => v.toFixed(2) },
];

let maze;
let state;
let weights = [...PRESETS.correct.weights];
let params = { ...PRESETS.correct.params };
let localGains = new Map();
let cursor = { x: 1, y: 1 };
let playing = false;
let playTimer = null;
let activeChallenge = null;

function currentSettings() {
  return {
    size: Number($("sizeSelect").value),
    braid: Number($("braidSelect").value),
    seed: $("seedInput").value.trim() || "lab-1",
  };
}

function resetWave() {
  stopPlaying();
  state = createState(maze, weights, params, localGains);
  update();
}

function newMaze() {
  const { size, braid, seed } = currentSettings();
  maze = generateMaze({ size, braid, seed });
  cursor = { ...maze.start };
  $("mazeMeta").textContent = `· ${size}×${size} · seed “${seed}”`;
  resetWave();
  syncUrl();
}

function statusText() {
  if (state.done && state.solved) return ["Solved", "solved"];
  if (state.done) return ["Wave died — not solved", "failed"];
  if (state.loop === 0) return ["Ready", ""];
  return [`Loop ${state.loop}…`, ""];
}

function update() {
  drawMaze($("mazeCanvas"), state, {
    showPath: $("showPath").checked,
    showHeat: $("showHeat").checked,
    showArrival: $("showArrival").checked,
    cursor,
  });
  const [text, cls] = statusText();
  const badge = $("statusBadge");
  badge.textContent = text;
  badge.className = `badge ${cls}`;
  $("statLoops").textContent = state.loop;
  $("statReached").textContent = `${state.reached} / ${freeCellCount(maze)}`;
  $("statPath").textContent = state.path.length ? state.path.length - 1 : "—";
  $("statOptimal").textContent = bfs(maze).steps;
  $("paintCount").textContent = `${localGains.size} painted`;
  $("playBtn").textContent = playing ? "Pause" : "Play";
}

function describeCell(point) {
  if (!point) return;
  cursor = point;
  const i = indexOf(maze, point.x, point.y);
  const kind = !isFree(maze, point.x, point.y)
    ? "wall — carries no signal"
    : point.x === maze.start.x && point.y === maze.start.y
      ? "start cell"
      : point.x === maze.goal.x && point.y === maze.goal.y
        ? "goal cell — the wave starts here"
        : "free cell";
  const arrival = state.arrival[i] >= 0 ? `wave arrived at loop ${state.arrival[i]}` : "wave has not arrived";
  const gain = localGains.has(i) ? `, painted local gain ${localGains.get(i).toFixed(1)}×` : "";
  $("cellReadout").textContent =
    `Cell (${point.x}, ${point.y}): ${kind}; signal ${state.activation[i].toFixed(2)}; ${arrival}${gain}.`;
  update();
}

function stopPlaying() {
  playing = false;
  if (playTimer) clearInterval(playTimer);
  playTimer = null;
}

function startPlaying() {
  if (state.done) resetWave();
  playing = true;
  const perSecond = Number($("speedRange").value);
  playTimer = setInterval(() => {
    step(state);
    if (state.done) stopPlaying();
    update();
  }, Math.max(16, 1000 / perSecond));
  update();
}

// ---- Weight editor ----
const weightInputs = [];
function buildWeightGrid() {
  const grid = $("weightGrid");
  grid.innerHTML = "";
  weightInputs.length = 0;
  KERNEL_LABELS.forEach((label, k) => {
    const cell = document.createElement("div");
    cell.className = `weight-cell${k === 4 ? " centre" : ""}`;
    const id = `weight-${k}`;
    cell.innerHTML = `
      <label for="${id}">${label}</label>
      <input id="${id}" type="number" min="-1" max="1" step="0.01" value="${weights[k].toFixed(2)}" aria-label="Weight ${label}">
      <input type="range" min="-1" max="1" step="0.01" value="${weights[k]}" aria-label="Weight ${label} slider">`;
    const [number, range] = cell.querySelectorAll("input");
    const apply = (value) => {
      const v = Math.max(-1, Math.min(1, Number(value) || 0));
      weights[k] = v;
      number.value = v.toFixed(2);
      range.value = v;
      $("presetNote").textContent = "Custom weights — yours now. Reset the wave and play to test them.";
      syncUrl();
      resetWave();
    };
    number.addEventListener("change", () => apply(number.value));
    range.addEventListener("input", () => apply(range.value));
    weightInputs.push({ number, range });
    grid.appendChild(cell);
  });
}

function refreshWeightGrid() {
  weightInputs.forEach(({ number, range }, k) => {
    number.value = weights[k].toFixed(2);
    range.value = weights[k];
  });
}

const paramInputs = {};
function buildParams() {
  const wrap = $("paramControls");
  wrap.innerHTML = "";
  for (const def of PARAM_DEFS) {
    const div = document.createElement("div");
    div.className = "param";
    div.innerHTML = `
      <label for="param-${def.key}">${def.label}: <output id="param-${def.key}-out"></output></label>
      <input id="param-${def.key}" type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${params[def.key]}">`;
    const input = div.querySelector("input");
    const output = div.querySelector("output");
    output.textContent = def.format(params[def.key]);
    input.addEventListener("input", () => {
      params[def.key] = Number(input.value);
      output.textContent = def.format(params[def.key]);
      syncUrl();
      resetWave();
    });
    paramInputs[def.key] = { input, output, def };
    wrap.appendChild(div);
  }
}

function refreshParams() {
  for (const def of PARAM_DEFS) {
    const { input, output } = paramInputs[def.key];
    input.value = params[def.key];
    output.textContent = def.format(params[def.key]);
  }
}

function loadPreset(key, notePrefix = "") {
  const preset = PRESETS[key];
  weights = [...preset.weights];
  params = { ...preset.params };
  refreshWeightGrid();
  refreshParams();
  $("presetNote").textContent = `${notePrefix}${preset.label}. ${preset.note}`;
  syncUrl();
  resetWave();
}

function buildPresets() {
  const wrap = $("presetButtons");
  for (const [key, preset] of Object.entries(PRESETS)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = preset.label;
    button.addEventListener("click", () => { activeChallenge = null; loadPreset(key); });
    wrap.appendChild(button);
  }
}

// ---- Challenges ----
function challengeDone(id) {
  try { return localStorage.getItem(`wwl-challenge-${id}`) === "done"; } catch { return false; }
}
function markChallengeDone(id) {
  try { localStorage.setItem(`wwl-challenge-${id}`, "done"); } catch { /* private mode */ }
}

function buildChallenges() {
  const grid = $("challengeGrid");
  grid.innerHTML = "";
  for (const challenge of CHALLENGES) {
    const done = challengeDone(challenge.id);
    const card = document.createElement("article");
    card.className = `card${done ? " done" : ""}`;
    card.innerHTML = `
      <h3>${challenge.title}</h3>
      <p>${challenge.brief}</p>
      <p class="status" data-status>${done ? "Completed ✓" : `Target: solve ${challenge.target} fresh mazes`}</p>
      <div class="button-row">
        <button type="button" data-load>Load broken weights</button>
        <button type="button" data-verify class="primary">Verify my fix</button>
      </div>`;
    card.querySelector("[data-load]").addEventListener("click", () => {
      activeChallenge = challenge;
      loadPreset(challenge.preset, `${challenge.title}. `);
      document.getElementById("lab").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
    });
    card.querySelector("[data-verify]").addEventListener("click", () => {
      const status = card.querySelector("[data-status]");
      status.textContent = "Checking on fresh mazes…";
      setTimeout(() => {
        const { size, braid } = currentSettings();
        const result = evaluateBatch({
          weights, params, count: challenge.target, size, braid,
          seedBase: `challenge-${challenge.id}-fresh`,
        });
        if (result.solved === challenge.target) {
          markChallengeDone(challenge.id);
          card.classList.add("done");
          status.textContent = `Completed ✓ — solved ${result.solved}/${challenge.target} fresh mazes.`;
        } else {
          status.textContent = `Not yet — solved ${result.solved}/${challenge.target}. Keep writing weights.`;
        }
      }, 30);
    });
    grid.appendChild(card);
  }
}

// ---- Scoreboard ----
function runComparison() {
  const count = Number($("batchSelect").value);
  const { size, braid } = currentSettings();
  $("batchStatus").textContent = `Running ${count} mazes at ${size}×${size}…`;
  $("batchBtn").disabled = true;
  setTimeout(() => {
    const seedBase = `scoreboard-${size}-${braid}`;
    const rows = [];
    const mine = evaluateBatch({ weights, params, count, size, braid, seedBase });
    rows.push({ name: "Your current weights", ...mine, unit: "loops" });
    const uneven = evaluateBatch({
      weights: PRESETS.uneven.weights, params: PRESETS.uneven.params, count, size, braid, seedBase,
    });
    rows.push({ name: "Uneven preset (trained-style)", ...uneven, unit: "loops" });
    let bfsSolved = 0;
    let bfsSteps = 0;
    for (let i = 0; i < count; i++) {
      const m = generateMaze({ size, braid, seed: `${seedBase}-${i}` });
      const r = bfs(m);
      if (r.path.length) { bfsSolved += 1; bfsSteps += r.steps; }
    }
    rows.push({
      name: "Plain breadth-first search",
      solved: bfsSolved, count, solveRate: bfsSolved / count,
      avgLoops: bfsSolved ? bfsSteps / bfsSolved : null,
      avgPath: bfsSolved ? bfsSteps / bfsSolved : null,
      avgOptimal: bfsSolved ? bfsSteps / bfsSolved : null,
      unit: "steps",
    });

    const fmt = (v) => (v === null || v === undefined ? "—" : v.toFixed(1));
    $("scoreTable").querySelector("tbody").innerHTML = rows.map((r) => `
      <tr><td>${r.name}</td><td>${r.solved}/${r.count}</td><td>${(r.solveRate * 100).toFixed(0)}%</td>
      <td>${fmt(r.avgLoops)} ${r.unit}</td><td>${fmt(r.avgPath)}</td><td>${fmt(r.avgOptimal)}</td></tr>`).join("");
    $("scoreBars").innerHTML = rows.map((r) => `
      <div class="score-bar"><span>${r.name}</span>
      <span class="track"><span class="fill" style="display:block;width:${(r.solveRate * 100).toFixed(1)}%"></span></span>
      <span>${(r.solveRate * 100).toFixed(0)}%</span></div>`).join("");
    $("batchStatus").textContent = `Done: ${count} mazes at ${size}×${size}, same seeds for every method.`;
    $("batchBtn").disabled = false;
  }, 30);
}

// ---- Share link / URL state ----
function syncUrl() {
  const { size, braid, seed } = currentSettings();
  const url = new URL(window.location.href);
  url.searchParams.set("seed", seed);
  url.searchParams.set("size", size);
  url.searchParams.set("braid", braid);
  url.searchParams.set("w", encodeWeights(weights, params));
  history.replaceState(null, "", url);
}

function loadFromUrl() {
  const q = new URLSearchParams(window.location.search);
  if (q.get("seed")) $("seedInput").value = q.get("seed");
  if (q.get("size")) $("sizeSelect").value = q.get("size");
  if (q.get("braid")) $("braidSelect").value = q.get("braid");
  const decoded = q.get("w") ? decodeWeights(q.get("w")) : null;
  if (decoded) {
    weights = decoded.weights;
    params = decoded.params;
    $("presetNote").textContent = "Weights loaded from the share link.";
  } else {
    $("presetNote").textContent = `${PRESETS.correct.label}. ${PRESETS.correct.note}`;
  }
}

// ---- Wiring ----
function init() {
  loadFromUrl();
  buildWeightGrid();
  buildParams();
  buildPresets();
  buildChallenges();
  if (reducedMotion) {
    $("speedRange").value = 3;
    $("speedOut").textContent = "3 loops/s (reduced motion)";
  }
  newMaze();

  $("generateBtn").addEventListener("click", newMaze);
  $("randomSeedBtn").addEventListener("click", () => {
    $("seedInput").value = `maze-${Math.random().toString(36).slice(2, 9)}`;
    newMaze();
  });
  $("sizeSelect").addEventListener("change", newMaze);
  $("braidSelect").addEventListener("change", newMaze);
  $("seedInput").addEventListener("change", newMaze);
  $("shareBtn").addEventListener("click", async () => {
    syncUrl();
    try {
      await navigator.clipboard.writeText(window.location.href);
      $("shareBtn").textContent = "Link copied ✓";
    } catch {
      $("shareBtn").textContent = "Copy the address bar link";
    }
    setTimeout(() => { $("shareBtn").textContent = "Copy share link"; }, 2200);
  });

  $("stepBtn").addEventListener("click", () => { stopPlaying(); step(state); update(); });
  $("playBtn").addEventListener("click", () => (playing ? (stopPlaying(), update()) : startPlaying()));
  $("runBtn").addEventListener("click", () => {
    stopPlaying();
    while (!state.done) step(state);
    update();
  });
  $("resetBtn").addEventListener("click", resetWave);
  $("speedRange").addEventListener("input", () => {
    $("speedOut").textContent = `${$("speedRange").value} loops/s`;
    if (playing) { stopPlaying(); startPlaying(); }
  });
  for (const id of ["showPath", "showHeat", "showArrival"]) $(id).addEventListener("change", update);

  $("brushGain").addEventListener("input", () => {
    const v = Number($("brushGain").value);
    $("brushOut").textContent = v === 0 ? "0.0× (mute)" : `${v.toFixed(1)}×`;
  });
  $("clearPaintBtn").addEventListener("click", () => { localGains.clear(); resetWave(); });

  const canvas = $("mazeCanvas");
  let painting = false;
  const paintAt = (point) => {
    if (!point || !isFree(maze, point.x, point.y)) return;
    localGains.set(indexOf(maze, point.x, point.y), Number($("brushGain").value));
    resetWave();
    describeCell(point);
  };
  canvas.addEventListener("pointerdown", (event) => {
    const point = canvasCell(canvas, maze, event);
    if ($("paintMode").checked) { painting = true; canvas.setPointerCapture(event.pointerId); paintAt(point); }
    else describeCell(point);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (painting) paintAt(canvasCell(canvas, maze, event));
  });
  canvas.addEventListener("pointerup", () => { painting = false; });
  canvas.addEventListener("keydown", (event) => {
    const moves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      describeCell({
        x: Math.max(0, Math.min(maze.size - 1, cursor.x + dx)),
        y: Math.max(0, Math.min(maze.size - 1, cursor.y + dy)),
      });
    } else if (event.key === "Enter") {
      event.preventDefault();
      paintAt(cursor);
    } else if (event.key === " ") {
      event.preventDefault();
      if (playing) { stopPlaying(); update(); } else startPlaying();
    }
  });

  $("exportBtn").addEventListener("click", () => {
    const payload = JSON.stringify({ app: "weight-writer-lab", weights, params }, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "weight-writer-weights.json";
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("importInput").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.weights) || data.weights.length !== 9) throw new Error("bad file");
      weights = data.weights.map(Number);
      params = { ...DEFAULT_PARAMS, ...data.params };
      refreshWeightGrid();
      refreshParams();
      $("presetNote").textContent = "Weights imported from file.";
      syncUrl();
      resetWave();
    } catch {
      $("presetNote").textContent = "That file did not contain nine weights. Nothing changed.";
    }
    event.target.value = "";
  });

  $("batchBtn").addEventListener("click", runComparison);
  window.addEventListener("resize", update);

  const demo = new URLSearchParams(window.location.search).get("demo");
  if (demo === "run") { while (!state.done) step(state); update(); }
  if (demo === "mid") { for (let i = 0; i < 18 && !state.done; i++) step(state); update(); }

  // Exposed for headless verification and curious consoles; not a public API.
  window.__weightWriterLab = { runToEnd, evaluateBatch, PRESETS, getState: () => state };
}

init();
