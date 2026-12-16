"use client";

import { useRef, useState } from "react";
import { boxEdges, edgeAt, edgeIndex, type DotsRoom, type Edge, type DotsColor } from "@/lib/dots";

export default function DotsBoard({ game, color, interactive, onDraw }: {
  game: Pick<DotsRoom, "size" | "edges" | "boxes"> & { lastMove?: number | null; players?: DotsRoom["players"] };
  color: DotsColor; interactive: boolean; onDraw: (edge: Edge) => void;
}) {
  const [focused, setFocused] = useState(-1);
  const targets = useRef(new Map<number, SVGRectElement>());
  const { size, edges, boxes } = game;
  // Black cells form solid regions. Their edges still count in the rules,
  // while only freestanding lines remain visible around the playable cells.
  const blackEdges = new Set(boxes.flatMap((owner, i) => owner === "black" ? boxEdges(i, size) : []));
  const visiblePoint = (x: number, y: number) => [
    x > 0 ? edgeIndex({ axis: "h", x: x - 1, y }, size) : -1,
    x < size ? edgeIndex({ axis: "h", x, y }, size) : -1,
    y > 0 ? edgeIndex({ axis: "v", x, y: y - 1 }, size) : -1,
    y < size ? edgeIndex({ axis: "v", x, y }, size) : -1,
  ].some(i => i >= 0 && !blackEdges.has(i));
  const cell = 56, pad = 35, extent = size * cell + pad * 2;
  const first = edges.findIndex(e => !e);
  const selected = focused >= 0 && !edges[focused] ? focused : first;
  return <svg className={`dots-board ${color}`} viewBox={`0 0 ${extent} ${extent}`} role="group" aria-label={`${size} by ${size} Dots and Boxes board. Use arrow keys to choose a line, Enter or Space to draw it.`}>
    <rect className="dots-board-paper" width={extent} height={extent} rx="10"/>
    {boxes.map((owner, i) => {
      if (!owner) return null;
      const inset = owner === "black" ? 0 : 4;
      return <g key={i} className={`dots-box ${owner}`} aria-hidden="true"><rect x={pad + (i % size) * cell + inset} y={pad + Math.floor(i / size) * cell + inset} width={cell - inset * 2} height={cell - inset * 2} rx={owner === "black" ? 0 : 3}/>{owner !== "black" && <text x={pad + (i % size + .5) * cell} y={pad + (Math.floor(i / size) + .5) * cell + 5}>{game.players ? game.players.findIndex(p => p.color === owner) + 1 : owner === "red" ? "1" : "2"}</text>}</g>;
    })}
    {edges.map((owner, i) => {
      if (blackEdges.has(i)) return null;
      const edge = edgeAt(i, size), horizontal = edge.axis === "h";
      const x = pad + edge.x * cell, y = pad + edge.y * cell;
      const x2 = x + (horizontal ? cell : 0), y2 = y + (horizontal ? 0 : cell);
      return <g key={i} className={`dots-edge ${owner ?? "undrawn"} ${game.lastMove === i ? "last" : ""}`}>
        <line className="dots-line" x1={x} y1={y} x2={x2} y2={y2}/>
        {game.lastMove === i && <circle className="dots-last" cx={(x + x2) / 2} cy={(y + y2) / 2} r="3"/>}
        {!owner && <rect ref={el => { if (el) targets.current.set(i, el); else targets.current.delete(i); }} className={`dots-target ${interactive ? "enabled" : ""}`} x={horizontal ? x + 7 : x - 12} y={horizontal ? y - 12 : y + 7} width={horizontal ? cell - 14 : 24} height={horizontal ? 24 : cell - 14} rx="5" role="button" aria-label={`Draw ${horizontal ? "horizontal" : "vertical"} line at column ${edge.x + 1}, row ${edge.y + 1}`} aria-disabled={!interactive} tabIndex={interactive && selected === i ? 0 : -1} onFocus={() => setFocused(i)} onClick={() => { if (interactive) onDraw(edge); }} onKeyDown={event => {
          if (!interactive) return;
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onDraw(edge); return; }
          const direction = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key];
          if (!direction) return;
          event.preventDefault();
          const cx = edge.x + (horizontal ? .5 : 0), cy = edge.y + (horizontal ? 0 : .5);
          const candidates = edges.flatMap((taken, j) => {
            if (taken || j === i) return [];
            const e = edgeAt(j, size), dx = e.x + (e.axis === "h" ? .5 : 0) - cx, dy = e.y + (e.axis === "v" ? .5 : 0) - cy;
            if (dx * direction[0] + dy * direction[1] <= 0) return [];
            return [{ j, distance: dx * dx + dy * dy + Math.abs(dx * direction[1] - dy * direction[0]) * 4 }];
          }).sort((a, b) => a.distance - b.distance);
          if (candidates[0]) { setFocused(candidates[0].j); targets.current.get(candidates[0].j)?.focus(); }
        }}/>} 
      </g>;
    })}
    <g className="dots-points" aria-hidden="true">{Array.from({ length: (size + 1) ** 2 }, (_, i) => {
      const x = i % (size + 1), y = Math.floor(i / (size + 1));
      return visiblePoint(x, y) ? <circle key={i} cx={pad + x * cell} cy={pad + y * cell} r="3.3"/> : null;
    })}</g>
  </svg>;
}
