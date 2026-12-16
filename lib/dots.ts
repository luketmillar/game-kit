import type { BotDifficulty } from "./game";

export const DOTS_SIZE = 8; // Number of boxes across; nine dots per side.
export const DOTS_COLORS = ["red", "blue", "green", "amber"] as const;
export type DotsColor = typeof DOTS_COLORS[number];
export type SeatType = "human" | "bot";
export type DotsPlayer = { id: string; name: string; color: DotsColor; kind?: SeatType; seat?: number; resigned?: boolean };
export type DotsOptions = { seats?: unknown; name?: unknown };
export type Edge = { axis: "h" | "v"; x: number; y: number };
export type DotsRoom = {
  kind: "dots"; code: string; size: number; seed: number;
  edges: (DotsColor | "black" | null)[];
  boxes: (DotsColor | "black" | null)[];
  players: DotsPlayer[]; seats?: SeatType[]; turn: DotsColor; status: "waiting" | "playing" | "finished";
  winner: DotsColor | null; winners?: DotsColor[]; lastMove: number | null; moveCount: number;
  rematch: string[]; round: number; version: number; createdAt: number;
  botDifficulty?: BotDifficulty;
};
export type DotsView = DotsRoom & { me: string };
export const edgeCount = (size: number) => 2 * size * (size + 1);
export function edgeIndex(edge: Edge, size: number): number {
  if (!edge || !["h", "v"].includes(edge.axis) || !Number.isInteger(edge.x) || !Number.isInteger(edge.y) || edge.x < 0 || edge.y < 0 || edge.x >= size + (edge.axis === "v" ? 1 : 0) || edge.y >= size + (edge.axis === "h" ? 1 : 0)) throw new Error("Choose a line between two neighboring dots.");
  return edge.axis === "h" ? edge.y * size + edge.x : size * (size + 1) + edge.y * (size + 1) + edge.x;
}
export function edgeAt(index: number, size: number): Edge {
  const horizontal = size * (size + 1);
  return index < horizontal ? { axis: "h", x: index % size, y: Math.floor(index / size) } : { axis: "v", x: (index - horizontal) % (size + 1), y: Math.floor((index - horizontal) / (size + 1)) };
}
export function boxEdges(box: number, size: number): number[] {
  const x = box % size, y = Math.floor(box / size), v = size * (size + 1) + y * (size + 1) + x;
  return [y * size + x, (y + 1) * size + x, v, v + 1];
}
export function adjacentBoxes(index: number, size: number): number[] {
  const { axis, x, y } = edgeAt(index, size);
  return axis === "h" ? [y > 0 ? (y - 1) * size + x : -1, y < size ? y * size + x : -1].filter(b => b >= 0) : [x > 0 ? y * size + x - 1 : -1, x < size ? y * size + x : -1].filter(b => b >= 0);
}
export function seededRandom(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const newSeed = () => Math.floor(Math.random() * 4294967296);

/** Stamp whole motifs, paired by a half-turn, then validate the entire board.
 * Checking whole stamps lets closed black boxes coexist with open line shapes
 * without ever leaving an unclaimed three-sided box in the opening. */
export function generatePattern(seed: number, size = DOTS_SIZE) {
  const random = seededRandom(seed);
  const pick = (n: number) => Math.floor(random() * n);
  let edges: DotsRoom["edges"] = Array(edgeCount(size)).fill(null);
  const rotate = (i: number) => {
    const e = edgeAt(i, size);
    return edgeIndex({ axis: e.axis, x: size - e.x - (e.axis === "h" ? 1 : 0), y: size - e.y - (e.axis === "v" ? 1 : 0) }, size);
  };
  function stamp(indices: number[], maxBlack: number, openRun = false) {
    const candidate = edges.slice();
    for (const i of indices) candidate[i] = candidate[rotate(i)] = "black";
    const counts = Array.from({ length: size * size }, (_, b) => boxEdges(b, size).filter(i => candidate[i]).length);
    if (counts.includes(3) || counts.filter(n => n === 4).length > maxBlack || candidate.filter(Boolean).length > Math.floor(edgeCount(size) * .72)) return false;
    if (openRun) {
      const boxed = new Set(counts.flatMap((count, b) => count === 4 ? boxEdges(b, size) : []));
      if (candidate.filter((e, i) => e && !boxed.has(i)).length < 4 || !indices.some(i => !edges[i] && !boxed.has(i))) return false;
    }
    if (candidate.filter(Boolean).length === edges.filter(Boolean).length) return false;
    edges = candidate;
    return true;
  }
  const motifs = [[[0, 0]], [[0, 0], [1, 0]], [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [2, 0]], [[0, 0], [1, 0], [1, 1], [2, 1]]];
  // Roughly a third of the squares begin black, leaving a substantial scoring
  // area while making the opening feel like an established crossword pattern.
  const target = 20 + pick(4) * 2;
  for (let attempt = 0; attempt < 320; attempt++) {
    const shape = motifs[pick(motifs.length)], x = pick(size - 2), y = pick(size - 2), transpose = pick(2);
    const cells = shape.map(([dx, dy]) => (y + (transpose ? dx : dy)) * size + x + (transpose ? dy : dx));
    stamp(cells.flatMap(b => boxEdges(b, size)), target);
    const black = Array.from({ length: size * size }, (_, b) => boxEdges(b, size).every(i => edges[i])).filter(Boolean).length;
    if (black >= target - 2) break;
  }
  // Connected runs and elbows add structure beyond closed squares. Each run
  // has at least three segments, so the opening never becomes scattered dashes.
  let runs = 0;
  const runTarget = 4 + pick(3);
  for (let attempt = 0; attempt < 640 && (runs < runTarget || edges.filter(Boolean).length < edgeCount(size) / 2); attempt++) {
    let x = pick(size - 2), y = pick(size - 2);
    const transpose = pick(2), length = 3 + pick(3), turn = 1 + pick(length);
    const indices: number[] = [];
    for (let step = 0; step < length; step++) {
      const horizontal = step < turn;
      const e: Edge = { axis: horizontal ? "h" : "v", x, y };
      if (transpose) { [e.x, e.y] = [e.y, e.x]; e.axis = horizontal ? "v" : "h"; }
      try { indices.push(edgeIndex(e, size)); } catch { break; }
      if (horizontal) x++; else y++;
    }
    if (indices.length === length && stamp(indices, target + 2, true)) runs++;
  }
  const boxes: DotsRoom["boxes"] = Array.from({ length: size * size }, (_, b) => boxEdges(b, size).every(i => edges[i]) ? "black" : null);
  return { seed, edges, boxes };
}
export function dotsSeats(room: Pick<DotsRoom, "seats">): SeatType[] {
  return room.seats ?? ["human", "human"];
}
export function isDotsBot(player: DotsPlayer) {
  return player.kind === "bot" || player.id === "bot" || player.id.startsWith("bot:");
}
export function dotsSeat(player: DotsPlayer) { return player.seat ?? DOTS_COLORS.indexOf(player.color); }
export function currentDotsPlayer(room: DotsRoom) { return room.players.find(p => p.color === room.turn); }
function dotsPlayerName(value: unknown, fallback: string) {
  if (value === undefined) return fallback;
  if (typeof value !== "string") throw new Error("Use a name of 1–20 characters.");
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > 20) throw new Error("Use a name of 1–20 characters.");
  return name;
}
export function createDotsRoom(code: string, id: string, seed = newSeed(), options: DotsOptions = {}): DotsRoom {
  const seats = options.seats ?? ["human", "human"];
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 4 || seats[0] !== "human" || seats.some(s => s !== "human" && s !== "bot")) throw new Error("Choose 2–4 players, with a person in the first seat.");
  const players: DotsPlayer[] = [{ id, name: dotsPlayerName(options.name, "Player 1"), color: "red", kind: "human", seat: 0 }];
  seats.forEach((kind, seat) => { if (kind === "bot") players.push({ id: `bot:${seat}`, name: `Bot ${seat + 1}`, color: DOTS_COLORS[seat], kind: "bot", seat }); });
  return { kind: "dots", code, size: DOTS_SIZE, ...generatePattern(seed), seats: [...seats], players, turn: "red", status: players.length === seats.length ? "playing" : "waiting", winner: null, lastMove: null, moveCount: 0, rematch: [], round: 1, version: 0, createdAt: Date.now() };
}
export function joinDotsRoom(room: DotsRoom, id: string, name?: unknown) {
  const seats = dotsSeats(room);
  if (room.players.length >= seats.length || room.status !== "waiting") throw new Error("This game has no open seats.");
  if (room.players.some(p => p.id === id)) throw new Error("You already joined this game.");
  const seat = seats.findIndex((kind, i) => kind === "human" && !room.players.some(p => dotsSeat(p) === i));
  if (seat < 0) throw new Error("This game has no open seats.");
  room.players.push({ id, name: dotsPlayerName(name, `Player ${seat + 1}`), color: DOTS_COLORS[seat], kind: id === "bot" ? "bot" : "human", seat });
  room.players.sort((a, b) => dotsSeat(a) - dotsSeat(b));
  if (room.players.length === seats.length) room.status = "playing";
  room.version++;
}
export function startDotsRoom(room: DotsRoom, id: string) {
  if (room.players[0]?.id !== id) throw new Error("Only the game creator can start early.");
  if (room.status !== "waiting") throw new Error("This game has already started.");
  if (room.players.length < 2) throw new Error("At least two players must join before starting.");
  if (room.players.some(isDotsBot) || dotsSeats(room).includes("bot")) throw new Error("Online games are for people only.");
  room.seats = room.players.map(() => "human");
  room.status = "playing";
  room.turn = room.players[0].color;
  room.version++;
}
export function dotsScore(room: Pick<DotsRoom, "boxes">, color: DotsColor) { return room.boxes.filter(b => b === color).length; }
function nextTurn(room: DotsRoom) {
  const index = room.players.findIndex(p => p.color === room.turn);
  for (let offset = 1; offset <= room.players.length; offset++) {
    const player = room.players[(index + offset) % room.players.length];
    if (!player.resigned) { room.turn = player.color; return; }
  }
}
export function winningDotsColors(room: DotsRoom): DotsColor[] {
  if (room.status !== "finished") return [];
  if (room.winners) return room.winners;
  if (room.winner) return [room.winner];
  const active = room.players.filter(p => !p.resigned);
  const best = Math.max(...active.map(p => dotsScore(room, p.color)));
  return active.filter(p => dotsScore(room, p.color) === best).map(p => p.color);
}
function finishDots(room: DotsRoom) {
  room.status = "finished";
  const active = room.players.filter(p => !p.resigned);
  const best = Math.max(...active.map(p => dotsScore(room, p.color)));
  room.winners = active.filter(p => dotsScore(room, p.color) === best).map(p => p.color);
  room.winner = room.winners.length === 1 ? room.winners[0] : null;
}
export function drawEdge(room: DotsRoom, id: string, edge: Edge) {
  const player = room.players.find(p => p.id === id);
  if (!player) throw new Error("Reopen the game in the browser you joined with.");
  if (room.status !== "playing") throw new Error(room.status === "waiting" ? "Waiting for the other players to join." : "This game is finished.");
  if (player.resigned) throw new Error("You have resigned from this round.");
  if (room.turn !== player.color) throw new Error("It’s another player’s turn.");
  const index = edgeIndex(edge, room.size);
  if (room.edges[index]) throw new Error("That line is already drawn.");
  room.edges[index] = player.color; room.lastMove = index; room.moveCount++; room.version++;
  let claimed = 0;
  for (const b of adjacentBoxes(index, room.size)) {
    if (!room.boxes[b] && boxEdges(b, room.size).every(i => room.edges[i])) { room.boxes[b] = player.color; claimed++; }
  }
  if (!claimed) nextTurn(room);
  if (room.boxes.every(Boolean)) finishDots(room);
  return claimed;
}
export function resignDots(room: DotsRoom, id: string) {
  const player = room.players.find(p => p.id === id);
  if (!player || player.resigned || room.status !== "playing") throw new Error("This player is not in the round.");
  player.resigned = true; room.version++;
  const active = room.players.filter(p => !p.resigned);
  if (active.length === 1) { room.status = "finished"; room.winner = active[0].color; room.winners = [active[0].color]; }
  else if (room.turn === player.color) nextTurn(room);
}
export function rematchDots(room: DotsRoom, id: string) {
  if (room.status !== "finished" || !room.players.some(p => p.id === id)) throw new Error("Finish this game first.");
  if (!room.rematch.includes(id)) { room.rematch.push(id); room.version++; }
  for (const bot of room.players.filter(isDotsBot)) if (!room.rematch.includes(bot.id)) room.rematch.push(bot.id);
  if (room.rematch.length === room.players.length) {
    const colors = DOTS_COLORS.slice(0, dotsSeats(room).length);
    for (const player of room.players) { player.color = colors[(colors.indexOf(player.color) + colors.length - 1) % colors.length]; player.resigned = false; }
    Object.assign(room, generatePattern(newSeed(), room.size), { status: "playing", winner: null, winners: [], turn: "red", lastMove: null, moveCount: 0, rematch: [], round: room.round + 1 });
  }
}
