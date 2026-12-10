// Performance benchmark for the endpoints the browser polls every five seconds.
// Uses an isolated in-memory database; never touches data/allyawtracking.sqlite.
// Usage: node scripts/benchmark.js
import { openDatabase } from "../backend/src/database/database.js";
import { seedDatabase } from "../backend/src/database/seed.js";
import { getItem, insertBatch, listInventory, recordMovement } from "../backend/src/services/inventoryService.js";
import { submitCustomerOrder } from "../backend/src/services/customerOrderService.js";
import { dashboard } from "../backend/src/services/dashboardService.js";
import { listMenu } from "../backend/src/services/recipeService.js";
import { listPurchases } from "../backend/src/services/purchaseOrderService.js";
import { reconcileState } from "../backend/src/app.js";
import { addDays, localDate } from "../backend/src/services/utilities.js";

function medianMilliseconds(operation, repetitions = 5) {
	const durations = [];
	for (let repetition = 0; repetition < repetitions; repetition++) {
		const startTime = performance.now();
		operation();
		durations.push(performance.now() - startTime);
	}
	durations.sort((first, second) => first - second);
	return Math.round(durations[Math.floor(repetitions / 2)]);
}

function preparedDatabase() {
	const database = openDatabase(":memory:");
	seedDatabase(database);
	// Large batches so thousands of orders never run out of stock.
	for (let inventoryItemId = 1; inventoryItemId <= 10; inventoryItemId++) {
		const item = getItem(database, inventoryItemId);
		const unit = { kg: "g", L: "mL" }[item.displayUnit] || item.displayUnit;
		insertBatch(database, item, { quantity: 100000000, unit, expirationMethod: item.isPerishable ? "known" : "none", earliestExpirationDate: addDays(localDate(), 20) }, 1);
	}
	return database;
}

function measure(label, database, orderPrefix) {
	let orderNumber = 0;
	const posOrder = medianMilliseconds(() => submitCustomerOrder(database, { externalOrderId: `${orderPrefix}-${orderNumber++}`, lines: [{ menuItemId: 3, servingQuantity: 1 }] }, 2));
	const row = {
		scenario: label,
		movements: database.prepare("SELECT COUNT(*) AS count FROM inventoryMovements").get().count,
		posOrderMs: posOrder,
		dashboardMs: medianMilliseconds(() => dashboard(database)),
		inventoryMs: medianMilliseconds(() => listInventory(database)),
		menuMs: medianMilliseconds(() => listMenu(database)),
		purchaseOrdersMs: medianMilliseconds(() => listPurchases(database)),
		reconcileMs: medianMilliseconds(() => reconcileState(database))
	};
	console.log(JSON.stringify(row));
	return row;
}

const results = [];
// Scenario 1: today's POS traffic grows.
const liveDatabase = preparedDatabase();
let submitted = 0;
for (const orderCount of [0, 1000, 5000]) {
	while (submitted < orderCount) {
		submitCustomerOrder(liveDatabase, { externalOrderId: `load-${submitted}`, lines: [{ menuItemId: 1 + (submitted % 5), servingQuantity: 1 }] }, 2);
		submitted++;
	}
	results.push(measure(`${orderCount} POS orders today`, liveDatabase, `probe-${orderCount}`));
}
// Scenario 2: one year of historical sales (about 100 sale movements per ingredient per day).
const historyDatabase = preparedDatabase();
const insertHistory = () => {
	historyDatabase.exec("BEGIN");
	for (let daysAgo = 365; daysAgo >= 1; daysAgo--) {
		const date = addDays(localDate(), -daysAgo);
		for (let inventoryItemId = 1; inventoryItemId <= 10; inventoryItemId++) {
			for (let saleIndex = 0; saleIndex < 100; saleIndex++) {
				recordMovement(historyDatabase, { inventoryItemId, movementType: "sale", quantityChange: -1, occurredAt: `${date}T${String(15 + (saleIndex % 8)).padStart(2, "0")}:00:00.000Z`, reason: "Benchmark history" });
			}
		}
	}
	historyDatabase.exec("COMMIT");
};
insertHistory();
results.push(measure("365 days of history", historyDatabase, "history"));
console.table(results);
