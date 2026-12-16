import assert from "node:assert/strict";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
async function request(path, body, token) {
  const response = await fetch(`${base}/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, ...await response.json() };
}
const a = await request("", { kind: "dots", seed: 916 }); assert.equal(a.status, 201);
const path = `/${a.room.code}`;
assert.equal((await request(path)).kind, "dots");
const b = await request(path, { action: "join" }); assert.equal(b.status, 200);
assert.deepEqual(a.room.edges, b.room.edges); assert.deepEqual(a.room.boxes, b.room.boxes);
assert.equal((await request(path, null, a.room.me)).status, 401);
let room = b.room;
const neutral = room.boxes.filter(b => b === "black").length;
const tokens = { red: a.token, blue: b.token };
const edgeAt = i => i < 72 ? { axis: "h", x: i % 8, y: Math.floor(i / 8) } : { axis: "v", x: (i - 72) % 9, y: Math.floor((i - 72) / 9) };
const first = { action: "move", ...edgeAt(room.edges.findIndex(e => !e)), version: room.version };
const duplicate = await Promise.all([request(path, first, a.token), request(path, first, a.token)]);
assert.equal(duplicate.filter(r => r.status === 200).length, 1); assert.equal(duplicate.filter(r => r.status === 409).length, 1);
room = (await request(path, null, b.token)).room;
let extraTurns = 0;
while (room.status === "playing") {
  const turn = room.turn, score = room.boxes.filter(b => b === turn).length;
  const result = await request(path, { action: "move", ...edgeAt(room.edges.findIndex(e => !e)), version: room.version }, tokens[turn]);
  assert.equal(result.status, 200); room = result.room;
  if (room.boxes.filter(b => b === turn).length > score) { assert.equal(room.turn, turn); extraTurns++; }
  else assert.notEqual(room.turn, turn);
}
assert.ok(extraTurns > 0);
assert.equal(room.boxes.filter(b => b === "red" || b === "blue").length, 64 - neutral);
assert.deepEqual((await request(path, null, a.token)).room.boxes, room.boxes);
let result = await request(path, { action: "rematch", version: room.version }, a.token);
result = await request(path, { action: "rematch", version: result.room.version }, b.token);
assert.equal(result.status, 200); assert.equal(result.room.round, 2);
assert.equal(result.room.moveCount, 0); assert.equal(result.room.players[1].color, "red");
console.log("Passed: shared Dots and Boxes pattern, authentication, duplicate protection, full-game scoring, extra turns, restoration, and rematch.");
