import assert from "node:assert/strict";
import { test } from "node:test";
import { afterMove, attacked, canClaimDraw, claimChessDraw, createChessRoom, inCheck, initialPosition, insufficientMaterial, joinChessRoom, legalMoves, moveChess, positionKey, rematchChess, resignChess, type ChessRoom, type Piece, type Position } from "../lib/mini-chess";
import { chooseChessMove } from "../lib/chess-bot";
import { createRoom, joinRoom, placePeg, requestRematch, resign, roomFull, viewRoom, claimDraw } from "../lib/rooms";

const white = (type: Piece["type"]): Piece => ({ color: "white", type });
const black = (type: Piece["type"]): Piece => ({ color: "black", type });
function position(pieces: Record<number, Piece>, turn: Position["turn"] = "white"): Position {
  return { board: Array.from({ length: 25 }, (_, i) => pieces[i] ?? null), turn, castling: { white: false, black: false }, enPassant: null, halfmove: 0 };
}
function game(p?: Position): ChessRoom {
  const room = createChessRoom("ABC234", "a", "Alice", "white");
  joinChessRoom(room, "b", "Bob");
  if (p) { Object.assign(room, p); room.positions = [positionKey(p)]; }
  return room;
}
const hasMove = (p: Position, from: number, to: number) => legalMoves(p).some(m => m.from === from && m.to === to);

test("new games randomly assign either color; the joining player gets the other color and White always starts", t => {
  const random = t.mock.method(Math, "random", () => .1);
  const whiteHost = createChessRoom("ABC234", "a");
  assert.equal(whiteHost.players[0].color, "white");
  random.mock.mockImplementation(() => .9);
  const blackHost = createChessRoom("DEF234", "a");
  assert.equal(blackHost.players[0].color, "black");
  for (const room of [whiteHost, blackHost]) {
    joinChessRoom(room, "b");
    assert.notEqual(room.players[0].color, room.players[1].color);
    assert.equal(room.turn, "white");
    const whitePlayer = room.players.find(p => p.color === "white")!;
    const blackPlayer = room.players.find(p => p.color === "black")!;
    assert.throws(() => moveChess(room, blackPlayer.id, { from: 5, to: 10 }), /turn/);
    moveChess(room, whitePlayer.id, { from: 15, to: 10 });
    assert.equal(room.turn, "black");
    resignChess(room, whitePlayer.id);
    rematchChess(room, "a"); rematchChess(room, "b");
    assert.equal(room.players.find(p => p.id === whitePlayer.id)?.color, "black");
    assert.equal(room.turn, "white");
  }
});

test("5 × 5 setup has RNBQK on both back ranks, five pawns, and White starts", () => {
  const p = initialPosition();
  assert.equal(p.board.length, 25);
  assert.deepEqual(p.board.slice(20).map(p => p?.type), ["rook", "knight", "bishop", "queen", "king"]);
  assert.deepEqual(p.board.slice(0, 5).map(p => p?.type), ["rook", "knight", "bishop", "queen", "king"]);
  assert.equal(p.board.filter(p => p?.type === "pawn").length, 10);
  assert.equal(p.board[24]?.color, "white"); assert.equal(p.board[4]?.color, "black");
  assert.equal(p.turn, "white"); assert.equal(legalMoves(p).length, 7);
});

test("room lifecycle validates names, membership, waiting state, turns and illegal moves", () => {
  assert.throws(() => createChessRoom("ABC234", "a", " "), /name/);
  const room = createChessRoom("ABC234", "a", undefined, "white");
  assert.throws(() => moveChess(room, "a", { from: 15, to: 10 }), /progress/);
  joinChessRoom(room, "b");
  assert.throws(() => joinChessRoom(room, "c"), /full/);
  assert.throws(() => moveChess(room, "c", { from: 15, to: 10 }), /not in/);
  assert.throws(() => moveChess(room, "b", { from: 5, to: 10 }), /turn/);
  for (const move of [{ from: -1, to: 1 }, { from: 15, to: 5 }, { from: 15, to: 11 }, { from: 20, to: 15 }, { from: 24, to: 22 }, { from: NaN, to: 1 }, { from: 15.5, to: 10 }]) {
    const before = JSON.stringify(room); assert.throws(() => moveChess(room, "a", move), /legal/); assert.equal(JSON.stringify(room), before);
  }
  moveChess(room, "a", { from: 15, to: 10 });
  assert.equal(room.turn, "black"); assert.equal(room.version, 2); assert.equal(room.moves[0], "a3");
});

