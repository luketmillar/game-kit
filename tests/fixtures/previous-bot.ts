import { automaticLinks, canPlace, Color, crosses, linkKey, otherColor, Peg, placePeg, Point, Room, winningPath } from "../../lib/game";

const KNIGHT = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const INF = 1000;
type Position = Pick<Room, "pegs" | "links" | "size">;

/** Fewest additional pegs in a legal knight-link route between the goal edges. */
export function connectionCost(position: Position, color: Color): number {
  const { size, pegs, links } = position;
  const cells = size * size, occupied = new Int8Array(cells);
  for (const p of pegs) occupied[p.y * size + p.x] = p.color === color ? 1 : -1;
  const distances = new Float64Array(cells).fill(INF), visited = new Uint8Array(cells);
  const allowed = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && (color === "red" ? x > 0 && x < size - 1 : y > 0 && y < size - 1) && occupied[y * size + x] !== -1;
  const existing = new Set(links.map(linkKey));
  const adjacency: number[][] = Array.from({length:cells}, () => []);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!allowed(x,y)) continue;
    const index = y * size + x;
    if ((color === "red" ? y : x) === 0) distances[index] = occupied[index] === 1 ? 0 : 1;
    for (const [dx,dy] of KNIGHT) {
      const nx = x + dx, ny = y + dy;
      if (!allowed(nx,ny)) continue;
      const edge = {a:{x,y},b:{x:nx,y:ny}};
      if (existing.has(linkKey(edge)) || !links.some(link => crosses(edge,link))) adjacency[index].push(ny*size+nx);
    }
  }
  for (let step = 0; step < cells; step++) {
    let index = -1, best = INF;
    for (let i = 0; i < cells; i++) if (!visited[i] && distances[i] < best) { index = i; best = distances[i]; }
    if (index < 0) break;
    if ((color === "red" ? Math.floor(index / size) : index % size) === size - 1) return best;
    visited[index] = 1;
    for (const next of adjacency[index]) distances[next] = Math.min(distances[next], best + (occupied[next] === 1 ? 0 : 1));
  }
  return 40;
}
function legal(position: Position, color: Color): Point[] {
  return Array.from({length:position.size*position.size}, (_,i) => ({x:i%position.size,y:Math.floor(i/position.size)})).filter(p => canPlace(position.pegs,p,color,position.size));
}
function after(position: Position, point: Point, color: Color): Position {
  const peg: Peg = {...point,color}, pegs = [...position.pegs,peg];
  return {size:position.size,pegs,links:[...position.links,...automaticLinks(pegs,position.links,peg,position.size)]};
}
function evaluate(position: Position, color: Color): number {
  if (winningPath(position.pegs,position.links,color,position.size).length) return 10000;
  if (winningPath(position.pegs,position.links,otherColor(color),position.size).length) return -10000;
  const own = connectionCost(position,color), enemy = connectionCost(position,otherColor(color));
  const material = position.links.reduce((v,l) => v + (l.color === color ? 1 : -1),0);
  return (enemy-own)*60 - own*5 + material*1.4;
}
function ranked(position: Position, color: Color) {
  const center = (position.size-1)/2;
  return legal(position,color).map(point => {
    const next = after(position,point,color);
    // A tiny positional preference breaks ties in favor of useful central routes.
    const tie = -.035 * Math.hypot(point.x-center,point.y-center);
    return {point,next,score:evaluate(next,color)+tie};
  }).sort((a,b) => b.score-a.score);
}

/** Tactical win/block scan followed by a selective three-ply adversarial search. */
export function chooseBotMove(room: Room, color: Color = room.turn): Point | null {
  const options = ranked(room,color);
  if (!options.length) return null;
  if (options[0].score > 9000) return options[0].point;
  const enemy = otherColor(color);
  const threats = legal(room,enemy).filter(p => {
    const next = after(room,p,enemy);
    return winningPath(next.pegs,next.links,enemy,next.size).length > 0;
  });
  if (threats.length) {
    const safe = options.filter(option => !legal(option.next,enemy).some(p => {
      const next = after(option.next,p,enemy);
      return winningPath(next.pegs,next.links,enemy,next.size).length > 0;
    }));
    if (safe.length) return safe[0].point;
  }
  let best = options[0].point, bestValue = -Infinity;
  for (const option of options.slice(0,7)) {
    let worst = Infinity;
    for (const reply of ranked(option.next,enemy).slice(0,5)) {
      if (reply.score > 9000) { worst = -10000; break; }
      // Look ahead to our best continuation after each strong opponent reply.
      let continuation = -Infinity;
      for (const response of ranked(reply.next,color).slice(0,3)) continuation = Math.max(continuation,response.score);
      worst = Math.min(worst,continuation*.72 + evaluate(reply.next,color)*.28);
      if (worst < bestValue) break;
    }
    const value = worst === Infinity ? option.score : worst;
    if (value > bestValue) { bestValue=value; best=option.point; }
  }
  return best;
}
export function applyBotMove(room: Room): void {
  const bot = room.players.find(p=>p.id==="bot");
  if (!bot || room.status !== "playing" || room.turn !== bot.color) return;
  const point = chooseBotMove(room,bot.color);
  if (point) placePeg(room,bot.id,point);
}
