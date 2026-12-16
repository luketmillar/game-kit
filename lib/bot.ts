import { Color, crosses, otherColor, placePeg, Point, Room } from "./game";

const KNIGHT = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const WIN = 100_000;
type Position = Pick<Room, "pegs" | "links" | "size">;
type Side = 1 | 2;
type Edge = { a: number; b: number };
type Geometry = {
  size: number; count: number; points: Point[]; edges: Edge[];
  incident: number[][]; crossing: number[][]; edgeIndex: Map<number,number>;
  legal: [Uint8Array,Uint8Array,Uint8Array]; random: Uint32Array;
};
type State = { cells: Uint8Array; links: Uint8Array; blocked: Uint8Array; hash: number; hash2: number };
type Analysis = { distance: number; breadth: number; span: number; win: boolean; immediate: number[] };
export type BotOptions = { maxTimeMs?: number; maxDepth?: number; random?: () => number; onIteration?: (depth:number,score:number,positions:number)=>void };
export type BotAction = { kind: "move"; point: Point };
const geometries = new Map<number,Geometry>();

function geometry(size: number): Geometry {
  const cached = geometries.get(size);
  if (cached) return cached;
  const count = size*size;
  const points = Array.from({length:count},(_,i)=>({x:i%size,y:Math.floor(i/size)}));
  const legal: Geometry["legal"] = [new Uint8Array(count),new Uint8Array(count),new Uint8Array(count)];
  for (let i=0;i<count;i++) {
    const {x,y}=points[i];
    legal[1][i] = +(x>0 && x<size-1);
    legal[2][i] = +(y>0 && y<size-1);
  }
  const edges: Edge[] = [], incident:number[][]=Array.from({length:count},()=>[]), edgeIndex=new Map<number,number>();
  for (let i=0;i<count;i++) for (const [dx,dy] of KNIGHT) {
    const {x,y}=points[i], nx=x+dx,ny=y+dy,j=ny*size+nx;
    if (nx<0||ny<0||nx>=size||ny>=size||j<=i) continue;
    const e=edges.length; edges.push({a:i,b:j}); incident[i].push(e); incident[j].push(e); edgeIndex.set(i*count+j,e);
  }
  const crossing:number[][]=edges.map(()=>[]);
  for (let a=0;a<edges.length;a++) for (let b=a+1;b<edges.length;b++) {
    const ea=edges[a],eb=edges[b];
    if (crosses({a:points[ea.a],b:points[ea.b]},{a:points[eb.a],b:points[eb.b]})) { crossing[a].push(b); crossing[b].push(a); }
  }
  let seed=0x9e3779b9;
  const random = Uint32Array.from({length:(count*3+edges.length*3)*2},()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0;});
  const result={size,count,points,edges,incident,crossing,edgeIndex,legal,random}; geometries.set(size,result); return result;
}
function toggleHash(state: State,g: Geometry, index: number) {
  state.hash ^= g.random[index*2]; state.hash2 ^= g.random[index*2+1];
}
function encode(position: Position,g: Geometry): State {
  const state:State={cells:new Uint8Array(g.count),links:new Uint8Array(g.edges.length),blocked:new Uint8Array(g.edges.length),hash:0,hash2:0};
  for (const peg of position.pegs) {
    const i=peg.y*g.size+peg.x,side=peg.color==="red"?1:2;
    state.cells[i]=side; toggleHash(state,g,i*3+side);
  }
  for (const link of position.links) {
    const a=link.a.y*g.size+link.a.x,b=link.b.y*g.size+link.b.x;
    const e=g.edgeIndex.get(Math.min(a,b)*g.count+Math.max(a,b));
    if (e===undefined) continue;
    const side=link.color==="red"?1:2;
    state.links[e]=side; toggleHash(state,g,g.count*3+e*3+side);
    for (const cross of g.crossing[e]) state.blocked[cross]++;
  }
  return state;
}
function play(state: State,move: number,side: Side,g: Geometry): State {
  const next:State={cells:state.cells.slice(),links:state.links.slice(),blocked:state.blocked.slice(),hash:state.hash,hash2:state.hash2};
  next.cells[move]=side; toggleHash(next,g,move*3+side);
  for (const e of g.incident[move]) {
    const edge=g.edges[e],other=edge.a===move?edge.b:edge.a;
    if (next.cells[other]!==side || next.blocked[e]) continue;
    next.links[e]=side; toggleHash(next,g,g.count*3+e*3+side);
    for (const cross of g.crossing[e]) next.blocked[cross]++;
  }
  return next;
}
function legalMoves(state: State,side: Side,g: Geometry) {
  const result:number[]=[];
  for(let i=0;i<g.count;i++) if(!state.cells[i]&&g.legal[side][i]) result.push(i);
  return result;
}

