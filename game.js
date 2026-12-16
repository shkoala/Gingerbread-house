"use strict";

const byId = new Map(PIECES.map(piece => [piece.id, piece]));
const levels = [
  {
    title: "Tea time",
    fixed: [
      { type: "table", x: 29, y: 90.2 },
      { type: "chair-gold", x: 13.9, y: 89 },
      { type: "window", x: 42, y: 76.2 },
    ],
    clues: [
      { type: "mug", text: "Put the mug on the table.", areas: [[20, 67, 38, 73]], hint: [32, 69.7] },
      { type: "plates", text: "Put the plates on the table.", areas: [[19, 67, 39, 73.8]], hint: [24, 70] },
      { type: "dog", text: "Put the dog under the table.", areas: [[23, 86, 35, 92]], hint: [29, 90.4] },
    ],
  },
  {
    title: "Upstairs",
    fixed: [
      { type: "bed", x: 31, y: 52.3 },
      { type: "window", x: 63, y: 43.5 },
      { type: "stairs", x: 54, y: 90.1 },
    ],
    clues: [
      { type: "teddy", text: "Put the teddy bear on the bed.", areas: [[23, 37, 37, 47.6]], hint: [30, 43.5] },
      { type: "blocks", text: "Put the blocks next to the bed.", areas: [[12.8, 48, 19.8, 54], [42.5, 48, 54, 54]], hint: [46.5, 51.8] },
    ],
  },
  {
    title: "Cosy evening",
    fixed: [
      { type: "couch", x: 64.5, y: 87.6 },
      { type: "fireplace", x: 83.1, y: 89.8 },
    ],
    clues: [
      { type: "logs", text: "Put the logs in the fireplace.", areas: [[80.5, 84.4, 85.7, 89.2]], hint: [83.1, 87.5] },
      { type: "rug", text: "Put the rug in front of the couch.", areas: [[55.6, 89.2, 73.4, 93]], hint: [64.5, 91.2] },
      { type: "lamp", text: "Put the lamp behind the couch.", areas: [[57.7, 81, 70.7, 85.7]], hint: [65, 84] },
    ],
  },
];

const ui = Object.fromEntries([
  "house", "placed-pieces", "target-hint", "drop-cursor", "feedback", "remove", "undo",
  "reset", "round-status", "panel-title", "listen", "play-help", "filters", "clue-list",
  "tray", "round-actions", "hint", "check", "speaking", "drag-ghost",
].map(id => [id, document.getElementById(id)]));

const savedHouseKey = "shkoala.gingerbread-house.v1";
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const asset = type => `assets/pieces/${type}.webp`;
const pieceHeight = piece => piece.width * 1.5 / piece.ratio;
const pointInside = (x, y, area) => x >= area[0] && y >= area[1] && x <= area[2] && y <= area[3];

function fitPoint(piece, point) {
  const halfWidth = piece.width / 2;
  return {
    x: clamp(point.x, halfWidth + 2, 98 - halfWidth),
    y: clamp(point.y, pieceHeight(piece) + 4, 96),
  };
}

