"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { inCheck, legalMoves, PIECE_NAMES, squareName, type ChessMove, type ChessRoom, type Piece } from "@/lib/mini-chess";
import { chessTransition, type ChessSnapshot, type ChessTransition } from "@/lib/chess-motion";

const MOVE_DURATION = 260;
type Motion = ChessTransition & { key: string; flipped: boolean };

const drawings = {
  pawn: <><circle cx="22" cy="12" r="5.5"/><path d="M18 18h8l-1 8 6 8H13l6-8zM12 35h20v5H12z"/></>,
  rook: <><path d="M11 7h5v5h4V7h4v5h4V7h5v11l-5 4 2 12H14l2-12-5-4zM12 35h20v5H12z"/><path d="M16 19h12M16 31h12" className="chess-piece-detail"/></>,
  bishop: <><circle cx="22" cy="5" r="2"/><path d="M22 8c-4 4-10 9-8 15 1 3 4 4 4 4l-4 7h16l-4-7s3-1 4-4c2-6-4-11-8-15zM12 35h20v5H12z"/><path d="m22 12 4 6M18 28h8" className="chess-piece-detail"/></>,
  knight: <><path d="m15 5 6 4 5-2c5 6 8 13 6 20l-3 7H14c1-7 6-10 9-14l-8 3-5-4 7-9zM12 35h20v5H12z"/><path d="M21 13h.1M12 19l4-1" className="chess-piece-detail"/><path d="M25 12c5 9 1 14-3 17" className="chess-piece-detail"/></>,
  queen: <><circle cx="9" cy="9" r="2.5"/><circle cx="22" cy="5" r="2.5"/><circle cx="35" cy="9" r="2.5"/><path d="m10 13 7 8 5-12 5 12 7-8-5 17H15zM15 31h14l2 4H13zM12 36h20v4H12z"/><path d="M16 27h12" className="chess-piece-detail"/></>,
  king: <><path d="M22 3v9M18 7h8" className="chess-piece-detail"/><path d="M22 15c-8-8-16-1-10 6l5 7h10l5-7c6-7-2-14-10-6zM17 29h10l4 6H13zM12 36h20v4H12z"/><path d="M22 15v10M17 32h10" className="chess-piece-detail"/></>,
};
export function ChessPiece({ piece }: { piece: Piece }) {
  return <svg className={`chess-piece ${piece.color}`} viewBox="0 0 44 44" aria-hidden="true"><g strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{drawings[piece.type]}</g></svg>;
}

