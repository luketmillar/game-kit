"use client";

import { useMemo, useState } from "react";
import { automaticLinks, canPlace, Color, Link, linkKey, Peg, Point, pointKey, Room, samePoint, winningPath } from "@/lib/game";

const PAD = 61;
export function coordinate(p: Point) { return `${String.fromCharCode(65 + p.x)}${p.y + 1}`; }
export const demoPegs: Peg[] = [
  ...[[4,0],[5,2],[4,4],[6,5],[7,7],[6,9],[7,11],[6,13],[7,15],[8,4]].map(([x,y]) => ({x,y,color:"red" as Color})),
  ...[[0,6],[2,5],[3,3],[5,4],[7,5],[9,6],[11,5],[13,6],[15,5],[9,3]].map(([x,y]) => ({x,y,color:"blue" as Color})),
];
export const demoLinks = demoPegs.reduce<Link[]>((links, peg) => [...links, ...automaticLinks(demoPegs, links, peg)], []);

type Props = {
  room: Pick<Room, "pegs" | "links" | "lastMove" | "winner" | "size">;
  color: Color;
  interactive: boolean;
  onPlace: (p: Point) => void;
  editing: boolean;
  onPeg: (p: Point) => void;
  onLink: (link: Link) => void;
  anchor: Point | null;
  demo?: boolean;
};
export default function Board({ room, color, interactive, onPlace, editing, onPeg, onLink, anchor, demo }: Props) {
  const size = room.size;
  const STEP = 598 / (size - 1);
  const edge = PAD + STEP / 2;
  const farEdge = 720 - edge;
  const [hover, setHover] = useState<Point | null>(null);
  const [focused, setFocused] = useState<Point | null>(null);
  const project = (p: Point) => color === "red" ? p : { x: p.y, y: size - 1 - p.x };
  const unproject = (p: Point) => color === "red" ? p : { x: size - 1 - p.y, y: p.x };
  const pos = (p: Point) => { const v = project(p); return { x: PAD + v.x * STEP, y: PAD + v.y * STEP }; };
  const pegMap = useMemo(() => new Map(room.pegs.map(p => [pointKey(p), p])), [room.pegs]);
  const path = useMemo(() => room.winner ? winningPath(room.pegs, room.links, room.winner, size) : [], [room.pegs, room.links, room.winner]);
  const winningKeys = new Set(path.map(pointKey));
  const ghost = interactive && !editing ? (hover && canPlace(room.pegs, hover, color, size) ? hover : focused) : null;
  const previewLinks = useMemo(() => {
    if (!ghost || !canPlace(room.pegs, ghost, color, size)) return [];
    const peg = { ...ghost, color };
    return automaticLinks([...room.pegs, peg], room.links, peg, size);
  }, [ghost, room.pegs, room.links, color, size]);
  const colorClass = (c: Color) => c === "red" ? "red" : "blue";
  const holes = Array.from({ length: size * size }, (_, i) => ({ x: i % size, y: Math.floor(i / size) })).filter(p => !([0, size - 1].includes(p.x) && [0, size - 1].includes(p.y)));
  const focusPoint = (focused && (editing ? pegMap.get(pointKey(focused))?.color === color : canPlace(room.pegs, focused, color, size)) ? focused : null) ?? anchor ?? holes.filter(p => editing ? pegMap.get(pointKey(p))?.color === color : canPlace(room.pegs, p, color, size)).sort((a, b) => Math.hypot(project(a).x - size/2, project(a).y - size/2) - Math.hypot(project(b).x - size/2, project(b).y - size/2))[0];
  return <svg className={`pegboard ${interactive ? "is-interactive" : ""} ${editing ? "is-editing" : ""}`} viewBox="0 0 720 720" role="group" aria-label={demo ? "Preview of a Twixt game" : `Twixt board. Your ${color === "red" ? "rose" : "blue"} sides are top and bottom.`} onMouseLeave={() => setHover(null)}>
    <defs>
      <filter id="peg-shadow" x="-100%" y="-100%" width="300%" height="300%"><feDropShadow dx="0" dy="2" stdDeviation="1.5" floodColor="#182b47" floodOpacity=".16" /></filter>
    </defs>
    <rect x="1" y="1" width="718" height="718" rx="9" fill="#fff" stroke="#e6e9ef" />
    <g className={`goal-lines ${colorClass(color)}`}><path d={`M${edge+10} ${edge}H${farEdge-10} M${edge+10} ${farEdge}H${farEdge-10}`}/></g>
    <g className={`goal-lines ${colorClass(color === "red" ? "blue" : "red")}`}><path d={`M${edge} ${edge+10}V${farEdge-10} M${farEdge} ${edge+10}V${farEdge-10}`}/></g>
    <g className="board-coordinates" textAnchor="middle">
      {Array.from({ length: size }, (_, i) => <g key={i}><text x={PAD + i * STEP} y="29">{color === "red" ? String.fromCharCode(65 + i) : i + 1}</text><text x={PAD + i * STEP} y="698">{color === "red" ? String.fromCharCode(65 + i) : i + 1}</text><text x="25" y={PAD + i * STEP + 3}>{color === "red" ? i + 1 : String.fromCharCode(65 + size - 1 - i)}</text><text x="695" y={PAD + i * STEP + 3}>{color === "red" ? i + 1 : String.fromCharCode(65 + size - 1 - i)}</text></g>)}
    </g>
    <g>{holes.map(p => { const s = pos(p); return <g key={pointKey(p)}><circle cx={s.x} cy={s.y} r="2.6" fill="#98a2b3"/></g>; })}</g>
    {room.links.map(link => { const a = pos(link.a), b = pos(link.b); const winning = winningKeys.has(pointKey(link.a)) && winningKeys.has(pointKey(link.b)); return <g key={linkKey(link)} className={`board-link ${colorClass(link.color)} ${winning ? "winning-link" : ""}`}><line x1={a.x} y1={a.y + 2} x2={b.x} y2={b.y + 2} className="link-shadow"/><line x1={a.x} y1={a.y} x2={b.x} y2={b.y}/></g>; })}
    {previewLinks.map(link => { const a = pos(link.a), b = pos(link.b); return <line key={linkKey(link)} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`preview-link ${colorClass(color)}`}/>; })}
    {room.pegs.map(peg => { const p = pos(peg), last = room.lastMove && samePoint(room.lastMove, peg), anchored = anchor && samePoint(anchor, peg); return <g key={pointKey(peg)} className={`board-peg ${colorClass(peg.color)}`}>
      {(last || anchored) && <circle className={anchored ? "anchor-ring" : "last-ring"} cx={p.x} cy={p.y} r={anchored ? 17 : 16}/>}
      <circle cx={p.x} cy={p.y} r="10" filter="url(#peg-shadow)"/><circle className="peg-highlight" cx={p.x - 1.6} cy={p.y - 2} r="4.5"/>
    </g>; })}
    {interactive && !editing && ghost && canPlace(room.pegs, ghost, color, size) && (() => { const p = pos(ghost); return <g className={`ghost-peg ${colorClass(color)}`} pointerEvents="none"><circle cx={p.x} cy={p.y} r="16" className="ghost-ring"/><circle cx={p.x} cy={p.y} r="10"/><path d={`M${p.x-2.8} ${p.y}l2 2 3.8-4`} /></g>; })()}
    {interactive && holes.map(p => { const s = pos(p), peg = pegMap.get(pointKey(p)), enabled = editing ? peg?.color === color : canPlace(room.pegs, p, color, size); return <rect key={pointKey(p)} data-hole={coordinate(p)} x={s.x - STEP/2} y={s.y - STEP/2} width={STEP} height={STEP} fill="transparent" className={enabled ? "hole-target enabled" : "hole-target"} role={enabled ? "button" : undefined} aria-label={enabled ? `${editing ? "Select peg" : "Place peg at"} ${coordinate(p)}` : undefined} tabIndex={enabled && focusPoint && samePoint(focusPoint, p) ? 0 : -1} onMouseEnter={() => setHover(enabled && !editing ? p : null)} onFocus={() => setFocused(p)} onBlur={() => setFocused(null)} onClick={() => { if (!enabled) return; if (editing) onPeg(p); else onPlace(p); }} onKeyDown={e => {
      if (!enabled) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (editing) onPeg(p); else onPlace(p); }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault(); const projected = project(p); const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        for (let step = 1; step < size; step++) { const nextDisplay = { x: projected.x + dx * step, y: projected.y + dy * step }; if (nextDisplay.x < 0 || nextDisplay.x >= size || nextDisplay.y < 0 || nextDisplay.y >= size) break; const next = unproject(nextDisplay); if (editing ? pegMap.get(pointKey(next))?.color === color : canPlace(room.pegs, next, color, size)) { const target = e.currentTarget.ownerSVGElement?.querySelector<SVGRectElement>(`[data-hole="${coordinate(next)}"]`); target?.focus(); break; } }
      }
    }}/>; })}
    {interactive && editing && room.links.filter(l => l.color === color).map(link => { const a = pos(link.a), b = pos(link.b); return <line key={linkKey(link)} className="link-hit" x1={a.x + (b.x-a.x)*.22} y1={a.y + (b.y-a.y)*.22} x2={b.x - (b.x-a.x)*.22} y2={b.y - (b.y-a.y)*.22} onClick={() => onLink(link)} role="button" aria-label={`Remove link ${coordinate(link.a)} to ${coordinate(link.b)}`} tabIndex={0} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLink(link); } }}/>; })}
  </svg>;
}
