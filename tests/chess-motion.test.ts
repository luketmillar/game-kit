import assert from "node:assert/strict";
import { test } from "node:test";
import { chessTransition } from "../lib/chess-motion";
import { createChessRoom, joinChessRoom, moveChess, type ChessRoom, type Piece } from "../lib/mini-chess";

function game(pieces?: Record<number, Piece>): ChessRoom {
  const room = createChessRoom("ABC234", "a", "Alice", "white");
  joinChessRoom(room, "b", "Bob");
  if (pieces) room.board = Array.from({ length: 25 }, (_, i) => pieces[i] ?? null);
  return room;
}
const white = (type: Piece["type"]): Piece => ({ color: "white", type });
const black = (type: Piece["type"]): Piece => ({ color: "black", type });

test("animate a move and a reply without changing either position", () => {
  const room = game(), before = structuredClone(room);
  moveChess(room, "a", { from: 15, to: 10 });
  const next = structuredClone(room);
  assert.deepEqual(chessTransition(before, room), { moving: [{ piece: white("pawn"), from: 15, to: 10 }], captured: [] });
  assert.deepEqual(room, next);
  moveChess(room, "b", { from: 6, to: 10 });
  assert.deepEqual(chessTransition(next, room), { moving: [{ piece: black("pawn"), from: 6, to: 10 }], captured: [{ piece: white("pawn"), square: 10 }] });
  assert.deepEqual(before.board[15], white("pawn"));
});

test("castling animates the king and rook together", () => {
  const room = game({ 24: white("king"), 4: black("king"), 20: white("rook") });
  const before = structuredClone(room);
  moveChess(room, "a", { from: 24, to: 22 });
  assert.deepEqual(chessTransition(before, room)?.moving, [{ piece: white("king"), from: 24, to: 22 }, { piece: white("rook"), from: 20, to: 23 }]);
});

test("en passant fades the captured pawn on its own square", () => {
  const room = game({ 24: white("king"), 4: black("king"), 15: white("pawn"), 6: black("pawn") });
  moveChess(room, "a", { from: 15, to: 5 });
  const before = structuredClone(room);
  moveChess(room, "b", { from: 6, to: 10 });
  assert.deepEqual(chessTransition(before, room), { moving: [{ piece: black("pawn"), from: 6, to: 10 }], captured: [{ piece: white("pawn"), square: 5 }] });
});

test("promotion travels as a pawn before revealing the promoted piece", () => {
  const room = game({ 24: white("king"), 4: black("king"), 5: white("pawn") });
  const before = structuredClone(room);
  moveChess(room, "a", { from: 5, to: 0, promotion: "queen" });
  assert.deepEqual(chessTransition(before, room)?.moving, [{ piece: white("pawn"), from: 5, to: 0 }]);
  assert.equal(room.board[0]?.type, "queen");
});

test("reloads, unchanged polls, rematches and missed moves do not replay animations", () => {
  const room = game(), before = structuredClone(room);
  assert.equal(chessTransition(before, room), null);
  moveChess(room, "a", { from: 15, to: 10 });
  assert.equal(chessTransition({ ...before, code: "DEF234" }, room), null);
  assert.equal(chessTransition({ ...before, round: 2 }, room), null);
  moveChess(room, "b", { from: 6, to: 10 });
  assert.equal(chessTransition(before, room), null);
});
