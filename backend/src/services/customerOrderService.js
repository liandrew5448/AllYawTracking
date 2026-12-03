import { transaction } from "../database/database.js";
import { getItem, inventorySummary, consumeIngredient } from "./inventoryService.js";
import { listMenu } from "./recipeService.js";
import { refreshSpecials } from "./recommendationService.js";
import { now, textValue, integerValue, requireValue } from "./utilities.js";

export function submitCustomerOrder(database, input, actorUserId) {
	refreshSpecials(database);
	return transaction(database, () => {
		const externalOrderId = textValue(input.externalOrderId, "Order event ID");
		const existingOrder = database.prepare("SELECT customerOrderId FROM customerOrders WHERE externalOrderId=?").get(externalOrderId);
		if (existingOrder) return { ...existingOrder, duplicate: true };
		requireValue(Array.isArray(input.lines) && input.lines.length > 0, "Select at least one dish.");
		const menu = new Map(listMenu(database).map(dish => [dish.menuItemId, dish]));
		const ingredientRequirements = new Map();
		const orderLines = input.lines.map(line => {
			const dish = menu.get(Number(line.menuItemId));
			requireValue(dish && dish.recipe.length, "Dish unavailable.");
			const servingQuantity = integerValue(line.servingQuantity, "Servings", 1);
			requireValue(servingQuantity <= 1000, "Maximum 1000 servings per line.");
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
