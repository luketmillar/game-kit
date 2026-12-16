import type { Metadata } from "next";
import MiniChess from "./game";

export const metadata: Metadata = {
  title: "mini-chess — A little room for strategy",
  description: "Chess on a 5 × 5 board. Play online with a friend, share one screen, or take on a bot.",
};
export default function Page() { return <MiniChess />; }
