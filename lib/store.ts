import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Room } from "./rooms";
import { createSupabaseRoomStore } from "./supabase-store";
import { RoomStorageError } from "./storage-error";
export { RoomStorageError } from "./storage-error";

const redisUrl =
  process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const redisToken =
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const supabase = process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_TWIXT_TOKEN
  ? createSupabaseRoomStore({ url: process.env.SUPABASE_URL, publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY, appToken: process.env.SUPABASE_TWIXT_TOKEN })
  : null;
const ttl = 60 * 60 * 48;
const directory = path.join(process.cwd(), ".data", "rooms");
const globalStore = globalThis as typeof globalThis & {
  roomLocks?: Map<string, Promise<unknown>>;
};
const locks = (globalStore.roomLocks ??= new Map());
function checkStorage() {
  if (process.env.VERCEL && !supabase && (!redisUrl || !redisToken))
    throw new RoomStorageError();
}
async function redis(command: (string | number)[]): Promise<unknown> {
  try {
    const response = await fetch(redisUrl!, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new RoomStorageError();
    const data = await response.json();
    if (data.error) throw new RoomStorageError();
    return data.result;
  } catch {
    throw new RoomStorageError();
  }
}
export async function readRoom(code: string): Promise<Room | null> {
  checkStorage();
  let raw: string | null;
  if (supabase) {
    const room = await supabase.readRoom(code);
    return room && Date.now() - room.createdAt < ttl * 1000 ? room : null;
  }
  if (redisUrl && redisToken)
    raw = (await redis(["GET", `twixt:${code}`])) as string | null;
  else {
    try {
      raw = await readFile(path.join(directory, `${code}.json`), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  const room: Room | null = raw ? JSON.parse(raw) : null;
  if (room && room.kind !== "twixt" && room.kind !== "dots" && room.kind !== "mini-chess")
    throw new Error(
      "This is an older game. Start a new Twixt game.",
    );
  if (room?.kind === "twixt" && !room.size) room.size = 24;
  return room && Date.now() - room.createdAt < ttl * 1000 ? room : null;
}
export async function saveRoom(
  room: Room,
  expectedVersion: number | null,
): Promise<boolean> {
  checkStorage();
  if (supabase) return supabase.saveRoom(room, expectedVersion);
  if (redisUrl && redisToken) {
    const script =
      "local old = redis.call('GET', KEYS[1]); if ARGV[1] == 'new' then if old then return 0 end else if not old or cjson.decode(old).version ~= tonumber(ARGV[1]) then return 0 end end; redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]); return 1";
    return (
      (await redis([
        "EVAL",
        script,
        1,
        `twixt:${room.code}`,
        expectedVersion ?? "new",
        JSON.stringify(room),
        ttl,
      ])) === 1
    );
  }
  const previous = locks.get(room.code) ?? Promise.resolve();
  const operation = previous
    .catch(() => {})
    .then(async () => {
      const current = await readRoom(room.code);
      if (
        expectedVersion === null
          ? !!current
          : current?.version !== expectedVersion
      )
        return false;
      await mkdir(directory, { recursive: true });
      const target = path.join(directory, `${room.code}.json`);
      const temporary = `${target}.${crypto.randomUUID()}.tmp`;
      await writeFile(temporary, JSON.stringify(room), { mode: 0o600 });
      await rename(temporary, target);
      return true;
    });
  locks.set(room.code, operation);
  try {
    return await operation;
  } finally {
    if (locks.get(room.code) === operation) locks.delete(room.code);
  }
}