function readHouse() {
  try {
    const saved = JSON.parse(localStorage.getItem(savedHouseKey) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter(item => item && byId.has(item.type) && Number.isFinite(item.x) && Number.isFinite(item.y))
      .map((item, index) => ({ key: `saved-${index}`, type: item.type, ...fitPoint(byId.get(item.type), item) }));
  } catch {
    return [];
  }
}

const build = { pieces: readHouse(), history: [] };
const challenge = { pieces: [], history: [], results: null };
let serial = 0;
let mode = "build";
let filter = "furniture";
let round = 0;
let selection = null;
let keyboardPoint = null;
let shownHint = null;
let drag = null;
let ignorePointerClickUntil = 0;

const currentLevel = () => levels[round];
const currentBoard = () => mode === "build" ? build : challenge;
const solved = () => challenge.results?.every(result => result === "correct") ?? false;

function rememberHouse() {
  try {
    localStorage.setItem(savedHouseKey, JSON.stringify(build.pieces.map(({ type, x, y }) => ({ type, x, y }))));
  } catch {
    // The game is still playable when browser storage is disabled.
  }
}

function announce(message, tone = "") {
  ui.feedback.dataset.tone = tone;
  ui.feedback.textContent = message;
}

function pieceCount() {
  const count = currentBoard().pieces.length;
  if (mode === "build") {
    return count ? `${count} ${count === 1 ? "piece" : "pieces"} in your house.` : "Your house is ready to decorate.";
  }
  return `${count} of ${currentLevel().clues.length} pieces placed.`;
}

function setSelection(next) {
  selection = next;
  keyboardPoint = next ? { x: 50, y: mode === "clues" && round === 1 ? 49 : 84 } : null;
  if (next?.key) {
    const item = currentBoard().pieces.find(piece => piece.key === next.key);
    if (item) keyboardPoint = { x: item.x, y: item.y };
  }
}

function layerFor(piece, y) {
  const base = { wall: 10, floor: 100, standing: 300, small: 1100 }[piece.layer];
  return base + Math.round(y * 6);
}

function makePlaced(item, fixed = false) {
  const piece = byId.get(item.type);
  const element = document.createElement(fixed ? "div" : "button");
  element.className = fixed ? "placed fixed" : "placed";
  element.dataset.type = item.type;
  if (fixed) {
    element.setAttribute("aria-label", `${piece.name}, already in the room`);
  } else {
    element.type = "button";
    element.dataset.key = item.key;
    element.setAttribute("aria-label", `Move ${piece.name}`);
    element.setAttribute("aria-pressed", String(selection?.key === item.key));
    element.classList.toggle("selected", selection?.key === item.key);
    element.disabled = mode === "clues" && solved();
  }
  element.style.setProperty("--x", `${item.x}%`);
  element.style.setProperty("--y", `${item.y}%`);
  element.style.setProperty("--width", `${piece.width}%`);
  element.style.setProperty("--ratio", piece.ratio);
  element.style.zIndex = layerFor(piece, item.y);
  const image = new Image();
  image.src = asset(item.type);
  image.alt = "";
  image.draggable = false;
  element.append(image);
  return element;
}

function renderHouse() {
  const fixed = mode === "clues" ? currentLevel().fixed.map(item => makePlaced(item, true)) : [];
  ui["placed-pieces"].replaceChildren(...fixed, ...currentBoard().pieces.map(item => makePlaced(item)));
  ui.house.classList.toggle("has-selection", Boolean(selection));
  ui.remove.hidden = !selection?.key || (mode === "clues" && solved());
  ui.undo.disabled = !currentBoard().history.length;
  ui.reset.disabled = !currentBoard().pieces.length;
  ui.reset.textContent = mode === "build" ? "Clear" : "Reset room";

  const hint = ui["target-hint"];
  hint.hidden = !shownHint;
  if (shownHint) {
    const [left, top, right, bottom] = shownHint;
    Object.assign(hint.style, { left: `${left}%`, top: `${top}%`, width: `${right - left}%`, height: `${bottom - top}%` });
  }
  updateCursor();
}

function updateCursor() {
  const cursor = ui["drop-cursor"];
  cursor.hidden = !keyboardPoint || document.activeElement !== ui.house || !ui.house.matches(":focus-visible");
  if (keyboardPoint) {
    cursor.style.left = `${keyboardPoint.x}%`;
    cursor.style.top = `${keyboardPoint.y}%`;
  }
}

function renderTray() {
  const playingClues = mode === "clues";
  const visible = playingClues
    ? currentLevel().clues.map(clue => byId.get(clue.type))
    : PIECES.filter(piece => filter === "all" || piece.category === filter);
  const laidTypes = new Set(currentBoard().pieces.map(piece => piece.type));

  ui.tray.replaceChildren(...visible.map(piece => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "piece-card";
    button.dataset.type = piece.id;
    button.disabled = playingClues && solved();
    button.setAttribute("aria-pressed", String(selection?.type === piece.id));
    if (playingClues && laidTypes.has(piece.id)) {
      button.classList.add("placed-card");
      button.setAttribute("aria-label", `Move ${piece.name}`);
    }
    const image = new Image();
    image.src = asset(piece.id);
    image.alt = "";
    image.draggable = false;
    const label = document.createElement("span");
    label.textContent = piece.name;
    button.append(image, label);
    return button;
  }));
}