test("pawns advance into empty squares, capture diagonally, and double only from home", () => {
  const p = position({ 24: white("king"), 4: black("king"), 15: white("pawn"), 11: black("rook") });
  assert.ok(hasMove(p, 15, 10)); assert.ok(hasMove(p, 15, 5)); assert.ok(hasMove(p, 15, 11));
  assert.ok(!hasMove(p, 15, 16));
  p.board[10] = black("pawn"); assert.ok(!hasMove(p, 15, 10)); assert.ok(!hasMove(p, 15, 5));
  const b = position({ 24: white("king"), 4: black("king"), 5: black("pawn") }, "black");
  assert.ok(hasMove(b, 5, 10)); assert.ok(hasMove(b, 5, 15));
});

test("sliding pieces cannot jump blockers; knights can jump", () => {
  const p = position({ 24: white("king"), 4: black("king"), 20: white("rook"), 15: white("pawn"), 21: white("knight"), 22: white("bishop"), 16: black("pawn") });
  assert.ok(!hasMove(p, 20, 10)); assert.ok(!hasMove(p, 20, 21));
  assert.ok(hasMove(p, 21, 10)); assert.ok(hasMove(p, 21, 12));
  assert.ok(hasMove(p, 22, 16)); assert.ok(!hasMove(p, 22, 10));
});

test("kings never touch or get captured; pinned pieces cannot expose their king", () => {
  const p = position({ 24: white("king"), 14: black("king"), 20: white("rook") });
  assert.ok(!hasMove(p, 24, 19)); assert.ok(!hasMove(p, 24, 18));
  assert.ok(!legalMoves(p).some(m => m.to === 14));
  const pin = position({ 24: white("king"), 0: black("king"), 4: black("rook"), 19: white("rook") });
  assert.ok(!hasMove(pin, 19, 18)); assert.ok(hasMove(pin, 19, 4));
  assert.equal(inCheck(pin), false);
  pin.board[19] = null; assert.equal(inCheck(pin), true);
});

test("pawn attack maps use diagonals even when empty, and pinned enemies still attack", () => {
  const p = position({ 24: white("king"), 0: black("king"), 12: black("pawn") });
  assert.equal(attacked(p, 17, "black"), false);
  assert.equal(attacked(p, 16, "black"), true); assert.equal(attacked(p, 18, "black"), true);
  const pinned = position({ 24: white("king"), 0: black("king"), 5: black("knight"), 20: white("rook") });
  assert.equal(attacked(pinned, 16, "black"), true);
});

test("en passant works for both colors and expires after one reply", () => {
  const room = game(position({ 24: white("king"), 4: black("king"), 15: white("pawn"), 6: black("pawn") }));
  moveChess(room, "a", { from: 15, to: 5 });
  assert.equal(room.enPassant, 10); assert.ok(hasMove(room, 6, 10));
  moveChess(room, "b", { from: 6, to: 10 });
  assert.equal(room.board[5], null); assert.equal(room.board[10]?.color, "black"); assert.equal(room.moves[1], "bxa3");
  const other = game(position({ 24: white("king"), 4: black("king"), 16: white("pawn"), 5: black("pawn") }, "black"));
  moveChess(other, "b", { from: 5, to: 15 }); assert.ok(hasMove(other, 16, 10));
  moveChess(other, "a", { from: 24, to: 23 }); assert.equal(other.enPassant, null);
  const captured = afterMove({ ...other, turn: "white", enPassant: 10 }, { from: 16, to: 10 }); assert.equal(captured.board[15], null);
});

test("en passant is forbidden when removing the pawns exposes the king", () => {
  const p = position({ 24: white("king"), 0: black("king"), 19: white("pawn"), 18: black("pawn"), 15: black("rook") });
  // Same-file pin: the white pawn on e2 cannot leave the e-file.
  p.board[15] = null; p.board[4] = black("rook"); p.enPassant = 13;
  assert.ok(!hasMove(p, 19, 13));
  const horizontal = position({ 14: white("king"), 0: black("king"), 12: white("pawn"), 11: black("pawn"), 10: black("rook") });
  horizontal.enPassant = 6;
  assert.ok(!hasMove(horizontal, 12, 6));
});

