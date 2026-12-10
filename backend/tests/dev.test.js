import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { constants } from "node:os";

test("dev launcher reports a child failure and distinguishes requested shutdown", () => {
	const launcher = new URL("../../scripts/dev.js", import.meta.url);
	for (const [event, expected] of [["failure", 1], ["signal", 128 + constants.signals.SIGKILL], ["interrupt", 0], ["clean", 0], ["spawn-error", 1]]) {
		// Stub children inside an isolated launcher process to reproduce signal exits on Windows too.
		const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
			import { EventEmitter } from "node:events";
			import { createRequire, syncBuiltinESMExports } from "node:module";
			const childProcess = createRequire(import.meta.url)("node:child_process");
			const event = process.argv[1];
			const children = [];
			childProcess.spawn = () => {
				const child = new EventEmitter();
				child.kill = () => queueMicrotask(() => {
					if (event === "failure") child.emit("exit", 0, null);
					else child.emit("exit", null, "SIGTERM");
				});
				children.push(child);
				return child;
			};
			syncBuiltinESMExports();
			await import(${JSON.stringify(launcher.href)});
			if (event === "interrupt") process.emit("SIGINT");
			else if (event === "spawn-error") children[0].emit("error", new Error("spawn failed"));
			else if (event === "signal") children[0].emit("exit", null, "SIGKILL");
			else children[0].emit("exit", event === "failure" ? 1 : 0, null);
		`, event], { encoding: "utf8", timeout: 5000 });
		assert.ifError(result.error);
		assert.equal(result.status, expected, `${event}: ${result.stderr}`);
	}
});
