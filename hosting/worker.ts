import { claimDraw, assertOnlineRoom, createRoom, joinRoom, placePeg, requestRematch, resign, roomFull, startRoom, swapSides, viewRoom, type Room } from "../lib/rooms";

declare const __CLIENT_JS__: string;
declare const __CLIENT_CSS__: string;
declare const __BOT_JS__: string;
declare const __DOTS_BOT_JS__: string;
declare const __CHESS_BOT_JS__: string;
declare const __ICON__: string;
interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{meta:{changes:number}}>;
}
export type Database = { prepare(sql: string): Statement };
export type Env = { DB: Database };
const TTL = 48 * 60 * 60 * 1000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const headers = {"Cache-Control":"no-store"};
const json = (body: unknown, status = 200) => Response.json(body,{status,headers});
function randomToken() { return Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join(""); }
async function identity(token: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,"0")).join("");
}
async function readRoom(db: Database, code: string): Promise<Room | null> {
  const row = await db.prepare("SELECT data FROM rooms WHERE code = ? AND expires_at > ?").bind(code,Date.now()).first<{data:string}>();
  return row ? JSON.parse(row.data) : null;
}
async function saveRoom(db: Database, room: Room, expected: number | null) {
  const result = expected === null
    ? await db.prepare("INSERT INTO rooms (code,data,version,expires_at) VALUES (?,?,?,?) ON CONFLICT(code) DO NOTHING").bind(room.code,JSON.stringify(room),room.version,room.createdAt+TTL).run()
    : await db.prepare("UPDATE rooms SET data = ?, version = ? WHERE code = ? AND version = ? AND expires_at > ?").bind(JSON.stringify(room),room.version,room.code,expected,Date.now()).run();
  return result.meta.changes === 1;
}
export async function handleApi(request: Request, env: Env): Promise<Response> {
  try {
    const path = new URL(request.url).pathname;
    if (path === "/api/rooms" && request.method === "POST") {
      const data = await bodyOf(request);
      const token = randomToken(), id = await identity(token);
      for (let attempt=0;attempt<5;attempt++) {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(6)),v=>ALPHABET[v%ALPHABET.length]).join("");
        const room = createRoom(code,id,data.name,data.kind,data.seed,{seats:data.seats});
        if (await saveRoom(env.DB,room,null)) return json({room:viewRoom(room,id),token},201);
      }
      throw new Error("Could not create a game. Try again.");
    }
    const match = path.match(/^\/api\/rooms\/([A-HJ-NP-Z2-9]{6})$/);
    if (!match) return json({error:"Game not found."},404);
    const code = match[1];
    const bearer = request.headers.get("Authorization")?.replace(/^Bearer /,"") ?? "";
    if (request.method === "GET") {
      const room = await readRoom(env.DB,code);
      if (!room) return json({error:"Game not found. Invites last 48 hours."},404);
      assertOnlineRoom(room);
      if (!bearer) return json({kind:room.kind,host:room.players[0].name,full:roomFull(room)});
      const id = await identity(bearer);
      if (!room.players.some(p=>p.id===id)) return json({error:"Your player session is no longer valid."},401);
      return json({room:viewRoom(room,id)});
    }
    if (request.method !== "POST") return json({error:"Method not allowed."},405);
    const data = await bodyOf(request);
    if (!["join","start","move","swap","resign","rematch","draw"].includes(data.action)) throw new Error("Unknown game action.");
    const token = data.action === "join" ? randomToken() : bearer, id = await identity(token);
    for (let attempt=0;attempt<5;attempt++) {
      const room = await readRoom(env.DB,code);
      if (!room) return json({error:"Game not found. Invites last 48 hours."},404);
      assertOnlineRoom(room);
      const expected = room.version;
      if (data.action === "join") joinRoom(room,id,data.name);
      else {
        if (!room.players.some(p=>p.id===id)) return json({error:"Reopen the game in the browser you joined with."},401);
        if (data.version !== expected) return json({error:"The board changed. Your game is up to date now.",room:viewRoom(room,id)},409);
        if (data.action === "move") placePeg(room,id,data);
        if (data.action === "start") startRoom(room,id);
        if (data.action === "swap") swapSides(room,id);
        if (data.action === "resign") resign(room,id);
        if (data.action === "draw") claimDraw(room, id);
        if (data.action === "rematch") requestRematch(room,id);
      }
      if (await saveRoom(env.DB,room,expected)) return json({room:viewRoom(room,id),...(data.action==="join"?{token}:{})});
    }
    return json({error:"The game is busy. Try again."},409);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Game request failed");
    return json({error:error instanceof Error ? error.message : "Could not load the game."},400);
  }
}
async function bodyOf(request: Request) {
  if (Number(request.headers.get("content-length")) > 100000) throw new Error("That request is too large.");
  const body = await request.text();
  if (body.length > 100000) throw new Error("That request is too large.");
  return JSON.parse(body);
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) return handleApi(request,env);
    const baseHeaders = {"X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin"};
    if (path === "/app.js") return new Response(__CLIENT_JS__,{headers:{...baseHeaders,"Content-Type":"text/javascript; charset=utf-8","Cache-Control":"public,max-age=300"}});
    if (path === "/app.css") return new Response(__CLIENT_CSS__,{headers:{...baseHeaders,"Content-Type":"text/css; charset=utf-8","Cache-Control":"public,max-age=300"}});
    if (path === "/bot-worker.js") return new Response(__BOT_JS__,{headers:{...baseHeaders,"Content-Type":"text/javascript; charset=utf-8","Cache-Control":"no-cache"}});
    if (path === "/dots-bot-worker.js") return new Response(__DOTS_BOT_JS__,{headers:{...baseHeaders,"Content-Type":"text/javascript; charset=utf-8","Cache-Control":"no-cache"}});
    if (path === "/chess-bot-worker.js") return new Response(__CHESS_BOT_JS__,{headers:{...baseHeaders,"Content-Type":"text/javascript; charset=utf-8","Cache-Control":"no-cache"}});
    if (path === "/icon.svg") return new Response(__ICON__,{headers:{...baseHeaders,"Content-Type":"image/svg+xml"}});
    if (path !== "/" && path !== "/dots-and-boxes" && path !== "/mini-chess") return new Response("Not found",{status:404});
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f3f0e8"><title>${path === "/mini-chess" ? "mini-chess — A little room for strategy" : path === "/dots-and-boxes" ? "dots &amp; boxes — A little room for strategy" : "twixt — A meeting of minds"}</title><meta name="description" content="Play Twixt, Dots and Boxes, or Mini-chess with a friend or a strategic bot."><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>`,{headers:{...baseHeaders,"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
  }
};