/** Connected components use actual, uncrossed links, never hypothetical links. */
function components(state: State,side: Side,g: Geometry) {
  const groups=new Int16Array(g.count).fill(-1),representatives:number[]=[],goals:number[]=[];
  let span=0,win=false;
  for(let i=0;i<g.count;i++) {
    if(state.cells[i]!==side||groups[i]>=0) continue;
    const group=representatives.length; representatives.push(i);
    const queue=[i]; groups[i]=group;
    let low=g.size,high=0;
    for(let head=0;head<queue.length;head++) {
      const current=queue[head],axis=side===1?g.points[current].y:g.points[current].x;
      low=Math.min(low,axis); high=Math.max(high,axis);
      for(const e of g.incident[current]) if(state.links[e]===side) {
        const edge=g.edges[e],next=edge.a===current?edge.b:edge.a;
        if(groups[next]<0){groups[next]=group;queue.push(next);}
      }
    }
    span=Math.max(span,high-low); goals.push((low===0?1:0)|(high===g.size-1?2:0)); if(low===0&&high===g.size-1)win=true;
  }
  return {groups,representatives,span,win,goals};
}

/** A double connection has two distinct playable connector holes, so a single
 * occupied hole cannot sever it. Credit these virtual links in route planning. */
function analyze(state: State,side: Side,g: Geometry): Analysis {
  const {groups,representatives,span,win,goals}=components(state,side,g);
  if(win)return {distance:0,breadth:0,span,win,immediate:[]};
  const immediate:number[]=[];
  const virtual: {to:number;cost:number}[][]=Array.from({length:g.count},()=>[]);
  const connectors=new Map<number,number>();
  for(let i=0;i<g.count;i++) {
    if(state.cells[i]||!g.legal[side][i]) continue;
    const neighbors:number[]=[];
    const axis=side===1?g.points[i].y:g.points[i].x;
    let connected=(axis===0?1:0)|(axis===g.size-1?2:0);
    for(const e of g.incident[i]) {
      if(state.blocked[e])continue;
      const edge=g.edges[e],next=edge.a===i?edge.b:edge.a,group=groups[next];
      if(group>=0){connected|=goals[group];if(!neighbors.includes(group))neighbors.push(group);}
    }
    if(connected===3)immediate.push(i);
    for(let a=0;a<neighbors.length;a++)for(let b=a+1;b<neighbors.length;b++) {
      const low=Math.min(neighbors[a],neighbors[b]),high=Math.max(neighbors[a],neighbors[b]),key=low*g.count+high;
      const count=(connectors.get(key)??0)+1; connectors.set(key,count);
      if(count===2) {
        const first=representatives[low],second=representatives[high];
        virtual[first].push({to:second,cost:1}); virtual[second].push({to:first,cost:1});
      }
    }
  }
  const distances=new Float64Array(g.count).fill(1000),heap:{node:number;cost:number}[]=[];
  function push(node:number,cost:number){
    if(cost>=distances[node])return;distances[node]=cost;
    let i=heap.length;heap.push({node,cost});
    while(i>0){const parent=(i-1)>>1;if(heap[parent].cost<=cost)break;heap[i]=heap[parent];i=parent;}heap[i]={node,cost};
  }
  for(let i=0;i<g.count;i++) if(g.legal[side][i]&&state.cells[i]!==3-side&&(side===1?g.points[i].y:g.points[i].x)===0) push(i,state.cells[i]===side?0:1);
  while(heap.length){
    const current=heap[0],last=heap.pop()!;
    if(heap.length){let i=0;while(i*2+1<heap.length){let child=i*2+1;if(child+1<heap.length&&heap[child+1].cost<heap[child].cost)child++;if(last.cost<=heap[child].cost)break;heap[i]=heap[child];i=child;}heap[i]=last;}
    if(current.cost!==distances[current.node])continue;
    for(const e of g.incident[current.node]) {
      if(state.blocked[e])continue;
      const edge=g.edges[e],next=edge.a===current.node?edge.b:edge.a;
      if(!g.legal[side][next]||state.cells[next]===3-side)continue;
      if(state.cells[current.node]===side&&state.cells[next]===side&&state.links[e]!==side)continue;
      push(next,current.cost+(state.cells[next]===side?0:1)+(state.cells[current.node]===0&&state.cells[next]===0?.08:0));
    }
    for(const edge of virtual[current.node])push(edge.to,current.cost+edge.cost);
  }
  let distance=40;
  const goalCosts:number[]=[],seen=new Set<number>();
  for(let i=0;i<g.count;i++)if(g.legal[side][i]&&(side===1?g.points[i].y:g.points[i].x)===g.size-1&&distances[i]<1000){
    distance=Math.min(distance,distances[i]);
    const group=groups[i],key=group>=0?g.count+group:i;
    if(!seen.has(key)){seen.add(key);goalCosts.push(distances[i]);}
  }
  const redundancy=Array.from(connectors.values()).filter(count=>count>=2).length;
  const breadth=.2*Math.log1p(redundancy)+Math.log(1+goalCosts.reduce((total,cost)=>total+Math.exp((distance-cost)*2),0));
  return {distance,breadth,span,win:false,immediate};
}
export function connectionCost(position: Position,color: Color): number {
  const g=geometry(position.size);return analyze(encode(position,g),color==="red"?1:2,g).distance;
}

