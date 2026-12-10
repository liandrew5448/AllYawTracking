// Stress tests: concurrent HTTP traffic, competing writers on one SQLite file and large histories.
// All databases are isolated (in-memory or a temporary directory).
import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/database/database.js";
import { seedDatabase } from "../src/database/seed.js";
import { getItem, inventorySummary, recordMovement } from "../src/services/inventoryService.js";
import { forecastItem } from "../src/services/predictionService.js";
import { dashboard } from "../src/services/dashboardService.js";
import { reconcileState } from "../src/app.js";
import { addDays, localDate } from "../src/services/utilities.js";
import { startServer } from "./helpers/httpServer.js";

function assertInventoryInvariants(database) {
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM inventoryBatches WHERE remainingQuantity < 0").get().count, 0, "negative batch stock");
	// The ledger must explain every batch: sum of batch-linked movements equals remaining stock.
	const mismatches = database.prepare(`SELECT inventoryBatches.batchId, remainingQuantity, (SELECT SUM(quantityChange) FROM inventoryMovements WHERE inventoryMovements.batchId=inventoryBatches.batchId) AS ledgerQuantity
		FROM inventoryBatches`).all().filter(batch => Math.abs(batch.remainingQuantity - batch.ledgerQuantity) > 0.001);
	assert.deepEqual(mismatches, [], "batch quantities diverged from the movement ledger");
}

test("STRESS: 120 concurrent POS orders against 30 servings of chicken never oversell", async testContext => {
	const { database, request, employee, manager } = await startServer(testContext);
	const responses = await Promise.all(Array.from({ length: 120 }, (unused, orderIndex) => request("/customer-orders", "POST", { externalOrderId: `rush-${orderIndex}`, lines: [{ menuItemId: 1, servingQuantity: 1 }] }, orderIndex % 2 ? employee : manager)));
	const statusCounts = responses.reduce((counts, response) => ({ ...counts, [response.status]: (counts[response.status] || 0) + 1 }), {});
	assert.deepEqual(statusCounts, { 200: 30, 409: 90 });
	assert.equal(inventorySummary(database, getItem(database, 1)).usableQuantity, 0);
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM customerOrders").get().count, 30);
	assertInventoryInvariants(database);
});

test("STRESS: 60 concurrent retries of one POS event create exactly one order", async testContext => {
	const { database, request, employee } = await startServer(testContext);
	const responses = await Promise.all(Array.from({ length: 60 }, () => request("/customer-orders", "POST", { externalOrderId: "double-click", lines: [{ menuItemId: 4, servingQuantity: 2 }] }, employee)));
	assert.ok(responses.every(response => response.status === 200));
	assert.equal(responses.filter(response => response.body.duplicate === false).length, 1);
	assert.equal(new Set(responses.map(response => response.body.customerOrderId)).size, 1);
	assert.equal(inventorySummary(database, getItem(database, 7)).usableQuantity, 18000 - 500);
	assertInventoryInvariants(database);
});

test("STRESS: 40 concurrent approvals of one HighYaw draft submit it exactly once", async testContext => {
	const { database, request, manager } = await startServer(testContext);
	const draft = (await request("/purchase-orders", "GET", {}, manager)).body.find(purchase => purchase.status === "draft");
	const responses = await Promise.all(Array.from({ length: 40 }, () => request(`/purchase-orders/${draft.purchaseOrderId}/approve`, "POST", { revision: draft.revision }, manager)));
	assert.equal(responses.filter(response => response.status === 200).length, 1);
	assert.ok(responses.filter(response => response.status !== 200).every(response => response.status === 409));
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM deliveries WHERE purchaseOrderId=?").get(draft.purchaseOrderId).count, 1);
	// Approval never credits stock (T13).
	assert.equal(inventorySummary(database, getItem(database, 3)).usableQuantity, 2000);
});

test("STRESS: 25 concurrent receipts of one delivery credit stock exactly once", async testContext => {
	const { database, request, manager } = await startServer(testContext, { plan: "LowYaw" });
	const delivery = (await request("/deliveries", "GET", {}, manager)).body.find(record => record.status === "incoming");
	const receipt = { lines: [{ deliveryItemId: delivery.lines[0].deliveryItemId, batches: [{ quantity: 3, unit: "kg", expirationMethod: "none" }] }] };
	const responses = await Promise.all(Array.from({ length: 25 }, () => request(`/deliveries/${delivery.deliveryId}/receive`, "POST", receipt, manager)));
	assert.equal(responses.filter(response => response.status === 200).length, 1);
	assert.equal(responses.filter(response => response.status === 409).length, 24);
	assert.equal(inventorySummary(database, getItem(database, 9)).usableQuantity, 15000);
	assertInventoryInvariants(database);
});