export default function ChessBoard({ game, interactive, flipped, onMove }: { game: ChessRoom; interactive: boolean; flipped: boolean; onMove: (move: ChessMove) => void }) {
  const [selection, setSelection] = useState<{ square: number; version: number } | null>(null);
  const [focused, setFocused] = useState(flipped ? 4 : 20);
  const [motion, setMotion] = useState<Motion | null>(null);
  const previous = useRef<(ChessSnapshot & { flipped: boolean }) | null>(null);
  const targets = useRef(new Map<number, HTMLButtonElement>());
  const position = `${game.code}:${game.round}:${game.moveCount}`;
  const activeMotion = motion?.key === position ? motion : null;
  const boardFlipped = activeMotion?.flipped ?? flipped;
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { code: game.code, round: game.round, moveCount: game.moveCount, board: game.board.slice(), flipped };
    const transition = before && chessTransition(before, game);
    if (!transition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setMotion(null); return; }
    // Finish the move in the moving player's view before local play turns
    // the board to the next player. Online and bot views stay put.
    setMotion({ ...transition, key: position, flipped: before.flipped });
    const timer = setTimeout(() => setMotion(null), MOVE_DURATION);
    return () => clearTimeout(timer);
  }, [game.code, game.round, game.moveCount, flipped]);
  const selected = selection?.version === game.version ? selection.square : null;
  const enabled = interactive && !activeMotion;
  const moves = enabled ? legalMoves(game) : [];
  const destinations = moves.filter(m => m.from === selected);
  const check = inCheck(game);
  const displaySquare = (i: number) => boardFlipped ? 24 - i : i;
  function choose(square: number) {
    if (!enabled) return;
    const move = destinations.find(m => m.to === square);
    if (move) { onMove(move); setSelection(null); return; }
    setSelection(game.board[square]?.color === game.turn && selected !== square ? { square, version: game.version } : null);
  }
  return <div className="chess-board-wrap">
    <div className="chess-board" role="grid" aria-label="5 by 5 mini-chess board. Arrow keys move, Enter selects a piece or destination, Escape clears selection." aria-rowcount={5} aria-colcount={5}>
      {Array.from({ length: 5 }, (_, row) => <div role="row" className="chess-rank" key={row}>{Array.from({ length: 5 }, (_, col) => {
        const i = row * 5 + col, square = displaySquare(i), piece = game.board[square];
        const legal = destinations.some(m => m.to === square);
        const last = game.lastMove?.from === square || game.lastMove?.to === square;
        const checked = check && piece?.type === "king" && piece.color === game.turn;
        return <div role="gridcell" key={square} aria-selected={selected === square} aria-rowindex={row + 1} aria-colindex={col + 1}><button ref={el => { if (el) targets.current.set(square, el); else targets.current.delete(square); }} type="button" className={`chess-square ${(row + col) % 2 ? "dark" : "light"} ${selected === square ? "selected" : ""} ${last ? "last-move" : ""} ${checked ? "in-check" : ""} ${legal ? "legal" : ""}`} tabIndex={focused === square ? 0 : -1} aria-label={`${squareName(square)}${piece ? `, ${piece.color} ${PIECE_NAMES[piece.type].toLowerCase()}` : ", empty"}${legal ? ", legal move" : ""}${checked ? ", check" : ""}`} aria-disabled={!enabled} onFocus={() => setFocused(square)} onClick={() => choose(square)} onKeyDown={event => {
          if (event.key === "Escape") { setSelection(null); return; }
          const direction = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key];
          if (!direction) return;
          event.preventDefault();
          const nx = col + direction[0], ny = row + direction[1];
          if (nx >= 0 && nx < 5 && ny >= 0 && ny < 5) targets.current.get(displaySquare(ny * 5 + nx))?.focus();
        }}>
          {col === 0 && <span className="chess-rank-label" aria-hidden="true">{squareName(square)[1]}</span>}
          {piece && <span className={`chess-square-piece ${activeMotion?.moving.some(m => m.to === square) ? "chess-moving-target" : ""}`}><ChessPiece piece={piece}/></span>}
          {legal && <span className={piece ? "chess-capture-hint" : "chess-move-hint"} aria-hidden="true"/>}
          {row === 4 && <span className="chess-file-label" aria-hidden="true">{squareName(square)[0]}</span>}
        </button></div>;
      })}</div>)}
      {activeMotion && <div className="chess-motion" aria-hidden="true" style={{ "--chess-move-duration": `${MOVE_DURATION}ms` } as CSSProperties}>
        {activeMotion.captured.map(({ piece, square }) => {
          const at = displaySquare(square);
          return <div key={`capture:${square}`} className="chess-motion-piece chess-captured-piece" style={{ left: `${at % 5 * 20}%`, top: `${Math.floor(at / 5) * 20}%` }}><ChessPiece piece={piece}/></div>;
        })}
        {activeMotion.moving.map(({ piece, from, to }) => {
          const start = displaySquare(from), end = displaySquare(to);
          return <div key={`${position}:${from}`} className="chess-motion-piece chess-sliding-piece" style={{ left: `${end % 5 * 20}%`, top: `${Math.floor(end / 5) * 20}%`, "--chess-from-x": `${(start % 5 - end % 5) * 100}%`, "--chess-from-y": `${(Math.floor(start / 5) - Math.floor(end / 5)) * 100}%` } as CSSProperties}><ChessPiece piece={piece}/></div>;
        })}
      </div>}
    </div>
  </div>;
}
