const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FRAME_W = 56;
const FRAME_H = 56;

// Color palette (RGBA)
const PALETTE = {
  '.': [0, 0, 0, 0],           // transparent
  'O': [43, 24, 16, 255],      // dark warm outline
  'B': [122, 73, 40, 255],     // moose brown
  'b': [94, 52, 25, 255],      // moose shadow brown
  'L': [156, 97, 55, 255],     // moose highlight brown
  'A': [214, 165, 102, 255],   // antler tan
  'a': [179, 130, 70, 255],    // antler shadow
  'H': [232, 195, 142, 255],   // antler highlight
  'M': [244, 223, 193, 255],   // cream muzzle
  'm': [223, 194, 157, 255],   // muzzle shadow
  'E': [26, 16, 22, 255],      // eye / nostril dark
  'W': [255, 255, 255, 255],   // eye shine / white
  'C': [230, 138, 138, 255],   // rosy cheek
  'P': [232, 122, 144, 255],   // pink tongue
  'T': [46, 196, 182, 255],    // headphone teal band
  't': [114, 239, 226, 255],   // headphone teal highlight
  'R': [255, 93, 115, 255],    // headphone coral earcup
  'r': [255, 143, 160, 255],   // headphone coral highlight
  'K': [58, 36, 26, 255],      // hoof dark
  'Y': [255, 214, 70, 255],    // sparkle / note gold
  'S': [130, 225, 255, 255],   // music note blue
};

// Minimal PNG encoder
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Raw scanlines with filter type 0
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Drawing helpers on a 56x56 pixel buffer
function createCanvas(w = FRAME_W, h = FRAME_H) {
  return Buffer.alloc(w * h * 4, 0);
}

function setPixel(buf, x, y, code, w = FRAME_W, h = FRAME_H) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= w || iy < 0 || iy >= h) return;
  const col = PALETTE[code];
  if (!col || col[3] === 0) return;
  const idx = (iy * w + ix) * 4;
  buf[idx] = col[0];
  buf[idx + 1] = col[1];
  buf[idx + 2] = col[2];
  buf[idx + 3] = col[3];
}

function fillRect(buf, x, y, rw, rh, code) {
  for (let dy = 0; dy < rh; dy++) {
    for (let dx = 0; dx < rw; dx++) {
      setPixel(buf, x + dx, y + dy, code);
    }
  }
}

function fillEllipse(buf, cx, cy, rx, ry, code) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1.0) {
        setPixel(buf, x, y, code);
      }
    }
  }
}

function drawOutlinedEllipse(buf, cx, cy, rx, ry, fillCode, outlineCode = 'O') {
  fillEllipse(buf, cx, cy, rx + 1, ry + 1, outlineCode);
  fillEllipse(buf, cx, cy, rx, ry, fillCode);
}

function drawPixelArtLines(buf, ox, oy, lines) {
  for (let r = 0; r < lines.length; r++) {
    const row = lines[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch !== '.') setPixel(buf, ox + c, oy + r, ch);
    }
  }
}

/**
 * Draw the 2D pixel-art moose in a 56x56 frame with modular pose parameters.
 */
