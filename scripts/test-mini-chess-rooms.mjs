import assert from "node:assert/strict";

const base = process.env.TEST_BASE_URL || "http://localhost:3000";
async function request(path, body, token) {
  const response = await fetch(`${base}/api/rooms${path}`, {
    method: body ? "POST" : "GET",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, ...await response.json() };
}
const a = await request("", { kind: "mini-chess", name: "Chess check A" });
assert.equal(a.status, 201, a.error);
const path = `/${a.room.code}`;
assert.equal((await request(path)).kind, "mini-chess");
const b = await request(path, { action: "join", name: "Chess check B" });
assert.equal(b.status, 200, b.error);
const tokens = a.room.players[0].color === "white" ? { white: a.token, black: b.token } : { white: b.token, black: a.token };
assert.notEqual(b.room.players[0].color, b.room.players[1].color);
assert.equal((await request(path, undefined, a.room.me)).status, 401);
assert.equal((await request(path, { action: "move", from: 5, to: 10, version: b.room.version }, tokens.black)).status, 400);
let result = await request(path, { action: "move", from: 15, to: 10, version: b.room.version }, tokens.white);
assert.equal(result.status, 200, result.error);
assert.equal((await request(path, { action: "move", from: 15, to: 10, version: b.room.version }, tokens.white)).status, 409);
result = await request(path, { action: "move", from: 6, to: 10, version: result.room.version }, tokens.black);
assert.equal(result.status, 200, result.error);
assert.equal(result.room.moves[1], "bxa3");
assert.deepEqual((await request(path, undefined, a.token)).room.board, result.room.board);
result = await request(path, { action: "resign", version: result.room.version }, a.token);
assert.equal(result.status, 200); assert.notEqual(result.room.winner, a.room.players[0].color);
result = await request(path, { action: "rematch", version: result.room.version }, a.token);
assert.equal(result.status, 200); assert.equal(result.room.status, "finished");
result = await request(path, { action: "rematch", version: result.room.version }, b.token);
assert.equal(result.room.round, 2); assert.notEqual(result.room.players[0].color, a.room.players[0].color);
assert.equal(result.room.moves.length, 0); assert.equal(result.room.board.filter(Boolean).length, 20);
result = await request(path, { action: "resign", version: result.room.version }, a.token);
assert.equal(result.status, 200);
console.log("Passed Mini-chess: create, invite, join, authentication, turns, capture, stale writes, restoration, resignation and rematch.");
