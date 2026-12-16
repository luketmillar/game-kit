import { adjacentBoxes, boxEdges, edgeAt, type DotsRoom, type Edge } from "./dots";

export function chooseDotsMove(room: DotsRoom, random = Math.random): Edge | null {
  const size = room.size, occupied = room.edges.map(Boolean), legal = occupied.flatMap((taken, i) => taken ? [] : [i]);
  if (room.status !== "playing" || !legal.length) return null;
  const sides = room.boxes.map((_, b) => boxEdges(b, size));
  const neighbors = occupied.map((_, i) => adjacentBoxes(i, size));
  const count = (b: number) => sides[b].filter(i => occupied[i]).length;
  const captures = (i: number) => neighbors[i].filter(b => count(b) === 3).length;
  const safe = (i: number) => neighbors[i].every(b => count(b) < 2);
  const pick = (moves: number[]) => moves[Math.floor(random() * moves.length)];
  // Exact endgame search: scoring keeps the turn, so only a non-scoring move
  // negates the remaining score. Memoize occupied-edge subsets, not move order.
  if (room.players.filter(p => !p.resigned).length === 2 && legal.length <= 18) {
    const deadline = Date.now() + 180, cache = new Map<number, number>();
    let nodes = 0;
    function search(mask: number): number {
      if ((++nodes & 255) === 0 && Date.now() > deadline) throw new Error("budget");
      if (!mask) return 0;
      const cached = cache.get(mask); if (cached !== undefined) return cached;
      let best = -Infinity;
      for (let j = 0; j < legal.length; j++) if (mask & (1 << j)) {
        const index = legal[j], gain = captures(index); occupied[index] = true;
        let value: number;
        try { value = gain ? gain + search(mask ^ (1 << j)) : -search(mask ^ (1 << j)); }
        finally { occupied[index] = false; }
        best = Math.max(best, value);
      }
      cache.set(mask, best); return best;
    }
    let best = -Infinity, choice: number | undefined;
    try {
      const mask = (1 << legal.length) - 1;
      for (let j = 0; j < legal.length; j++) {
        const index = legal[j], gain = captures(index); occupied[index] = true;
        let value: number;
        try { value = gain ? gain + search(mask ^ (1 << j)) : -search(mask ^ (1 << j)); }
        finally { occupied[index] = false; }
        if (value > best) { best = value; choice = index; }
      }
      if (choice !== undefined) return edgeAt(choice, size);
    } catch { /* Fall back to complete, bounded chain analysis below. */ }
  }
  const scoring = legal.filter(i => captures(i) > 0);
  if (scoring.length) { const most = Math.max(...scoring.map(captures)); return edgeAt(pick(scoring.filter(i => captures(i) === most)), size); }
  const quiet = legal.filter(safe);
  if (quiet.length) return edgeAt(pick(quiet), size);
  // With no safe lines left, give away the smallest forced chain.
  let best = Infinity, choices: number[] = [];
  for (const index of legal) {
    occupied[index] = true;
    const changed = [index]; let gift = 0, next: number | undefined;
    while ((next = legal.find(i => !occupied[i] && captures(i) > 0)) !== undefined) {
      gift += captures(next); occupied[next] = true; changed.push(next);
    }
    for (const i of changed) occupied[i] = false;
    if (gift < best) { best = gift; choices = [index]; } else if (gift === best) choices.push(index);
  }
  return edgeAt(pick(choices), size);
}
