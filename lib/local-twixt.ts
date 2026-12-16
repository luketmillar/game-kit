import { createRoom, joinRoom, requestRematch, viewRoom, type Room, type RoomView } from "./game";

export function createLocalGame(): Room {
  const game = createRoom("LOCAL", "local-1", "Player 1");
  joinRoom(game, "local-2", "Player 2");
  return game;
}

// Follow the person whose turn it is, including after a pie-rule swap.
export function viewLocalGame(game: Room): RoomView {
  const color = game.status === "finished" ? game.winner ?? game.turn : game.turn;
  const player = game.players.find(player => player.color === color)!;
  return viewRoom(game, player.id);
}

export function rematchLocalGame(game: Room): void {
  for (const player of game.players) requestRematch(game, player.id);
}
