import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { openDatabase } from "../src/database/database.js";
import { seedDatabase } from "../src/database/seed.js";
import { addDays, localDate } from "../src/services/utilities.js";

// These integration tests require npm install. The pure service suite does not.
let createApp;
try {
	({ createApp } = await import("../src/app.js"));
} catch (error) {
	if (error.code !== "ERR_MODULE_NOT_FOUND" || !error.message.includes("express")) throw error;
}

test("HTTP API: login, role and plan protection, reset, POS, manual delivery", { skip: !createApp && "Install Express with npm install to run HTTP tests." }, async testContext => {
	const database = openDatabase(":memory:");
	seedDatabase(database);
	const server = createApp(database).listen(0, "127.0.0.1");
	await once(server, "listening");
	testContext.after(async () => { await new Promise(resolve => server.close(resolve)); database.close(); });
	const origin = `http://127.0.0.1:${server.address().port}/api`;
	async function request(path, method = "GET", body = {}, cookie = "") {
		const response = await fetch(`${origin}${path}`, { method, headers: { Cookie: cookie, ...(method === "GET" ? {} : { "Content-Type": "application/json" }) }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
		return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
	}
	assert.equal((await request("/inventory")).status, 401);
	const manager = await request("/auth/login", "POST", { username: "manager", password: "manager123" });
	const employee = await request("/auth/login", "POST", { username: "employee", password: "employee123" });
	assert.equal(manager.status, 200);
	assert.equal(employee.body.user.role, "user");
	for (const [path, method] of [["/inventory", "POST"], ["/purchase-orders/3/approve", "POST"], ["/deliveries/1/receive", "POST"], ["/settings/plan", "POST"], ["/settings/reset", "POST"], ["/specials/activate", "POST"]]) {
		assert.equal((await request(path, method, {}, employee.cookie)).status, 403);
	}
	assert.equal((await request("/customer-orders", "POST", { externalOrderId: "http-sale", lines: [{ menuItemId: 1, servingQuantity: 10 }] }, employee.cookie)).status, 200);
	const inventory = await request("/inventory", "GET", {}, manager.cookie);
	assert.equal(inventory.body.find(item => item.inventoryItemId === 1).usableQuantity, 4000);
	assert.equal((await request("/settings/plan", "POST", { subscriptionPlan: "LowYaw" }, manager.cookie)).status, 200);
	assert.equal((await request("/specials", "GET", {}, manager.cookie)).status, 403);
	assert.equal((await request("/purchase-orders/3/approve", "POST", {}, manager.cookie)).status, 403);
	const manual = await request("/purchase-orders/manual", "POST", { supplierId: 1, expectedDeliveryAt: `${addDays(localDate(), 1)}T18:00:00Z`, lines: [{ inventoryItemId: 1, quantity: 8, unit: "kg" }] }, manager.cookie);
	assert.equal(manual.status, 200);
	assert.equal((await request("/inventory/1", "GET", {}, manager.cookie)).body.usableQuantity, 4000);
	const delivery = (await request("/deliveries", "GET", {}, manager.cookie)).body.find(record => record.deliveryId === manual.body.deliveryId);
	const receipt = { lines: [{ deliveryItemId: delivery.lines[0].deliveryItemId, batches: [{ quantity: 8, unit: "kg", expirationMethod: "range" }] }] };
	assert.equal((await request(`/deliveries/${delivery.deliveryId}/receive`, "POST", receipt, manager.cookie)).status, 200);
	assert.equal((await request("/inventory/1", "GET", {}, manager.cookie)).body.usableQuantity, 12000);
	assert.equal((await request("/settings/reset", "POST", {}, manager.cookie)).status, 400);
	assert.equal((await request("/settings/reset", "POST", { confirmation: "RESET" }, manager.cookie)).status, 200);
	assert.equal((await request("/inventory/1", "GET", {}, manager.cookie)).body.usableQuantity, 6000);
	assert.equal((await request("/auth/logout", "POST", {}, manager.cookie)).status, 200);
	assert.equal((await request("/auth/session", "GET", {}, manager.cookie)).status, 401);
});
