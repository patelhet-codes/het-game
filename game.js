/* ============================================================
   KHETSU – Full Game Engine
   ============================================================ */

'use strict';

// ── Constants ──────────────────────────────────────────────────────
const COLS   = 8;
const ROWS   = 8;
const TYPES  = 6;
const IMAGES = [
  'images/candy1.png',
  'images/candy2.png',
  'images/candy3.png',
  'images/candy4.png',
  'images/candy5.png',
  'images/candy6.png',
];
const COLORS = ['c1','c2','c3','c4','c5','c6'];

// ── Level System (100,000 Levels!) ───────────────────────────
const MAX_LEVEL = 100000;

/**
 * Procedurally generate config for any level 1-100000.
 * Goal scales exponentially (but capped per tier).
 * Moves shrink slowly, never below 15.
 */
function getLevelConfig(lvl) {
  // Tier thresholds
  const tier = lvl <= 10    ? 1
             : lvl <= 50    ? 2
             : lvl <= 200   ? 3
             : lvl <= 1000  ? 4
             : lvl <= 5000  ? 5
             : lvl <= 20000 ? 6
             : lvl <= 50000 ? 7
             :                8;

  // Base goal per tier, scaled by level within tier
  const tierBases  = [0, 800, 1500, 3000, 7000, 20000, 60000, 200000, 700000];
  const tierScales = [0, 200,  500, 1500, 6000, 15000, 50000, 150000, 500000];
  const goal = Math.round(
    (tierBases[tier] + tierScales[tier] * (lvl / MAX_LEVEL) * 100) * Math.sqrt(lvl)
  );

  // Moves: start at 30, reduce slowly, floor at 15
  const moves = Math.max(15, Math.round(30 - Math.log10(lvl + 1) * 4));

  return { goal: Math.max(500, goal), moves };
}

// ── Game State ─────────────────────────────────────────────────────
let board        = [];   // 2D array of {type, special}
let score        = 0;
let moves        = 30;
let level        = 1;
let goalScore    = 1000;
let selected     = null; // {row, col}
let processing   = false;
let comboCount   = 0;
let activeBooster= null; // 'bomb' | 'rainbow' | 'hammer' | null

let boosters = { bomb: 3, rainbow: 2, shuffle: 2, hammer: 3 };

// DOM refs
const boardEl     = document.getElementById('board');
const scoreEl     = document.getElementById('scoreDisplay');
const movesEl     = document.getElementById('movesDisplay');
const levelEl     = document.getElementById('levelDisplay');
const goalTextEl  = document.getElementById('goalText');
const progressEl  = document.getElementById('progressBar');
const progLabelEl = document.getElementById('progressLabel');
const overlay     = document.getElementById('overlay');
const overlayIcon = document.getElementById('overlayIcon');
const overlayTitle= document.getElementById('overlayTitle');
const overlayMsg  = document.getElementById('overlayMsg');
const overlayBtn  = document.getElementById('overlayBtn');
const finalScoreEl= document.getElementById('finalScoreDisplay');
const comboToast  = document.getElementById('comboToast');

// ── Init ───────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  createParticles();
  initBoosterButtons();
  initLevelJump();
  startLevel(1);
});

// ── Level Jump ─────────────────────────────────────────────────────
function initLevelJump() {
  const input = document.getElementById('levelJumpInput');
  const btn   = document.getElementById('levelJumpBtn');

  function doJump() {
    const val = parseInt(input.value, 10);
    if (!isNaN(val) && val >= 1 && val <= MAX_LEVEL) {
      input.value = '';
      startLevel(val);
    } else {
      input.style.borderColor = '#f72585';
      setTimeout(() => (input.style.borderColor = ''), 800);
    }
  }

  btn.addEventListener('click', doJump);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') doJump(); });
}

