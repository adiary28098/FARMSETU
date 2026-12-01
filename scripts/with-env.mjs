import { spawnSync } from "node:child_process";
import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });

const [command, ...args] = process.argv.slice(2);
if (!command) {
  process.stderr.write("Usage: node scripts/with-env.mjs <command> [...args]\n");
  process.exit(2);
}

const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" });
if (result.error) {
  process.stderr.write(`${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