function renderPanel() {
  const playingClues = mode === "clues";
  ui["panel-title"].textContent = playingClues ? currentLevel().title : "Cookie cupboard";
  ui["round-status"].hidden = !playingClues;
  ui["round-status"].textContent = `Room ${round + 1} of ${levels.length}`;
  ui["play-help"].textContent = playingClues
    ? "Read the clues. Put the pieces in the house, then check."
    : "Drag a piece into the house, or tap a piece and then tap a spot.";
  ui.listen.hidden = !playingClues || !("speechSynthesis" in window);
  ui.filters.hidden = playingClues;
  ui.speaking.hidden = playingClues;
  ui["clue-list"].hidden = !playingClues;
  ui["round-actions"].hidden = !playingClues;
  if (playingClues) {
    ui["clue-list"].replaceChildren(...currentLevel().clues.map((clue, index) => {
      const line = document.createElement("li");
      line.textContent = clue.text;
      if (challenge.results) line.dataset.result = challenge.results[index];
      return line;
    }));
    ui.hint.disabled = solved();
    ui.check.textContent = solved() ? (round + 1 < levels.length ? "Next room" : "Play again") : "Check";
  }
  renderTray();
}

function render() {
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  for (const button of ui.filters.querySelectorAll("[data-filter]")) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
  }
  renderHouse();
  renderPanel();
}

function updatePieces(pieces) {
  const board = currentBoard();
  board.history.push(board.pieces);
  if (board.history.length > 40) board.history.shift();
  board.pieces = pieces;
  if (mode === "build") rememberHouse();
  else challenge.results = null;
  setSelection(null);
  shownHint = null;
  render();
}

function place(item, point, keepFocus = false) {
  const type = byId.get(item.type);
  const existing = currentBoard().pieces.find(piece => piece.key === item.key);
  const key = existing?.key ?? `piece-${++serial}`;
  const piece = { type: item.type, key, ...fitPoint(type, point) };
  updatePieces([...currentBoard().pieces.filter(candidate => candidate.key !== key), piece]);
  announce(`${existing ? "Moved" : "Placed"} ${type.name}. ${pieceCount()}`);
  if (keepFocus) ui["placed-pieces"].querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
}

function select(item, withKeyboard = false) {
  if (selection?.type === item.type && selection?.key === item.key) {
    setSelection(null);
    announce(pieceCount());
    render();
    return;
  }
  setSelection(item);
  render();
  const piece = byId.get(item.type);
  announce(`Choose a spot for the ${piece.name}.`);
  if (withKeyboard) ui.house.focus({ preventScroll: true });
  else if (window.innerWidth <= 750) {
    const box = ui.house.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight * .92) ui.house.scrollIntoView({ block: "start" });
  }
  updateCursor();
}

function trayChoice(type) {
  return {
    type,
    key: mode === "clues" ? currentBoard().pieces.find(piece => piece.type === type)?.key : undefined,
  };
}

function onStage(clientX, clientY) {
  const rect = ui.house.getBoundingClientRect();
  return {
    x: 100 * (clientX - rect.left) / rect.width,
    y: 100 * (clientY - rect.top) / rect.height,
  };
}

function beginDrag(event, item, source) {
  if (drag || event.button !== 0 || (mode === "clues" && solved())) return;
  const piece = currentBoard().pieces.find(candidate => candidate.key === item.key);
  const start = onStage(event.clientX, event.clientY);
  drag = {
    item, source, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, active: false,
    offsetX: piece && source.classList.contains("placed") ? piece.x - start.x : 0,
    offsetY: piece && source.classList.contains("placed") ? piece.y - start.y : 2,
  };
  source.setPointerCapture(event.pointerId);
}

