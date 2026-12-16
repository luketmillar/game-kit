import { createHash, randomBytes } from "node:crypto";
export function newToken() {
  return randomBytes(24).toString("hex");
}
// Public player IDs are hashes, never bearer credentials.
export function playerId(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