// ── Background Particles ───────────────────────────────────────────
function createParticles() {
  const container = document.getElementById('bgParticles');
  const count = 25;
  const colors = ['#f72585','#7209b7','#4cc9f0','#ffd60a','#06d6a0'];

  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 60 + 20;
    p.style.cssText = `
      width:${size}px; height:${size}px;
      left:${Math.random()*100}%;
      background:${colors[Math.floor(Math.random()*colors.length)]};
      animation-duration:${Math.random()*15+10}s;
      animation-delay:${Math.random()*-15}s;
    `;
    container.appendChild(p);
  }
}

// ── Level Management ───────────────────────────────────────────────
function startLevel(lvl) {
  level     = Math.max(1, Math.min(lvl, MAX_LEVEL));
  const cfg = getLevelConfig(level);
  goalScore = cfg.goal;
  moves     = cfg.moves;
  score     = 0;
  selected  = null;
  comboCount= 0;
  activeBooster = null;

  levelEl.textContent  = level.toLocaleString();
  updateScore(0);
  updateMoves(moves);
  updateGoal();
  overlay.style.display = 'none';
  deselectAllBoosters();

  generateBoard();
  renderBoard();
}

// ── Board Generation ───────────────────────────────────────────────
function generateBoard() {
  do {
    board = [];
    for (let r = 0; r < ROWS; r++) {
      board[r] = [];
      for (let c = 0; c < COLS; c++) {
        board[r][c] = randomCandy(r, c);
      }
    }
  } while (!hasValidMoves());
}

function randomCandy(r, c) {
  let type;
  do {
    type = Math.floor(Math.random() * TYPES);
  } while (
    (c >= 2 && board[r][c-1]?.type === type && board[r][c-2]?.type === type) ||
    (r >= 2 && board[r-1]?.[c]?.type === type && board[r-2]?.[c]?.type === type)
  );
  return { type, special: null };
}

// ── Rendering ─────────────────────────────────────────────────────
function renderBoard() {
  boardEl.innerHTML = '';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      boardEl.appendChild(createCell(r, c));
    }
  }
}

function createCell(r, c) {
  const candy = board[r][c];
  const el = document.createElement('div');
  el.className = `cell ${COLORS[candy.type]}`;
  el.dataset.row = r;
  el.dataset.col = c;
  el.id = `cell-${r}-${c}`;

  // Use Het avatar image as the tile face
  const img = document.createElement('img');
  img.src = IMAGES[candy.type];
  img.alt = 'Het';
  img.className = 'candy-img';
  img.draggable = false;
  el.appendChild(img);

  if (candy.special === 'striped-h') el.classList.add('striped-h');
  if (candy.special === 'striped-v') el.classList.add('striped-v');
  if (candy.special === 'rainbow')   el.classList.add('rainbow');
  if (candy.special === 'bomb')      el.classList.add('bomb');

  el.addEventListener('click', () => onCellClick(r, c));
  return el;
}

function getCell(r, c) {
  return document.getElementById(`cell-${r}-${c}`);
}

function updateCellDisplay(r, c) {
  const old = getCell(r, c);
  if (!old) return;
  const fresh = createCell(r, c);
  fresh.classList.add('falling');
  old.replaceWith(fresh);
}

// ── Click Handler ─────────────────────────────────────────────────
function onCellClick(r, c) {
  if (processing) return;

  // Booster mode
  if (activeBooster) {
    applyBooster(activeBooster, r, c);
    return;
  }

  if (!selected) {
    selectCell(r, c);
    return;
  }

  const { row: sr, col: sc } = selected;

  if (sr === r && sc === c) {
    deselectCell(sr, sc);
    selected = null;
    return;
  }

  if (isAdjacent(sr, sc, r, c)) {
    deselectCell(sr, sc);
    selected = null;
    attemptSwap(sr, sc, r, c);
  } else {
    deselectCell(sr, sc);
    selectCell(r, c);
  }
}

function selectCell(r, c) {
  selected = { row: r, col: c };
  getCell(r, c)?.classList.add('selected');
}

function deselectCell(r, c) {
  getCell(r, c)?.classList.remove('selected');
}

function isAdjacent(r1, c1, r2, c2) {
  return (Math.abs(r1-r2) + Math.abs(c1-c2)) === 1;
}

