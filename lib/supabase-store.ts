import type { Room } from "./rooms";
import { RoomStorageError } from "./storage-error";

type Config = { url: string; publishableKey: string; appToken: string; fetch?: typeof fetch };
const lifetime = 48 * 60 * 60 * 1000;

/** Only the Next.js server holds appToken. RLS requires that token in addition
 * to the publishable Supabase key, and grants access only to Game Kit rooms. */
export function createSupabaseRoomStore(config: Config) {
  const transport = config.fetch ?? fetch;
  async function request(method: string, query: Record<string,string>, body?: unknown, preferences?: string) {
    const url = new URL("/rest/v1/twixt_rooms", config.url);
    url.search = new URLSearchParams(query).toString();
    try {
      const response = await transport(url, {
        method,
        headers: {
          apikey: config.publishableKey,
          "x-twixt-token": config.appToken,
          "Content-Type": "application/json",
          ...(preferences ? { Prefer: preferences } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new RoomStorageError();
      if (response.status === 204) return [];
      const rows: unknown = await response.json();
      if (!Array.isArray(rows)) throw new RoomStorageError();
      return rows as { data: Room }[];
    } catch {
      throw new RoomStorageError();
    }
  }
  return {
    async readRoom(code: string): Promise<Room | null> {
      const rows = await request("GET", { code: `eq.${code}`, expires_at: `gt.${new Date().toISOString()}`, select: "data", limit: "1" });
      return rows[0]?.data ?? null;
    },
    async saveRoom(room: Room, expectedVersion: number | null): Promise<boolean> {
      if (expectedVersion === null) {
        // Only expired Twixt rows can be deleted by the database's DELETE policy.
        await request("DELETE", { expires_at: `lte.${new Date().toISOString()}` }, undefined, "return=minimal");
        const rows = await request("POST", { on_conflict: "code" }, {
          code: room.code,
          data: room,
          version: room.version,
          expires_at: new Date(room.createdAt + lifetime).toISOString(),
        }, "resolution=ignore-duplicates,return=representation");
        return rows.length === 1;
      }
      // Postgres evaluates the version predicate and UPDATE atomically. A stale
      // writer receives no rows and must reload, preserving duplicate protection.
      const rows = await request("PATCH", { code: `eq.${room.code}`, version: `eq.${expectedVersion}`, expires_at: `gt.${new Date().toISOString()}` }, {
        data: room,
        version: room.version,
      }, "return=representation");
      return rows.length === 1;
    },
  };
}
