import assert from "node:assert/strict";
import { test } from "node:test";
import { placePeg, resign, swapSides } from "../lib/game";
import { createLocalGame, rematchLocalGame, viewLocalGame } from "../lib/local-twixt";

test("local play follows both players and preserves turns after a reload", () => {
  let game = createLocalGame();
  assert.equal(game.size, 16);
  assert.equal(viewLocalGame(game).me, "local-1");
  placePeg(game, viewLocalGame(game).me, { x: 7, y: 7 });
  assert.equal(viewLocalGame(game).me, "local-2");
  game = JSON.parse(JSON.stringify(game));
  placePeg(game, viewLocalGame(game).me, { x: 9, y: 8 });
  assert.equal(viewLocalGame(game).me, "local-1");
  assert.deepEqual(game.pegs.map(peg => peg.color), ["red", "blue"]);
});

test("local pie-rule swaps keep player identities and switch the active seat", () => {
  const game = createLocalGame();
  placePeg(game, viewLocalGame(game).me, { x: 7, y: 7 });
  swapSides(game, viewLocalGame(game).me);
  assert.equal(viewLocalGame(game).me, "local-1");
  assert.equal(game.players[0].color, "blue");
  placePeg(game, viewLocalGame(game).me, { x: 9, y: 8 });
  assert.equal(viewLocalGame(game).me, "local-2");
  assert.deepEqual(game.players.map(player => player.name), ["Player 1", "Player 2"]);
});

test("local results show the winner and rematches alternate the starting person", () => {
  const game = createLocalGame();
  placePeg(game, viewLocalGame(game).me, { x: 7, y: 7 });
  resign(game, viewLocalGame(game).me);
  assert.equal(viewLocalGame(game).me, "local-1");
  assert.equal(game.winner, "red");
  rematchLocalGame(game);
  assert.equal(game.round, 2);
  assert.equal(game.status, "playing");
  assert.equal(game.pegs.length, 0);
  assert.equal(viewLocalGame(game).me, "local-2");
  assert.deepEqual(game.rematch, []);
});