function drawGhost(event) {
  const spec = byId.get(drag.item.type);
  const rect = ui.house.getBoundingClientRect();
  const width = rect.width * spec.width / 100;
  Object.assign(ui["drag-ghost"].style, {
    width: `${width}px`, height: `${width / spec.ratio}px`,
    left: `${event.clientX + rect.width * drag.offsetX / 100}px`,
    top: `${event.clientY + rect.height * drag.offsetY / 100}px`,
  });
}

function moveDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  if (!drag.active) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    drag.active = true;
    drag.source.classList.add("dragging");
    const image = new Image();
    image.src = asset(drag.item.type);
    image.alt = "";
    ui["drag-ghost"].replaceChildren(image);
    ui["drag-ghost"].hidden = false;
  }
  drawGhost(event);
}

function clearDrag() {
  if (!drag) return;
  drag.source.classList.remove("dragging");
  if (drag.source.hasPointerCapture(drag.pointer)) drag.source.releasePointerCapture(drag.pointer);
  ui["drag-ghost"].hidden = true;
  drag = null;
}

function finishDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  const moving = drag;
  clearDrag();
  if (!moving.active) return;
  ignorePointerClickUntil = performance.now() + 180;
  const point = onStage(event.clientX, event.clientY);
  if (!pointInside(point.x, point.y, [0, 0, 100, 100])) return;
  place(moving.item, { x: point.x + moving.offsetX, y: point.y + moving.offsetY });
}

function keyboardDrop(event) {
  if (event.key === "Escape") {
    clearDrag();
    setSelection(null);
    shownHint = null;
    render();
    announce(pieceCount());
    return;
  }
  if (mode === "clues" && solved()) return;
  const key = event.target.closest(".placed")?.dataset.key;
  const existing = currentBoard().pieces.find(piece => piece.key === key);
  if (event.key === "Delete" && (existing || selection?.key)) {
    event.preventDefault();
    removePiece(existing?.key ?? selection.key);
    return;
  }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[event.key] && (existing || selection)) {
    event.preventDefault();
    const [dx, dy] = arrows[event.key];
    const step = event.shiftKey ? 4 : 1.25;
    const origin = existing || keyboardPoint;
    const next = { x: origin.x + dx * step, y: origin.y + dy * step };
    if (existing) place(existing, next, true);
    else {
      keyboardPoint = fitPoint(byId.get(selection.type), next);
      updateCursor();
    }
  }
  if (event.target === ui.house && selection && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    place(selection, keyboardPoint, true);
  }
}

function removePiece(key) {
  if (!key || (mode === "clues" && solved())) return;
  const item = currentBoard().pieces.find(piece => piece.key === key);
  if (!item) return;
  updatePieces(currentBoard().pieces.filter(piece => piece.key !== key));
  announce(`Returned the ${byId.get(item.type).name} to the cupboard. ${pieceCount()}`);
}

function statusOf(clue) {
  const piece = challenge.pieces.find(item => item.type === clue.type);
  if (!piece) return "missing";
  return clue.areas.some(area => pointInside(piece.x, piece.y, area)) ? "correct" : "retry";
}

function checkClues() {
  if (solved()) {
    round = (round + 1) % levels.length;
    challenge.pieces = [];
    challenge.history = [];
    challenge.results = null;
    setSelection(null);
    shownHint = null;
    render();
    announce(`Room ${round + 1}. ${currentLevel().title}.`);
    return;
  }
  const level = currentLevel();
  challenge.results = level.clues.map(statusOf);
  shownHint = null;
  if (solved()) setSelection(null);
  render();
  const correct = challenge.results.filter(result => result === "correct").length;
  if (solved()) {
    announce(round + 1 === levels.length ? "You solved all three rooms!" : "Well done! Every piece is in the right place.", "good");
  } else {
    const nextClue = level.clues[challenge.results.findIndex(result => result !== "correct")];
    announce(`${correct} of ${level.clues.length} in place. ${nextClue.text}`, "try");
  }
}

