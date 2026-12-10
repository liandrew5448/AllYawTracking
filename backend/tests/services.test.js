import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/database/database.js";
import { seedDatabase } from "../src/database/seed.js";
import { login, logout, sessionUser } from "../src/services/authenticationService.js";
import { createItem, updateItem, archiveItem, getItem, inventorySummary, insertBatch, adjustBatch } from "../src/services/inventoryService.js";
import { listMenu, saveRecipe, archiveRecipe } from "../src/services/recipeService.js";
import { submitCustomerOrder, listCustomerOrders } from "../src/services/customerOrderService.js";
import { forecastItem, simulateForecast, usageHistory } from "../src/services/predictionService.js";
import { approveDraft, cancelDraft, editDraft, listPurchases, listDeliveries, recommendedRestocks, reconcileRestocks, recordManualOrder, receiveDelivery, switchPlan, currentPlan } from "../src/services/purchaseOrderService.js";
import { specialRecommendations, activateSpecial, refreshSpecials } from "../src/services/recommendationService.js";
import { dashboard } from "../src/services/dashboardService.js";
import { addDays, localDate, toBase } from "../src/services/utilities.js";

function seededDatabase(testContext, plan = "HighYaw") {
	const database = openDatabase(":memory:");
	seedDatabase(database, { initialPlan: plan });
	testContext.after(() => database.close());
	return database;
}
function quantity(database, inventoryItemId) {
	return inventorySummary(database, getItem(database, inventoryItemId)).usableQuantity;
}
function draft(database) {
	return listPurchases(database).find(order => order.status === "draft");
}
function sellSandwiches(database, servings = 10, externalOrderId = "test-sandwiches") {
	return submitCustomerOrder(database, { externalOrderId, lines: [{ menuItemId: 1, servingQuantity: servings }] }, 2);
}
function receiveAll(database, deliveryId, quantityOverrides = {}, discrepancyNote = "") {
	const delivery = listDeliveries(database).find(record => record.deliveryId === deliveryId);
	const lines = delivery.lines.map(line => ({ deliveryItemId: line.deliveryItemId, batches: [{ quantity: quantityOverrides[line.inventoryItemId] ?? line.requestedQuantity, unit: { kg: "g", L: "mL" }[line.displayUnit] || line.displayUnit, expirationMethod: line.isPerishable ? "range" : "none" }] }));
	return receiveDelivery(database, deliveryId, { lines, discrepancyNote }, 1);
}

test("T01: seeded logins use hashed credentials; logout invalidates sessions", async testContext => {
	const database = seededDatabase(testContext);
	const pendingLogins = [
		login(database, { username: "manager", password: "manager123" }),
		login(database, { username: "employee", password: "employee123" })
	];
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sessions").get().count, 0, "verification yields before creating sessions");
	const [manager, employee] = await Promise.all(pendingLogins);
	assert.equal(manager.user.role, "admin");
	assert.equal(employee.user.role, "user");
	assert.equal(sessionUser(database, manager.token).username, "manager");
	assert.notEqual(database.prepare("SELECT passwordHash FROM users WHERE userId=1").get().passwordHash, "manager123");
	await assert.rejects(login(database, { username: "manager", password: "wrong" }), { status: 401 });
	logout(database, manager.token);
	assert.equal(sessionUser(database, manager.token), null);
	assert.equal(sessionUser(database, employee.token).role, "user");
});

test("T04/T05: inventory CRUD, compatible conversions, archival constraints", testContext => {
	const database = seededDatabase(testContext);
	const input = { itemName: "Flour", category: "Pantry", displayUnit: "kg", isPerishable: false, supplierId: 1, lowStockThreshold: 1, targetStockQuantity: 5, initialBatch: { quantity: 2, unit: "kg", expirationMethod: "none" } };
	const item = createItem(database, input, 1);
	assert.equal(item.usableQuantity, 2000);
	assert.equal(item.lowStockThreshold, 1000);
	assert.equal(toBase(1.5, "L", "mL"), 1500);
	assert.throws(() => toBase(2, "L", "kg"), /Incompatible/);
	assert.throws(() => toBase(1.5, "each", "each"), /whole/);
	const updated = updateItem(database, item.inventoryItemId, { ...input, itemName: "Bread flour", lowStockThreshold: 2 });
	assert.equal(updated.itemName, "Bread flour");
	assert.equal(updated.lowStockThreshold, 2000);
	assert.throws(() => archiveItem(database, item.inventoryItemId), /remaining stock/);
	adjustBatch(database, item.inventoryItemId, item.batches[0].batchId, { quantity: 0, unit: "kg", reason: "Demo disposal", movementType: "waste" }, 1);
	archiveItem(database, item.inventoryItemId);
	assert.throws(() => getItem(database, item.inventoryItemId), { status: 404 });
	assert.ok(database.prepare("SELECT 1 FROM inventoryMovements WHERE inventoryItemId=?").get(item.inventoryItemId));
});