/** Iterative deepening, alpha-beta pruning, transpositions and broad tactical
 * move ordering. A completed search replaces the fallback; timeout never leaves
 * a half-searched root as the chosen move. Runs off the UI thread. */
export function chooseBotMove(room: Room,color: Color=room.turn,options: BotOptions={}): Point|null {
  const g=geometry(room.size),root=encode(room,g),side:Side=color==="red"?1:2;
  const moves=legalMoves(root,side,g);if(!moves.length)return null;
  const deadline=performance.now()+(options.maxTimeMs??2200);
  const staticCache=new Map<string,{score:number;red:Analysis;blue:Analysis}>();
  const table=new Map<string,{depth:number;score:number;flag:number;move:number}>();
  const timeout=Symbol("search deadline");let work=0,timed=false;
  const keyOf=(s:State)=>`${s.hash}:${s.hash2}`;
  function check(){if(timed&&((++work&31)===0)&&performance.now()>deadline)throw timeout;}
  function features(state:State) {
    const key=keyOf(state),cached=staticCache.get(key);if(cached)return cached;
    check();const red=analyze(state,1,g),blue=analyze(state,2,g);
    const threat=(count:number)=>count>1?800:count===1?120:0;
    const score=red.win?WIN:blue.win?-WIN:100*(blue.distance-red.distance)+9*(red.breadth-blue.breadth)+1.8*(red.span-blue.span)+threat(red.immediate.length)-threat(blue.immediate.length);
    const result={score,red,blue};staticCache.set(key,result);return result;
  }
  function evaluate(state:State){return features(state).score;}
  function ordered(state:State,turn:Side,preferred=-1){
    const sign=turn===1?1:-1,center=(g.size-1)/2;
    return legalMoves(state,turn,g).map(move=>{
      const next=play(state,move,turn,g),score=sign*evaluate(next),p=g.points[move];
      return {move,next,score,order:score+(move===preferred?10_000_000:0)-.015*Math.hypot(p.x-center,p.y-center)};
    }).sort((a,b)=>b.order-a.order);
  }
  function winningMoves(state:State,turn:Side){const f=features(state);return (turn===1?f.red:f.blue).immediate;}
  // Root tactics scan the entire board, including moves outside the search beam.
  const wins=winningMoves(root,side);if(wins.length)return g.points[wins[0]];
  const enemy=(3-side) as Side,threatened=winningMoves(root,enemy).length>0;
  let rootOptions=ordered(root,side);
  if(threatened){const safe=rootOptions.filter(option=>winningMoves(option.next,enemy).length===0);if(safe.length)rootOptions=safe;}
  const defensive=new Set(ordered(root,enemy).slice(0,6).map(option=>option.move));
  let best=rootOptions[0].move;
  function search(state:State,turn:Side,depth:number,alpha:number,beta:number):number {
    check();const sign=turn===1?1:-1,staticScore=sign*evaluate(state);
    if(Math.abs(staticScore)>=WIN)return staticScore;
    if(winningMoves(state,turn).length)return WIN+depth;
    if(depth===0)return staticScore;
    const key=`${keyOf(state)}:${turn}`,entry=table.get(key),originalAlpha=alpha;
    if(entry&&entry.depth>=depth){if(entry.flag===0)return entry.score;if(entry.flag===1)alpha=Math.max(alpha,entry.score);else beta=Math.min(beta,entry.score);if(alpha>=beta)return entry.score;}
    const candidates=ordered(state,turn,entry?.move);
    if(!candidates.length)return 0;
    if(candidates.some(c=>c.score>=WIN))return WIN+depth;
    // At the frontier every legal move is evaluated, so remote wins and blocks
    // remain visible even when deeper positional search is selective.
    if(depth===1)return candidates.reduce((value,c)=>Math.max(value,winningMoves(c.next,(3-turn) as Side).length ? -WIN : c.score),-Infinity);
    let value=-Infinity,bestMove=candidates[0].move;
    const width=depth>=4?10:depth===3?12:16;
    for(const candidate of candidates.slice(0,width)){
      const score=-search(candidate.next,(3-turn) as Side,depth-1,-beta,-alpha);
      if(score>value){value=score;bestMove=candidate.move;}alpha=Math.max(alpha,value);if(alpha>=beta)break;
    }
    table.set(key,{depth,score:value,flag:value<=originalAlpha?2:value>=beta?1:0,move:bestMove});return value;
  }
  timed=true;
  for(let depth=2;depth<=(options.maxDepth??6);depth++){
    try{
      let value=-Infinity,iterationBest=best,alpha=-Infinity;
      const rootWidth=depth===2?36:depth===3?20:depth===4?12:8;
      const preferred=[...rootOptions].sort((a,b)=>(b.move===best?1:0)-(a.move===best?1:0)||b.order-a.order);
      const candidates=preferred.filter((candidate,index)=>index<rootWidth||defensive.has(candidate.move));
      const iterationScores=new Map<number,number>();
      for(const candidate of candidates){
        const score=-search(candidate.next,enemy,depth-1,-Infinity,-alpha);
        iterationScores.set(candidate.move,score);
        if(score>value){value=score;iterationBest=candidate.move;}alpha=Math.max(alpha,value);
      }
      rootOptions=rootOptions.map(option=>({...option,order:iterationScores.get(option.move)??-Infinity}));
      best=iterationBest;options.onIteration?.(depth,value,staticCache.size);if(value>=WIN||performance.now()>deadline)break;
    }catch(error){if(error!==timeout)throw error;break;}
  }
  return g.points[best];
}
/** Easy follows promising routes one move at a time, with some variety among
 * nearby choices. It still finishes wins and handles an immediate direct threat. */
