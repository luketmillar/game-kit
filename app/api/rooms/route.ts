import { randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createRoom, viewRoom } from "@/lib/rooms";
import { RoomStorageError, saveRoom } from "@/lib/store";
import { newToken, playerId } from "@/lib/identity";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    const { name, kind, seed, seats } = await request.json();
    const token = newToken();
    const id = playerId(token);
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from(
        { length: 6 },
        () => alphabet[randomInt(alphabet.length)],
      ).join("");
      const room = createRoom(code, id, name, kind, seed, { seats });
      if (await saveRoom(room, null))
        return NextResponse.json(
          { room: viewRoom(room, id), token },
          { status: 201, headers: { "Cache-Control": "no-store" } },
        );
    }
    throw new Error("Could not create a room. Please try again.");
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not create the room.",
      },
      { status: error instanceof RoomStorageError ? 503 : 400 },
    );
  }
}
