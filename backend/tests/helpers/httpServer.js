import { once } from "node:events";
import { openDatabase } from "../../src/database/database.js";
import { seedDatabase } from "../../src/database/seed.js";
import { createApp } from "../../src/app.js";

// Starts the real Express app on a random port against an isolated in-memory database.
export async function startServer(testContext, { plan = "HighYaw", databasePath = ":memory:" } = {}) {
	const database = openDatabase(databasePath);
	seedDatabase(database, { initialPlan: plan });
	const server = createApp(database).listen(0, "127.0.0.1");
	await once(server, "listening");
	testContext.after(async () => {
		await new Promise(resolve => server.close(resolve));
		database.close();
	});
	const origin = `http://127.0.0.1:${server.address().port}/api`;
	async function request(path, method = "GET", body = {}, cookie = "", headers = {}) {
		const sendsBody = method !== "GET";
		const response = await fetch(`${origin}${path}`, {
			method,
			headers: { Cookie: cookie, ...(sendsBody ? { "Content-Type": "application/json" } : {}), ...headers },
			...(sendsBody ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {})
		});
		const text = await response.text();
		let parsedBody = null;
		try {
			parsedBody = JSON.parse(text);
		} catch {
			parsedBody = text;
		}
		return { status: response.status, body: parsedBody, cookie: response.headers.get("set-cookie")?.split(";")[0] };
	}
	const manager = (await request("/auth/login", "POST", { username: "manager", password: "manager123" })).cookie;
	const employee = (await request("/auth/login", "POST", { username: "employee", password: "employee123" })).cookie;
	return { database, request, manager, employee };
}
