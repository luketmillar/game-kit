import assert from "node:assert/strict";
import { test } from "node:test";
import { adjacentBoxes, boxEdges, createDotsRoom, currentDotsPlayer, DOTS_COLORS, dotsScore, dotsSeat, dotsSeats, drawEdge, edgeAt, edgeCount, edgeIndex, generatePattern, isDotsBot, joinDotsRoom, rematchDots, resignDots, seededRandom, startDotsRoom, winningDotsColors, type DotsRoom, type SeatType } from "../lib/dots";
import { chooseDotsMove } from "../lib/dots-bot";

test("1,000 varied, repeatable half-turn patterns have neutral squares, connected motifs, and no three-sided boxes", () => {
  const fingerprints = new Set<string>();
  for (let seed = 0; seed < 1000; seed++) {
    const { edges, boxes } = generatePattern(seed);
    assert.equal(edges.length, 144); assert.equal(boxes.length, 64);
    assert.ok(boxes.filter(Boolean).length >= 18); assert.ok(boxes.filter(Boolean).length <= 28);
    assert.ok(edges.filter(Boolean).length >= 72, `Sparse opening in seed ${seed}`);
    assert.ok(edges.filter(Boolean).length <= 102, `Overfilled opening in seed ${seed}`);
    const boxLines = new Set(boxes.flatMap((b, i) => b ? boxEdges(i, 8) : []));
    assert.ok(edges.filter((e, i) => e && !boxLines.has(i)).length >= 8, `Too few open line motifs in seed ${seed}`);
    for (let b = 0; b < 64; b++) {
      const sides = boxEdges(b, 8).filter(i => edges[i]).length;
      assert.notEqual(sides, 3, `Seed ${seed}, box ${b}`);
      assert.equal(boxes[b], sides === 4 ? "black" : null);
      assert.equal(boxes[b], boxes[63 - b]);
    }
    for (let i = 0; i < edges.length; i++) {
      const e = edgeAt(i, 8);
      assert.equal(edgeIndex(e, 8), i);
      const rotated = edgeIndex({ axis: e.axis, x: 8 - e.x - (e.axis === "h" ? 1 : 0), y: 8 - e.y - (e.axis === "v" ? 1 : 0) }, 8);
      assert.equal(edges[i], edges[rotated]);
    }
    // A line component is connected through dot endpoints. No stray segments.
    const endpoints = (i: number) => { const e = edgeAt(i, 8); return [`${e.x},${e.y}`, `${e.x + (e.axis === "h" ? 1 : 0)},${e.y + (e.axis === "v" ? 1 : 0)}`]; };
    const remaining = new Set(edges.flatMap((e, i) => e ? [i] : []));
    while (remaining.size) {
      const queue = [remaining.values().next().value!]; remaining.delete(queue[0]);
      for (const index of queue) for (const i of remaining) if (endpoints(i).some(p => endpoints(index).includes(p))) { queue.push(i); remaining.delete(i); }
      assert.ok(queue.length >= 3, `Isolated line in seed ${seed}`);
    }
    assert.deepEqual(generatePattern(seed), { seed, edges, boxes });
    fingerprints.add(JSON.stringify(edges));
  }
  assert.ok(fingerprints.size >= 990);
});

