import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { handleApi, type Database } from "../hosting/worker";
import { boxEdges, createDotsRoom, dotsScore, edgeAt, type DotsView } from "../lib/dots";
import { checkMultiplayerDots, type ApiRequest } from "./helpers/dots-api";

test("published D1 API: shared rooms, simultaneous joins, stale writes, restoration and rematch", async()=>{
  const sqlite=new DatabaseSync(":memory:"); sqlite.exec(readFileSync(new URL("../hosting/drizzle/0000_rooms.sql",import.meta.url),"utf8"));
  const db:Database={prepare(sql:string){let values:unknown[]=[]; const statement={bind(...args:unknown[]){values=args;return statement;},async first<T>(){return (sqlite.prepare(sql).get(...values as never[])??null) as T|null;},async run(){const result=sqlite.prepare(sql).run(...values as never[]);return {meta:{changes:Number(result.changes)}};}};return statement;}};
  const request=async(path:string,body?:object,token?:string)=>{
    const response=await handleApi(new Request(`https://twixt.test/api/rooms${path}`,{method:body?"POST":"GET",headers:{...(body?{"Content-Type":"application/json"}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})}),{DB:db});
    return {status:response.status,...await response.json()};
  };
  const a=await request("",{}); assert.equal(a.status,201); assert.equal(a.room.size,16); const path=`/${a.room.code}`;
  const joins=await Promise.all([request(path,{action:"join"}),request(path,{action:"join"})]); assert.equal(joins.filter(r=>r.status===200).length,1);const b=joins.find(r=>r.status===200)!;
  assert.equal((await request(path)).full,true); assert.equal((await request(path,undefined,a.room.me)).status,401);
  const moves=await Promise.all([request(path,{action:"move",x:5,y:5,version:1},a.token),request(path,{action:"move",x:6,y:6,version:1},a.token)]);
  assert.equal(moves.filter(r=>r.status===200).length,1); assert.equal(moves.filter(r=>r.status===409).length,1);
  let room=(await request(path,undefined,b.token)).room; assert.equal(room.pegs.length,1);assert.equal(room.turn,"blue");
  let result=await request(path,{action:"move",x:8,y:8,version:room.version},b.token);assert.equal(result.status,200);room=result.room;
  result=await request(path,{action:"resign",version:room.version},a.token);assert.equal(result.status,200);room=result.room;
  result=await request(path,{action:"rematch",version:room.version},a.token);room=result.room;
  result=await request(path,{action:"rematch",version:room.version},b.token);assert.equal(result.room.round,2);assert.equal(result.room.pegs.length,0);
  sqlite.close();
});