// ── Swap Logic ────────────────────────────────────────────────────
async function attemptSwap(r1, c1, r2, c2) {
  processing = true;
  animateSwap(r1, c1, r2, c2);
  await sleep(220);

  swapCells(r1, c1, r2, c2);

  const matches = findMatches();
  if (matches.length > 0) {
    spendMove();
    comboCount = 0;
    await processMatches(matches);
  } else {
    // Invalid – swap back
    swapCells(r1, c1, r2, c2);
    animateSwap(r1, c1, r2, c2);
    getCell(r1, c1)?.classList.add('invalid');
    getCell(r2, c2)?.classList.add('invalid');
    await sleep(300);
    getCell(r1, c1)?.classList.remove('invalid');
    getCell(r2, c2)?.classList.remove('invalid');
  }

  processing = false;
  checkGameEnd();
}

function animateSwap(r1, c1, r2, c2) {
  const e1 = getCell(r1, c1);
  const e2 = getCell(r2, c2);
  if (!e1 || !e2) return;

  if (c2 > c1) { e1.classList.add('swap-right'); e2.classList.add('swap-left'); }
  else if (c2 < c1) { e1.classList.add('swap-left'); e2.classList.add('swap-right'); }
  else if (r2 > r1) { e1.classList.add('swap-down'); e2.classList.add('swap-up'); }
  else { e1.classList.add('swap-up'); e2.classList.add('swap-down'); }

  setTimeout(() => {
    e1.classList.remove('swap-right','swap-left','swap-up','swap-down');
    e2.classList.remove('swap-right','swap-left','swap-up','swap-down');
  }, 260);
}

function swapCells(r1, c1, r2, c2) {
  [board[r1][c1], board[r2][c2]] = [board[r2][c2], board[r1][c1]];
  updateCellDisplay(r1, c1);
  updateCellDisplay(r2, c2);
}

// ── Match Finding ─────────────────────────────────────────────────
function findMatches() {
  const matched = new Set();

  // Horizontal
  for (let r = 0; r < ROWS; r++) {
    let start = 0;
    while (start < COLS) {
      let end = start;
      while (end < COLS && board[r][end]?.type === board[r][start]?.type) end++;
      const len = end - start;
      if (len >= 3) {
        for (let c = start; c < end; c++) matched.add(`${r},${c},${len},h`);
      }
      start = end;
    }
  }

  // Vertical
  for (let c = 0; c < COLS; c++) {
    let start = 0;
    while (start < ROWS) {
      let end = start;
      while (end < ROWS && board[end]?.[c]?.type === board[start]?.[c]?.type) end++;
      const len = end - start;
      if (len >= 3) {
        for (let r = start; r < end; r++) matched.add(`${r},${c},${len},v`);
      }
      start = end;
    }
  }

  // Convert to array of {row, col, matchLen, dir}
  return [...matched].map(k => {
    const [r, c, ml, dir] = k.split(',');
    return { row: +r, col: +c, matchLen: +ml, dir };
  });
}

// ── Match Processing ───────────────────────────────────────────────
async function processMatches(matches) {
  comboCount++;
  const pts = calculatePoints(matches, comboCount);
  showComboToast(comboCount, pts);

  // Determine specials to create
  const specials = detectSpecials(matches);

  // Highlight matched cells
  const matchedSet = new Set(matches.map(m => `${m.row},${m.col}`));
  matchedSet.forEach(key => {
    const [r, c] = key.split(',').map(Number);
    const el = getCell(r, c);
    if (el) el.classList.add('matched');
    spawnSparkles(r, c);
  });

  await sleep(380);

  // Remove matched cells, create specials
  matchedSet.forEach(key => {
    const [r, c] = key.split(',').map(Number);
    board[r][c] = null;
  });

  // Place special candies
  specials.forEach(({ row, col, type, special }) => {
    board[row][col] = { type, special };
  });

  updateScore(pts);
  showScorePopups(matches, pts);

  await applyGravity();
  renderBoard();

  await sleep(100);

  const newMatches = findMatches();
  if (newMatches.length > 0) {
    await processMatches(newMatches);
  } else {
    comboCount = 0;
    if (!hasValidMoves()) await shuffleBoard();
  }
}