function drawMooseFrame(opts = {}) {
  const {
    bodyY = 0,
    headY = 0,
    headX = 0,
    antlerY = 0,
    eyeState = 'open', // 'open' | 'half' | 'closed' | 'wide' | 'happy'
    mouthState = 'smile', // 'smile' | 'open' | 'o' | 'flat'
    leftArm = 'rest', // 'rest' | 'up'
    rightArm = 'rest', // 'rest' | 'up' | 'wave1' | 'wave2'
    legs = 'stand', // 'stand' | 'jump'
    sparkle = 0, // 0, 1, 2
    note = 0, // 0, 1, 2
    excl = false,
  } = opts;

  const buf = createCanvas();
  const cx = 28;
  const by = bodyY;
  const hx = cx + headX;
  const hy = 26 + headY;

  // 1. Subtle ground shadow (when standing)
  if (legs === 'stand') {
    for (let x = 18; x <= 38; x++) {
      const idx = (52 * FRAME_W + x) * 4;
      buf[idx] = 20;
      buf[idx + 1] = 15;
      buf[idx + 2] = 25;
      buf[idx + 3] = 55;
    }
  }

  // 2. Legs / Hooves
  if (legs === 'stand') {
    // Left leg
    fillRect(buf, 20, 44 + by, 5, 7, 'O');
    fillRect(buf, 21, 44 + by, 3, 5, 'b');
    fillRect(buf, 21, 48 + by, 3, 2, 'K');
    // Right leg
    fillRect(buf, 31, 44 + by, 5, 7, 'O');
    fillRect(buf, 32, 44 + by, 3, 5, 'b');
    fillRect(buf, 32, 48 + by, 3, 2, 'K');
  } else if (legs === 'walkL') {
    // Left leg lifted forward, right leg planted
    fillRect(buf, 19, 41 + by, 5, 6, 'O');
    fillRect(buf, 20, 41 + by, 3, 4, 'b');
    fillRect(buf, 20, 44 + by, 3, 2, 'K');

    fillRect(buf, 31, 44 + by, 5, 7, 'O');
    fillRect(buf, 32, 44 + by, 3, 5, 'b');
    fillRect(buf, 32, 48 + by, 3, 2, 'K');
  } else if (legs === 'walkR') {
    // Left leg planted, right leg lifted forward
    fillRect(buf, 20, 44 + by, 5, 7, 'O');
    fillRect(buf, 21, 44 + by, 3, 5, 'b');
    fillRect(buf, 21, 48 + by, 3, 2, 'K');

    fillRect(buf, 32, 41 + by, 5, 6, 'O');
    fillRect(buf, 33, 41 + by, 3, 4, 'b');
    fillRect(buf, 33, 44 + by, 3, 2, 'K');
  } else {
    // Jump pose (tucked legs)
    fillRect(buf, 19, 43 + by, 5, 5, 'O');
    fillRect(buf, 20, 43 + by, 3, 3, 'b');
    fillRect(buf, 20, 46 + by, 3, 2, 'K');

    fillRect(buf, 32, 43 + by, 5, 5, 'O');
    fillRect(buf, 33, 43 + by, 3, 3, 'b');
    fillRect(buf, 33, 46 + by, 3, 2, 'K');
  }

  // 3. Cute chubby body
  drawOutlinedEllipse(buf, cx, 40 + by, 9, 7, 'B');
  fillEllipse(buf, cx, 41 + by, 6, 4, 'L'); // lighter belly

  // 4. Arms / Front hooves
  // Left arm
  if (leftArm === 'rest') {
    fillRect(buf, 16, 36 + by, 4, 7, 'O');
    fillRect(buf, 17, 37 + by, 2, 4, 'B');
    fillRect(buf, 17, 41 + by, 2, 2, 'K');
  } else if (leftArm === 'up') {
    fillRect(buf, 13, 30 + by, 5, 6, 'O');
    fillRect(buf, 14, 31 + by, 3, 3, 'B');
    fillRect(buf, 14, 30 + by, 3, 2, 'K');
  }

  // Right arm
  if (rightArm === 'rest') {
    fillRect(buf, 36, 36 + by, 4, 7, 'O');
    fillRect(buf, 37, 37 + by, 2, 4, 'B');
    fillRect(buf, 37, 41 + by, 2, 2, 'K');
  } else if (rightArm === 'up') {
    fillRect(buf, 38, 30 + by, 5, 6, 'O');
    fillRect(buf, 39, 31 + by, 3, 3, 'B');
    fillRect(buf, 39, 30 + by, 3, 2, 'K');
  } else if (rightArm === 'wave1') {
    fillRect(buf, 39, 28 + by, 5, 7, 'O');
    fillRect(buf, 40, 29 + by, 3, 4, 'B');
    fillRect(buf, 40, 28 + by, 3, 2, 'K');
  } else if (rightArm === 'wave2') {
    fillRect(buf, 41, 26 + by, 5, 7, 'O');
    fillRect(buf, 42, 27 + by, 3, 4, 'B');
    fillRect(buf, 42, 26 + by, 3, 2, 'K');
  }

  // 5. Antlers (drawn behind head & headphones)
  const ay = hy - 14 + antlerY;
  // Left antler
  const leftAntler = [
    '..OO...OO...',
    '.OAAO.OAAO..',
    '.OAHAOOAHO..',
    '..OAAAOAAO..',
    'OO.OAAAAO...',
    'OAO.OAAAOO..',
    'OAHAAAAAAO..',
    '.OaaaaAAAO..',
    '..OOOOOAAO..',
    '......OaaO..',
  ];
  drawPixelArtLines(buf, hx - 18, ay, leftAntler);

  // Right antler (mirrored)
  const rightAntler = leftAntler.map((row) => row.split('').reverse().join(''));
  drawPixelArtLines(buf, hx + 6, ay, rightAntler);

  // 6. Ears (sticking out behind headphone cups)
  fillRect(buf, hx - 14, hy - 4, 4, 5, 'O');
  fillRect(buf, hx - 13, hy - 3, 2, 3, 'B');
  fillRect(buf, hx + 10, hy - 4, 4, 5, 'O');
  fillRect(buf, hx + 11, hy - 3, 2, 3, 'B');

  // 7. Head
  drawOutlinedEllipse(buf, hx, hy, 11, 9, 'B');
  fillEllipse(buf, hx, hy - 3, 8, 4, 'L'); // forehead highlight

  // 8. Colorful Headphones (Teal band over top of head + Coral earcups)
  // Band arc
  for (let dx = -11; dx <= 11; dx++) {
    const arcY = Math.round(hy - 10 + (dx * dx) / 22);
    setPixel(buf, hx + dx, arcY - 1, 'O');
    setPixel(buf, hx + dx, arcY, 'T');
    setPixel(buf, hx + dx, arcY + 1, dx % 3 === 0 ? 't' : 'T');
    setPixel(buf, hx + dx, arcY + 2, 'O');
  }
  // Left earcup
  fillRect(buf, hx - 13, hy - 4, 5, 8, 'O');
  fillRect(buf, hx - 12, hy - 3, 3, 6, 'R');
  fillRect(buf, hx - 12, hy - 2, 1, 3, 'r');
  // Right earcup
  fillRect(buf, hx + 8, hy - 4, 5, 8, 'O');
  fillRect(buf, hx + 9, hy - 3, 3, 6, 'R');
  fillRect(buf, hx + 11, hy - 2, 1, 3, 'r');

  // 9. Cream-colored Muzzle
  drawOutlinedEllipse(buf, hx, hy + 5, 8, 5, 'M');
  fillRect(buf, hx - 5, hy + 8, 10, 1, 'm'); // subtle bottom shading

  // Nostrils
  fillRect(buf, hx - 4, hy + 3, 2, 2, 'E');
  fillRect(buf, hx + 2, hy + 3, 2, 2, 'E');

  // 10. Expressive Eyes
  const ey = hy - 2;
  if (eyeState === 'open') {
    // Left eye
    fillRect(buf, hx - 6, ey, 3, 3, 'E');
    setPixel(buf, hx - 6, ey, 'W');
    // Right eye
    fillRect(buf, hx + 3, ey, 3, 3, 'E');
    setPixel(buf, hx + 3, ey, 'W');
  } else if (eyeState === 'half') {
    fillRect(buf, hx - 6, ey + 1, 3, 2, 'E');
    fillRect(buf, hx + 3, ey + 1, 3, 2, 'E');
  } else if (eyeState === 'closed') {
    fillRect(buf, hx - 6, ey + 2, 3, 1, 'E');
    fillRect(buf, hx + 3, ey + 2, 3, 1, 'E');
  } else if (eyeState === 'wide') {
    fillRect(buf, hx - 7, ey - 1, 4, 4, 'W');
    fillRect(buf, hx - 6, ey, 2, 2, 'E');
    fillRect(buf, hx + 3, ey - 1, 4, 4, 'W');
    fillRect(buf, hx + 4, ey, 2, 2, 'E');
  } else if (eyeState === 'happy') {
    // Happy curved "^ ^" eyes
    setPixel(buf, hx - 6, ey + 1, 'E');
    setPixel(buf, hx - 5, ey, 'E');
    setPixel(buf, hx - 4, ey + 1, 'E');
    setPixel(buf, hx + 3, ey + 1, 'E');
    setPixel(buf, hx + 4, ey, 'E');
    setPixel(buf, hx + 5, ey + 1, 'E');
  }

  // Rosy cheeks
  fillRect(buf, hx - 8, hy + 2, 2, 2, 'C');
  fillRect(buf, hx + 6, hy + 2, 2, 2, 'C');

  // 11. Mouth
  const my = hy + 6;
  if (mouthState === 'smile') {
    setPixel(buf, hx - 2, my, 'E');
    setPixel(buf, hx - 1, my + 1, 'E');
    setPixel(buf, hx, my + 1, 'E');
    setPixel(buf, hx + 1, my + 1, 'E');
    setPixel(buf, hx + 2, my, 'E');
  } else if (mouthState === 'open') {
    fillRect(buf, hx - 2, my, 4, 3, 'E');
    fillRect(buf, hx - 1, my + 1, 2, 2, 'P');
  } else if (mouthState === 'o') {
    fillRect(buf, hx - 1, my, 3, 3, 'E');
    setPixel(buf, hx, my + 1, 'P');
  } else if (mouthState === 'flat') {
    fillRect(buf, hx - 2, my + 1, 4, 1, 'E');
  }

  // 12. Optional sparkles / music notes / exclamation
  if (sparkle === 1) {
    setPixel(buf, 8, 12, 'Y');
    setPixel(buf, 7, 13, 'Y');
    setPixel(buf, 9, 13, 'Y');
    setPixel(buf, 8, 14, 'Y');
  } else if (sparkle === 2) {
    setPixel(buf, 47, 10, 'Y');
    setPixel(buf, 46, 11, 'Y');
    setPixel(buf, 48, 11, 'Y');
    setPixel(buf, 47, 12, 'Y');
  }

  if (note === 1) {
    // Small eighth note top-right
    fillRect(buf, 45, 7, 2, 4, 'S');
    setPixel(buf, 47, 7, 'S');
    fillRect(buf, 43, 10, 2, 2, 'S');
  } else if (note === 2) {
    fillRect(buf, 46, 5, 2, 4, 'Y');
    setPixel(buf, 48, 5, 'Y');
    fillRect(buf, 44, 8, 2, 2, 'Y');
  }

  if (excl) {
    fillRect(buf, 45, 8, 2, 5, 'R');
    fillRect(buf, 45, 14, 2, 2, 'R');
  }

  return buf;
}

