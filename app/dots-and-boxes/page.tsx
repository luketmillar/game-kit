import type { Metadata } from "next";
import DotsAndBoxes from "./game";

export const metadata: Metadata = {
  title: "dots & boxes — A little room for strategy",
  description: "Play Dots and Boxes with a friend or a bot. Every board begins with a new crossword-inspired pattern of black squares and lines.",
};
export default function Page() { return <DotsAndBoxes/>; }