test("STRESS: mixed concurrent traffic (sales, plan switches, approvals, manual orders) keeps invariants", async testContext => {
	const { database, request, manager, employee } = await startServer(testContext);
	const operations = [];
	for (let roundIndex = 0; roundIndex < 25; roundIndex++) {
		operations.push(request("/customer-orders", "POST", { externalOrderId: `mixed-${roundIndex}`, lines: [{ menuItemId: 1 + (roundIndex % 5), servingQuantity: 1 + (roundIndex % 3) }] }, employee));
		operations.push(request("/settings/plan", "POST", { subscriptionPlan: roundIndex % 2 ? "LowYaw" : "HighYaw" }, manager));
		operations.push(request("/purchase-orders", "GET", {}, manager).then(response => {
			const draft = Array.isArray(response.body) && response.body.find(purchase => purchase.status === "draft");
			return draft ? request(`/purchase-orders/${draft.purchaseOrderId}/approve`, "POST", { revision: draft.revision }, manager) : response;
		}));
		operations.push(request("/purchase-orders/manual", "POST", { supplierId: 1, expectedDeliveryAt: `${addDays(localDate(), 2)}T18:00:00Z`, lines: [{ inventoryItemId: 1 + (roundIndex % 10), quantity: 1 }] }, manager));
		operations.push(request("/dashboard", "GET", {}, employee));
	}
	const responses = await Promise.all(operations);
	const serverErrors = responses.filter(response => response.status >= 500);
	assert.deepEqual(serverErrors, [], "no request may fail with a server error");
	assert.ok(responses.every(response => [200, 403, 409].includes(response.status)), JSON.stringify(responses.filter(response => ![200, 403, 409].includes(response.status))));
	assertInventoryInvariants(database);
	assert.ok(database.prepare("SELECT COUNT(*) AS count FROM purchaseOrders WHERE orderType='automatic' AND status IN ('draft','suspended')").get().count <= 1);
	const ordersWithoutDelivery = database.prepare("SELECT COUNT(*) AS count FROM purchaseOrders WHERE status IN ('submitted','received') AND purchaseOrderId NOT IN (SELECT purchaseOrderId FROM deliveries)").get().count;
	assert.equal(ordersWithoutDelivery, 0);
});

test("STRESS: four competing writers on one SQLite file never oversell or double-apply an event", async testContext => {
	const directory = mkdtempSync(join(tmpdir(), "allyaw-stress-"));
	testContext.after(() => rmSync(directory, { recursive: true, force: true }));
	const databasePath = join(directory, "shared.sqlite");
	const database = openDatabase(databasePath);
	seedDatabase(database);
	database.close();
	const workerCount = 4;
	const orderCount = 40;
	const outcomes = await Promise.all(Array.from({ length: workerCount }, (unused, workerIndex) => new Promise((resolve, reject) => {
		const worker = new Worker(new URL("./helpers/orderWorker.js", import.meta.url), { workerData: { databasePath, workerIndex, orderCount } });
		worker.once("message", resolve);
		worker.once("error", reject);
	})));
	const unexpected = outcomes.flatMap(outcome => outcome.unexpected);
	assert.deepEqual(unexpected, [], "SQLite busy/locking errors leaked to callers");
	const verification = openDatabase(databasePath);
	try {
		const sharedOrder = verification.prepare("SELECT customerOrderId FROM customerOrders WHERE externalOrderId='shared-0'").get();
		assert.ok(sharedOrder);
		assert.equal(outcomes.filter(outcome => outcome.sharedOrder?.duplicate === false).length, 1);
		assert.equal(outcomes.filter(outcome => outcome.sharedOrder?.duplicate === true).length, workerCount - 1);
		assert.ok(outcomes.every(outcome => outcome.sharedOrder.customerOrderId === sharedOrder.customerOrderId));
		const sharedDeduction = verification.prepare("SELECT SUM(quantityChange) AS quantity FROM inventoryMovements WHERE inventoryItemId=1 AND movementType='sale' AND reference=?").get(`Customer order ${sharedOrder.customerOrderId}`);
		assert.equal(sharedDeduction.quantity, -200);
		const totalAccepted = outcomes.reduce((total, outcome) => total + outcome.accepted, 0);
		assert.equal(totalAccepted, 30, "exactly 30 sandwiches fit the seeded chicken");
		assert.equal(verification.prepare("SELECT COUNT(*) AS count FROM customerOrders").get().count, 30);
		assert.equal(inventorySummary(verification, getItem(verification, 1)).usableQuantity, 0);
		assertInventoryInvariants(verification);
	} finally {
		// Windows cannot delete the temporary folder while the SQLite file is open.
		verification.close();
	}
});

test("STRESS: one year of history keeps forecasts correct and polling endpoints fast", testContext => {
	const database = openDatabase(":memory:");
	testContext.after(() => database.close());
	seedDatabase(database);
	database.exec("BEGIN");
	for (let daysAgo = 365; daysAgo >= 8; daysAgo--) {
		const date = addDays(localDate(), -daysAgo);
		for (let inventoryItemId = 1; inventoryItemId <= 10; inventoryItemId++) {
			for (let saleIndex = 0; saleIndex < 20; saleIndex++) {
				recordMovement(database, { inventoryItemId, movementType: "sale", quantityChange: -5, occurredAt: `${date}T${String(15 + (saleIndex % 8)).padStart(2, "0")}:00:00.000Z` });
			}
		}
	}
	database.exec("COMMIT");
	// Only the trailing seven completed days count: old history must not change the seeded average.
	assert.equal(forecastItem(database, 1).averageDailyUsage, 1000);
	assert.equal(forecastItem(database, 1).observedDays, 7);
	let startTime = performance.now();
	dashboard(database);
	const dashboardMilliseconds = performance.now() - startTime;
	startTime = performance.now();
	reconcileState(database);
	const reconcileMilliseconds = performance.now() - startTime;
	// Generous ceilings; before the fix these took roughly 2.5 s and 0.4 s at this size.
	assert.ok(dashboardMilliseconds < 750, `dashboard took ${Math.round(dashboardMilliseconds)} ms`);
	assert.ok(reconcileMilliseconds < 150, `periodic reconcile took ${Math.round(reconcileMilliseconds)} ms`);
});
