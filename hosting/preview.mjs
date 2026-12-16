import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import worker from "../dist/server/index.js";
mkdirSync(".data",{recursive:true});
const sqlite=new DatabaseSync(".data/hosting-preview.sqlite");
if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='rooms'").get()) sqlite.exec(readFileSync("hosting/drizzle/0000_rooms.sql","utf8"));
const DB={prepare(sql){let values=[];const statement={bind(...args){values=args;return statement;},async first(){return sqlite.prepare(sql).get(...values)??null;},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...values).changes)}};}};return statement;}};
createServer(async(req,res)=>{
  try {
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=Buffer.concat(chunks);
    const request=new Request(`http://${req.headers.host}${req.url}`,{method:req.method,headers:req.headers,...(body.length?{body}:{} )});
    const response=await worker.fetch(request,{DB});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  } catch {res.writeHead(500);res.end("Preview request failed");}
}).listen(3002,"0.0.0.0",()=>console.log("Hosted game preview: http://localhost:3002"));