function buildSpriteSheet(frames) {
  const sheetW = FRAME_W * frames.length;
  const sheetH = FRAME_H;
  const sheet = Buffer.alloc(sheetW * sheetH * 4, 0);

  frames.forEach((frameBuf, i) => {
    for (let y = 0; y < FRAME_H; y++) {
      const srcStart = y * FRAME_W * 4;
      const dstStart = (y * sheetW + i * FRAME_W) * 4;
      frameBuf.copy(sheet, dstStart, srcStart, srcStart + FRAME_W * 4);
    }
  });

  return encodePNG(sheetW, sheetH, sheet);
}

const animations = {
  // 5 frames: gentle breathing idle
  idle: [
    drawMooseFrame({ bodyY: 0, headY: 0 }),
    drawMooseFrame({ bodyY: 0, headY: 0, antlerY: 0 }),
    drawMooseFrame({ bodyY: 1, headY: 1, antlerY: 0 }),
    drawMooseFrame({ bodyY: 1, headY: 1, antlerY: 1 }),
    drawMooseFrame({ bodyY: 0, headY: 0, antlerY: 0 }),
  ],
  // 3 frames: blink
  blink: [
    drawMooseFrame({ eyeState: 'half' }),
    drawMooseFrame({ eyeState: 'closed' }),
    drawMooseFrame({ eyeState: 'half' }),
  ],
  // 5 frames: excited jump with raised arms, happy eyes & notes
  excited: [
    drawMooseFrame({ bodyY: 1, headY: 2, eyeState: 'happy', mouthState: 'open', sparkle: 1 }),
    drawMooseFrame({ bodyY: -3, headY: -4, antlerY: -1, eyeState: 'happy', mouthState: 'open', leftArm: 'up', rightArm: 'up', legs: 'jump', note: 1 }),
    drawMooseFrame({ bodyY: -5, headY: -6, antlerY: -1, eyeState: 'wide', mouthState: 'open', leftArm: 'up', rightArm: 'up', legs: 'jump', sparkle: 2, note: 2 }),
    drawMooseFrame({ bodyY: -2, headY: -3, eyeState: 'happy', mouthState: 'open', leftArm: 'up', rightArm: 'up', legs: 'jump', note: 1 }),
    drawMooseFrame({ bodyY: 1, headY: 1, eyeState: 'happy', mouthState: 'smile', sparkle: 1 }),
  ],
  // 4 frames: happy bounce
  happy: [
    drawMooseFrame({ bodyY: 0, headY: 0, eyeState: 'happy', mouthState: 'smile', sparkle: 1 }),
    drawMooseFrame({ bodyY: -2, headY: -3, eyeState: 'happy', mouthState: 'open', leftArm: 'up', rightArm: 'up' }),
    drawMooseFrame({ bodyY: 0, headY: 0, eyeState: 'happy', mouthState: 'smile', sparkle: 2 }),
    drawMooseFrame({ bodyY: -1, headY: -1, eyeState: 'happy', mouthState: 'smile' }),
  ],
  // 4 frames: cute head tilt
  headTilt: [
    drawMooseFrame({ headX: -1, headY: 0 }),
    drawMooseFrame({ headX: -2, headY: 1, antlerY: 1 }),
    drawMooseFrame({ headX: 2, headY: 1, antlerY: 1 }),
    drawMooseFrame({ headX: 1, headY: 0 }),
  ],
  // 4 frames: waving hoof
  wave: [
    drawMooseFrame({ eyeState: 'happy', mouthState: 'smile', rightArm: 'wave1' }),
    drawMooseFrame({ eyeState: 'happy', mouthState: 'open', rightArm: 'wave2', sparkle: 2 }),
    drawMooseFrame({ eyeState: 'happy', mouthState: 'smile', rightArm: 'wave1' }),
    drawMooseFrame({ eyeState: 'happy', mouthState: 'open', rightArm: 'wave2', note: 1 }),
  ],
  // 3 frames: surprised
  surprised: [
    drawMooseFrame({ bodyY: -2, headY: -2, eyeState: 'wide', mouthState: 'o', leftArm: 'up', rightArm: 'up', excl: true }),
    drawMooseFrame({ bodyY: -1, headY: -1, eyeState: 'wide', mouthState: 'o', excl: true }),
    drawMooseFrame({ bodyY: 0, headY: 0, eyeState: 'wide', mouthState: 'o' }),
  ],
  // 4 frames: playful shake
  shake: [
    drawMooseFrame({ headX: -2, bodyY: 0, eyeState: 'happy', mouthState: 'smile' }),
    drawMooseFrame({ headX: 2, bodyY: -1, eyeState: 'happy', mouthState: 'open' }),
    drawMooseFrame({ headX: -2, bodyY: 0, eyeState: 'happy', mouthState: 'smile', sparkle: 1 }),
    drawMooseFrame({ headX: 2, bodyY: -1, eyeState: 'happy', mouthState: 'open', sparkle: 2 }),
  ],
  // 6 frames: cheerful walk cycle
  walk: [
    drawMooseFrame({ bodyY: 0, headY: 0, legs: 'walkL' }),
    drawMooseFrame({ bodyY: -1, headY: -1, antlerY: -1, legs: 'walkL', rightArm: 'wave1' }),
    drawMooseFrame({ bodyY: 0, headY: 0, legs: 'stand' }),
    drawMooseFrame({ bodyY: 0, headY: 0, legs: 'walkR' }),
    drawMooseFrame({ bodyY: -1, headY: -1, antlerY: -1, legs: 'walkR', leftArm: 'up' }),
    drawMooseFrame({ bodyY: 0, headY: 0, legs: 'stand' }),
  ],
};

