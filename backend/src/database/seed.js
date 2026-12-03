import { transaction } from "./database.js";
import { hashPassword } from "../services/authenticationService.js";
import { addDays, localDate, now } from "../services/utilities.js";
import { insertBatch, getItem, recordMovement } from "../services/inventoryService.js";
import { recordManualOrder, receiveDelivery, reconcileRestocks } from "../services/purchaseOrderService.js";

export function seedDatabase(database, { reset = false, initialPlan = "HighYaw", managerUsername = "manager", managerPassword = "manager123", employeeUsername = "employee", employeePassword = "employee123" } = {}) {
	const restaurant = database.prepare("SELECT * FROM restaurants WHERE restaurantId=1").get();
	if (restaurant && !reset) return false;
	const date = localDate();
	const plan = restaurant?.subscriptionPlan || initialPlan;
	transaction(database, () => {
		// Keep account IDs, password hashes and sessions during a manager-confirmed reset.
		for (const tableName of ["customerOrderItems", "customerOrders", "specialBatches", "dailySpecials", "inventoryMovements", "inventoryBatches", "deliveryItems", "deliveries", "purchaseOrderItems", "purchaseOrders", "recipeIngredients", "menuItems", "inventoryItems", "suppliers"]) {
			database.exec(`DELETE FROM ${tableName}`);
		}
		database.prepare("INSERT OR IGNORE INTO restaurants VALUES (1,?,?,?,?)").run("AllYaw Demo Kitchen", "100 Demo Kitchen Lane, Demo City, CA", "America/Los_Angeles", plan);
		database.prepare("UPDATE restaurants SET name=?,shippingAddress=? WHERE restaurantId=1").run("AllYaw Demo Kitchen", "100 Demo Kitchen Lane, Demo City, CA");
		if (!database.prepare("SELECT 1 FROM users LIMIT 1").get()) {
			database.prepare("INSERT INTO users VALUES (1,?,?,'admin')").run(managerUsername, hashPassword(managerPassword));
			database.prepare("INSERT INTO users VALUES (2,?,?,'user')").run(employeeUsername, hashPassword(employeePassword));
		}
		database.prepare("INSERT INTO suppliers VALUES (1,'Demo Food Distribution',2)").run();
		// Quantities below are base units: grams, milliliters and whole pieces.
		// Shelf lives are fictional demonstration assumptions, not safety guidance.
		const ingredients = [
			{ name: "Chicken", category: "Protein", unit: "kg", threshold: 5000, target: 15000, shelfLife: [4, 6], dailyUsage: 1000, batches: [[4000, 5], [2000, 7]] },
			{ name: "Lettuce", category: "Produce", unit: "kg", threshold: 3000, target: 10000, shelfLife: [3, 5], dailyUsage: 2000, batches: [[10000, 2]] },
			{ name: "Tomatoes", category: "Produce", unit: "kg", threshold: 3000, target: 9000, shelfLife: [5, 7], dailyUsage: 700, batches: [[2000, 4], [500, -1]] },
			{ name: "Beef patties", category: "Protein", unit: "kg", threshold: 3000, target: 12000, shelfLife: [4, 6], dailyUsage: 1200, batches: [[9000, 6]] },
			{ name: "Burger buns", category: "Bakery", unit: "each", threshold: 20, target: 100, shelfLife: [5, 7], dailyUsage: 8, batches: [[80, 5]] },
			{ name: "Cheese slices", category: "Dairy", unit: "each", threshold: 20, target: 100, shelfLife: [10, 14], dailyUsage: 6, batches: [[60, 10]] },
			{ name: "Potatoes", category: "Produce", unit: "kg", threshold: 4000, target: 20000, shelfLife: [10, 14], dailyUsage: 2500, batches: [[18000, 12]] },
			{ name: "Dressing", category: "Pantry", unit: "L", threshold: 500, target: 3000, shelfLife: [14, 21], dailyUsage: 200, batches: [[2500, 14]] },
			{ name: "Rice", category: "Pantry", unit: "kg", threshold: 3000, target: 15000, shelfLife: null, dailyUsage: 1000, batches: [[12000, null]] },
			{ name: "Cooking oil", category: "Pantry", unit: "L", threshold: 1000, target: 5000, shelfLife: null, dailyUsage: 250, batches: [[4000, null]] }
		];
		for (const [ingredientIndex, ingredient] of ingredients.entries()) {
			const inventoryItemId = ingredientIndex + 1;
			database.prepare(`INSERT INTO inventoryItems(inventoryItemId,itemName,category,displayUnit,isPerishable,lowStockThreshold,targetStockQuantity,supplierId,defaultShelfLifeMinDays,defaultShelfLifeMaxDays,historyStartDate)
				VALUES (?,?,?,?,?,?,?,1,?,?,?)`).run(inventoryItemId, ingredient.name, ingredient.category, ingredient.unit, ingredient.shelfLife ? 1 : 0, ingredient.threshold, ingredient.target, ingredient.shelfLife?.[0] ?? null, ingredient.shelfLife?.[1] ?? null, addDays(date, -7));
			// Seed seven completed days of known synthetic usage. Opening/receipt records offset prior consumption.
			const historicalQuantity = ingredient.dailyUsage * 7;
			recordMovement(database, { inventoryItemId, movementType: "opening", quantityChange: historicalQuantity, occurredAt: `${addDays(date, -7)}T17:00:00Z`, reason: "Synthetic historical stock" });
			for (let daysAgo = 7; daysAgo > 0; daysAgo--) {
				recordMovement(database, { inventoryItemId, movementType: "sale", quantityChange: -ingredient.dailyUsage, occurredAt: `${addDays(date, -daysAgo)}T20:00:00Z`, reason: "Seeded demonstration usage" });
			}
			for (const [quantity, cutoffDays] of ingredient.batches) {
				const unit = ingredient.unit === "kg" ? "g" : ingredient.unit === "L" ? "mL" : ingredient.unit;
				insertBatch(database, getItem(database, inventoryItemId), { quantity, unit, expirationMethod: cutoffDays === null ? "none" : "known", earliestExpirationDate: cutoffDays === null ? null : addDays(date, cutoffDays) }, 1, "opening");
			}
		}
		const dishes = [
			["Chicken sandwich", "Grilled chicken, fresh vegetables and dressing", 1099, [[1, 200], [5, 1], [2, 30], [3, 40], [8, 15]]],
			["Garden salad", "Fresh greens, tomatoes and house dressing", 1200, [[2, 200], [3, 50], [8, 30]]],
			["Classic cheeseburger", "Beef, melted cheese and vegetables", 1299, [[4, 150], [5, 1], [6, 1], [2, 30], [3, 40]]],
			["French fries", "Golden fries with a little cooking oil", 499, [[7, 250], [10, 20]]],
			["Chicken rice bowl", "Grilled chicken and rice with vegetables", 1399, [[1, 150], [9, 200], [2, 50], [8, 20]]]
		];
		for (const [dishIndex, dish] of dishes.entries()) {
			const [dishName, description, basePriceCents, recipe] = dish;
			const menuItemId = dishIndex + 1;
			database.prepare("INSERT INTO menuItems(menuItemId,dishName,description,basePriceCents) VALUES (?,?,?,?)").run(menuItemId, dishName, description, basePriceCents);
			for (const [inventoryItemId, quantityPerServing] of recipe) database.prepare("INSERT INTO recipeIngredients VALUES (?,?,?)").run(menuItemId, inventoryItemId, quantityPerServing);
		}
	});
	// One incoming order (rice) and one completed order (cheese) for the delivery history.
	recordManualOrder(database, { supplierId: 1, expectedDeliveryAt: `${addDays(date, 2)}T18:00:00Z`, lines: [{ inventoryItemId: 9, quantity: 3, unit: "kg" }], reference: "DEMO-INCOMING-01" }, 1);
	const completedOrder = recordManualOrder(database, { supplierId: 1, expectedDeliveryAt: `${addDays(date, -1)}T18:00:00Z`, lines: [{ inventoryItemId: 6, quantity: 20, unit: "each" }], reference: "DEMO-RECEIVED-01" }, 1);
	const receivedLine = database.prepare("SELECT deliveryItemId FROM deliveryItems WHERE deliveryId=?").get(completedOrder.deliveryId);
	receiveDelivery(database, completedOrder.deliveryId, { lines: [{ deliveryItemId: receivedLine.deliveryItemId, batches: [{ quantity: 20, unit: "each", expirationMethod: "range", earliestExpirationDate: addDays(date, 10), latestExpirationDate: addDays(date, 14) }] }] }, 1);
	reconcileRestocks(database);
	return true;
}
