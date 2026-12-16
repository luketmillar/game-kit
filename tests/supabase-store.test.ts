import assert from "node:assert/strict";
import { test } from "node:test";
import { createRoom } from "../lib/game";
import { createSupabaseRoomStore } from "../lib/supabase-store";
import { RoomStorageError } from "../lib/storage-error";

test("Supabase creates rooms with server-only headers, fixed expiry and duplicate protection", async()=>{
  const room=createRoom("ABC234","player");
  const calls:{url:URL;init:RequestInit}[]=[];
  const responses=[new Response(null,{status:204}),Response.json([{data:room}],{status:201})];
  const store=createSupabaseRoomStore({url:"https://project.supabase.co",publishableKey:"test-publishable",appToken:"private-test-token",fetch:async(input,init)=>{calls.push({url:new URL(String(input)),init:init!});return responses.shift()!;}});
  assert.equal(await store.saveRoom(room,null),true);
  assert.equal(calls[0].init.method,"DELETE");assert.ok(calls[0].url.searchParams.get("expires_at")?.startsWith("lte."));
  const create=calls[1];assert.equal(create.init.method,"POST");
  assert.equal(create.url.searchParams.get("on_conflict"),"code");
  const headers=new Headers(create.init.headers);assert.equal(headers.get("x-twixt-token"),"private-test-token");
  assert.match(headers.get("prefer")!,/ignore-duplicates/);assert.equal(create.url.href.includes("private-test-token"),false);
  const body=JSON.parse(create.init.body as string);assert.equal(body.data.code,room.code);
  assert.equal(Date.parse(body.expires_at)-room.createdAt,48*60*60*1000);
});
test("Supabase updates compare versions atomically and stale writes report failure",async()=>{
  const room=createRoom("ABC234","player");room.version=2;let request:URL|undefined;
  const store=createSupabaseRoomStore({url:"https://project.supabase.co",publishableKey:"test",appToken:"test",fetch:async(input,init)=>{request=new URL(String(input));assert.equal(init?.method,"PATCH");return Response.json([]);}});
  assert.equal(await store.saveRoom(room,1),false);
  assert.equal(request!.searchParams.get("code"),"eq.ABC234");assert.equal(request!.searchParams.get("version"),"eq.1");
  assert.ok(request!.searchParams.get("expires_at")?.startsWith("gt."));
});
test("Supabase outage details and credentials are not returned to players",async()=>{
  const store=createSupabaseRoomStore({url:"https://project.supabase.co",publishableKey:"test",appToken:"private-test-token",fetch:async()=>new Response("private-test-token internal failure",{status:500})});
  await assert.rejects(()=>store.readRoom("ABC234"),error=>error instanceof RoomStorageError&&!error.message.includes("private-test-token")&&!error.message.includes("internal"));
});