function showHint() {
  const clue = currentLevel().clues.find(item => statusOf(item) !== "correct");
  if (!clue) {
    announce("Everything is in the right place. Press Check.", "good");
    return;
  }
  const [x, y] = clue.hint;
  shownHint = [x - 3.3, y - 2.4, x + 3.3, y + 2.4];
  renderHouse();
  announce(`${clue.text} Aim for the highlighted spot.`);
  if (window.innerWidth <= 750) ui.house.scrollIntoView({ block: "start" });
}

function speakClues() {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(currentLevel().clues.map(clue => clue.text).join(" "));
  utterance.lang = "en-GB";
  utterance.rate = .82;
  utterance.onerror = event => {
    if (!["interrupted", "canceled"].includes(event.error)) announce("Read the clues on the screen.");
  };
  window.speechSynthesis.speak(utterance);
}

document.querySelector(".mode-switch").addEventListener("click", event => {
  const button = event.target.closest("[data-mode]");
  if (!button || mode === button.dataset.mode) return;
  clearDrag();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  mode = button.dataset.mode;
  setSelection(null);
  shownHint = null;
  render();
  announce(pieceCount());
});

ui.filters.addEventListener("click", event => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  filter = button.dataset.filter;
  setSelection(null);
  render();
});

ui.tray.addEventListener("pointerdown", event => {
  const card = event.target.closest(".piece-card");
  if (card && !card.disabled) beginDrag(event, trayChoice(card.dataset.type), card);
});
ui.tray.addEventListener("click", event => {
  const card = event.target.closest(".piece-card");
  if (card && !card.disabled && (event.detail === 0 || performance.now() >= ignorePointerClickUntil)) {
    select(trayChoice(card.dataset.type), event.detail === 0);
  }
});

ui.house.addEventListener("pointerdown", event => {
  const button = event.target.closest(".placed[data-key]");
  if (button && !button.disabled) beginDrag(event, { type: button.dataset.type, key: button.dataset.key }, button);
});
ui.house.addEventListener("click", event => {
  if (performance.now() < ignorePointerClickUntil || (mode === "clues" && solved())) return;
  const button = event.target.closest(".placed[data-key]");
  if (event.detail === 0 && button) {
    select({ type: button.dataset.type, key: button.dataset.key }, true);
  } else if (selection && (!button || selection.key !== button.dataset.key)) {
    place(selection, onStage(event.clientX, event.clientY));
  } else if (button) {
    select({ type: button.dataset.type, key: button.dataset.key });
  }
});
ui.house.addEventListener("keydown", keyboardDrop);
ui.house.addEventListener("focus", updateCursor);
ui.house.addEventListener("blur", updateCursor);

window.addEventListener("pointermove", moveDrag);
window.addEventListener("pointerup", finishDrag);
window.addEventListener("pointercancel", event => {
  if (event.pointerId === drag?.pointer) clearDrag();
});

ui.remove.addEventListener("click", () => removePiece(selection?.key));
ui.reset.addEventListener("click", () => {
  if (!currentBoard().pieces.length) return;
  updatePieces([]);
  announce(mode === "build" ? "House cleared. Undo brings the pieces back." : "The room is ready to try again.");
});
ui.undo.addEventListener("click", () => {
  const board = currentBoard();
  const prior = board.history.pop();
  if (!prior) return;
  board.pieces = prior;
  if (mode === "build") rememberHouse();
  else challenge.results = null;
  setSelection(null);
  shownHint = null;
  render();
  announce(`Undone. ${pieceCount()}`);
});
ui.check.addEventListener("click", checkClues);
ui.hint.addEventListener("click", showHint);
ui.listen.addEventListener("click", speakClues);

render();
announce(pieceCount());