test("promotion requires one of the four choices, including capture underpromotion", () => {
  const room = game(position({ 24: white("king"), 4: black("king"), 5: white("pawn"), 1: black("rook") }));
  assert.deepEqual(legalMoves(room).filter(m => m.from === 5 && m.to === 0).map(m => m.promotion), ["queen", "rook", "bishop", "knight"]);
  assert.throws(() => moveChess(room, "a", { from: 5, to: 0 }), /legal/);
  assert.throws(() => moveChess(room, "a", { from: 5, to: 0, promotion: "king" }), /legal/);
  moveChess(room, "a", { from: 5, to: 1, promotion: "knight" });
  assert.deepEqual(room.board[1], white("knight")); assert.match(room.moves[0], /^axb5=N/);
  const b = game(position({ 24: white("king"), 4: black("king"), 15: black("pawn") }, "black"));
  moveChess(b, "b", { from: 15, to: 20, promotion: "queen" }); assert.deepEqual(b.board[20], black("queen"));
});

test("castling moves both pieces, requires clear path, and cannot pass through check", () => {
  for (const color of ["white", "black"] as const) {
    const p = position({ 24: white("king"), 4: black("king"), [color === "white" ? 20 : 0]: { color, type: "rook" } }, color);
    p.castling[color] = true;
    const from = color === "white" ? 24 : 4;
    assert.ok(hasMove(p, from, from - 2));
    const next = afterMove(p, { from, to: from - 2 });
    assert.deepEqual(next.board[from - 1], { color, type: "rook" }); assert.equal(next.board[from - 4], null); assert.equal(next.castling[color], false);
  }
  const p = position({ 24: white("king"), 4: black("king"), 20: white("rook"), 3: black("rook") }); p.castling.white = true;
  assert.ok(!hasMove(p, 24, 22)); // d1 is attacked.
  p.board[3] = null; p.board[2] = black("rook"); assert.ok(!hasMove(p, 24, 22)); // c1 is attacked.
  p.board[2] = null; p.board[9] = black("rook"); assert.ok(!hasMove(p, 24, 22)); // already in check.
  p.board[9] = null; p.board[21] = white("knight"); assert.ok(!hasMove(p, 24, 22)); // b1 must also be empty.
});

test("moving the rook or king, or capturing the original rook, permanently revokes castling", () => {
  const p = position({ 24: white("king"), 4: black("king"), 20: white("rook"), 0: black("rook") }); p.castling = { white: true, black: true };
  assert.equal(afterMove(p, { from: 20, to: 15 }).castling.white, false);
  assert.equal(afterMove(p, { from: 24, to: 23 }).castling.white, false);
  assert.equal(afterMove(p, { from: 20, to: 0 }).castling.black, false);
});

test("checkmate ends the game without capturing the king; stalemate is a draw", () => {
  const supported = game(position({ 12: white("king"), 0: black("king"), 7: white("queen") }));
  moveChess(supported, "a", { from: 7, to: 6 });
  assert.equal(supported.status, "finished"); assert.equal(supported.winner, "white"); assert.equal(supported.reason, "Checkmate"); assert.equal(supported.moves[0], "Qb4#");
  assert.equal(supported.board[0]?.type, "king");
  assert.throws(() => moveChess(supported, "b", { from: 0, to: 1 }), /progress/);
  const stale = game(position({ 12: white("king"), 0: black("king"), 8: white("queen") }));
  moveChess(stale, "a", { from: 8, to: 7 });
  assert.equal(stale.reason, "Stalemate"); assert.equal(stale.winner, null);
});

test("dead material, repetition keys, claimable draws, automatic draws and mate precedence", () => {
  assert.ok(insufficientMaterial(position({ 24: white("king"), 0: black("king") })));
  assert.ok(insufficientMaterial(position({ 24: white("king"), 0: black("king"), 12: white("bishop") })));
  assert.ok(!insufficientMaterial(position({ 24: white("king"), 0: black("king"), 12: white("rook") })));
  const p = initialPosition(); assert.equal(positionKey(p), positionKey({ ...p, enPassant: 12 }));
  assert.notEqual(positionKey(p), positionKey({ ...p, castling: { white: false, black: true } }));
  const room = game(); room.positions = Array(3).fill(positionKey(room));
  assert.ok(canClaimDraw(room)); assert.throws(() => claimChessDraw(room, "b"), /cannot/);
  claimChessDraw(room, "a"); assert.equal(room.reason, "Threefold repetition");
  const fifty = game(); fifty.halfmove = 100; claimChessDraw(fifty, "a"); assert.equal(fifty.reason, "50-move rule");
  const automatic = game(position({ 24: white("king"), 0: black("king"), 20: white("rook") })); automatic.halfmove = 149;
  moveChess(automatic, "a", { from: 20, to: 21 }); assert.equal(automatic.reason, "75-move rule");
  const mate = game(position({ 12: white("king"), 0: black("king"), 7: white("queen") })); mate.halfmove = 149;
  moveChess(mate, "a", { from: 7, to: 6 }); assert.equal(mate.reason, "Checkmate");
  const dead = game(position({ 24: white("king"), 0: black("king"), 18: black("rook") }));
  moveChess(dead, "a", { from: 24, to: 18 }); assert.equal(dead.reason, "Insufficient material");
});

