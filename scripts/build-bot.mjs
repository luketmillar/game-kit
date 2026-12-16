import { build } from "esbuild";
await build({entryPoints:["lib/bot.worker.ts"],bundle:true,minify:true,format:"iife",platform:"browser",outfile:"public/bot-worker.js"});
await build({entryPoints:["lib/dots-bot.worker.ts"],bundle:true,minify:true,format:"iife",platform:"browser",outfile:"public/dots-bot-worker.js"});
await build({entryPoints:["lib/chess-bot.worker.ts"],bundle:true,minify:true,format:"iife",platform:"browser",outfile:"public/chess-bot-worker.js"});