test("T06/T07/T08/T09: FEFO, multi-dish deductions, atomic rollback and duplicate events", testContext => {
	const database = seededDatabase(testContext);
	const firstResult = sellSandwiches(database);
	assert.equal(quantity(database, 1), 4000);
	const chicken = inventorySummary(database, getItem(database, 1));
	assert.equal(chicken.batches[0].remainingQuantity, 2000);
	assert.equal(chicken.batches[1].remainingQuantity, 2000);
	assert.equal(quantity(database, 3), 1600);
	assert.equal(inventorySummary(database, getItem(database, 3)).expiredQuantity, 500);
	assert.equal(sellSandwiches(database).duplicate, true);
	assert.equal(quantity(database, 1), 4000);
	assert.throws(() => sellSandwiches(database, 21, "impossible"), { status: 409 });
	assert.equal(quantity(database, 1), 4000);
	assert.equal(listCustomerOrders(database).length, 1);
	const lettuceBefore = quantity(database, 2);
	submitCustomerOrder(database, { externalOrderId: "multi-dish", lines: [{ menuItemId: 1, servingQuantity: 2 }, { menuItemId: 2, servingQuantity: 1 }] }, 2);
	assert.equal(quantity(database, 2), lettuceBefore - 260);
	assert.equal(firstResult.totalCents, 10990);
});

test("T10/T11/T22: trailing seven days, expiration-aware horizon, known zero and missing history", testContext => {
	const database = seededDatabase(testContext);
	const forecast = forecastItem(database, 2);
	assert.equal(forecast.averageDailyUsage, 2000);
	assert.equal(forecast.observedDays, 7);
	assert.equal(forecast.predictedWasteQuantity, 6000);
	assert.deepEqual(forecast.horizons.map(point => point.day), [1, 2, 3, 7, 15, 30]);
	assert.equal(forecast.horizons[0].predictedQuantity, 8000);
	assert.equal(forecast.horizons[1].predictedQuantity, 0);
	assert.equal(forecastItem(database, 9).horizons[2].predictedQuantity, 12000);
	assert.equal(forecastItem(database, 9).horizons[2].baselineQuantity, 9000);
	const simulation = simulateForecast([{ batchId: 1, remainingQuantity: 10, effectiveExpirationDate: null }], 2, localDate(), [], 7);
	assert.equal(simulation.projections[6].predictedQuantity, 0);
	assert.equal(simulation.projections[6].unmetDemand, 4);
	const date = localDate();
	const multiple = simulateForecast([{ batchId: 1, remainingQuantity: 5, effectiveExpirationDate: addDays(date, 1) }, { batchId: 2, remainingQuantity: 5, effectiveExpirationDate: addDays(date, 2) }], 2, date, [], 2);
	assert.deepEqual(multiple.predictedWaste.map(batch => batch.quantity), [3, 3]);
	const newItem = createItem(database, { itemName: "New ingredient", displayUnit: "each", supplierId: 1, lowStockThreshold: 0, targetStockQuantity: 2, isPerishable: true, initialBatch: { quantity: 2, expirationMethod: "known", earliestExpirationDate: addDays(date, 1) } }, 1);
	assert.equal(forecastItem(database, newItem.inventoryItemId).predictedWasteQuantity, null);
	database.prepare("UPDATE inventoryItems SET historyStartDate=? WHERE inventoryItemId=?").run(addDays(date, -7), newItem.inventoryItemId);
	assert.equal(forecastItem(database, newItem.inventoryItemId).predictedWasteQuantity, 2);
});

