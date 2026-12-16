export type ChessColor = "white" | "black";
export type PieceType = "rook" | "knight" | "bishop" | "queen" | "king" | "pawn";
export type Piece = { color: ChessColor; type: PieceType };
export type ChessMove = { from: number; to: number; promotion?: PieceType };
export type Position = {
  board: (Piece | null)[];
  turn: ChessColor;
  castling: Record<ChessColor, boolean>;
  enPassant: number | null;
  halfmove: number;
};
export type ChessPlayer = { id: string; name: string; color: ChessColor };
export type ChessRoom = Position & {
  kind: "mini-chess"; size: 5; code: string; players: ChessPlayer[];
  status: "waiting" | "playing" | "finished"; winner: ChessColor | null;
  reason: string; lastMove: ChessMove | null; moveCount: number;
  moves: string[]; positions: string[]; rematch: string[];
  round: number; version: number; createdAt: number;
};
export type ChessView = ChessRoom & { me: string };
export const opposite = (color: ChessColor): ChessColor => color === "white" ? "black" : "white";
export const squareName = (square: number) => `${"abcde"[square % 5]}${5 - Math.floor(square / 5)}`;
export const PIECE_NAMES: Record<PieceType, string> = { rook: "Rook", knight: "Knight", bishop: "Bishop", queen: "Queen", king: "King", pawn: "Pawn" };
export const PIECE_LETTERS: Record<PieceType, string> = { rook: "R", knight: "N", bishop: "B", queen: "Q", king: "K", pawn: "" };
export const PROMOTIONS: PieceType[] = ["queen", "rook", "bishop", "knight"];
const diagonal = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const straight = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const knights = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const inside = (x: number, y: number) => x >= 0 && x < 5 && y >= 0 && y < 5;

export function initialPosition(): Position {
  const back: PieceType[] = ["rook", "knight", "bishop", "queen", "king"];
  return {
    board: Array.from({ length: 25 }, (_, i) => {
      const y = Math.floor(i / 5);
      return y === 2 ? null : { color: y < 2 ? "black" : "white", type: y === 0 || y === 4 ? back[i % 5] : "pawn" };
    }),
    turn: "white", castling: { white: true, black: true }, enPassant: null, halfmove: 0,
  };
}

/** Attack maps include pinned pieces and pawn diagonals, never pawn advances. */
export function attacked(position: Position, square: number, by: ChessColor): boolean {
  const tx = square % 5, ty = Math.floor(square / 5);
  for (let from = 0; from < 25; from++) {
    const piece = position.board[from];
    if (!piece || piece.color !== by) continue;
    const x = from % 5, y = Math.floor(from / 5), dx = tx - x, dy = ty - y;
    if (piece.type === "pawn") { if (Math.abs(dx) === 1 && dy === (by === "white" ? -1 : 1)) return true; continue; }
    if (piece.type === "knight") { if (Math.abs(dx) * Math.abs(dy) === 2) return true; continue; }
    if (piece.type === "king") { if (Math.max(Math.abs(dx), Math.abs(dy)) === 1) return true; continue; }
    if (!(piece.type !== "rook" && Math.abs(dx) === Math.abs(dy) || piece.type !== "bishop" && (dx === 0 || dy === 0)) || from === square) continue;
    const sx = Math.sign(dx), sy = Math.sign(dy);
    let clear = true;
    for (let cx = x + sx, cy = y + sy; cx !== tx || cy !== ty; cx += sx, cy += sy) {
      if (position.board[cy * 5 + cx]) { clear = false; break; }
    }
    if (clear) return true;
  }
  return false;
}
export function inCheck(position: Position, color = position.turn): boolean {
  const king = position.board.findIndex(p => p?.color === color && p.type === "king");
  return king === -1 || attacked(position, king, opposite(color));
}

/** Apply an already validated move without mutating its source. Used by search. */
export function afterMove(position: Position, move: ChessMove): Position {
  const board = position.board.slice(), piece = board[move.from]!;
  const captured = board[move.to];
  const castling = { ...position.castling };
  const direction = piece.color === "white" ? -5 : 5;
  if (piece.type === "pawn" && move.to === position.enPassant && !captured && move.from % 5 !== move.to % 5) board[move.to - direction] = null;
  board[move.from] = null;
  board[move.to] = move.promotion ? { ...piece, type: move.promotion } : piece;
  if (piece.type === "king") {
    castling[piece.color] = false;
    if (move.from - move.to === 2) { board[move.to + 1] = board[move.from - 4]; board[move.from - 4] = null; }
  }
  if (move.from === 20 || move.to === 20) castling.white = false;
  if (move.from === 0 || move.to === 0) castling.black = false;
  return { board, castling, turn: opposite(position.turn), enPassant: piece.type === "pawn" && Math.abs(move.to - move.from) === 10 ? (move.from + move.to) / 2 : null, halfmove: piece.type === "pawn" || captured ? 0 : position.halfmove + 1 };
}