function calculatePoints(matches, combo) {
  let base = 0;
  const seen = new Set();
  matches.forEach(({ row, col, matchLen }) => {
    const key = `${row},${col}`;
    if (!seen.has(key)) {
      seen.add(key);
      base += 50 * matchLen;
    }
  });
  return Math.round(base * (1 + (combo - 1) * 0.5));
}

// ── Specials Detection ────────────────────────────────────────────
function detectSpecials(matches) {
  const specials = [];
  const groups = groupMatchRuns(matches);

  groups.forEach(({ cells, len, dir, type }) => {
    if (len === 5) {
      const mid = cells[Math.floor(cells.length / 2)];
      specials.push({ row: mid.row, col: mid.col, type, special: 'rainbow' });
    } else if (len === 4) {
      const mid = cells[Math.floor(cells.length / 2)];
      specials.push({ row: mid.row, col: mid.col, type, special: dir === 'h' ? 'striped-v' : 'striped-h' });
    }
  });

  return specials;
}

function groupMatchRuns(matches) {
  // Group consecutive same-direction same-type cells
  const hGroups = {};
  const vGroups = {};

  matches.forEach(({ row, col, matchLen, dir }) => {
    if (dir === 'h') {
      const key = `${row},${matchLen}`;
      if (!hGroups[key]) hGroups[key] = { cells: [], len: matchLen, dir: 'h', type: board[row][col]?.type ?? 0 };
      hGroups[key].cells.push({ row, col });
    } else {
      const key = `${col},${matchLen}`;
      if (!vGroups[key]) vGroups[key] = { cells: [], len: matchLen, dir: 'v', type: board[row][col]?.type ?? 0 };
      vGroups[key].cells.push({ row, col });
    }
  });

  return [...Object.values(hGroups), ...Object.values(vGroups)];
}

// ── Gravity / Refill ───────────────────────────────────────────────
async function applyGravity() {
  for (let c = 0; c < COLS; c++) {
    let empty = ROWS - 1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r][c] !== null) {
        if (r !== empty) {
          board[empty][c] = board[r][c];
          board[r][c] = null;
        }
        empty--;
      }
    }
    for (let r = empty; r >= 0; r--) {
      board[r][c] = { type: Math.floor(Math.random() * TYPES), special: null };
    }
  }
  await sleep(60);
}

// ── Score / UI Updates ─────────────────────────────────────────────
function updateScore(pts) {
  score += pts;
  scoreEl.textContent = score.toLocaleString();
  scoreEl.classList.remove('bump');
  void scoreEl.offsetWidth;
  scoreEl.classList.add('bump');

  const pct = Math.min((score / goalScore) * 100, 100);
  progressEl.style.width = `${pct}%`;
  progLabelEl.textContent = `${score.toLocaleString()} / ${goalScore.toLocaleString()}`;
}

function updateMoves(m) {
  moves = m;
  movesEl.textContent = moves;
  movesEl.classList.remove('bump');
  void movesEl.offsetWidth;
  movesEl.classList.add('bump');

  if (moves <= 5) {
    movesEl.style.color = '#f72585';
  } else if (moves <= 10) {
    movesEl.style.color = '#ffd60a';
  } else {
    movesEl.style.color = 'white';
  }
}

function spendMove() {
  updateMoves(moves - 1);
}

function updateGoal() {
  goalTextEl.textContent = `Score ${goalScore.toLocaleString()} pts in ${moves} moves!`;
  progressEl.style.width = '0%';
  progLabelEl.textContent = `0 / ${goalScore.toLocaleString()}`;
}

// ── Combo Toast ────────────────────────────────────────────────────
let toastTimer;
const COMBO_MSGS = ['Nice!','Sweet!','Awesome!','Incredible!','LEGENDARY!','GODLIKE!'];

