// Values arrive on hidden stdin, stay in memory, and are never written to files.
import { spawnSync } from "node:child_process";
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { input += chunk; });
process.stdin.on("end", () => {
  const values = JSON.parse(input);
  for (const environment of ["production", "preview"]) {
    for (const name of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_TWIXT_TOKEN"]) {
      if (typeof values[name] !== "string" || !values[name]) throw new Error(`Missing ${name}`);
      const args = ["env", "add", name, environment, "--yes", "--force", "--scope", "luke-millars-projects"];
      if (name === "SUPABASE_TWIXT_TOKEN") args.push("--sensitive");
      const result = spawnSync("vercel", args, { input: values[name], encoding: "utf8" });
      if (result.status !== 0) {
        let message = result.stderr || "Vercel configuration failed.";
        for (const value of Object.values(values)) message = message.split(String(value)).join("[redacted]");
        process.stderr.write(message); process.exit(result.status || 1);
      }
      process.stdout.write(`Configured ${name} for ${environment}.\n`);
    }
  }
});