test("threefold and fivefold repetition follow complete positions and side to move", () => {
  const room = game(position({ 24: white("king"), 0: black("king"), 21: white("knight"), 3: black("knight") }));
  const cycle = () => {
    moveChess(room, "a", { from: 21, to: 10 }); moveChess(room, "b", { from: 3, to: 14 });
    moveChess(room, "a", { from: 10, to: 21 }); moveChess(room, "b", { from: 14, to: 3 });
  };
  cycle(); assert.equal(canClaimDraw(room), false);
  cycle(); assert.ok(canClaimDraw(room)); assert.equal(room.status, "playing");
  cycle(); cycle(); assert.equal(room.status, "finished"); assert.equal(room.reason, "Fivefold repetition");
});

test("resignation and a unanimous rematch reset the board and alternate colors", () => {
  const room = game(); resignChess(room, "a"); assert.equal(room.winner, "black");
  rematchChess(room, "a"); assert.equal(room.status, "finished"); rematchChess(room, "a"); assert.deepEqual(room.rematch, ["a"]);
  rematchChess(room, "b"); assert.equal(room.status, "playing"); assert.equal(room.round, 2); assert.equal(room.players[0].color, "black");
  assert.equal(room.turn, "white"); assert.equal(room.moves.length, 0); assert.deepEqual(room.board, initialPosition().board); assert.equal(room.positions.length, 1);
});

test("shared room dispatcher supports mini-chess moves, draws, resignation and rematches", () => {
  const room = createRoom("ABC234", "a", "Alice", "mini-chess"); assert.equal(room.kind, "mini-chess"); assert.equal(roomFull(room), false);
  joinRoom(room, "b", "Bob"); assert.equal(roomFull(room), true); assert.equal(viewRoom(room, "b").me, "b");
  const whiteId = room.players.find(p => p.color === "white")!.id;
  const blackId = room.players.find(p => p.color === "black")!.id;
  placePeg(room, whiteId, { from: 15, to: 10 } as Parameters<typeof placePeg>[2]);
  if (room.kind !== "mini-chess") throw new Error("Wrong game");
  assert.equal(room.board[10]?.type, "pawn"); assert.throws(() => claimDraw(room, blackId), /cannot/);
  resign(room, blackId); requestRematch(room, "a"); requestRematch(room, "b"); assert.equal(room.round, 2);
});

test("bot finds mate, returns a legal move within its budget, and never mutates input", () => {
  const p = position({ 12: white("king"), 0: black("king"), 7: white("queen") });
  const before = JSON.stringify(p), result = chooseChessMove(p, 200);
  assert.ok(result); assert.equal(result.to, 6); assert.equal(JSON.stringify(p), before);
  const initial = initialPosition(), start = Date.now(), move = chooseChessMove(initial, 100);
  assert.ok(legalMoves(initial).some(m => JSON.stringify(m) === JSON.stringify(move))); assert.ok(Date.now() - start < 1200);
});

test("complete bot games preserve both kings and never leave the mover in check", () => {
  for (let round = 0; round < 2; round++) {
    const room = game();
    for (let ply = 0; ply < 250 && room.status === "playing"; ply++) {
      if (canClaimDraw(room)) { claimChessDraw(room, room.turn === "white" ? "a" : "b"); break; }
      const before = room.turn, move = chooseChessMove(room, 8);
      assert.ok(move); moveChess(room, before === "white" ? "a" : "b", move);
      assert.equal(inCheck(room, before), false); assert.equal(room.board.filter(p => p?.type === "king").length, 2);
    }
    assert.equal(room.status, "finished");
  }
});