export function legalMoves(position: Position): ChessMove[] {
  const moves: ChessMove[] = [];
  const add = (from: number, to: number) => {
    const piece = position.board[from]!;
    if (position.board[to]?.color === piece.color || position.board[to]?.type === "king") return;
    const promotions = piece.type === "pawn" && (to < 5 || to >= 20) ? PROMOTIONS : [undefined];
    for (const promotion of promotions) {
      const move: ChessMove = { from, to, ...(promotion ? { promotion } : {}) };
      if (!inCheck(afterMove(position, move), position.turn)) moves.push(move);
    }
  };
  for (let from = 0; from < 25; from++) {
    const piece = position.board[from];
    if (!piece || piece.color !== position.turn) continue;
    const x = from % 5, y = Math.floor(from / 5);
    if (piece.type === "pawn") {
      const dy = piece.color === "white" ? -1 : 1;
      if (inside(x, y + dy) && !position.board[from + dy * 5]) {
        add(from, from + dy * 5);
        if (y === (piece.color === "white" ? 3 : 1) && !position.board[from + dy * 10]) add(from, from + dy * 10);
      }
      for (const dx of [-1, 1]) {
        if (!inside(x + dx, y + dy)) continue;
        const to = from + dy * 5 + dx;
        const victim = position.board[from + dx];
        if (position.board[to]?.color === opposite(piece.color) || to === position.enPassant && !position.board[to] && victim?.type === "pawn" && victim.color !== piece.color) add(from, to);
      }
      continue;
    }
    const directions = piece.type === "knight" ? knights : piece.type === "bishop" ? diagonal : piece.type === "rook" ? straight : [...diagonal, ...straight];
    for (const [dx, dy] of directions) {
      for (let step = 1; step < 5; step++) {
        const nx = x + dx * step, ny = y + dy * step;
        if (!inside(nx, ny)) break;
        const to = ny * 5 + nx;
        add(from, to);
        if (position.board[to] || piece.type === "king" || piece.type === "knight") break;
      }
    }
    const home = piece.color === "white" ? 24 : 4;
    if (piece.type === "king" && from === home && position.castling[piece.color] && !inCheck(position)) {
      const rook = position.board[home - 4];
      if (rook?.type === "rook" && rook.color === piece.color && [1, 2, 3].every(n => !position.board[home - n]) && !inCheck(afterMove(position, { from, to: from - 1 }), piece.color)) add(from, from - 2);
    }
  }
  return moves;
}