export function chooseEasyBotMove(room:Room,color:Color=room.turn,random:()=>number=Math.random):Point|null {
  const g=geometry(room.size),root=encode(room,g),side:Side=color==="red"?1:2,enemy=(3-side) as Side;
  const own=analyze(root,side,g),opponent=analyze(root,enemy,g);
  if(own.immediate.length)return g.points[own.immediate[0]];
  const center=(g.size-1)/2;
  let choices=legalMoves(root,side,g).map(move=>{
    const next=play(root,move,side,g),route=analyze(next,side,g),opposing=analyze(next,enemy,g),p=g.points[move];
    return {move,safe:opposing.immediate.length===0,score:-100*route.distance+25*opposing.distance+route.span*2-.03*Math.hypot(p.x-center,p.y-center)};
  });
  if(!choices.length)return null;
  if(opponent.immediate.length){const safe=choices.filter(choice=>choice.safe);if(safe.length)choices=safe;}
  choices.sort((a,b)=>b.score-a.score);
  const nearby=choices.filter(choice=>choice.score>=choices[0].score-65).slice(0,4);
  const roll=Math.min(.999999,Math.max(0,random()));
  const index=roll<.6?0:1+Math.floor((roll-.6)/.4*Math.max(nearby.length-1,1));
  return g.points[nearby[Math.min(index,nearby.length-1)].move];
}
export function chooseBotAction(room:Room,options:BotOptions={}):BotAction|null {
  const bot=room.players.find(p=>p.id==="bot");if(!bot||room.status!=="playing"||room.turn!==bot.color)return null;
  const point=room.botDifficulty==="easy" ? chooseEasyBotMove(room,bot.color,options.random) : chooseBotMove(room,bot.color,options);return point?{kind:"move",point}:null;
}
export function applyBotMove(room: Room): void {
  const action=chooseBotAction(room);if(!action)return;
  placePeg(room,"bot",action.point);
}