test("published Dots and Boxes API shares a pattern, enforces sessions and versions, scores a full round and rematches", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../hosting/drizzle/0000_rooms.sql", import.meta.url), "utf8"));
  const db: Database = { prepare(sql) {
    let values: unknown[] = [];
    const statement = { bind(...args: unknown[]) { values = args; return statement; }, async first<T>() { return (sqlite.prepare(sql).get(...values as never[]) ?? null) as T | null; }, async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values as never[]).changes) } }; } };
    return statement;
  } };
  const request = async (path: string, body?: object, token?: string) => {
    const response = await handleApi(new Request(`https://games.test/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), { DB: db });
    return { status: response.status, ...await response.json() };
  };
  try {
    assert.equal((await request("", { kind: "unknown" })).status, 400);
    assert.equal((await request("", { kind: "dots", seed: -1 })).status, 400);
    const a = await request("", { kind: "dots", seed: 83 }); assert.equal(a.status, 201);
    assert.equal(a.room.seed, 83);
    const path = `/${a.room.code}`;
    assert.equal((await request(path)).kind, "dots");
    assert.equal((await request(path, { action: "move", axis: "h", x: 0, y: 0, version: 0 }, a.token)).status, 400);
    const b = await request(path, { action: "join" }); assert.equal(b.status, 200);
    assert.deepEqual(a.room.edges, b.room.edges); assert.deepEqual(a.room.boxes, b.room.boxes);
    assert.equal((await request(path, undefined, a.room.me)).status, 401);
    assert.equal((await request(path, { action: "join" })).status, 400);
    assert.equal((await request(path, { action: "swap", version: 1 }, b.token)).status, 400);
    const edge = edgeAt(b.room.edges.findIndex((e: string | null) => !e), 8);
    const duplicate = await Promise.all([request(path, { action: "move", ...edge, version: 1 }, a.token), request(path, { action: "move", ...edge, version: 1 }, a.token)]);
    assert.equal(duplicate.filter(r => r.status === 200).length, 1); assert.equal(duplicate.filter(r => r.status === 409).length, 1);
    let room: DotsView = (await request(path, undefined, b.token)).room;
    assert.equal(room.turn, "blue"); assert.equal(room.moveCount, 1);
    assert.equal((await request(path, { action: "move", ...edgeAt(room.edges.findIndex(e => !e), 8), version: room.version }, a.token)).status, 400);
    const neutral = room.boxes.filter(b => b === "black").length;
    const tokens: Record<string, string> = { red: a.token, blue: b.token };
    let extraTurns = 0;
    while (room.status === "playing") {
      const index = room.edges.findIndex(e => !e);
      const turn: DotsView["turn"] = room.turn;
      const before = dotsScore(room, turn);
      const result = await request(path, { action: "move", ...edgeAt(index, 8), version: room.version }, tokens[turn]);
      assert.equal(result.status, 200);
      room = result.room;
      if (dotsScore(room, turn) > before) { assert.equal(room.turn, turn); extraTurns++; }
      else assert.notEqual(room.turn, turn);
    }
    assert.ok(extraTurns > 0);
    assert.equal(dotsScore(room, "red") + dotsScore(room, "blue"), 64 - neutral);
    assert.deepEqual((await request(path, undefined, a.token)).room.boxes, room.boxes);
    let result = await request(path, { action: "rematch", version: room.version }, a.token);
    assert.equal(result.room.status, "finished");
    result = await request(path, { action: "rematch", version: result.room.version }, b.token);
    assert.equal(result.room.round, 2); assert.equal(result.room.moveCount, 0);
    assert.equal(result.room.players.find((p: { id: string }) => p.id === a.room.me).color, "blue");
    assert.equal(result.room.players.find((p: { id: string }) => p.id === b.room.me).color, "red");
    assert.ok(result.room.boxes.every((b: string | null) => b === null || b === "black"));
    for (let box = 0; box < 64; box++) assert.notEqual(boxEdges(box, 8).filter(i => result.room.edges[i]).length, 3);
  } finally { sqlite.close(); }
});

test("published API handles 3–4 people and rejects online bot seats", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../hosting/drizzle/0000_rooms.sql", import.meta.url), "utf8"));
  const DB: Database = { prepare(sql) {
    let values: unknown[] = [];
    const statement = { bind(...args: unknown[]) { values = args; return statement; }, async first<T>() { return (sqlite.prepare(sql).get(...values as never[]) ?? null) as T | null; }, async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...values as never[]).changes) } }; } };
    return statement;
  } };
  const request: ApiRequest = async (path, body, token) => {
    const response = await handleApi(new Request(`https://games.test/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), { DB });
    return { status: response.status, ...await response.json() };
  };
  try {
    await checkMultiplayerDots(request);
    const legacy = createDotsRoom("BQT234", "host", 42, { seats: ["human", "bot", "human"] });
    await DB.prepare("INSERT INTO rooms (code,data,version,expires_at) VALUES (?,?,?,?)").bind(legacy.code, JSON.stringify(legacy), legacy.version, Date.now() + 60000).run();
    assert.equal((await request("/BQT234")).status, 400);
    assert.equal((await request("/BQT234", { action: "join" })).status, 400);
  } finally { sqlite.close(); }
});
