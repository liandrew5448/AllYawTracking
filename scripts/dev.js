import { spawn } from "node:child_process";

const selectedPlan = process.argv[2];
const environment = { ...process.env };
if (selectedPlan) environment.SUBSCRIPTION_PLAN = selectedPlan;
const backend = spawn(process.execPath, ["backend/src/server.js"], { stdio: "inherit", env: environment });
const frontend = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--config", "frontend/vite.config.js"], { stdio: "inherit", env: environment });
function stop() {
	backend.kill();
	frontend.kill();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of [backend, frontend]) child.on("exit", (exitCode) => { stop(); process.exitCode = exitCode || 0; });
