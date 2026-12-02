const { deflateSync } = require("zlib");

const FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"], B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"], D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"], F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"], H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"], J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"], L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"], N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"], P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"], R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"], T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"], V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"], X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"], Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], 1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"], 3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], 5: ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  6: ["01110", "10000", "10000", "11110", "10001", "10001", "01110"], 7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"], 9: ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  ":": ["0", "1", "0", "0", "1", "0", "0"], ".": ["0", "0", "0", "0", "0", "1", "1"], "-": ["000", "000", "000", "111", "000", "000", "000"],
  "+": ["000", "010", "010", "111", "010", "010", "000"], " ": ["0", "0", "0", "0", "0", "0", "0"]
};

function rgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function createCanvas(width, height, background) {
  const pixels = Buffer.alloc(width * height * 3);
  const color = rgb(background);
  for (let index = 0; index < pixels.length; index += 3) {
    pixels[index] = color[0]; pixels[index + 1] = color[1]; pixels[index + 2] = color[2];
  }
  return { width, height, pixels };
}

function pixel(canvas, x, y, color) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;
  const index = (y * canvas.width + x) * 3;
  canvas.pixels[index] = color[0]; canvas.pixels[index + 1] = color[1]; canvas.pixels[index + 2] = color[2];
}

function rect(canvas, x, y, width, height, color) {
  const [red, green, blue] = rgb(color);
  const left = Math.max(0, Math.floor(x)); const right = Math.min(canvas.width, Math.ceil(x + width));
  const top = Math.max(0, Math.floor(y)); const bottom = Math.min(canvas.height, Math.ceil(y + height));
  for (let row = top; row < bottom; row++) {
    let index = (row * canvas.width + left) * 3;
    for (let column = left; column < right; column++, index += 3) {
      canvas.pixels[index] = red; canvas.pixels[index + 1] = green; canvas.pixels[index + 2] = blue;
    }
  }
}

function circle(canvas, centerX, centerY, radius, color) {
  const [red, green, blue] = rgb(color);
  const squared = radius * radius;
  for (let y = Math.floor(centerY - radius); y <= centerY + radius; y++) {
    for (let x = Math.floor(centerX - radius); x <= centerX + radius; x++) {
      const dx = x - centerX; const dy = y - centerY;
      if (dx * dx + dy * dy > squared) continue;
      const index = (y * canvas.width + x) * 3;
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
      canvas.pixels[index] = red; canvas.pixels[index + 1] = green; canvas.pixels[index + 2] = blue;
    }
  }
}

function ellipse(canvas, x, y, width, height, color) {
  const [red, green, blue] = rgb(color);
  const rx = width / 2; const ry = height / 2; const cx = x + rx; const cy = y + ry;
  for (let row = Math.max(0, Math.floor(y)); row < Math.min(canvas.height, Math.ceil(y + height)); row++) {
    const dy = (row - cy) / ry;
    const half = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
    const left = Math.max(0, Math.ceil(cx - half)); const right = Math.min(canvas.width - 1, Math.floor(cx + half));
    for (let column = left; column <= right; column++) {
      const index = (row * canvas.width + column) * 3;
      canvas.pixels[index] = red; canvas.pixels[index + 1] = green; canvas.pixels[index + 2] = blue;
    }
  }
}

function line(canvas, x1, y1, x2, y2, color, thickness = 3) {
  const dx = Math.abs(x2 - x1); const dy = Math.abs(y2 - y1);
  const sx = x1 < x2 ? 1 : -1; const sy = y1 < y2 ? 1 : -1;
  let error = dx - dy; let x = x1; let y = y1;
  while (true) {
    circle(canvas, x, y, thickness / 2, color);
    if (x === x2 && y === y2) break;
    const doubled = 2 * error;
    if (doubled > -dy) { error -= dy; x += sx; }
    if (doubled < dx) { error += dx; y += sy; }
  }
}

function roundedRect(canvas, x, y, width, height, radius, color) {
  rect(canvas, x + radius, y, width - radius * 2, height, color);
  rect(canvas, x, y + radius, width, height - radius * 2, color);
  circle(canvas, x + radius, y + radius, radius, color);
  circle(canvas, x + width - radius, y + radius, radius, color);
  circle(canvas, x + radius, y + height - radius, radius, color);
  circle(canvas, x + width - radius, y + height - radius, radius, color);
}

function drawText(canvas, text, x, y, color, scale = 2) {
  let cursor = x;
  for (const char of String(text).toUpperCase()) {
    const glyph = FONT[char] || FONT[" "];
    const glyphWidth = glyph[0].length;
    for (let row = 0; row < glyph.length; row++) {
      for (let column = 0; column < glyphWidth; column++) {
        if (glyph[row][column] === "1") rect(canvas, cursor + column * scale, y + row * scale, scale, scale, color);
      }
    }
    cursor += (glyphWidth + 1) * scale;
  }
  return cursor - x;
}

const PIP_LAYOUTS = {
  0: [], 1: [[0.5, 0.5]], 2: [[0.22, 0.22], [0.78, 0.78]], 3: [[0.22, 0.22], [0.5, 0.5], [0.78, 0.78]],
  4: [[0.22, 0.22], [0.78, 0.22], [0.22, 0.78], [0.78, 0.78]],
  5: [[0.22, 0.22], [0.78, 0.22], [0.5, 0.5], [0.22, 0.78], [0.78, 0.78]],
  6: [[0.22, 0.18], [0.78, 0.18], [0.22, 0.5], [0.78, 0.5], [0.22, 0.82], [0.78, 0.82]]
};

function drawPips(canvas, x, y, width, height, value, radius) {
  for (const [px, py] of PIP_LAYOUTS[value]) circle(canvas, x + px * width, y + py * height, radius, "#24211D");
}

