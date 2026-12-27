import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

/** Serves the built app on this computer only, with the contract deploy page switched on. */
if (!existsSync(".next/BUILD_ID")) {
  console.error("Run npm run build first.");
  process.exit(1);
}
const port = process.env.PORT ?? "3001";
console.log(`Open http://localhost:${port}/deploy in the browser that has your wallet. Press Ctrl+C here when you are done.`);
spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "localhost", "--port", port], {
  stdio: "inherit",
  env: { ...process.env, SHOW_DEPLOY_PAGE: "1" },
}).on("exit", (code) => process.exit(code ?? 0));