test("T12/T13/T15/T26/T27: threshold crossing creates a bulk draft; approval and actual receipt are distinct", testContext => {
	const database = seededDatabase(testContext);
	assert.equal(draft(database).lines.length, 1);
	sellSandwiches(database);
	reconcileRestocks(database);
	const order = draft(database);
	assert.ok(order.lines.length >= 2);
	assert.equal(order.lines.find(line => line.inventoryItemId === 1).requestedQuantity, 11000);
	reconcileRestocks(database);
	assert.equal(listPurchases(database).filter(purchase => purchase.status === "draft").length, 1);
	editDraft(database, order.purchaseOrderId, { expectedDeliveryAt: order.expectedDeliveryAt, lines: order.lines.map(line => ({ inventoryItemId: line.inventoryItemId, quantity: line.requestedQuantity / 1000, unit: "kg" })) });
	const approval = approveDraft(database, order.purchaseOrderId, 1);
	assert.equal(quantity(database, 1), 4000);
	assert.throws(() => approveDraft(database, order.purchaseOrderId, 1), { status: 409 });
	reconcileRestocks(database);
	assert.equal(recommendedRestocks(database).find(line => line.inventoryItemId === 1).recommendedQuantity, 0);
	assert.equal(draft(database), undefined);
	assert.throws(() => receiveAll(database, approval.deliveryId, { 1: 10000 }), /discrepancy/);
	assert.equal(quantity(database, 1), 4000);
	receiveAll(database, approval.deliveryId, { 1: 10000 }, "Supplier shorted one kilogram");
	assert.equal(quantity(database, 1), 14000);
	assert.throws(() => receiveAll(database, approval.deliveryId), { status: 409 });
	assert.equal(quantity(database, 1), 14000);
});

test("T03/T14/T28: LowYaw recommendations and external manual orders retain actual arrival and quantity", testContext => {
	const database = seededDatabase(testContext, "LowYaw");
	sellSandwiches(database);
	reconcileRestocks(database);
	assert.equal(draft(database), undefined);
	assert.equal(recommendedRestocks(database).find(line => line.inventoryItemId === 1).recommendedQuantity, 11000);
	assert.throws(() => specialRecommendations(database), { status: 403 });
	const arrival = `${addDays(localDate(), 1)}T19:30:00.000Z`;
	const order = recordManualOrder(database, { supplierId: 1, expectedDeliveryAt: arrival, lines: [{ inventoryItemId: 1, quantity: 8, unit: "kg" }], reference: "EXTERNAL-8KG" }, 1);
	assert.equal(quantity(database, 1), 4000);
	const forecast = forecastItem(database, 1);
	assert.equal(forecast.arrivals.find(record => record.deliveryId === order.deliveryId).quantity, 8000);
	assert.equal(forecast.arrivals.find(record => record.deliveryId === order.deliveryId).expectedArrivalAt, arrival);
	receiveAll(database, order.deliveryId);
	assert.equal(quantity(database, 1), 12000);
});

test("T16/T24: HighYaw active 10% special is enforced at POS; history and downgrade", testContext => {
	const database = seededDatabase(testContext);
	assert.ok(specialRecommendations(database).some(dish => dish.menuItemId === 2));
	const special = activateSpecial(database, 2, 1);
	assert.equal(listMenu(database).find(dish => dish.menuItemId === 2).effectivePriceCents, 1080);
	const result = submitCustomerOrder(database, { externalOrderId: "discounted-salad", lines: [{ menuItemId: 2, servingQuantity: 2 }] }, 2);
	assert.equal(result.totalCents, 2160);
	switchPlan(database, "LowYaw");
	assert.equal(listMenu(database).find(dish => dish.menuItemId === 2).effectivePriceCents, 1200);
	assert.equal(listCustomerOrders(database)[0].lines[0].appliedUnitPriceCents, 1080);
	assert.equal(database.prepare("SELECT status FROM dailySpecials WHERE specialId=?").get(special.specialId).status, "inactive");
	switchPlan(database, "HighYaw");
	assert.equal(listMenu(database).find(dish => dish.menuItemId === 2).effectivePriceCents, 1200);
	activateSpecial(database, 2, 1);
	archiveRecipe(database, 2);
	refreshSpecials(database);
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM dailySpecials WHERE status='active'").get().count, 0);
});

