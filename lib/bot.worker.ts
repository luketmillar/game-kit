import { chooseBotAction } from "./bot";
import type { Room } from "./game";
const worker = self as unknown as { onmessage: ((event: MessageEvent<Room>)=>void) | null; postMessage: (data: unknown)=>void };
worker.onmessage = ({data}) => {
  try { const action = chooseBotAction(data); worker.postMessage({version:data.version,point:action?.point ?? null}); }
  catch { worker.postMessage({version:data.version,error:"The bot couldn’t find a move. Try again."}); }
};
