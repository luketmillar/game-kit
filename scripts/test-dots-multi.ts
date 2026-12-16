import { checkMultiplayerDots, type ApiRequest } from "../tests/helpers/dots-api";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
const request: ApiRequest = async (path, body, token) => {
  const response = await fetch(`${base}/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, ...await response.json() };
};
checkMultiplayerDots(request).then(() => console.log("Passed: 3–4 player invite races, people-only online rooms, bot rejection, stale protection, full-round scoring, restoration, rematch, and creator-only early starts."));
