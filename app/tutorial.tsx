"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, X } from "lucide-react";
import type { Color } from "@/lib/game";

type Point = readonly [number, number];
const location = ([x, y]: Point) => [95 + x * 30, 35 + y * 30] as const;
const route = (points: Point[]) => points.map((point, i) => `${i ? "L" : "M"}${location(point).join(" ")}`).join(" ");
const steps = [
  { title: "Connect your sides.", description: "Link your top and bottom edges. Your opponent connects left and right." },
  { title: "Two over. One up.", description: "Friendly pegs a knight’s move apart link automatically." },
  { title: "Links can’t cross.", description: "Take turns placing one peg. Find a way around the other color." },
];

export default function Tutorial({ color, onFinish, onRules }: { color: Color; onFinish: () => void; onRules: () => void }) {
  const [step, setStep] = useState(0);
  const [placed, setPlaced] = useState(false);
  const [hovered, setHovered] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const own = color === "red" ? "var(--red)" : "var(--blue)";
  const opponent = color === "red" ? "var(--blue)" : "var(--red)";
  const target: Point = [4, 3];
  const start: Point = [2, 4];
  useEffect(() => {
    setPlaced(false); setHovered(false);
    if (step > 0) heading.current?.focus({ preventScroll: true });
  }, [step]);

  const peg = (point: Point, fill: string, key?: string) => {
    const [x, y] = location(point);
    return <g key={key ?? point.join(",")}><circle cx={x} cy={y + 2} r="7" fill="#182b4714"/><circle cx={x} cy={y} r="7" fill={fill}/><circle cx={x - 1.5} cy={y - 2} r="2.5" fill="#ffffff50"/></g>;
  };
  return <>
    <div className="tutorial-topline"><span className="eyebrow">THE QUICK PLAY GUIDE</span><span className="tutorial-count">{step + 1} / {steps.length}</span></div>
    <div className="tutorial-visual">
      <svg viewBox="0 0 400 280" role="img" aria-label={step === 0 ? "A linked path joins your two opposite edges" : step === 1 ? "A knight’s move: two holes right, one hole up" : "A crossing link is blocked; an alternate link goes around it"}>
        <rect x="68" y="8" width="264" height="264" rx="12" fill="#f4f6fa" stroke="#e3e7ef"/>
        <rect x="73" y="13" width="254" height="254" rx="8" fill="#fff" stroke="#e6e9ef"/>
        <path d="M125 50H275 M125 230H275" stroke={own} strokeWidth="2" opacity=".65"/>
        <path d="M110 65V215 M290 65V215" stroke={opponent} strokeWidth="2" opacity=".65"/>
        {Array.from({length:64}, (_, i) => [i % 8, Math.floor(i / 8)] as Point).filter(([x,y]) => !([0,7].includes(x) && [0,7].includes(y))).map(point => {
          const [x,y] = location(point);
          return <circle key={point.join(",")} cx={x} cy={y} r="2" fill="#98a2b3"/>;
        })}
        {step === 0 && <>
          <path d={route([[0,4],[2,3]])} fill="none" stroke={opponent} strokeWidth="4" strokeLinecap="round"/>
          <path d={route([[6,5],[7,3]])} fill="none" stroke={opponent} strokeWidth="4" strokeLinecap="round"/>
          {([[0,4],[2,3],[6,5],[7,3]] as Point[]).map(point => peg(point,opponent))}
          <path className="tutorial-winning-route" d={route([[3,0],[4,2],[3,4],[5,5],[4,7]])} fill="none" stroke={own} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
          {([[3,0],[4,2],[3,4],[5,5],[4,7]] as Point[]).map(point => peg(point,own))}
          {([[3,0],[4,7]] as Point[]).map(point => {const [x,y]=location(point);return <circle key={point.join(",")} className="tutorial-goal-ring" cx={x} cy={y} r="13" fill="none" stroke={own} opacity=".45"/>;})}
        </>}
        {step === 1 && <>
          <path d="M155 155H215V125" stroke="#98a2b3" strokeWidth="2" strokeDasharray="3 4" fill="none"/>
          <text x="185" y="176" textAnchor="middle" className="tutorial-measure">2</text><text x="233" y="145" textAnchor="middle" className="tutorial-measure">1</text>
          {(placed || hovered) && <path d={route([start,target])} stroke={own} strokeWidth="4" strokeLinecap="round" strokeDasharray={placed ? undefined : "5 5"} fill="none"/>}
          {peg(start,own)}
          {placed ? peg(target,own) : <><circle cx="215" cy="125" r="8" fill={own} opacity=".2"/><circle className="tutorial-practice-ring" cx="215" cy="125" r="16" fill="none" stroke={own} strokeWidth="1.7" strokeDasharray="3 4"/></>}
          {placed && <g transform="translate(232 107)" color={own}><Check size={20} strokeWidth={2.5}/></g>}
        </>}
        {step === 2 && <>
          <path d={route([[2,2],[3,4]])} stroke={opponent} strokeWidth="5" strokeLinecap="round"/>
          {([[2,2],[3,4]] as Point[]).map(point=>peg(point,opponent))}
          <path d={route([[2,3],[4,2]])} stroke={own} strokeWidth="3" strokeDasharray="4 5" fill="none" opacity=".45"/>
          <circle cx="167" cy="119" r="12" fill="#fff"/><g transform="translate(158 110)" color="var(--red)"><X size={18} strokeWidth={2.5}/></g>
          <path className="tutorial-winning-route" d={route([[2,3],[1,5]])} stroke={own} strokeWidth="4" strokeLinecap="round" fill="none"/>
          {([[2,3],[1,5]] as Point[]).map(point=>peg(point,own))}
          <g transform="translate(115 204)" color="#16a34a"><Check size={20} strokeWidth={2.5}/></g>
        </>}
      </svg>
      {step === 1 && <button type="button" className="tutorial-demo-target" aria-label={placed ? "Practice peg placed" : "Place the practice peg"} disabled={placed} onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onClick={()=>setPlaced(true)}/>}
    </div>
    <div className="tutorial-copy" aria-live="polite"><h2 id="modal-title" ref={heading} tabIndex={-1}>{steps[step].title}</h2><p>{steps[step].description}</p></div>
    <div className="tutorial-hint">{step === 1 ? placed ? <><Check size={14}/>Linked. Now it’s their turn.</> : "Tap the highlighted hole to place a peg." : <span className="tutorial-color-key"><i style={{background:own}}/>Your pegs<i style={{background:opponent}}/>Their pegs</span>}</div>
    <div className="tutorial-navigation">
      <button className="text-button tutorial-back" type="button" onClick={()=>step ? setStep(step-1) : onFinish()}>{step ? <><ChevronLeft size={15}/>Back</> : "Skip"}</button>
      <div className="tutorial-progress" aria-label={`Step ${step+1} of ${steps.length}`}>{steps.map((_,i)=><span key={i} className={i===step?"current":""}/>)}</div>
      <button type="button" className="primary-button tutorial-next" onClick={()=>step<steps.length-1?setStep(step+1):onFinish()}>{step===steps.length-1?"Let’s play":"Next"}</button>
    </div>
    <button type="button" className="text-button tutorial-full-rules" onClick={onRules}>Full rules</button>
  </>;
}
