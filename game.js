"use strict";

const byId = new Map(PIECES.map(piece => [piece.id, piece]));
const upperFloor = 52.3;
const groundFloor = 90.2;
const defaultSize = 100;
const minSize = 60;
const maxSize = 160;
const tabletop = { x: 29, y: 70.1, radiusX: 11.9, radiusY: 5.7 };
const livingRoomCouch = { type: "couch", x: 64.5, y: 87.6 };
const couchHalfWidth = byId.get(livingRoomCouch.type).width / 2;
const levels = [
  {
    title: "Tea time",
    fixed: [
      { type: "table", x: 29, y: groundFloor },
      { type: "chair-gold", x: 13.9, y: groundFloor },
      { type: "window", x: 42, y: 76.2 },
    ],
    clues: [
      { type: "mug", text: "There is a mug on the table.", surface: tabletop, hint: [32, 70] },
      { type: "plates", text: "There are two plates on the table.", surface: tabletop, hint: [24, 70] },
      { type: "dog", text: "There is a dog under the table.", areas: [[22.5, 85, 35.5, 93.6]], hint: [29, groundFloor] },
    ],
  },
  {
    title: "Upstairs",
    fixed: [
      { type: "bed", x: 31, y: upperFloor },
      { type: "window", x: 63, y: 43.5 },
      { type: "stairs", x: 50, y: groundFloor },
    ],
    clues: [
      { type: "teddy", text: "There is a teddy bear on the bed.", areas: [[22, 38, 40, 48.5]], hint: [31, 43.7] },
      { type: "blocks", text: "There are three blocks next to the bed.", areas: [[11.7, 47.3, 20.5, 55.5], [42, 47.3, 55, 55.5]], hint: [46.5, upperFloor] },
    ],
  },
  {
    title: "Cosy evening",
    fixed: [
      livingRoomCouch,
      { type: "fireplace", x: 83.1, y: 89.8 },
    ],
    clues: [
      { type: "logs", text: "There are some logs in the fireplace.", areas: [[79.9, 81, 86.3, 90.8]], hint: [83.1, 87.5] },
      {
        type: "rug",
        text: "There is a rug in front of the couch.",
        useCentre: true,
        areas: [[
          livingRoomCouch.x - couchHalfWidth, livingRoomCouch.y - 2.4,
          livingRoomCouch.x + couchHalfWidth, groundFloor + 1.4,
        ]],
        hint: [livingRoomCouch.x, 92.4],
      },
      { type: "lamp", text: "There is a lamp behind the couch.", areas: [[55.5, 78.5, 73.5, 87]], hint: [65, 84] },
    ],
  },
];

const ui = Object.fromEntries([
  "house", "placed-pieces", "target-hint", "drop-cursor", "feedback", "remove", "undo",
  "reset", "round-status", "panel-title", "listen", "play-help", "filters", "clue-list",
  "tray", "round-actions", "hint", "check", "speaking", "drag-ghost",
  "piece-tools", "selected-name", "size-readout", "smaller", "larger", "bring-front", "send-back", "pose",
].map(id => [id, document.getElementById(id)]));
const characterSelectors = document.querySelectorAll("[data-select-character]");

const savedHouseKey = "shkoala.gingerbread-house.v1";
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const asset = type => `assets/pieces/${type}.webp?v=4`;
const pieceHeight = piece => piece.width * 1.5 / piece.ratio;
const pointInside = (x, y, area) => x >= area[0] && y >= area[1] && x <= area[2] && y <= area[3];
const canSit = item => Boolean(byId.get(item?.type)?.sitting);

function clueCentreOffset(clue) {
  return clue.useCentre ? pieceHeight(geometry(clue)) / 2 : 0;
}

function matchesCluePosition(clue, point) {
  // The centre of a rug locates it on the floor, even when its front edge overlaps the icing trim.
  const y = point.y - clueCentreOffset(clue);
  if (clue.surface) {
    const surface = clue.surface;
    return Math.hypot((point.x - surface.x) / surface.radiusX, (y - surface.y) / surface.radiusY) <= 1;
  }
  return clue.areas.some(area => pointInside(point.x, y, area));
}