test("T21: known and range expiration, verified defaults, existing dates unchanged", testContext => {
	const database = seededDatabase(testContext);
	const chicken = getItem(database, 1);
	const batchId = insertBatch(database, chicken, { quantity: 1, unit: "kg", expirationMethod: "range" }, 1);
	const batch = database.prepare("SELECT * FROM inventoryBatches WHERE batchId=?").get(batchId);
	assert.equal(batch.effectiveExpirationDate, addDays(localDate(), 4));
	assert.equal(batch.latestExpirationDate, addDays(localDate(), 6));
	assert.throws(() => insertBatch(database, chicken, { quantity: 1, unit: "kg", expirationMethod: "range", earliestExpirationDate: addDays(localDate(), 8), latestExpirationDate: addDays(localDate(), 5) }), /Earliest/);
	updateItem(database, 1, { ...chicken, lowStockThreshold: 5, targetStockQuantity: 15, defaultShelfLifeMinDays: 7, defaultShelfLifeMaxDays: 9 });
	assert.equal(database.prepare("SELECT effectiveExpirationDate FROM inventoryBatches WHERE batchId=?").get(batchId).effectiveExpirationDate, batch.effectiveExpirationDate);
});

test("T23: plan switch suspends drafts without deleting stock; preserves edited drafts; cancellation suppression", testContext => {
	const database = seededDatabase(testContext);
	const order = draft(database);
	editDraft(database, order.purchaseOrderId, { expectedDeliveryAt: order.expectedDeliveryAt, lines: [{ inventoryItemId: 3, quantity: 6, unit: "kg" }] });
	switchPlan(database, "LowYaw");
	assert.equal(draft(database), undefined);
	assert.throws(() => approveDraft(database, order.purchaseOrderId, 1), { status: 403 });
	assert.equal(quantity(database, 1), 6000);
	switchPlan(database, "HighYaw");
	assert.equal(draft(database).purchaseOrderId, order.purchaseOrderId);
	assert.equal(draft(database).lines[0].requestedQuantity, 6000);
	cancelDraft(database, order.purchaseOrderId);
	reconcileRestocks(database);
	assert.equal(draft(database), undefined);
	reconcileRestocks(database, true);
	assert.ok(draft(database));
});

test("T17: dashboard alert counts change after sale and restock", testContext => {
	const database = seededDatabase(testContext);
	const before = dashboard(database);
	assert.equal(before.metrics.lowStock, 1);
	sellSandwiches(database);
	reconcileRestocks(database);
	assert.equal(dashboard(database).metrics.lowStock, 2);
	assert.equal(dashboard(database).metrics.pending, 1);
});

test("T18/T19: on-disk persistence, ordinary restart and reset preserve plan and sessions", async testContext => {
	const directory = mkdtempSync(join(tmpdir(), "allyaw-test-"));
	testContext.after(() => rmSync(directory, { recursive: true, force: true }));
	const path = join(directory, "demo.sqlite");
	let database = openDatabase(path);
	seedDatabase(database);
	const manager = await login(database, { username: "manager", password: "manager123" });
	sellSandwiches(database);
	switchPlan(database, "LowYaw");
	database.close();
	database = openDatabase(path);
	assert.equal(seedDatabase(database), false);
	assert.equal(currentPlan(database), "LowYaw");
	assert.equal(quantity(database, 1), 4000);
	assert.equal(sessionUser(database, manager.token).role, "admin");
	seedDatabase(database, { reset: true });
	assert.equal(quantity(database, 1), 6000);
	assert.equal(currentPlan(database), "LowYaw");
	assert.equal(sessionUser(database, manager.token).role, "admin");
	database.close();
});

test("Recipe creation and revision validate quantities and preserve sale history", testContext => {
	const database = seededDatabase(testContext);
	const created = saveRecipe(database, { dishName: "Rice side", description: "Plain rice", basePriceCents: 400, recipe: [{ inventoryItemId: 9, quantity: 0.2, unit: "kg" }] });
	submitCustomerOrder(database, { externalOrderId: "rice-side", lines: [{ menuItemId: created.menuItemId, servingQuantity: 2 }] }, 2);
	assert.equal(quantity(database, 9), 11600);
	saveRecipe(database, { dishName: "Rice side", basePriceCents: 450, recipe: [{ inventoryItemId: 9, quantity: 300, unit: "g" }] }, created.menuItemId);
	assert.equal(listCustomerOrders(database)[0].lines[0].appliedUnitPriceCents, 400);
	assert.throws(() => archiveItem(database, 9), /active recipes/);
});