function showComboToast(combo, pts) {
  const msg = combo >= 2
    ? `${COMBO_MSGS[Math.min(combo-2, COMBO_MSGS.length-1)]} x${combo} Combo! +${pts.toLocaleString()}`
    : `+${pts.toLocaleString()} pts`;

  comboToast.textContent = msg;
  comboToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => comboToast.classList.remove('show'), 1800);
}

// ── Score Popups ──────────────────────────────────────────────────
function showScorePopups(matches, total) {
  if (matches.length === 0) return;
  const m = matches[Math.floor(matches.length / 2)];
  const el = document.createElement('div');
  el.className = 'score-popup';
  el.textContent = `+${total.toLocaleString()}`;

  const cell = getCell(m.row, m.col);
  if (!cell) return;
  const br = boardEl.getBoundingClientRect();
  const cr = cell.getBoundingClientRect();

  el.style.left = `${cr.left - br.left + cr.width/2}px`;
  el.style.top  = `${cr.top  - br.top}px`;
  el.style.transform = 'translateX(-50%)';
  boardEl.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

// ── Sparkles ──────────────────────────────────────────────────────
function spawnSparkles(r, c) {
  const cell = getCell(r, c);
  if (!cell) return;
  const br  = boardEl.getBoundingClientRect();
  const cr  = cell.getBoundingClientRect();
  const cx  = cr.left - br.left + cr.width/2;
  const cy  = cr.top  - br.top  + cr.height/2;
  const colors = ['#f72585','#ffd60a','#4cc9f0','#06d6a0','#9b5de5'];

  for (let i = 0; i < 6; i++) {
    const sp = document.createElement('div');
    sp.className = 'sparkle';
    const size = Math.random() * 8 + 4;
    const angle = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
    const dist  = Math.random() * 40 + 20;
    sp.style.cssText = `
      width:${size}px; height:${size}px;
      left:${cx}px; top:${cy}px;
      background:${colors[Math.floor(Math.random()*colors.length)]};
      --tx:${Math.cos(angle)*dist}px;
      --ty:${Math.sin(angle)*dist}px;
    `;
    boardEl.appendChild(sp);
    sp.addEventListener('animationend', () => sp.remove());
  }
}

// ── Boosters ──────────────────────────────────────────────────────
function initBoosterButtons() {
  document.getElementById('bombBtn').addEventListener('click', () => toggleBooster('bomb'));
  document.getElementById('rainbowBtn').addEventListener('click', () => toggleBooster('rainbow'));
  document.getElementById('shuffleBtn').addEventListener('click', () => useShuffleBooster());
  document.getElementById('hammerBtn').addEventListener('click', () => toggleBooster('hammer'));
}

function toggleBooster(type) {
  if (processing) return;
  if (boosters[type] <= 0) return;

  if (activeBooster === type) {
    activeBooster = null;
    deselectAllBoosters();
  } else {
    activeBooster = type;
    deselectAllBoosters();
    document.getElementById(`${type}Btn`).classList.add('active');
    // Add crosshair to all cells
    boardEl.querySelectorAll('.cell').forEach(el => el.classList.add('booster-target'));
  }
}

function deselectAllBoosters() {
  activeBooster = null;
  ['bomb','rainbow','shuffle','hammer'].forEach(t => {
    document.getElementById(`${t}Btn`)?.classList.remove('active');
  });
  boardEl.querySelectorAll('.cell').forEach(el => el.classList.remove('booster-target'));
}

async function applyBooster(type, r, c) {
  if (processing) return;
  processing = true;
  deselectAllBoosters();
  boosters[type]--;
  document.getElementById(`${type}Count`).textContent = boosters[type];
  if (boosters[type] <= 0) {
    document.getElementById(`${type}Btn`).disabled = true;
  }

  let pts = 0;

  if (type === 'bomb') {
    pts = await bombArea(r, c);
  } else if (type === 'rainbow') {
    pts = await clearColor(board[r][c].type);
  } else if (type === 'hammer') {
    pts = await hammerCell(r, c);
  }

  updateScore(pts);
  await applyGravity();
  renderBoard();

  await sleep(100);
  const newMatches = findMatches();
  if (newMatches.length > 0) {
    comboCount = 0;
    await processMatches(newMatches);
  }

  processing = false;
  checkGameEnd();
}

async function bombArea(r, c) {
  let pts = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = r + dr; const nc = c + dc;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[nr][nc]) {
        spawnSparkles(nr, nc);
        getCell(nr, nc)?.classList.add('matched');
        pts += 100;
        board[nr][nc] = null;
      }
    }
  }
  await sleep(380);
  return pts;
}