function drawTile(canvas, x, y, left, right, width = 96, height = 54, vertical = false) {
  roundedRect(canvas, x + 3, y + 5, width, height, 6, "#123D2D");
  roundedRect(canvas, x, y, width, height, 6, "#EDE8D8");
  roundedRect(canvas, x, y, width, height, 6, "#B7AE96");
  roundedRect(canvas, x + 2, y + 2, width - 4, height - 4, 5, "#F4F0E3");
  if (vertical) {
    rect(canvas, x + 3, y + height / 2 - 1, width - 6, 2, "#B5AC96");
    drawPips(canvas, x + 3, y + 3, width - 6, height / 2 - 6, left, 3);
    drawPips(canvas, x + 3, y + height / 2 + 3, width - 6, height / 2 - 6, right, 3);
  } else {
    rect(canvas, x + width / 2 - 1, y + 3, 2, height - 6, "#B5AC96");
    drawPips(canvas, x + 3, y + 3, width / 2 - 6, height - 6, left, Math.max(3, Math.round(height / 11)));
    drawPips(canvas, x + width / 2 + 3, y + 3, width / 2 - 6, height - 6, right, Math.max(3, Math.round(height / 11)));
  }
}

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function encodePng(canvas) {
  const rowBytes = canvas.width * 3;
  const raw = Buffer.alloc((rowBytes + 1) * canvas.height);
  for (let row = 0; row < canvas.height; row++) {
    const offset = row * (rowBytes + 1);
    raw[offset] = 0;
    canvas.pixels.copy(raw, offset + 1, row * rowBytes, (row + 1) * rowBytes);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(canvas.width, 0); header.writeUInt32BE(canvas.height, 4);
  header[8] = 8; header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function renderBoard(match) {
  const canvas = createCanvas(960, 600, "#17120F");
  ellipse(canvas, 18, 16, 924, 568, "#38241A");
  ellipse(canvas, 31, 27, 898, 546, "#A96B37");
  ellipse(canvas, 42, 37, 876, 526, "#281D17");
  ellipse(canvas, 53, 47, 854, 506, "#075F45");
  ellipse(canvas, 62, 55, 838, 490, "#08704E");
  ellipse(canvas, 72, 66, 818, 468, "#087652");
  roundedRect(canvas, 390, 74, 180, 38, 14, "#064B39");
  drawText(canvas, "DOMINO", 430, 88, "#E8D4A8", 2);

  const rowCount = 4; const columns = 7; const tileWidth = 96; const tileHeight = 54;
  const stepX = 116; const startX = 92; const startY = 155; const stepY = 88;
  const tileCount = Math.min(match.chain.length, rowCount * columns);
  for (let index = 0; index < tileCount; index++) {
    const chainRow = Math.floor(index / columns);
    const offset = index % columns;
    const reversed = chainRow % 2 === 1;
    const visualColumn = reversed ? columns - 1 - offset : offset;
    const tile = match.chain[index];
    const left = reversed ? tile.right : tile.left;
    const right = reversed ? tile.left : tile.right;
    const x = startX + visualColumn * stepX;
    const y = startY + chainRow * stepY;
    drawTile(canvas, x, y, left, right, tileWidth, tileHeight);

    if (offset < columns - 1 && index < tileCount - 1) {
      const nextX = startX + (reversed ? visualColumn - 1 : visualColumn + 1) * stepX;
      const fromX = reversed ? x : x + tileWidth;
      const toX = reversed ? nextX + tileWidth : nextX;
      line(canvas, fromX, y + tileHeight / 2, toX, y + tileHeight / 2, "#E4CB91", 4);
    } else if (index < tileCount - 1 && chainRow < rowCount - 1) {
      const edgeX = reversed ? x : x + tileWidth;
      const nextRowY = startY + (chainRow + 1) * stepY + tileHeight / 2;
      const currentY = y + tileHeight / 2;
      line(canvas, edgeX, currentY, edgeX, nextRowY, "#E4CB91", 4);
    }
  }

  const current = match.turnIndex === 0 ? 0 : 1;
  const playerOneCount = match.hands[match.playerIds[0]]?.length ?? 7;
  const playerTwoCount = match.hands[match.playerIds[1]]?.length ?? 7;
  roundedRect(canvas, 92, 525, 266, 34, 12, current === 0 ? "#A46724" : "#07543F");
  roundedRect(canvas, 602, 525, 266, 34, 12, current === 1 ? "#A46724" : "#07543F");
  drawText(canvas, `JOGADOR 1  ${playerOneCount} PECAS`, 112, 538, "#F2EAD8", 2);
  drawText(canvas, `JOGADOR 2  ${playerTwoCount} PECAS`, 622, 538, "#F2EAD8", 2);
  drawText(canvas, `MONTE ${match.boneyard.length}`, 430, 540, "#D5E7D9", 2);
  return encodePng(canvas);
}

function renderHand(match, playerId) {
  const hand = match.hands[playerId] || [];
  const columns = 7; const rows = Math.max(1, Math.ceil(hand.length / columns));
  const canvas = createCanvas(860, 42 + rows * 124, "#10251D");
  roundedRect(canvas, 8, 8, 844, canvas.height - 16, 18, "#0A684B");
  drawText(canvas, "SUA MAO", 30, 22, "#F2EAD8", 2);
  for (let index = 0; index < hand.length; index++) {
    const tile = match.tiles[hand[index]];
    const row = Math.floor(index / columns);
    const column = index % columns;
    drawTile(canvas, 42 + column * 112, 56 + row * 124, tile.left, tile.right, 66, 92, true);
  }
  return encodePng(canvas);
}

module.exports = { renderBoard, renderHand };