function geometry(item) {
  const piece = byId.get(item.type);
  const art = item.pose === "sitting" && piece.sitting ? piece.sitting : piece;
  return { id: art.id, ratio: art.ratio, width: art.width * (item.size ?? defaultSize) / defaultSize };
}

function fitPoint(piece, point) {
  const halfWidth = piece.width / 2;
  return {
    x: clamp(point.x, halfWidth + 2, 98 - halfWidth),
    y: clamp(point.y, pieceHeight(piece) + 4, 96),
  };
}

function pieceBounds(item) {
  const shape = geometry(item);
  const width = shape.width;
  const height = pieceHeight(shape);
  return { left: item.x - width / 2, right: item.x + width / 2, top: item.y - height, bottom: item.y, width, height };
}

function findSeat(point, pieces, includeFootprint = false) {
  for (let index = pieces.length - 1; index >= 0; index--) {
    const item = pieces[index];
    const area = byId.get(item.type).seat;
    if (!area) continue;
    const box = pieceBounds(item);
    const left = box.left + area[0] * box.width;
    const right = box.left + area[2] * box.width;
    const top = box.top + area[1] * box.height;
    const bottom = box.top + area[3] * box.height;
    if (pointInside(point.x, point.y, [left, top, right, includeFootprint ? box.bottom + 1.5 : bottom])) {
      return { item, left, right, x: point.x, y: (top + bottom) / 2 };
    }
  }
  return null;
}

function seatOffset(item) {
  const shape = geometry(item);
  const [x, y] = byId.get(item.type).sitting.anchor ?? [.55, .74];
  return { x: shape.width * (x - .5), y: pieceHeight(shape) * (1 - y) };
}

function positionOnSeat(item, seat) {
  const offset = seatOffset(item);
  const padding = Math.min(geometry(item).width * .20, (seat.right - seat.left) / 2);
  return { x: clamp(seat.x, seat.left + padding, seat.right - padding) - offset.x, y: seat.y + offset.y };
}

function seatUnderCharacter(item, pieces) {
  if (item.pose !== "sitting") return findSeat(item, pieces, true);
  const offset = seatOffset(item);
  return findSeat({ x: item.x + offset.x, y: item.y - offset.y }, pieces);
}

function standCharacter(item, point) {
  const standing = { ...item, pose: undefined };
  return { ...standing, ...fitPoint(geometry(standing), point) };
}

function settleCharacters(pieces, previous = []) {
  return pieces.map(item => {
    if (item.pose !== "sitting" || seatUnderCharacter(item, pieces)) return item;
    const formerSeat = seatUnderCharacter(item, previous);
    return standCharacter(item, { x: item.x, y: formerSeat?.item.y ?? item.y });
  });
}

