import { chooseDotsMove } from "./dots-bot";
import type { DotsRoom } from "./dots";
self.onmessage = ({ data }: MessageEvent<DotsRoom>) => {
  try { self.postMessage({ edge: chooseDotsMove(data), version: data.version }); }
  catch { self.postMessage({ error: "The bot couldn’t choose a line. Try reloading the game." }); }
};
