import { NextRequest, NextResponse } from "next/server";
import { claimDraw, assertOnlineRoom, joinRoom, placePeg, requestRematch, resign, roomFull, startRoom, swapSides, viewRoom } from "@/lib/rooms";
import { readRoom, RoomStorageError, saveRoom } from "@/lib/store";
import { newToken, playerId } from "@/lib/identity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
const headers = { "Cache-Control": "no-store" };
function codeOf(value: string) {
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(value)) throw new Error("Check your six-character game code.");
  return value;
}
function tokenOf(request: NextRequest) {
  return request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
}
function failure(error: unknown) {
  return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load the game." }, { status: error instanceof RoomStorageError ? 503 : 400, headers });
}
export async function GET(request: NextRequest, context: Context) {
  try {
    const room = await readRoom(codeOf((await context.params).code));
    if (!room) return NextResponse.json({ error: "Game not found. Invites last 48 hours." }, { status: 404, headers });
    assertOnlineRoom(room);
    const token = tokenOf(request);
    if (!token) return NextResponse.json({ kind: room.kind, host: room.players[0].name, full: roomFull(room) }, { headers });
    const id = playerId(token);
    if (!room.players.some(p => p.id === id)) return NextResponse.json({ error: "Your player session is no longer valid." }, { status: 401, headers });
    return NextResponse.json({ room: viewRoom(room, id) }, { headers });
  } catch (error) { return failure(error); }
}
export async function POST(request: NextRequest, context: Context) {
  try {
    const code = codeOf((await context.params).code);
    if (Number(request.headers.get("content-length") || 0) > 100000) throw new Error("That request is too large.");
    const data = await request.json();
    if (!["join", "start", "move", "swap", "resign", "rematch", "draw"].includes(data.action)) throw new Error("Unknown game action.");
    const token = data.action === "join" ? newToken() : tokenOf(request);
    const id = playerId(token);
    for (let attempt = 0; attempt < 5; attempt++) {
      const room = await readRoom(code);
      if (!room) return NextResponse.json({ error: "Game not found. Invites last 48 hours." }, { status: 404, headers });
      assertOnlineRoom(room);
      const expected = room.version;
      if (data.action === "join") joinRoom(room, id, data.name);
      else {
        if (!room.players.some(p => p.id === id)) return NextResponse.json({ error: "Reopen the game in the browser you joined with." }, { status: 401, headers });
        if (data.version !== room.version) return NextResponse.json({ error: "The board changed. Your game is up to date now.", room: viewRoom(room, id) }, { status: 409, headers });
        if (data.action === "move") placePeg(room, id, data);
        if (data.action === "start") startRoom(room, id);
        if (data.action === "swap") swapSides(room, id);
        if (data.action === "resign") resign(room, id);
        if (data.action === "draw") claimDraw(room, id);
        if (data.action === "rematch") requestRematch(room, id);
      }
      if (await saveRoom(room, expected)) return NextResponse.json({ room: viewRoom(room, id), ...(data.action === "join" ? { token } : {}) }, { headers });
    }
    return NextResponse.json({ error: "The game is busy. Try again." }, { status: 409, headers });
  } catch (error) { return failure(error); }
}