function readHouse() {
  try {
    const saved = JSON.parse(localStorage.getItem(savedHouseKey) ?? "[]");
    if (!Array.isArray(saved)) return [];
    const pieces = saved.filter(item => item && byId.has(item.type) && Number.isFinite(item.x) && Number.isFinite(item.y))
      .map((item, index) => {
        const size = Number.isFinite(item.size) ? clamp(item.size, minSize, maxSize) : defaultSize;
        const piece = {
          key: `saved-${index}`, type: item.type, size,
          pose: canSit(item) && item.pose === "sitting" ? "sitting" : undefined,
        };
        return { ...piece, ...fitPoint(geometry(piece), item) };
      });
    if (!saved.some(item => Number.isFinite(item?.size))) {
      // Older houses used depth sorting rather than the order in the saved list.
      pieces.sort((a, b) => layerFor(byId.get(a.type), a.y) - layerFor(byId.get(b.type), b.y));
    }
    return settleCharacters(pieces);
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
const selectedPiece = () => currentBoard().pieces.find(piece => piece.key === selection?.key);

function rememberHouse() {
  try {
    localStorage.setItem(savedHouseKey, JSON.stringify(build.pieces.map(({ type, x, y, size, pose }) =>
      ({ type, x, y, size, pose }))));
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
  const shape = geometry(item);
  const element = document.createElement(fixed ? "div" : "button");
  element.className = fixed ? "placed fixed" : "placed";
  element.dataset.type = item.type;
  if (fixed) {
    element.setAttribute("aria-label", `${piece.name}, already in the room`);
  } else {
    element.type = "button";
    element.dataset.key = item.key;
    element.setAttribute("aria-label", `Move ${piece.name}${item.pose === "sitting" ? ", sitting" : ""}`);
    element.setAttribute("aria-pressed", String(selection?.key === item.key));
    element.classList.toggle("selected", selection?.key === item.key);
    element.disabled = mode === "clues" && solved();
  }
  element.style.setProperty("--x", `${item.x}%`);
  element.style.setProperty("--y", `${item.y}%`);
  element.style.setProperty("--width", `${shape.width}%`);
  element.style.setProperty("--ratio", shape.ratio);
  element.style.zIndex = mode === "build" ? 10 : layerFor(piece, item.y);
  const image = new Image();
  image.src = asset(shape.id);
  image.alt = "";
  image.draggable = false;
  element.append(image);
  return element;
}

function renderHouse() {
  const fixed = mode === "clues" ? currentLevel().fixed.map(item => makePlaced(item, true)) : [];
  ui["placed-pieces"].replaceChildren(...fixed, ...currentBoard().pieces.map(item => makePlaced(item)));
  ui.house.classList.toggle("has-selection", Boolean(selection));
  for (const button of characterSelectors) {
    button.hidden = mode !== "build" || !build.pieces.some(piece => piece.type === button.dataset.selectCharacter);
  }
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
  const scroll = ui.tray.scrollTop;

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
  ui.tray.scrollTop = scroll;
}

function renderPanel() {
  const playingClues = mode === "clues";
  ui["panel-title"].textContent = playingClues ? currentLevel().title : "Cookie cupboard";
  ui["round-status"].hidden = !playingClues;
  ui["round-status"].textContent = `Room ${round + 1} of ${levels.length}`;
  ui["play-help"].textContent = playingClues
    ? "Read the description. Build the room and check."
    : "Drag a piece into the house, or tap a piece and a spot. Tap a placed piece to edit it.";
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

function renderPieceTools() {
  const piece = mode === "build" ? selectedPiece() : null;
  ui["piece-tools"].hidden = !piece;
  if (!piece) return;
  ui["selected-name"].textContent = byId.get(piece.type).name;
  ui["size-readout"].textContent = `${piece.size}%`;
  ui.smaller.disabled = piece.size <= minSize;
  ui.larger.disabled = piece.size >= maxSize;
  ui["bring-front"].disabled = build.pieces.at(-1)?.key === piece.key;
  ui["send-back"].disabled = build.pieces[0]?.key === piece.key;
  ui.pose.hidden = !canSit(piece);
  ui.pose.textContent = piece.pose === "sitting" ? "Stand" : "Sit";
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
  renderPieceTools();
}

function updatePieces(pieces, nextSelection = null) {
  const board = currentBoard();
  board.history.push(board.pieces);
  if (board.history.length > 40) board.history.shift();
  board.pieces = mode === "build" ? settleCharacters(pieces, board.pieces) : pieces;
  if (mode === "build") rememberHouse();
  else challenge.results = null;
  setSelection(nextSelection);
  shownHint = null;
  render();
}

function snapPlacement(item, point, pointer = point) {
  if (mode === "clues") {
    const clue = currentLevel().clues.find(candidate => candidate.type === item.type);
    if (clue) {
      const positions = [point, pointer];
      if (clue.useCentre) positions.push({ x: pointer.x, y: pointer.y + clueCentreOffset(clue) });
      const target = positions.find(position => matchesCluePosition(clue, position));
      if (target) {
        return clue.surface || clue.useCentre ? target : { x: target.x, y: clue.hint[1] };
      }
    }
  } else {
    const layer = byId.get(item.type).layer;
    if (layer === "standing" || layer === "floor" || item.type === "door") {
      const floor = [upperFloor, groundFloor].find(y => Math.abs(point.y - y) <= 3.2);
      if (floor !== undefined) return { x: point.x, y: floor };
    }
  }
  return point;
}

function firstForegroundIndex(character, pieces) {
  const box = pieceBounds(character);
  return pieces.findIndex(item => {
    if (byId.get(item.type).layer === "floor" || item.type === "window" || canSit(item)) return false;
    const other = pieceBounds(item);
    return box.bottom < other.bottom - .65 && box.bottom > other.top && box.right > other.left && box.left < other.right;
  });
}

function characterPlacement(item, point, pointer, nudge = false) {
  const others = build.pieces.filter(piece => piece.key !== item.key);
  const seat = nudge ? null : findSeat(pointer, others);
  if (seat) {
    const sitting = { ...item, pose: "sitting" };
    const character = { ...sitting, ...fitPoint(geometry(sitting), positionOnSeat(sitting, seat)) };
    if (seatUnderCharacter(character, others)) return { character, seat, others, foregroundIndex: -1 };
  }
  let character = standCharacter(item, point);
  let foregroundIndex = firstForegroundIndex(character, others);
  // Keep the requested depth when a floor snap would move the character out from behind a piece.
  if (foregroundIndex === -1 && !nudge) {
    character = standCharacter(item, snapPlacement(character, point));
    foregroundIndex = firstForegroundIndex(character, others);
  }
  return { character, seat: null, others, foregroundIndex };
}

function place(item, point, { keepFocus = false, nudge = false, pointer = point } = {}) {
  const existing = currentBoard().pieces.find(piece => piece.key === item.key);
  const key = existing?.key ?? `piece-${++serial}`;
  const piece = { ...existing, type: item.type, key, size: existing?.size ?? defaultSize };
  const name = byId.get(item.type).name;
  const pieces = currentBoard().pieces;
  let message;
  let next;
  if (mode === "build" && canSit(piece)) {
    const { character, seat, others, foregroundIndex } = characterPlacement(piece, point, pointer, nudge);
    const foreground = others[foregroundIndex];
    others.splice(foregroundIndex === -1 ? others.length : foregroundIndex, 0, character);
    next = others;
    if (seat) {
      const { id, name: seatName } = byId.get(seat.item.type);
      message = `There is a ${name} ${id === "armchair" ? "in" : "on"} the ${seatName}.`;
    } else if (foreground) {
      message = `There is a ${name} behind the ${byId.get(foreground.type).name}.`;
    }
  } else {
    Object.assign(piece, fitPoint(geometry(piece), nudge ? point : snapPlacement(piece, point, pointer)));
    next = existing ? pieces.map(candidate => candidate.key === key ? piece : candidate) : [...pieces, piece];
  }
  updatePieces(next, mode === "build" ? { type: piece.type, key } : null);
  announce(message ?? `${existing ? "Moved" : "Placed"} ${name}. ${pieceCount()}`);
  if (keepFocus) ui["placed-pieces"].querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
}

function editBuildPiece(item, layer) {
  const others = build.pieces.filter(piece => piece.key !== item.key);
  const next = layer === "front" ? [...others, item]
    : layer === "back" ? [item, ...others]
    : build.pieces.map(piece => piece.key === item.key ? item : piece);
  updatePieces(next, { type: item.type, key: item.key });
}

function resizePiece(item, delta, keepFocus = false) {
  if (mode !== "build" || !item) return;
  const size = clamp(item.size + delta, minSize, maxSize);
  if (size === item.size) return;
  const resized = { ...item, size };
  const seat = item.pose === "sitting" ? seatUnderCharacter(item, build.pieces) : null;
  const position = seat ? positionOnSeat(resized, seat) : item;
  editBuildPiece({ ...resized, ...fitPoint(geometry(resized), position) });
  announce(`${byId.get(item.type).name} size ${size}%.`);
  if (keepFocus) ui["placed-pieces"].querySelector(`[data-key="${item.key}"]`)?.focus({ preventScroll: true });
}

function moveLayer(layer) {
  const item = selectedPiece();
  if (mode !== "build" || !item) return;
  editBuildPiece(item, layer);
  announce(`Moved the ${byId.get(item.type).name} to the ${layer}.`);
}

function changePose() {
  const item = selectedPiece();
  if (mode !== "build" || !canSit(item)) return;
  const name = byId.get(item.type).name;
  const seat = seatUnderCharacter(item, build.pieces);
  if (item.pose === "sitting") {
    editBuildPiece(standCharacter(item, { x: item.x, y: seat?.item.y ?? item.y }), "front");
    announce(`The ${name} is standing.`);
    return;
  }
  if (!seat) {
    announce(`Move the ${name} onto a seat.`);
    return;
  }
  const sitting = { ...item, pose: "sitting" };
  editBuildPiece({ ...sitting, ...fitPoint(geometry(sitting), positionOnSeat(sitting, seat)) }, "front");
  announce(`The ${name} is sitting.`);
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
  announce(item.key && mode === "build" ? `Selected the ${piece.name}.` : `Choose a spot for the ${piece.name}.`);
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
    fromTray: true,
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
    item: piece ?? item, source, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, active: false,
    offsetX: piece && source.classList.contains("placed") ? piece.x - start.x : 0,
    offsetY: piece && source.classList.contains("placed") ? piece.y - start.y : 2,
  };
  source.setPointerCapture(event.pointerId);
}

function drawGhost(event) {
  const rect = ui.house.getBoundingClientRect();
  const pointer = onStage(event.clientX, event.clientY);
  const point = { x: pointer.x + drag.offsetX, y: pointer.y + drag.offsetY };
  let ghost = { ...drag.item, ...point };
  if (mode === "build" && canSit(ghost)) {
    ghost = pointInside(pointer.x, pointer.y, [0, 0, 100, 100])
      ? characterPlacement(ghost, point, pointer).character
      : { ...ghost, pose: undefined };
  }
  const spec = geometry(ghost);
  const image = ui["drag-ghost"].firstElementChild;
  const src = asset(spec.id);
  if (image.getAttribute("src") !== src) image.src = src;
  const width = rect.width * spec.width / 100;
  Object.assign(ui["drag-ghost"].style, {
    width: `${width}px`, height: `${width / spec.ratio}px`,
    left: `${rect.left + rect.width * ghost.x / 100}px`,
    top: `${rect.top + rect.height * ghost.y / 100}px`,
  });
}

function moveDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  if (!drag.active) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    drag.active = true;
    drag.source.classList.add("dragging");
    const image = new Image();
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
  place(moving.item, { x: point.x + moving.offsetX, y: point.y + moving.offsetY }, { pointer: point });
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
  const sizeKeys = { "+": 10, "=": 10, "-": -10 };
  if (mode === "build" && sizeKeys[event.key] && (existing || selectedPiece())) {
    event.preventDefault();
    resizePiece(existing || selectedPiece(), sizeKeys[event.key], Boolean(existing));
    return;
  }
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
    if (existing) place(existing, next, { keepFocus: true, nudge: true });
    else {
      keyboardPoint = fitPoint(geometry(selectedPiece() ?? selection), next);
      updateCursor();
    }
  }
  if (event.target === ui.house && selection && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    place(selection, keyboardPoint, { keepFocus: true });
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
  return matchesCluePosition(clue, piece) ? "correct" : "retry";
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
  ui.tray.scrollTop = 0;
  setSelection(null);
  shownHint = null;
  render();
  announce(pieceCount());
});

ui.filters.addEventListener("click", event => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  filter = button.dataset.filter;
  ui.tray.scrollTop = 0;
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
  } else if (selection && (!button || selection.fromTray)) {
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
for (const button of characterSelectors) {
  button.addEventListener("click", () => {
    const pieces = build.pieces.filter(piece => piece.type === button.dataset.selectCharacter);
    const index = pieces.findIndex(piece => piece.key === selection?.key);
    const character = pieces[(index + 1) % pieces.length];
    if (character && character.key !== selection?.key) select({ type: character.type, key: character.key });
  });
}
ui.smaller.addEventListener("click", () => resizePiece(selectedPiece(), -10));
ui.larger.addEventListener("click", () => resizePiece(selectedPiece(), 10));
ui["bring-front"].addEventListener("click", () => moveLayer("front"));
ui["send-back"].addEventListener("click", () => moveLayer("back"));
ui.pose.addEventListener("click", changePose);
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