function blank(size = 2): DotsRoom {
  const room = createDotsRoom("ABC234", "a", 42); joinDotsRoom(room, "b");
  return { ...room, size, edges: Array(edgeCount(size)).fill(null), boxes: Array(size * size).fill(null) };
}
test("closing a box scores and keeps the turn; one shared line can claim two boxes", () => {
  const room = blank();
  const shared = edgeIndex({ axis: "v", x: 1, y: 0 }, 2);
  for (const b of [0, 1]) for (const i of boxEdges(b, 2)) if (i !== shared) room.edges[i] = "black";
  assert.equal(drawEdge(room, "a", edgeAt(shared, 2)), 2);
  assert.deepEqual(room.boxes, ["red", "red", null, null]);
  assert.equal(dotsScore(room, "red"), 2); assert.equal(room.turn, "red");
  drawEdge(room, "a", { axis: "h", x: 0, y: 2 });
  assert.equal(room.turn, "blue");
});
test("neutral boxes never score; completion handles wins and draws", () => {
  for (const draw of [true, false]) {
    const room = blank();
    room.boxes = ["black", draw ? "blue" : "red", "black", null];
    room.edges.fill("black");
    const last = edgeIndex({ axis: "h", x: 1, y: 2 }, 2); room.edges[last] = null;
    drawEdge(room, "a", edgeAt(last, 2));
    assert.equal(room.status, "finished"); assert.equal(room.winner, draw ? null : "red");
    assert.equal(dotsScore(room, "red") + dotsScore(room, "blue"), 2);
  }
});
test("rejects wrong players, wrong turns, duplicate edges and malformed coordinates without mutation", () => {
  const room = blank();
  const before = structuredClone(room);
  for (const [id, e] of [["stranger", { axis: "h", x: 0, y: 0 }], ["b", { axis: "h", x: 0, y: 0 }], ["a", { axis: "h", x: .5, y: 0 }], ["a", { axis: "v", x: 0, y: 2 }], ["a", { axis: "z", x: 0, y: 0 }], ["a", null]] as const) {
    assert.throws(() => drawEdge(room, id, e as never)); assert.deepEqual(room, before);
  }
  drawEdge(room, "a", { axis: "h", x: 0, y: 0 });
  const after = structuredClone(room);
  assert.throws(() => drawEdge(room, "b", { axis: "h", x: 0, y: 0 })); assert.deepEqual(room, after);
});
test("bot takes a double box and avoids handing over a box when a safe line exists", () => {
  const room = blank();
  const shared = edgeIndex({ axis: "v", x: 1, y: 0 }, 2);
  for (const b of [0, 1]) for (const i of boxEdges(b, 2)) if (i !== shared) room.edges[i] = "red";
  for (const difficulty of ["easy", "hard"] as const) {
    room.botDifficulty = difficulty;
    assert.deepEqual(chooseDotsMove(room, () => 0), edgeAt(shared, 2));
  }
  const fresh = createDotsRoom("ABC234", "a", 17); joinDotsRoom(fresh, "b");
  fresh.botDifficulty = "hard";
  const move = edgeIndex(chooseDotsMove(fresh, () => 0)!, 8);
  assert.ok(adjacentBoxes(move, 8).every(b => boxEdges(b, 8).filter(i => fresh.edges[i]).length < 2));
});
test("the bot finishes complete legal games while conserving every point", () => {
  for (let seed = 0; seed < 4; seed++) {
    const room = createDotsRoom("ABC234", "a", seed); joinDotsRoom(room, "b");
    const random = seededRandom(seed), neutral = room.boxes.filter(b => b === "black").length;
    let moves = 0;
    while (room.status === "playing") {
      const before = room.boxes.filter(Boolean).length;
      const edge = chooseDotsMove(room, random); assert.ok(edge);
      const turn = room.turn, id = room.players.find(p => p.color === turn)!.id;
      const claimed = drawEdge(room, id, edge);
      assert.equal(room.boxes.filter(Boolean).length - before, claimed);
      if (claimed) assert.equal(room.turn, turn); else assert.notEqual(room.turn, turn);
      assert.ok(++moves <= 144);
    }
    assert.equal(room.edges.every(Boolean), true);
    assert.equal(dotsScore(room, "red") + dotsScore(room, "blue"), 64 - neutral);
    assert.equal(chooseDotsMove(room), null);
  }
});
test("rematch requires both players, changes the pattern and alternates the first player", () => {
  const room = createDotsRoom("ABC234", "a", 42); joinDotsRoom(room, "b");
  assert.throws(() => rematchDots(room, "a")); room.status = "finished";
  const seed = room.seed;
  assert.throws(() => rematchDots(room, "stranger"));
  rematchDots(room, "a"); rematchDots(room, "a"); assert.equal(room.round, 1);
  rematchDots(room, "b"); assert.equal(room.round, 2); assert.equal(room.status, "playing");
  assert.equal(room.players.find(p => p.id === "b")!.color, "red");
  assert.equal(room.turn, "red"); assert.equal(room.moveCount, 0); assert.notEqual(room.seed, seed);
  assert.equal(dotsScore(room, "red"), 0); assert.equal(dotsScore(room, "blue"), 0);
});

