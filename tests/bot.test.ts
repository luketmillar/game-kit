import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseBotMove, connectionCost } from "../lib/bot";
import { automaticLinks, canPlace, createRoom, joinRoom, placePeg, SIZE, winningPath, resign, requestRematch, type Color, type BotDifficulty, type Peg, type Room } from "../lib/game";
function solo(size = SIZE) { const room = createRoom("SOLO","human"); joinRoom(room,"bot"); room.size = size; return room; }
function setPath(room: Room, color: Color, points: number[][]) {
  room.pegs = points.map(([x,y])=>({x,y,color}));
  room.links = room.pegs.reduce((links,peg)=>[...links,...automaticLinks(room.pegs,links,peg,room.size)],[] as Room["links"]);
}
test("new games use a 16 by 16 board with its own valid goal edges",()=>{
  const room=solo(); assert.equal(SIZE,16); assert.equal(room.size,16);
  assert.equal(canPlace(room.pegs,{x:16,y:5},"red",room.size),false);
  assert.equal(canPlace(room.pegs,{x:5,y:15},"red",room.size),true);
  assert.equal(canPlace(room.pegs,{x:5,y:15},"blue",room.size),false);
});
test("the bot takes an immediate winning connection",()=>{
  const room=solo(12); room.turn="blue";
  setPath(room,"blue",[[0,3],[2,4],[4,5],[6,6],[8,7],[10,6]]);
  const move=chooseBotMove(room); assert.ok(move); placePeg(room,"bot",move);
  assert.equal(room.status,"finished"); assert.equal(room.winner,"blue");
});
test("the bot blocks a one-move loss instead of advancing its own route",()=>{
  const room=solo(12); room.turn="blue";
  setPath(room,"red",[[3,0],[4,2],[6,6],[7,8],[6,10],[8,11]]);
  const move=chooseBotMove(room); assert.deepEqual(move,{x:5,y:4});
  placePeg(room,"bot",move);
  assert.equal(room.winner,null);
});
test("path evaluation rewards a connected route and accounts for occupied holes",()=>{
  const room=solo(12); const empty=connectionCost(room,"red");
  setPath(room,"red",[[3,0],[4,2],[5,4],[6,6],[7,8],[6,10],[8,11]]);
  assert.equal(connectionCost(room,"red"),0); assert.ok(empty>0);
  assert.ok(winningPath(room.pegs,room.links,"red",room.size).length);
});
test("the bot chooses a legal positional reply without changing the input board",()=>{
  const room=solo(); placePeg(room,"human",{x:5,y:5}); const before=JSON.stringify(room);
  const move=chooseBotMove(room); assert.ok(move); assert.equal(canPlace(room.pegs,move,"blue",room.size),true); assert.equal(JSON.stringify(room),before);
  assert.ok(move.x>=2 && move.x<=room.size-3 && move.y>=2 && move.y<=room.size-3);
});

