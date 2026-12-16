import assert from "node:assert/strict";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
async function request(path, body, token) {
  const response = await fetch(`${base}/api/rooms${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, ...(await response.json()) };
}
const created=await request("",{}); assert.equal(created.status,201); const code=`/${created.room.code}`, aToken=created.token;
assert.equal(created.room.status,"waiting"); assert.equal((await request(code,null,created.room.me)).status,401);
assert.equal((await request(code,{action:"move",x:5,y:5,version:0},aToken)).status,400);
const joins=await Promise.all([request(code,{action:"join"}),request(code,{action:"join"})]);
assert.equal(joins.filter(r=>r.status===200).length,1); const bToken=joins.find(r=>r.status===200).token;
assert.equal((await request(code)).full,true);
let room=(await request(code,null,aToken)).room;
const duplicates=await Promise.all([request(code,{action:"move",x:5,y:5,version:room.version},aToken),request(code,{action:"move",x:5,y:5,version:room.version},aToken)]);
assert.equal(duplicates.filter(r=>r.status===200).length,1); assert.equal(duplicates.filter(r=>r.status===409).length,1);
room=(await request(code,null,bToken)).room;
assert.equal(room.pegs.length,1); assert.equal(room.turn,"blue");
assert.equal((await request(code,{action:"move",x:6,y:7,version:room.version},aToken)).status,400);
let result=await request(code,{action:"swap",version:room.version},bToken); assert.equal(result.status,200); room=result.room;
assert.equal(room.players[0].color,"blue");
result=await request(code,{action:"move",x:10,y:10,version:room.version},aToken); assert.equal(result.status,200); room=result.room;
result=await request(code,{action:"move",x:6,y:7,version:room.version},bToken); assert.equal(result.status,200); room=result.room;
assert.equal(room.links.length,1); assert.equal(room.links[0].color,"red");
assert.deepEqual((await request(code,null,aToken)).room.pegs,room.pegs);
result=await request(code,{action:"resign",version:room.version},aToken); assert.equal(result.status,200); room=result.room; assert.equal(room.winner,"red");
result=await request(code,{action:"rematch",version:room.version},aToken); room=result.room;
result=await request(code,{action:"rematch",version:room.version},bToken); assert.equal(result.status,200); assert.equal(result.room.round,2); assert.equal(result.room.pegs.length,0);
console.log("Passed: two-player invites, atomic joins, turn enforcement, duplicate protection, swap, automatic linking, session restoration, resignation, and rematch.");