function table(seats: SeatType[], size = 2) {
  const room = createDotsRoom("ABC234", "human:0", 42, { seats });
  while (room.status === "waiting") joinDotsRoom(room, `human:${room.players.length}`);
  return { ...room, size, edges: Array(edgeCount(size)).fill(null), boxes: Array(size * size).fill(null) } as DotsRoom;
}
test("all 2–4 player human/bot combinations have distinct colors and wait for every human", () => {
  for (let count = 2; count <= 4; count++) for (let mask = 0; mask < 2 ** (count - 1); mask++) {
    const seats: SeatType[] = Array.from({ length: count }, (_, i) => i === 0 || !(mask & (1 << (i - 1))) ? "human" : "bot");
    const room = createDotsRoom("ABC234", "host", 42, { seats });
    assert.deepEqual(dotsSeats(room), seats);
    assert.equal(room.players.filter(isDotsBot).length, seats.filter(s => s === "bot").length);
    while (room.players.length < count) {
      assert.equal(room.status, "waiting");
      joinDotsRoom(room, `friend:${room.players.length}`);
    }
    assert.equal(room.status, "playing");
    assert.deepEqual(room.players.map(dotsSeat), Array.from({ length: count }, (_, i) => i));
    assert.deepEqual(room.players.map(p => p.color), DOTS_COLORS.slice(0, count));
    assert.equal(new Set(room.players.map(p => p.id)).size, count);
    assert.throws(() => joinDotsRoom(room, "extra"));
  }
  for (const seats of [[], ["human"], ["human", "human", "human", "human", "human"], ["bot", "human"], ["human", "stranger"], "bad"]) assert.throws(() => createDotsRoom("ABC234", "host", 42, { seats }));
});
test("four players rotate in seat order, and a double capture keeps the current turn", () => {
  const room = table(["human", "human", "human", "human"]);
  for (let i = 0; i < 4; i++) {
    assert.equal(room.turn, DOTS_COLORS[i]);
    drawEdge(room, currentDotsPlayer(room)!.id, { axis: "h", x: i % 2, y: i < 2 ? 0 : 2 });
  }
  assert.equal(room.turn, "red");
  room.turn = "green";
  const shared = edgeIndex({ axis: "v", x: 1, y: 0 }, 2);
  for (const b of [0,1]) for (const i of boxEdges(b, 2)) if (i !== shared) room.edges[i] = "black";
  assert.equal(drawEdge(room, currentDotsPlayer(room)!.id, edgeAt(shared, 2)), 2);
  assert.equal(room.turn, "green"); assert.equal(dotsScore(room, "green"), 2);
});
test("multiplayer completion identifies just the players tied at the top", () => {
  const room = table(["human", "human", "human", "human"]);
  room.boxes = ["red", "red", "blue", null]; room.edges.fill("black"); room.turn = "blue";
  const last = edgeIndex({ axis: "h", x: 1, y: 2 }, 2); room.edges[last] = null;
  drawEdge(room, currentDotsPlayer(room)!.id, edgeAt(last, 2));
  assert.equal(room.status, "finished"); assert.equal(room.winner, null);
  assert.deepEqual(winningDotsColors(room), ["red", "blue"]);
});
test("resignation skips that player while the other seats continue; rematch restores every seat", () => {
  const room = table(["human", "human", "bot", "bot"], 8);
  const first = room.players[0].id, second = room.players[1].id;
  resignDots(room, first); assert.equal(room.status, "playing"); assert.equal(room.turn, "blue");
  assert.throws(() => drawEdge(room, first, { axis: "h", x: 0, y: 0 }));
  drawEdge(room, second, { axis: "h", x: 0, y: 0 }); assert.equal(room.turn, "green");
  resignDots(room, room.players[2].id); assert.equal(room.turn, "amber");
  resignDots(room, room.players[3].id); assert.equal(room.status, "finished"); assert.equal(room.winner, "blue");
  rematchDots(room, first); assert.equal(room.status, "finished");
  rematchDots(room, second); assert.equal(room.status, "playing"); assert.equal(room.round, 2);
  assert.ok(room.players.every(p => !p.resigned));
  assert.equal(currentDotsPlayer(room)!.id, second);
  assert.equal(room.players.filter(isDotsBot).length, 2);
});
test("three- and four-player mixed tables finish, preserve every score, and never mutate during bot selection", () => {
  for (const seats of [["human", "bot", "bot"], ["human", "bot", "human", "bot"]] as SeatType[][]) {
    const room = createDotsRoom("ABC234", "host", 95, { seats });
    while (room.status === "waiting") joinDotsRoom(room, `human:${room.players.length}`);
    const neutral = room.boxes.filter(b => b === "black").length;
    const random = seededRandom(31);
    while (room.status === "playing") {
      const before = structuredClone(room);
      const edge = chooseDotsMove(room, random); assert.ok(edge); assert.deepEqual(room, before);
      const player = currentDotsPlayer(room)!;
      const gain = drawEdge(room, player.id, edge);
      if (gain) assert.equal(room.turn, player.color);
      assert.ok(room.moveCount <= 144);
    }
    assert.equal(room.players.reduce((score, p) => score + dotsScore(room, p.color), 0), 64 - neutral);
    const max = Math.max(...room.players.map(p => dotsScore(room, p.color)));
    assert.deepEqual(winningDotsColors(room), room.players.filter(p => dotsScore(room, p.color) === max).map(p => p.color));
  }
});
test("legacy two-player saved games keep working without seat metadata", () => {
  const room = createDotsRoom("ABC234", "host", 4);
  delete room.seats; for (const player of room.players) { delete player.seat; delete player.kind; }
  joinDotsRoom(room, "bot"); assert.equal(isDotsBot(room.players[1]), true);
  resignDots(room, "host"); rematchDots(room, "host");
  assert.equal(room.status, "playing"); assert.equal(currentDotsPlayer(room)!.id, "bot");
});

