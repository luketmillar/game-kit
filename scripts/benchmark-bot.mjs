import { createRoom, joinRoom, placePeg } from "../lib/game.ts";
import { chooseBotMove } from "../lib/bot.ts";
import { chooseBotMove as previous } from "../tests/fixtures/previous-bot.ts";
const cases = [
  {color:"red",opening:{x:5,y:5}},
  {color:"blue",opening:{x:5,y:5}},
  {color:"red",opening:{x:3,y:4}},
  {color:"blue",opening:{x:3,y:4}},
];
let wins=0,losses=0,draws=0;
for (const trial of cases) {
  const room=createRoom("BENCH","red");joinRoom(room,"blue");
  placePeg(room,"red",trial.opening);
  let milliseconds=0,replies=0;
  while(room.status==="playing"&&room.moveCount<140){
    const start=performance.now();
    const point=room.turn===trial.color ? chooseBotMove(room,room.turn,{maxTimeMs:1000,maxDepth:5}) : previous(room,room.turn);
    if(room.turn===trial.color){milliseconds+=performance.now()-start;replies++;}
    if(!point)break;
    placePeg(room,room.turn,point);
  }
  if(room.winner===trial.color)wins++;else if(room.winner)losses++;else draws++;
  console.log(JSON.stringify({newBotColor:trial.color,opening:trial.opening,winner:room.winner,moves:room.moveCount,averageReplyMs:Math.round(milliseconds/Math.max(replies,1))}));
}
console.log(JSON.stringify({wins,losses,draws}));
if(wins<=losses)process.exitCode=1;
