import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { handleApi, type Database } from "../hosting/worker";
import { chooseChessMove } from "../lib/chess-bot";
import type { ChessView } from "../lib/mini-chess";

test("mini-chess API: invitations, join race, authentication, legal moves, stale writes, restoration and rematch", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../hosting/drizzle/0000_rooms.sql", import.meta.url), "utf8"));
  const DB: Database = { prepare(sql) {
    let values: unknown[] = [];
    const statement = {
      bind(...args: unknown[]) { values = args; return statement; },
      async first<T>() { return (sqlite.prepare(sql).get(...values as never[]) ?? null) as T | null; },
      async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values as never[]).changes) } }; },
    };
    return statement;
  } };
  const request = async (path: string, body?: object, token?: string) => {
    const response = await handleApi(new Request(`https://games.test/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), { DB });
    return { status: response.status, ...await response.json() };
  };
  try {
    const a = await request("", { kind: "mini-chess", name: "Alice" });
    assert.equal(a.status, 201); assert.equal(a.room.kind, "mini-chess"); assert.equal(a.room.board.length, 25);
    const path = `/${a.room.code}`;
    const invite = await request(path); assert.equal(invite.kind, "mini-chess"); assert.equal(invite.host, "Alice"); assert.equal(invite.room, undefined);
    assert.equal((await request(path, { action: "move", from: 15, to: 10, version: 0 }, a.token)).status, 400);
    const joins = await Promise.all([request(path, { action: "join", name: "Bob" }), request(path, { action: "join", name: "Charlie" })]);
    assert.equal(joins.filter(r => r.status === 200).length, 1); const b = joins.find(r => r.status === 200)!;
    const tokens = a.room.players[0].color === "white" ? { white: a.token, black: b.token } : { white: b.token, black: a.token };
    assert.notEqual(b.room.players[0].color, b.room.players[1].color);
    assert.equal((await request(path)).full, true);
    assert.equal((await request(path, undefined, a.room.me)).status, 401);
    assert.equal((await request(path, { action: "move", from: 15, to: 10, version: 1 })).status, 401);
    assert.equal((await request(path, { action: "move", from: 15, to: 10, version: 1 }, tokens.black)).status, 400);
    assert.equal((await request(path, { action: "move", from: 24, to: 22, version: 1 }, tokens.white)).status, 400);
    const raced = await Promise.all([request(path, { action: "move", from: 15, to: 10, version: 1 }, tokens.white), request(path, { action: "move", from: 16, to: 11, version: 1 }, tokens.white)]);
    assert.equal(raced.filter(r => r.status === 200).length, 1); assert.equal(raced.filter(r => r.status === 409).length, 1);
    let room: ChessView = (await request(path, undefined, b.token)).room;
    assert.equal(room.turn, "black"); assert.equal(room.moveCount, 1);
    // Play the same server-validated rules all the way to a result.
    for (let ply = 0; ply < 160 && room.status === "playing"; ply++) {
      const move = chooseChessMove(room, 8); assert.ok(move);
      const result = await request(path, { action: "move", version: room.version, ...move }, tokens[room.turn]);
      assert.equal(result.status, 200); room = result.room;
    }
    if (room.status === "playing") room = (await request(path, { action: "resign", version: room.version }, a.token)).room;
    assert.equal(room.status, "finished");
    const restored = (await request(path, undefined, a.token)).room;
    assert.deepEqual(restored.board, room.board); assert.deepEqual(restored.moves, room.moves);
    const first = await request(path, { action: "rematch", version: room.version }, a.token);
    assert.equal(first.room.status, "finished");
    const second = await request(path, { action: "rematch", version: first.room.version }, b.token);
    assert.equal(second.status, 200); assert.equal(second.room.round, 2); assert.equal(second.room.turn, "white"); assert.notEqual(second.room.players[0].color, a.room.players[0].color); assert.equal(second.room.moveCount, 0);
    assert.equal((await request(path, { action: "swap", version: second.room.version }, a.token)).status, 400);
    assert.equal((await request(path, { action: "draw", version: second.room.version }, b.token)).status, 400);
    assert.equal((await request(path, { action: "start", version: second.room.version }, a.token)).status, 400);
  } finally { sqlite.close(); }
});
