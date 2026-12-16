import { afterMove, inCheck, insufficientMaterial, legalMoves, type ChessMove, type Position } from "./mini-chess";

const values = { pawn: 100, knight: 310, bishop: 330, rook: 500, queen: 900, king: 0 };
export function chooseChessMove(position: Position, budget = 650): ChessMove | null {
  const deadline = Date.now() + budget;
  const ordered = (p: Position) => legalMoves(p).sort((a, b) => score(p, b) - score(p, a));
  const score = (p: Position, m: ChessMove) => (p.board[m.to] ? values[p.board[m.to]!.type] * 10 - values[p.board[m.from]!.type] : 0) + (m.promotion ? values[m.promotion] : 0);
  function evaluate(p: Position) {
    return p.board.reduce((total, piece, i) => {
      if (!piece) return total;
      const advance = piece.color === "white" ? 4 - Math.floor(i / 5) : Math.floor(i / 5);
      const centrality = 4 - Math.abs(i % 5 - 2) - Math.abs(Math.floor(i / 5) - 2);
      return total + (piece.color === p.turn ? 1 : -1) * (values[piece.type] + (piece.type === "pawn" ? advance * 12 : piece.type === "king" ? -centrality * 3 : centrality * 5));
    }, 0);
  }
  function search(p: Position, depth: number, alpha: number, beta: number, ply: number, path: Set<string>): number {
    if (Date.now() >= deadline) throw new Error("Search complete");
    const moves = ordered(p);
    if (!moves.length) return inCheck(p) ? -100000 + ply : 0;
    if (insufficientMaterial(p) || p.halfmove >= 100) return 0;
    const key = JSON.stringify([p.board, p.turn, p.castling, p.enPassant]);
    if (path.has(key)) return 0;
    if (depth <= 0) return evaluate(p);
    const nextPath = new Set(path).add(key);
    let best = -Infinity;
    for (const move of moves) {
      best = Math.max(best, -search(afterMove(p, move), depth - 1, -beta, -alpha, ply + 1, nextPath));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  const moves = ordered(position);
  let best = moves[0] ?? null;
  for (let depth = 1; depth <= 5; depth++) {
    let candidate = best, value = -Infinity;
    try {
      for (const move of moves) {
        const result = -search(afterMove(position, move), depth - 1, -Infinity, -value, 1, new Set());
        if (result > value) { value = result; candidate = move; }
      }
      best = candidate;
      moves.sort((a, b) => Number(b === best) - Number(a === best));
      if (value > 99000) break;
    } catch { break; }
  }
  return best;
}
