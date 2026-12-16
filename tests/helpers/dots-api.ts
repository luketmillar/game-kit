import assert from "node:assert/strict";
import { dotsScore, edgeAt, isDotsBot, type DotsView } from "../../lib/dots";

type ApiResult = { status: number; room: DotsView; token: string; full: boolean; host: string };
export type ApiRequest = (path: string, body?: object, token?: string) => Promise<ApiResult>;
export async function checkMultiplayerDots(request: ApiRequest) {
  for (const name of ["", "  ", "A".repeat(21), null, 123]) assert.equal((await request("", { kind: "dots", name })).status, 400);
  for (const seats of [["human", "bot"], ["human", "bot", "bot"], ["human", "bot", "human", "bot"]]) {
    assert.equal((await request("", { kind: "dots", seats })).status, 400);
  }
  for (const count of [3, 4]) {
    const a = await request("", { kind: "dots", name: "  Avery  ", seed: 503, seats: Array(count).fill("human") });
    assert.equal(a.status, 201);
    assert.equal(a.room.players[0].name, "Avery");
    const path = `/${a.room.code}`, tokens = new Map([[a.room.me, a.token]]);
    assert.equal((await request(path)).host, "Avery");
    for (const name of ["", " ", "A".repeat(21), false]) assert.equal((await request(path, { action: "join", name })).status, 400);
    const unchanged = await request(path, undefined, a.token);
    assert.equal(unchanged.room.players.length, 1); assert.equal(unchanged.room.version, 0);
    for (let i = 1; i < count - 1; i++) {
      const name = ["Mina", "Noah"][i - 1];
      const joined = await request(path, { action: "join", name });
      assert.equal(joined.status, 200); assert.equal(joined.room.status, "waiting");
      assert.equal(joined.room.players.find(p => p.id === joined.room.me)!.name, name);
      assert.equal((await request(path)).full, false);
      tokens.set(joined.room.me, joined.token);
    }
    const race = await Promise.all([request(path, { action: "join", name: "Jules" }), request(path, { action: "join", name: "Riley" })]);
    assert.equal(race.filter(r => r.status === 200).length, 1);
    const full = race.find(r => r.status === 200)!;
    assert.equal(full.room.players.length, count); assert.equal(full.room.status, "playing");
    assert.ok(full.room.players.every(p => !isDotsBot(p)));
    assert.ok(["Jules", "Riley"].includes(full.room.players.find(p => p.id === full.room.me)!.name));
    const names = full.room.players.map(p => p.name);
    assert.equal((await request(path)).full, true);
    tokens.set(full.room.me, full.token);
    if (count === 3) continue;
    assert.equal((await request(path, { action: "bot", version: full.room.version }, a.token)).status, 400);
    const firstAction = { action: "move", ...edgeAt(full.room.edges.findIndex(e => !e), 8), version: full.room.version };
    const duplicate = await Promise.all([request(path, firstAction, a.token), request(path, firstAction, a.token)]);
    assert.equal(duplicate.filter(r => r.status === 200).length, 1);
    assert.equal(duplicate.filter(r => r.status === 409).length, 1);
    let room: DotsView = (await request(path, undefined, a.token)).room;
    const neutral = room.boxes.filter(c => c === "black").length;
    while (room.status === "playing") {
      const player = room.players.find(p => p.color === room.turn)!, score = dotsScore(room, room.turn);
      const result = await request(path, { action: "move", ...edgeAt(room.edges.findIndex(e => !e), 8), version: room.version }, tokens.get(player.id));
      assert.equal(result.status, 200); room = result.room;
      if (dotsScore(room, player.color) > score) assert.equal(room.turn, player.color);
      assert.ok(room.moveCount <= 144);
    }
    assert.equal(room.players.reduce((sum, p) => sum + dotsScore(room, p.color), 0), 64 - neutral);
    assert.deepEqual((await request(path, undefined, a.token)).room.boxes, room.boxes);
    for (const [id, token] of tokens) {
      const result = await request(path, { action: "rematch", version: room.version }, token);
      assert.equal(result.status, 200); room = result.room;
      assert.ok(room.status === "playing" || room.rematch.includes(id));
    }
    assert.equal(room.round, 2); assert.equal(room.status, "playing"); assert.equal(room.moveCount, 0);
    assert.deepEqual(room.players.map(p => p.name), names);
    assert.ok(room.players.every(p => !isDotsBot(p)));
  }
  await checkEarlyDotsStart(request);
}


async function checkEarlyDotsStart(request: ApiRequest) {
  for (const [capacity, joined] of [[3, 2], [4, 2], [4, 3]]) {
    const host = await request("", { kind: "dots", name: "Avery", seats: Array(capacity).fill("human") });
    const path = `/${host.room.code}`, tokens = new Map([[host.room.me, host.token]]);
    assert.equal((await request(path, { action: "start", version: 0 }, host.token)).status, 400);
    assert.equal((await request(path, { action: "start", version: 0 })).status, 401);
    let room = host.room;
    for (let i = 1; i < joined; i++) {
      const friend = await request(path, { action: "join", name: `Friend ${i}` });
      assert.equal(friend.status, 200); room = friend.room;
      tokens.set(friend.room.me, friend.token);
    }
    assert.equal((await request(path, { action: "start", version: room.version }, tokens.get(room.players[1].id))).status, 400);
    assert.equal((await request(path, { action: "start", version: 0 }, host.token)).status, 409);
    const started = await request(path, { action: "start", version: room.version }, host.token);
    assert.equal(started.status, 200); room = started.room;
    assert.equal(room.status, "playing"); assert.equal(room.players.length, joined); assert.equal(room.seats!.length, joined);
    assert.deepEqual(room.edges, host.room.edges); assert.deepEqual(room.boxes, host.room.boxes); assert.equal(room.seed, host.room.seed);
    assert.equal((await request(path)).full, true);
    assert.equal((await request(path, { action: "join", name: "Late" })).status, 400);
    const restored = await request(path, undefined, host.token);
    assert.deepEqual(restored.room.seats, room.seats);
    assert.equal((await request(path, { action: "start", version: room.version }, host.token)).status, 400);
    const names = room.players.map(p => p.name);
    for (const player of room.players.slice(1)) {
      const result = await request(path, { action: "resign", version: room.version }, tokens.get(player.id));
      assert.equal(result.status, 200); room = result.room;
    }
    for (const token of tokens.values()) {
      const result = await request(path, { action: "rematch", version: room.version }, token);
      assert.equal(result.status, 200); room = result.room;
    }
    assert.equal(room.round, 2); assert.equal(room.status, "playing"); assert.equal(room.seats!.length, joined);
    assert.deepEqual(room.players.map(p => p.name), names);
  }
  const host = await request("", { kind: "dots", name: "Avery", seats: ["human", "human", "human"] });
  const path = `/${host.room.code}`;
  const friend = await request(path, { action: "join", name: "Mina" });
  const race = await Promise.all([request(path, { action: "start", version: friend.room.version }, host.token), request(path, { action: "join", name: "Noah" })]);
  assert.ok([200, 409].includes(race[0].status)); assert.ok([200, 400].includes(race[1].status));
  const final = (await request(path, undefined, host.token)).room;
  assert.equal(final.status, "playing"); assert.equal(final.players.length, race[1].status === 200 ? 3 : 2);
  assert.equal(final.seats!.length, final.players.length); assert.equal(final.moveCount, 0);
}
