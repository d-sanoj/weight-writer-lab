import { CELL, indexOf } from "../model/maze.js";

const COLORS = {
  wall: "#3d3d3d",
  free: "#1b1b1b",
  ink: "#ebe8e1",
  yellow: "#f2c14e",
  blue: [201, 220, 238],
  deepBlue: [84, 138, 196],
};

function heatColor(value) {
  const t = Math.max(0, Math.min(1, value));
  const r = Math.round(COLORS.deepBlue[0] + (COLORS.blue[0] - COLORS.deepBlue[0]) * t);
  const g = Math.round(COLORS.deepBlue[1] + (COLORS.blue[1] - COLORS.deepBlue[1]) * t);
  const b = Math.round(COLORS.deepBlue[2] + (COLORS.blue[2] - COLORS.deepBlue[2]) * t);
  return `rgb(${r},${g},${b})`;
}

export function drawMaze(canvas, state, options = {}) {
  const { showPath = true, showHeat = true, showArrival = false, cursor = null } = options;
  const maze = state.maze;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssSize = canvas.clientWidth || 720;
  const pixelSize = Math.round(cssSize * dpr);
  if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
    canvas.width = pixelSize;
    canvas.height = pixelSize;
  }
  const ctx = canvas.getContext("2d");
  const cell = pixelSize / maze.size;
  ctx.clearRect(0, 0, pixelSize, pixelSize);

  for (let y = 0; y < maze.size; y++) {
    for (let x = 0; x < maze.size; x++) {
      const i = indexOf(maze, x, y);
      const px = x * cell;
      const py = y * cell;
      if (maze.cells[i] === CELL.WALL) {
        ctx.fillStyle = COLORS.wall;
      } else if (showHeat && state.activation[i] > 0.003) {
        ctx.fillStyle = heatColor(state.activation[i]);
      } else {
        ctx.fillStyle = COLORS.free;
      }
      ctx.fillRect(px, py, Math.ceil(cell), Math.ceil(cell));

      if (state.localGains.has(i) && maze.cells[i] === CELL.FREE) {
        const gain = state.localGains.get(i);
        ctx.fillStyle = gain === 0 ? "#ff9a8a" : COLORS.yellow;
        ctx.beginPath();
        ctx.arc(px + cell * 0.78, py + cell * 0.22, Math.max(2, cell * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }

      if (showArrival && maze.cells[i] === CELL.FREE && state.arrival[i] >= 0 && maze.size <= 21) {
        ctx.fillStyle = state.activation[i] > 0.45 ? "#181818" : COLORS.ink;
        ctx.font = `${Math.max(9, cell * 0.34)}px "Josefin Sans", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(state.arrival[i]), px + cell / 2, py + cell / 2);
      }
    }
  }

  if (showPath && state.path.length > 1) {
    ctx.strokeStyle = COLORS.yellow;
    ctx.lineWidth = Math.max(3, cell * 0.34);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    state.path.forEach((p, i) => {
      const cx = (p.x + 0.5) * cell;
      const cy = (p.y + 0.5) * cell;
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
  }

  // Start: ink disc with S. Goal: yellow diamond with G.
  const marker = (point, draw) => draw((point.x + 0.5) * cell, (point.y + 0.5) * cell);
  marker(maze.start, (cx, cy) => {
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#181818";
    ctx.font = `700 ${Math.max(10, cell * 0.48)}px "Josefin Sans", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("S", cx, cy + 1);
  });
  marker(maze.goal, (cx, cy) => {
    ctx.fillStyle = COLORS.yellow;
    ctx.beginPath();
    ctx.moveTo(cx, cy - cell * 0.44);
    ctx.lineTo(cx + cell * 0.44, cy);
    ctx.lineTo(cx, cy + cell * 0.44);
    ctx.lineTo(cx - cell * 0.44, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#181818";
    ctx.font = `700 ${Math.max(10, cell * 0.44)}px "Josefin Sans", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("G", cx, cy + 1);
  });

  if (cursor) {
    ctx.strokeStyle = COLORS.yellow;
    ctx.lineWidth = Math.max(2, cell * 0.09);
    ctx.strokeRect(cursor.x * cell + 2, cursor.y * cell + 2, cell - 4, cell - 4);
  }
}

export function canvasCell(canvas, maze, event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * maze.size);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * maze.size);
  if (x < 0 || y < 0 || x >= maze.size || y >= maze.size) return null;
  return { x, y };
}
