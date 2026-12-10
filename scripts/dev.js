import { spawn } from "node:child_process";
import { constants } from "node:os";

const selectedPlan = process.argv[2];
const environment = { ...process.env };
if (selectedPlan) environment.SUBSCRIPTION_PLAN = selectedPlan;
const backend = spawn(process.execPath, ["backend/src/server.js"], { stdio: "inherit", env: environment });
const frontend = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--config", "frontend/vite.config.js"], { stdio: "inherit", env: environment });
let stopping = false;
function stop() {
	if (stopping) return;
	stopping = true;
	backend.kill();
	frontend.kill();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of [backend, frontend]) {
	child.on("exit", (exitCode, signal) => {
		if (!stopping && signal) process.exitCode = 128 + (constants.signals[signal] || 1);
		if (exitCode && !process.exitCode) process.exitCode = exitCode;
		stop();
	});
	child.on("error", error => {
		if (!stopping) {
			console.error(error.message);
			process.exitCode = 1;
		}
		stop();
	});
}
