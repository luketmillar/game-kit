import type { ChessRoom, Piece } from "./mini-chess";

export type ChessSnapshot = Pick<ChessRoom, "code" | "round" | "moveCount" | "board">;
export type ChessTransition = {
  moving: { piece: Piece; from: number; to: number }[];
  captured: { piece: Piece; square: number }[];
};

export function chessTransition(previous: ChessSnapshot, next: ChessSnapshot & Pick<ChessRoom, "lastMove">): ChessTransition | null {
  // Restoring a game, starting a rematch, or receiving several missed moves
  // should show the current position immediately, without inventing a path.
  if (previous.code !== next.code || previous.round !== next.round || next.moveCount !== previous.moveCount + 1 || !next.lastMove) return null;
  const { from, to } = next.lastMove;
  const piece = previous.board[from];
  if (!piece) return null;
  const moving = [{ piece, from, to }];
  const captured: ChessTransition["captured"] = [];
  const victimSquare = piece.type === "pawn" && from % 5 !== to % 5 && !previous.board[to] ? to + (piece.color === "white" ? 5 : -5) : to;
  const victim = previous.board[victimSquare];
  if (victim) captured.push({ piece: victim, square: victimSquare });
  if (piece.type === "king" && from - to === 2) {
    const rook = previous.board[from - 4];
    if (rook) moving.push({ piece: rook, from: from - 4, to: to + 1 });
  }
  return { moving, captured };
}