export function positionKey(position: Position): string {
  // An uncapturable en-passant target does not distinguish repeated positions.
  const ep = position.enPassant !== null && legalMoves(position).some(m => m.to === position.enPassant && position.board[m.from]?.type === "pawn" && m.from % 5 !== m.to % 5) ? position.enPassant : "-";
  return `${position.board.map(p => p ? `${p.color[0]}${p.type === "knight" ? "n" : p.type[0]}` : "--").join("")}:${position.turn}:${+position.castling.white}${+position.castling.black}:${ep}`;
}
export function insufficientMaterial(position: Position): boolean {
  const pieces = position.board.flatMap((p, i) => p && p.type !== "king" ? [{ ...p, square: i }] : []);
  if (!pieces.length) return true;
  if (pieces.length === 1) return ["bishop", "knight"].includes(pieces[0].type);
  return pieces.every(p => p.type === "bishop") && new Set(pieces.map(p => (p.square % 5 + Math.floor(p.square / 5)) % 2)).size === 1;
}
export function createChessRoom(code: string, id: string, name?: unknown, color: ChessColor = Math.random() < .5 ? "white" : "black"): ChessRoom {
  const position = initialPosition();
  return { ...position, kind: "mini-chess", size: 5, code, players: [{ id, name: playerName(name, "Player 1"), color }], status: "waiting", winner: null, reason: "", lastMove: null, moveCount: 0, moves: [], positions: [positionKey(position)], rematch: [], round: 1, version: 0, createdAt: Date.now() };
}
function playerName(name: unknown, fallback: string) {
  if (name === undefined) return fallback;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 20) throw new Error("Use a name of 1–20 characters.");
  return name.trim().replace(/\s+/g, " ");
}
export function joinChessRoom(room: ChessRoom, id: string, name?: unknown) {
  if (room.players.some(p => p.id === id)) return;
  if (room.players.length === 2 || room.status !== "waiting") throw new Error("This game is full.");
  room.players.push({ id, name: playerName(name, "Player 2"), color: opposite(room.players[0].color) }); room.status = "playing"; room.version++;
}
function activePlayer(room: ChessRoom, id: string) {
  const player = room.players.find(p => p.id === id);
  if (!player) throw new Error("You are not in this game.");
  if (room.status !== "playing") throw new Error("This game is not in progress.");
  return player;
}
function finish(room: ChessRoom, reason: string, winner: ChessColor | null = null) { room.status = "finished"; room.reason = reason; room.winner = winner; }
export function moveChess(room: ChessRoom, id: string, input: ChessMove) {
  const player = activePlayer(room, id);
  if (player.color !== room.turn) throw new Error("It’s the other player’s turn.");
  const move = legalMoves(room).find(m => m.from === input.from && m.to === input.to && m.promotion === input.promotion);
  if (!move) throw new Error("That move is not legal. Keep your king out of check.");
  const piece = room.board[move.from]!;
  const capture = !!room.board[move.to] || piece.type === "pawn" && move.from % 5 !== move.to % 5;
  const alternatives = legalMoves(room).filter(m => m.to === move.to && m.from !== move.from && room.board[m.from]?.type === piece.type);
  const disambiguation = !alternatives.length ? "" : alternatives.every(m => m.from % 5 !== move.from % 5) ? squareName(move.from)[0] : alternatives.every(m => Math.floor(m.from / 5) !== Math.floor(move.from / 5)) ? squareName(move.from)[1] : squareName(move.from);
  let notation = piece.type === "king" && move.from - move.to === 2 ? "O-O-O" : `${PIECE_LETTERS[piece.type]}${piece.type === "pawn" ? capture ? squareName(move.from)[0] : "" : disambiguation}${capture ? "x" : ""}${squareName(move.to)}${move.promotion ? `=${PIECE_LETTERS[move.promotion]}` : ""}`;
  Object.assign(room, afterMove(room, move));
  room.lastMove = move; room.moveCount++; room.version++;
  room.positions.push(positionKey(room));
  const available = legalMoves(room);
  if (inCheck(room)) notation += available.length ? "+" : "#";
  room.moves.push(notation);
  if (!available.length) finish(room, inCheck(room) ? "Checkmate" : "Stalemate", inCheck(room) ? player.color : null);
  else if (insufficientMaterial(room)) finish(room, "Insufficient material");
  else if (room.positions.filter(p => p === room.positions.at(-1)).length >= 5) finish(room, "Fivefold repetition");
  else if (room.halfmove >= 150) finish(room, "75-move rule");
}
export function canClaimDraw(room: ChessRoom) { return room.halfmove >= 100 || room.positions.filter(p => p === room.positions.at(-1)).length >= 3; }
export function claimChessDraw(room: ChessRoom, id: string) {
  const player = activePlayer(room, id);
  if (player.color !== room.turn || !canClaimDraw(room)) throw new Error("A draw cannot be claimed in this position.");
  finish(room, room.halfmove >= 100 ? "50-move rule" : "Threefold repetition"); room.version++;
}
export function resignChess(room: ChessRoom, id: string) { const player = activePlayer(room, id); finish(room, "Resignation", opposite(player.color)); room.version++; }
export function rematchChess(room: ChessRoom, id: string) {
  if (!room.players.some(p => p.id === id)) throw new Error("You are not in this game.");
  if (room.status !== "finished") throw new Error("Finish this game first.");
  if (room.rematch.includes(id)) return;
  room.rematch.push(id); room.version++;
  if (room.rematch.length < 2) return;
  const position = initialPosition();
  Object.assign(room, position, { status: "playing", winner: null, reason: "", lastMove: null, moveCount: 0, moves: [], positions: [positionKey(position)], rematch: [], round: room.round + 1 });
  room.players.forEach(p => { p.color = opposite(p.color); });
}
