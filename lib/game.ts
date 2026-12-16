export const SIZE = 16;
export type BotDifficulty = "easy" | "hard";
export type Color = "red" | "blue";
export type Point = { x: number; y: number };
export type Peg = Point & { color: Color };
export type Link = { a: Point; b: Point; color: Color };
export type Player = { id: string; name: string; color: Color };
export type Room = {
  kind: "twixt";
  code: string;
  size: number;
  botDifficulty?: BotDifficulty;
  players: Player[];
  pegs: Peg[];
  links: Link[];
  turn: Color;
  status: "waiting" | "playing" | "finished";
  winner: Color | null;
  lastMove: Point | null;
  moveCount: number;
  swapped: boolean;
  rematch: string[];
  round: number;
  version: number;
  createdAt: number;
};
export type RoomView = Room & { me: string };
export type Move = Point & { removeLinks?: string[]; addLinks?: { a: Point; b: Point }[] };
export const otherColor = (color: Color): Color => color === "red" ? "blue" : "red";
export const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const pointKey = (p: Point) => `${p.x},${p.y}`;
export function linkKey(link: Pick<Link, "a" | "b">) {
  return [pointKey(link.a), pointKey(link.b)].sort().join(":");
}
export function validPoint(p: Point, size = SIZE): boolean {
  return !!p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.x < size && p.y >= 0 && p.y < size && !([0, size - 1].includes(p.x) && [0, size - 1].includes(p.y));
}
export function canPlace(pegs: Peg[], p: Point, color: Color, size = SIZE): boolean {
  return validPoint(p, size) && !(color === "red" ? [0, size - 1].includes(p.x) : [0, size - 1].includes(p.y)) && !pegs.some(peg => samePoint(peg, p));
}
export function knightMove(a: Point, b: Point): boolean {
  const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
  return (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
}
function orientation(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
export function crosses(first: Pick<Link, "a" | "b">, second: Pick<Link, "a" | "b">): boolean {
  if ([first.a, first.b].some(p => samePoint(p, second.a) || samePoint(p, second.b))) return false;
  const a = orientation(first.a, first.b, second.a), b = orientation(first.a, first.b, second.b);
  const c = orientation(second.a, second.b, first.a), d = orientation(second.a, second.b, first.b);
  return a * b < 0 && c * d < 0;
}
export function canLink(pegs: Peg[], links: Link[], a: Point, b: Point, color: Color, size = SIZE): boolean {
  return validPoint(a, size) && validPoint(b, size) && knightMove(a, b) && [a, b].every(p => pegs.some(peg => peg.color === color && samePoint(peg, p))) && !links.some(link => linkKey(link) === linkKey({ a, b }) || crosses({ a, b }, link));
}
export function automaticLinks(pegs: Peg[], links: Link[], peg: Peg, size = SIZE): Link[] {
  const added: Link[] = [];
  for (const neighbor of pegs) {
    if (neighbor.color === peg.color && canLink(pegs, [...links, ...added], peg, neighbor, peg.color, size))
      added.push({ a: { x: peg.x, y: peg.y }, b: { x: neighbor.x, y: neighbor.y }, color: peg.color });
  }
  return added;
}
export function winningPath(pegs: Peg[], links: Link[], color: Color, size = SIZE): Point[] {
  const axis = color === "red" ? "y" : "x";
  const starts = pegs.filter(p => p.color === color && p[axis] === 0);
  const parents = new Map<string, Point | null>();
  const queue: Point[] = [...starts];
  for (const p of starts) parents.set(pointKey(p), null);
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (p[axis] === size - 1) {
      const path: Point[] = [];
      let current: Point | null = p;
      while (current) { path.push(current); current = parents.get(pointKey(current)) ?? null; }
      return path.reverse();
    }
    for (const link of links) {
      if (link.color !== color) continue;
      const next = samePoint(p, link.a) ? link.b : samePoint(p, link.b) ? link.a : null;
      if (next && !parents.has(pointKey(next))) { parents.set(pointKey(next), p); queue.push(next); }
    }
  }
  return [];
}
function playerName(name: unknown, fallback: string) {
  if (name === undefined || name === "") return fallback;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 20) throw new Error("Use a name of 1–20 characters.");
  return name.trim();
}
export function createRoom(code: string, id: string, name?: unknown): Room {
  return { kind: "twixt", code, size: SIZE, players: [{ id, name: playerName(name, "Player 1"), color: "red" }], pegs: [], links: [], turn: "red", status: "waiting", winner: null, lastMove: null, moveCount: 0, swapped: false, rematch: [], round: 1, version: 0, createdAt: Date.now() };
}
export function joinRoom(room: Room, id: string, name?: unknown): void {
  if (room.players.length >= 2) throw new Error("This game already has two players.");
  if (room.players.some(p => p.id === id)) throw new Error("You already joined this game.");
  room.players.push({ id, name: playerName(name, "Player 2"), color: "blue" });
  room.status = "playing";
  room.version++;
}
function activePlayer(room: Room, id: string) {
  const player = room.players.find(p => p.id === id);
  if (!player) throw new Error("Reopen the game in the browser you joined with.");
  if (room.status === "waiting") throw new Error("Waiting for your friend to join.");
  if (room.status === "finished") throw new Error("This game is finished.");
  if (player.color !== room.turn) throw new Error("It’s your friend’s turn.");
  return player;
}
export function placePeg(room: Room, id: string, move: Move): void {
  const player = activePlayer(room, id);
  if (!canPlace(room.pegs, move, player.color, room.size)) throw new Error("Choose an empty hole inside your borders.");
  const removals = move.removeLinks ?? [], additions = move.addLinks ?? [];
  if (!Array.isArray(removals) || !Array.isArray(additions) || removals.length > 1500 || additions.length > 1500) throw new Error("Invalid link changes.");
  if (removals.some(key => !room.links.some(l => l.color === player.color && linkKey(l) === key))) throw new Error("You can only remove your own links.");
  const links = room.links.filter(l => !removals.includes(linkKey(l)));
  for (const link of additions) {
    if (!link || !canLink(room.pegs, links, link.a, link.b, player.color, room.size)) throw new Error("Links must be a knight’s move apart and cannot cross.");
    links.push({ a: { x: link.a.x, y: link.a.y }, b: { x: link.b.x, y: link.b.y }, color: player.color });
  }
  const peg: Peg = { x: move.x, y: move.y, color: player.color };
  const pegs = [...room.pegs, peg];
  links.push(...automaticLinks(pegs, links, peg, room.size));
  room.pegs = pegs;
  room.links = links;
  room.lastMove = { x: peg.x, y: peg.y };
  room.moveCount++;
  room.version++;
  if (winningPath(pegs, links, player.color, room.size).length) { room.winner = player.color; room.status = "finished"; }
  else if (pegs.length === room.size * room.size - 4 || !Array.from({ length: room.size * room.size }, (_, i) => ({ x: i % room.size, y: Math.floor(i / room.size) })).some(p => canPlace(pegs, p, otherColor(player.color), room.size))) { room.status = "finished"; }
  room.turn = otherColor(player.color);
}
export function swapSides(room: Room, id: string): void {
  const player = activePlayer(room, id);
  if (room.moveCount !== 1 || room.swapped || player.color !== "blue") throw new Error("Sides can only be swapped after the first peg.");
  for (const p of room.players) p.color = otherColor(p.color);
  room.swapped = true;
  room.version++;
}
export function resign(room: Room, id: string): void {
  const player = room.players.find(p => p.id === id);
  if (!player || room.status !== "playing") throw new Error("This game is not in progress.");
  room.status = "finished";
  room.winner = otherColor(player.color);
  room.version++;
}
export function requestRematch(room: Room, id: string): void {
  if (!room.players.some(p => p.id === id) || room.status !== "finished") throw new Error("Finish this game first.");
  if (!room.rematch.includes(id)) { room.rematch.push(id); room.version++; }
  if (room.rematch.length === 2) {
    for (const p of room.players) p.color = otherColor(p.color);
    Object.assign(room, { pegs: [], links: [], turn: "red", status: "playing", winner: null, lastMove: null, moveCount: 0, swapped: false, rematch: [], round: room.round + 1 });
  }
}
export function viewRoom(room: Room, id: string): RoomView {
  if (!room.players.some(p => p.id === id)) throw new Error("You are not in this game.");
  return { ...room, me: id };
}