function buildTrayIcon() {
  // Crop the cute 32x32 head + antlers + headphones from an idle frame
  const full = drawMooseFrame({ eyeState: 'open', mouthState: 'smile' });
  const size = 32;
  const ox = 12; // center 28 - 16
  const oy = 6;  // top of antlers & head
  const icon = Buffer.alloc(size * size * 4, 0);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sx = ox + x;
      const sy = oy + y;
      if (sx >= 0 && sx < FRAME_W && sy >= 0 && sy < FRAME_H) {
        const srcIdx = (sy * FRAME_W + sx) * 4;
        const dstIdx = (y * size + x) * 4;
        icon[dstIdx] = full[srcIdx];
        icon[dstIdx + 1] = full[srcIdx + 1];
        icon[dstIdx + 2] = full[srcIdx + 2];
        icon[dstIdx + 3] = full[srcIdx + 3];
      }
    }
  }
  return encodePNG(size, size, icon);
}

const outDir = path.join(__dirname, '..', 'public', 'sprites');
fs.mkdirSync(outDir, { recursive: true });

for (const [name, frames] of Object.entries(animations)) {
  const png = buildSpriteSheet(frames);
  const filePath = path.join(outDir, `moose-${name}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`Generated ${filePath} (${frames.length} frames, ${png.length} bytes)`);
}

const trayPng = buildTrayIcon();
const trayPath = path.join(outDir, 'tray-icon.png');
fs.writeFileSync(trayPath, trayPng);
console.log(`Generated ${trayPath} (32x32, ${trayPng.length} bytes)`);
