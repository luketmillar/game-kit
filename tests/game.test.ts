import assert from "node:assert/strict";
import { test } from "node:test";
import { automaticLinks, canLink, canPlace, createRoom, crosses, joinRoom, knightMove, linkKey, placePeg, requestRematch, resign, swapSides, viewRoom, winningPath, SIZE, type Color, type Link, type Peg } from "../lib/game";
import { newToken, playerId } from "../lib/identity";
function game() { const room = createRoom("ABC234", "a"); joinRoom(room, "b"); room.size = 24; return room; }
test("two players, waiting state, alternating turns and occupied holes", () => {
  const room = createRoom("ABC234", "a");
  assert.equal(room.status, "waiting");
  assert.throws(() => placePeg(room, "a", { x: 5, y: 5 }), /Waiting/);
  joinRoom(room, "b");
  assert.equal(room.status, "playing");
  assert.throws(() => placePeg(room, "b", { x: 5, y: 5 }), /friend/);
  placePeg(room, "a", { x: 5, y: 5 });
  assert.equal(room.turn, "blue");
  assert.throws(() => placePeg(room, "a", { x: 6, y: 7 }), /friend/);
  assert.throws(() => placePeg(room, "b", { x: 5, y: 5 }), /empty hole/);
  placePeg(room, "b", { x: 5, y: 6 });
  assert.equal(room.turn, "red");
  assert.equal(room.moveCount, 2);
  assert.throws(() => joinRoom(room, "third"), /two players/);
});
test("corners, enemy borders, fractional and out-of-bounds holes are forbidden", () => {
  for (const p of [{x:0,y:0},{x:SIZE-1,y:SIZE-1},{x:-1,y:4},{x:SIZE,y:4},{x:4.5,y:4},{x:NaN,y:5}]) assert.equal(canPlace([],p,"red"), false);
  assert.equal(canPlace([], {x:0,y:5}, "red"), false);
  assert.equal(canPlace([], {x:5,y:0}, "blue"), false);
  assert.equal(canPlace([], {x:5,y:0}, "red"), true);
  assert.equal(canPlace([], {x:0,y:5}, "blue"), true);
});
test("all knight directions link; diagonals and straight lines do not", () => {
  for (const [x,y] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) assert.ok(knightMove({x:8,y:8},{x:8+x,y:8+y}));
  assert.equal(knightMove({x:8,y:8},{x:9,y:9}),false);
  assert.equal(knightMove({x:8,y:8},{x:8,y:10}),false);
  const room = game(); placePeg(room,"a",{x:5,y:5}); placePeg(room,"b",{x:12,y:10}); placePeg(room,"a",{x:6,y:7});
  assert.equal(room.links.length,1);
  assert.equal(room.links[0].color,"red");
});
test("crossings are blocked for both colors and shared endpoints are allowed", () => {
  const first = {a:{x:5,y:5},b:{x:6,y:7},color:"red" as Color};
  const second = {a:{x:5,y:6},b:{x:7,y:5},color:"blue" as Color};
  assert.equal(crosses(first,second),true);
  assert.equal(crosses(first,{a:first.b,b:{x:8,y:8}}),false);
  const room = game(); placePeg(room,"a",first.a); placePeg(room,"b",second.a); placePeg(room,"a",first.b); placePeg(room,"b",second.b);
  assert.equal(room.links.length,1);
  assert.equal(canLink(room.pegs,room.links,second.a,second.b,"blue"),false);
  assert.equal(canLink(room.pegs,room.links,first.a,first.b,"red"),false);
});
test("removing and adding own links is atomic with peg placement", () => {
  const room=game(); placePeg(room,"a",{x:5,y:5}); placePeg(room,"b",{x:15,y:5}); placePeg(room,"a",{x:6,y:7}); placePeg(room,"b",{x:17,y:6});
  const own=room.links.find(l=>l.color==="red")!, enemy=room.links.find(l=>l.color==="blue")!;
  const before=JSON.stringify(room);
  assert.throws(()=>placePeg(room,"a",{x:8,y:8,removeLinks:[linkKey(enemy)]}),/own links/);
  assert.equal(JSON.stringify(room),before);
  assert.throws(()=>placePeg(room,"a",{x:8,y:8,removeLinks:[linkKey(own)],addLinks:[{a:{x:5,y:5},b:{x:15,y:5}}]}),/knight/);
  assert.equal(JSON.stringify(room),before);
  placePeg(room,"a",{x:9,y:10,removeLinks:[linkKey(own)]});
  assert.equal(room.links.some(l=>linkKey(l)===linkKey(own)),false);
  placePeg(room,"b",{x:20,y:18});
  placePeg(room,"a",{x:18,y:18,addLinks:[own]});
  assert.equal(room.links.some(l=>linkKey(l)===linkKey(own)),true);
});
test("pie rule exchanges players, preserves the opening, and gives the original host the next move", () => {
  const room=game(); assert.throws(()=>swapSides(room,"b")); placePeg(room,"a",{x:7,y:7}); swapSides(room,"b");
  assert.equal(room.players[0].color,"blue"); assert.equal(room.players[1].color,"red"); assert.equal(room.turn,"blue");
  assert.deepEqual(room.pegs,[{x:7,y:7,color:"red"}]);
  assert.throws(()=>swapSides(room,"a"));
  placePeg(room,"a",{x:7,y:8}); assert.equal(room.turn,"red");
});
test("a continuous linked path wins for each axis; pegs without links never win", () => {
  for (const color of ["red","blue"] as Color[]) {
    const path = Array.from({length:13},(_,i)=>({x:i%2===0?8:9,y:Math.min(i*2,23)})); path[12]={x:11,y:23};
    const points=path.map(p=>color==="red"?p:{x:p.y,y:p.x});
    const pegs:Peg[]=points.map(p=>({...p,color}));
    const links:Link[]=points.slice(1).map((p,i)=>({a:points[i],b:p,color}));
    assert.equal(winningPath(pegs,links,color,24).length,13);
    assert.equal(winningPath(pegs,links.slice(1),color,24).length,0);
    assert.equal(winningPath(pegs,[],color,24).length,0);
    const room=game(); room.turn=color; room.pegs=pegs.slice(0,-1); room.links=links.slice(0,-1);
    placePeg(room,color==="red"?"a":"b",points.at(-1)!);
    assert.equal(room.status,"finished"); assert.equal(room.winner,color);
    assert.throws(()=>placePeg(room,"a",{x:12,y:12}),/finished/);
  }
});
test("both players must accept a rematch and the starting colors alternate", () => {
  const room=game(); resign(room,"b"); assert.equal(room.winner,"red");
  requestRematch(room,"a"); requestRematch(room,"a"); assert.equal(room.rematch.length,1); assert.equal(room.status,"finished");
  requestRematch(room,"b"); assert.equal(room.status,"playing"); assert.equal(room.round,2); assert.equal(room.pegs.length,0); assert.equal(room.winner,null); assert.equal(room.players[0].color,"blue"); assert.deepEqual(room.rematch,[]);
});
test("player IDs never expose bearer credentials; spectators cannot act or get a player view", () => {
  const token=newToken(), id=playerId(token); assert.notEqual(token,id); assert.notEqual(playerId(id),id);
  const room=game(); assert.throws(()=>placePeg(room,"other",{x:8,y:8})); assert.throws(()=>viewRoom(room,"other")); assert.throws(()=>resign(room,"other"));
});