async function clearColor(type) {
  let pts = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c]?.type === type) {
        spawnSparkles(r, c);
        getCell(r, c)?.classList.add('matched');
        pts += 80;
        board[r][c] = null;
      }
    }
  }
  await sleep(400);
  return pts;
}

async function hammerCell(r, c) {
  spawnSparkles(r, c);
  getCell(r, c)?.classList.add('matched');
  const pts = 150;
  board[r][c] = null;
  await sleep(380);
  return pts;
}

async function useShuffleBooster() {
  if (processing || boosters.shuffle <= 0) return;
  processing = true;
  boosters.shuffle--;
  document.getElementById('shuffleCount').textContent = boosters.shuffle;
  if (boosters.shuffle <= 0) document.getElementById('shuffleBtn').disabled = true;

  await shuffleBoard();
  processing = false;
}

async function shuffleBoard() {
  const allCandies = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (board[r][c]) allCandies.push(board[r][c]);

  // Fisher-Yates
  for (let i = allCandies.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allCandies[i], allCandies[j]] = [allCandies[j], allCandies[i]];
  }

  let idx = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (board[r][c] !== null) board[r][c] = allCandies[idx++];

  renderBoard();
  showComboToast(0, 0);
  comboToast.textContent = '🔀 Board Shuffled!';
  comboToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => comboToast.classList.remove('show'), 1800);

  await sleep(200);
}

// ── Valid Move Check ──────────────────────────────────────────────
function hasValidMoves() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c < COLS - 1) {
        swapDirect(r, c, r, c+1);
        const h = findMatches().length > 0;
        swapDirect(r, c, r, c+1);
        if (h) return true;
      }
      if (r < ROWS - 1) {
        swapDirect(r, c, r+1, c);
        const v = findMatches().length > 0;
        swapDirect(r, c, r+1, c);
        if (v) return true;
      }
    }
  }
  return false;
}

function swapDirect(r1, c1, r2, c2) {
  [board[r1][c1], board[r2][c2]] = [board[r2][c2], board[r1][c1]];
}

// ── Game End Check ────────────────────────────────────────────────
function checkGameEnd() {
  if (score >= goalScore) {
    showOverlay('win');
    return;
  }
  if (moves <= 0) {
    showOverlay('lose');
  }
}

function showOverlay(state) {
  overlay.style.display = 'flex';
  finalScoreEl.textContent = score.toLocaleString();

  if (state === 'win') {
    const isLast = level >= MAX_LEVEL;
    overlayIcon.textContent  = isLast ? '🏆' : '🎉';
    overlayTitle.textContent = isLast ? 'LEGENDARY MASTER!' : 'Level Complete!';
    overlayMsg.textContent   = isLast
      ? `You beat all ${MAX_LEVEL.toLocaleString()} levels! You are UNSTOPPABLE!`
      : `Level ${level.toLocaleString()} crushed! 💪 ${moves} moves remaining.`;
    overlayBtn.textContent   = isLast ? '🔄 Play Again' : `▶ Level ${(level+1).toLocaleString()}`;
    overlayBtn.onclick = () => {
      if (!isLast) startLevel(level + 1);
      else startLevel(1);
    };
  } else {
    overlayIcon.textContent  = '💔';
    overlayTitle.textContent = 'Out of Moves!';
    overlayMsg.textContent   = `Level ${level.toLocaleString()}: needed ${goalScore.toLocaleString()}, got ${score.toLocaleString()}.`;
    overlayBtn.textContent   = '🔄 Try Again';
    overlayBtn.onclick = () => startLevel(level);
  }
}

// ── Utility ───────────────────────────────────────────────────────
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
