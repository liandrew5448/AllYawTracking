import { transaction } from "../database/database.js";
import { getItem, inventorySummary, consumeIngredient } from "./inventoryService.js";
import { listMenu } from "./recipeService.js";
import { refreshSpecials } from "./recommendationService.js";
import { now, textValue, integerValue, requireValue } from "./utilities.js";

// Total servings per dish, independent of line order or string/number IDs.
function orderSignature(lines) {
	const servingsByDish = new Map();
	for (const line of lines) {
		const { menuItemId, servingQuantity } = line;
		servingsByDish.set(menuItemId, (servingsByDish.get(menuItemId) || 0) + servingQuantity);
	}
	return JSON.stringify([...servingsByDish].sort((firstEntry, secondEntry) => firstEntry[0] - secondEntry[0]));
}

export function submitCustomerOrder(database, input, actorUserId) {
	refreshSpecials(database);
	return transaction(database, () => {
		const externalOrderId = textValue(input.externalOrderId, "Order event ID");
		requireValue(Array.isArray(input.lines) && input.lines.length > 0, "Select at least one dish.");
		const lines = input.lines.map(line => {
			const menuItemId = integerValue(line?.menuItemId, "Dish ID", 1);
			const quantity = line.servingQuantity;
			requireValue(typeof quantity === "number" || typeof quantity === "string", "Servings must be a whole number.");
			const servingQuantity = integerValue(quantity, "Servings", 1);
			requireValue(servingQuantity <= 1000, "Maximum 1000 servings per line.");
			return { menuItemId, servingQuantity };
		});
		const existingOrder = database.prepare("SELECT customerOrderId FROM customerOrders WHERE externalOrderId=?").get(externalOrderId);
		if (existingOrder) {
			// A retry of the same order is safe; a different order reusing the ID must not be silently dropped.
			const storedLines = database.prepare("SELECT menuItemId,servingQuantity FROM customerOrderItems WHERE customerOrderId=?").all(existingOrder.customerOrderId);
			requireValue(orderSignature(lines) === orderSignature(storedLines), "This order event ID was already used for a different order.", 409);
			return { ...existingOrder, duplicate: true };
		}
		const menu = new Map(listMenu(database).map(dish => [dish.menuItemId, dish]));
		const ingredientRequirements = new Map();
		const orderLines = lines.map(({ menuItemId, servingQuantity }) => {
			const dish = menu.get(menuItemId);
			requireValue(dish && dish.recipe.length, "Dish unavailable.");
			for (const ingredient of dish.recipe) {
				const total = (ingredientRequirements.get(ingredient.inventoryItemId) || 0) + ingredient.quantityPerServing * servingQuantity;
				ingredientRequirements.set(ingredient.inventoryItemId, total);
			}
			return { dish, servingQuantity };
		});
		for (const [inventoryItemId, quantity] of ingredientRequirements) {
			const item = getItem(database, inventoryItemId);
			requireValue(inventorySummary(database, item).usableQuantity + 0.000001 >= quantity, `Insufficient usable ${item.itemName}. No ingredients were deducted.`, 409);
		}
		const customerOrderId = Number(database.prepare("INSERT INTO customerOrders(externalOrderId,submittedAt,submittedBy) VALUES (?,?,?)").run(externalOrderId, now(), actorUserId).lastInsertRowid);
		let totalCents = 0;
		for (const { dish, servingQuantity } of orderLines) {
			database.prepare(`INSERT INTO customerOrderItems(customerOrderId,menuItemId,servingQuantity,originalUnitPriceCents,appliedUnitPriceCents,discountPercent,specialId) VALUES (?,?,?,?,?,?,?)`).run(customerOrderId, dish.menuItemId, servingQuantity, dish.basePriceCents, dish.effectivePriceCents, dish.activeSpecialId ? 10 : 0, dish.activeSpecialId);
			totalCents += dish.effectivePriceCents * servingQuantity;
		}
		for (const [inventoryItemId, quantity] of ingredientRequirements) consumeIngredient(database, getItem(database, inventoryItemId), quantity, actorUserId, `Customer order ${customerOrderId}`);
		return { customerOrderId, totalCents, duplicate: false };
	});
}

export function listCustomerOrders(database) {
	return database.prepare("SELECT * FROM customerOrders ORDER BY customerOrderId DESC LIMIT 100").all().map(order => ({ ...order, lines: database.prepare("SELECT customerOrderItems.*,dishName FROM customerOrderItems JOIN menuItems USING(menuItemId) WHERE customerOrderId=?").all(order.customerOrderId) }));
}