test("player names are normalized, validated without taking a seat, and kept through a rematch", () => {
  for (const name of ["", "   ", "A".repeat(21), 42, null, { name: "Avery" }]) assert.throws(() => createDotsRoom("ABC234", "a", 42, { name }), /1–20/);
  const room = createDotsRoom("ABC234", "a", 42, { name: "  Avery   Lee  " });
  assert.equal(room.players[0].name, "Avery Lee");
  const before = structuredClone(room);
  for (const name of ["", "   ", "A".repeat(21), false, null]) {
    assert.throws(() => joinDotsRoom(room, "b", name), /1–20/);
    assert.deepEqual(room, before);
  }
  joinDotsRoom(room, "b", "  Zoë O’Neill  ");
  assert.equal(room.players[1].name, "Zoë O’Neill");
  assert.equal(currentDotsPlayer(room)!.name, "Avery Lee");
  drawEdge(room, "a", edgeAt(room.edges.findIndex(e => !e), 8));
  assert.equal(currentDotsPlayer(room)!.name, "Zoë O’Neill");
  resignDots(room, "a"); rematchDots(room, "a"); rematchDots(room, "b");
  assert.deepEqual(room.players.map(p => p.name), ["Avery Lee", "Zoë O’Neill"]);
  assert.equal(currentDotsPlayer(room)!.name, "Zoë O’Neill");
  const maximum = createDotsRoom("MAX234", "a", 42, { name: "A".repeat(20) });
  assert.equal(maximum.players[0].name.length, 20);
});

test("only the creator can start early, with at least two people, closing empty seats without changing the board", () => {
  for (const [capacity, joined] of [[3, 2], [4, 2], [4, 3]]) {
    const room = createDotsRoom("ABC234", "host", 42, { seats: Array(capacity).fill("human"), name: "Avery" });
    const alone = structuredClone(room);
    assert.throws(() => startDotsRoom(room, "host"), /two players/); assert.deepEqual(room, alone);
    for (let i = 1; i < joined; i++) joinDotsRoom(room, `friend:${i}`, `Friend ${i}`);
    const ready = structuredClone(room);
    for (const id of ["stranger", "friend:1"]) { assert.throws(() => startDotsRoom(room, id), /creator/); assert.deepEqual(room, ready); }
    startDotsRoom(room, "host");
    assert.equal(room.status, "playing"); assert.equal(room.turn, "red");
    assert.equal(room.version, ready.version + 1); assert.equal(room.moveCount, 0);
    assert.equal(room.seats!.length, joined); assert.deepEqual(room.players, ready.players);
    assert.deepEqual(room.edges, ready.edges); assert.deepEqual(room.boxes, ready.boxes); assert.equal(room.seed, ready.seed);
    const started = structuredClone(room);
    assert.throws(() => startDotsRoom(room, "host"), /already started/);
    assert.throws(() => joinDotsRoom(room, "latecomer", "Late")); assert.deepEqual(room, started);
    drawEdge(room, "host", edgeAt(room.edges.findIndex(e => !e), 8));
    assert.equal(currentDotsPlayer(room)!.id, "friend:1");
    for (const p of room.players.slice(1)) resignDots(room, p.id);
    for (const p of room.players) rematchDots(room, p.id);
    assert.equal(room.round, 2); assert.equal(room.status, "playing");
    assert.equal(room.seats!.length, joined); assert.equal(room.players.length, joined);
    assert.equal(currentDotsPlayer(room)!.id, "friend:1");
  }
});
