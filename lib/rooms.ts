import * as twixt from "./game";
import * as dots from "./dots";
import * as chess from "./mini-chess";
export type Room = twixt.Room | dots.DotsRoom | chess.ChessRoom;
export function createRoom(code: string, id: string, name?: unknown, kind?: unknown, seed?: unknown, options?: dots.DotsOptions): Room {
  if (kind !== undefined && kind !== "twixt" && kind !== "dots" && kind !== "mini-chess") throw new Error("Choose a supported game.");
  if (kind === "dots" && seed !== undefined && (typeof seed !== "number" || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)) throw new Error("Choose a valid starting pattern.");
  if (kind === "dots" && Array.isArray(options?.seats) && options.seats.includes("bot")) throw new Error("Online games are for people. Choose Bot mode to play with bots.");
  if (kind === "mini-chess") return chess.createChessRoom(code, id, name);
  return kind === "dots" ? dots.createDotsRoom(code, id, seed as number | undefined, { ...options, name }) : twixt.createRoom(code, id, name);
}
export function roomFull(room: Room) { return room.players.length >= (room.kind === "dots" ? dots.dotsSeats(room).length : 2); }
export function assertOnlineRoom(room: Room) {
  if (room.kind === "dots" && (dots.dotsSeats(room).includes("bot") || room.players.some(dots.isDotsBot))) throw new Error("This game used a mixed setup. Start a new Online game for people only.");
}
export function viewRoom(room: Room, id: string) {
  if (!room.players.some(p => p.id === id)) throw new Error("You are not in this game.");
  return { ...room, me: id };
}
export function joinRoom(room: Room, id: string, name?: unknown) { return room.kind === "mini-chess" ? chess.joinChessRoom(room, id, name) : room.kind === "dots" ? dots.joinDotsRoom(room, id, name) : twixt.joinRoom(room, id, name); }
export function startRoom(room: Room, id: string) {
  if (room.kind !== "dots") throw new Error("This game starts automatically when both players join.");
  dots.startDotsRoom(room, id);
}
export function placePeg(room: Room, id: string, move: twixt.Move & dots.Edge & chess.ChessMove) { return room.kind === "mini-chess" ? chess.moveChess(room, id, move) : room.kind === "dots" ? dots.drawEdge(room, id, move) : twixt.placePeg(room, id, move); }
export function swapSides(room: Room, id: string) { if (room.kind !== "twixt") throw new Error("This game has no swap rule."); twixt.swapSides(room, id); }
export function requestRematch(room: Room, id: string) { return room.kind === "mini-chess" ? chess.rematchChess(room, id) : room.kind === "dots" ? dots.rematchDots(room, id) : twixt.requestRematch(room, id); }
export function resign(room: Room, id: string) {
  if (room.kind === "twixt") return twixt.resign(room, id);
  if (room.kind === "mini-chess") return chess.resignChess(room, id);
  dots.resignDots(room, id);
}

export function claimDraw(room: Room, id: string) {
  if (room.kind !== "mini-chess") throw new Error("This game has no draw claims.");
  chess.claimChessDraw(room, id);
}
