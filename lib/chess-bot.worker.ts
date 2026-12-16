import { chooseChessMove } from "./chess-bot";
self.onmessage = ({ data }) => {
  try { self.postMessage({ move: chooseChessMove(data) }); }
  catch { self.postMessage({ error: "The bot couldn’t choose a move. Reload to try again." }); }
};
