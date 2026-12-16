import { build } from "esbuild";
import { mkdir, readFile, cp } from "node:fs/promises";
const root = process.cwd();
const client = await build({entryPoints:["hosting/client.tsx"],bundle:true,minify:true,write:false,outdir:".client-build",format:"esm",platform:"browser",jsx:"automatic",alias:{"@":root},define:{"process.env.NODE_ENV":'"production"'}});
const js = client.outputFiles.find(f=>f.path.endsWith(".js")).text;
const css = client.outputFiles.find(f=>f.path.endsWith(".css")).text;
const bot = await build({entryPoints:["lib/bot.worker.ts"],bundle:true,minify:true,write:false,format:"iife",platform:"browser"});
const dotsBot = await build({entryPoints:["lib/dots-bot.worker.ts"],bundle:true,minify:true,write:false,format:"iife",platform:"browser"});
const chessBot = await build({entryPoints:["lib/chess-bot.worker.ts"],bundle:true,minify:true,write:false,format:"iife",platform:"browser"});
await mkdir("dist/server",{recursive:true});
await build({entryPoints:["hosting/worker.ts"],bundle:true,minify:true,format:"esm",platform:"browser",outfile:"dist/server/index.js",define:{__CLIENT_JS__:JSON.stringify(js),__CLIENT_CSS__:JSON.stringify(css),__BOT_JS__:JSON.stringify(bot.outputFiles[0].text),__DOTS_BOT_JS__:JSON.stringify(dotsBot.outputFiles[0].text),__CHESS_BOT_JS__:JSON.stringify(chessBot.outputFiles[0].text),__ICON__:JSON.stringify(await readFile("public/icon.svg","utf8"))}});
await mkdir("dist/.openai",{recursive:true});
try { await cp(".openai/hosting.json","dist/.openai/hosting.json"); } catch (error) { if (error.code !== "ENOENT") throw error; }
console.log("Built hosted Game Kit worker with all three games, bots and durable multiplayer API.");