function immediateWins(room: Room,color: Color) {
  const wins: {x:number;y:number}[]=[];
  for(let y=0;y<room.size;y++)for(let x=0;x<room.size;x++){
    const point={x,y};if(!canPlace(room.pegs,point,color,room.size))continue;
    const peg={...point,color};const pegs=[...room.pegs,peg];
    const links=[...room.links,...automaticLinks(pegs,room.links,peg,room.size)];
    if(winningPath(pegs,links,color,room.size).length)wins.push(point);
  }
  return wins;
}
test("the bot builds a two-way winning threat that survives every opponent reply",()=>{
  const room=solo(12);room.turn="red";room.players[0].color="blue";room.players[1].color="red";
  setPath(room,"red",[[4,0],[5,2],[4,4],[5,10],[7,11]]);
  room.pegs.push(...[1,3,5,7,9].map(y=>({x:0,y,color:"blue" as Color})));room.moveCount=10;
  assert.equal(immediateWins(room,"red").length,0);
  const move=chooseBotMove(room,"red",{maxTimeMs:2500});assert.ok(move);placePeg(room,"bot",move);
  assert.ok(immediateWins(room,"red").length>=2,"create independent winning holes instead of a single blockable route");
  for(let y=1;y<11;y++)for(let x=0;x<12;x++){
    if(!canPlace(room.pegs,{x,y},"blue",12))continue;
    const next=structuredClone(room);placePeg(next,"human",{x,y});
    assert.ok(immediateWins(next,"red").length>0,`the fork must survive blue at ${x},${y}`);
  }
});
for (const difficulty of ["easy", "hard"] as const) {
  test(`${difficulty} answers a central opening with a peg and keeps alternating turns`,async()=>{
    const {chooseBotAction}=await import("../lib/bot");
    const room=solo();room.botDifficulty=difficulty;placePeg(room,"human",{x:5,y:5});
    const colors=room.players.map(p=>p.color);
    const action=chooseBotAction(room,{maxDepth:2,maxTimeMs:200,random:()=>.99});
    assert.ok(action);assert.equal(action.kind,"move");
    placePeg(room,"bot",action.point);
    assert.equal(room.moveCount,2);
    assert.deepEqual(room.players.map(p=>p.color),colors);
    assert.equal(room.pegs.filter(p=>p.color==="red").length,1);
    assert.equal(room.pegs.filter(p=>p.color==="blue").length,1);
    assert.equal(room.turn,"red");assert.equal(room.swapped,false);
  });
}
test("route planning respects an opponent link cutting the only one-peg connection",()=>{
  const room=solo(12);
  setPath(room,"red",[[3,0],[4,2],[6,6],[7,8],[6,10],[8,11]]);
  assert.equal(connectionCost(room,"red"),1);
  room.pegs.push({x:4,y:3,color:"blue"},{x:6,y:2,color:"blue"});
  room.links.push({a:{x:4,y:3},b:{x:6,y:2},color:"blue"});
  assert.ok(connectionCost(room,"red")>1,"an occupied crossing cannot be treated as a future friendly link");
});

test("Easy finishes an available win and handles an obvious direct threat",async()=>{
  const {chooseBotAction}=await import("../lib/bot");
  const room=solo(12);room.botDifficulty="easy";room.turn="blue";
  setPath(room,"blue",[[0,3],[2,4],[4,5],[6,6],[8,7],[10,6]]);
  let action=chooseBotAction(room,{random:()=>.99});assert.ok(action);placePeg(room,"bot",action.point);
  assert.equal(room.winner,"blue");
  const threatened=solo(12);threatened.botDifficulty="easy";threatened.turn="blue";
  setPath(threatened,"red",[[3,0],[4,2],[6,6],[7,8],[6,10],[8,11]]);
  action=chooseBotAction(threatened,{random:()=>.99});assert.ok(action);assert.deepEqual(action.point,{x:5,y:4});
});
test("Easy varies its legal replies without changing the board",async()=>{
  const {chooseBotAction}=await import("../lib/bot");
  const room=solo();room.botDifficulty="easy";placePeg(room,"human",{x:5,y:5});
  const before=JSON.stringify(room),choices=new Set<string>();
  for (const value of [0,.65,.85,.99]) {
    const action=chooseBotAction(room,{random:()=>value});assert.ok(action);
    assert.ok(canPlace(room.pegs,action.point,"blue",room.size));choices.add(JSON.stringify(action.point));
  }
  assert.ok(choices.size>1);assert.equal(JSON.stringify(room),before);
});
test("difficulty survives saved games and rematches for both modes",()=>{
  for (const difficulty of ["easy","hard"] as BotDifficulty[]) {
    let room=solo();room.botDifficulty=difficulty;placePeg(room,"human",{x:5,y:5});
    room=JSON.parse(JSON.stringify(room));assert.equal(room.botDifficulty,difficulty);
    resign(room,"bot");requestRematch(room,"human");requestRematch(room,"bot");
    assert.equal(room.botDifficulty,difficulty);assert.equal(room.round,2);assert.equal(room.status,"playing");
  }
});
