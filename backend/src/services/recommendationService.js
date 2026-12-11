import { currentPlan, requireHighYaw } from "./purchaseOrderService.js";
import { listMenu, saveRecipe } from "./recipeService.js";
import { forecastItem } from "./predictionService.js";
import { listInventory, listBatches, isUsable } from "./inventoryService.js";
import { localDate, daysBetween, now, requireValue, fail } from "./utilities.js";
import { transaction } from "../database/database.js";

export function deactivateSpecial(database, specialId, reason = "Manager deactivated") {
	database.prepare("UPDATE dailySpecials SET status='inactive',deactivatedAt=?,deactivationReason=? WHERE specialId=? AND status='active'").run(now(), reason, specialId);
}

export function refreshSpecials(database) {
	const plan = currentPlan(database);
	const date = localDate();
	const menu = new Map(listMenu(database).map(dish => [dish.menuItemId, dish]));
	for (const special of database.prepare("SELECT * FROM dailySpecials WHERE status='active'").all()) {
		const dish = menu.get(special.menuItemId);
		const batches = database.prepare("SELECT inventoryBatches.* FROM specialBatches JOIN inventoryBatches USING(batchId) WHERE specialId=?").all(special.specialId);
		const hasRelevantBatch = dish && batches.some(batch => isUsable(batch, date) && dish.recipe.some(ingredient => ingredient.inventoryItemId === batch.inventoryItemId));
		if (plan !== "HighYaw" || date !== special.businessDate || !dish || dish.feasibleServings < 1 || !hasRelevantBatch) deactivateSpecial(database, special.specialId, "Plan, date, stock or recipe no longer eligible");
	}
}

export function specialRecommendations(database) {
	requireHighYaw(database);
	refreshSpecials(database);
	const date = localDate();
	const forecasts = new Map(listInventory(database).map(item => [item.inventoryItemId, forecastItem(database, item.inventoryItemId)]));
	const recommendations = [];
	for (const dish of listMenu(database)) {
		if (dish.feasibleServings < 1) continue;
		const riskIngredients = [];
		for (const ingredient of dish.recipe) {
			const forecast = forecasts.get(ingredient.inventoryItemId);
			let remainingDemand = dish.feasibleServings * ingredient.quantityPerServing;
			for (const batch of forecast.batches.filter(batch => isUsable(batch, date))) {
				const reachableQuantity = Math.min(batch.remainingQuantity, remainingDemand);
				remainingDemand -= reachableQuantity;
				const risk = forecast.predictedWaste.find(waste => waste.batchId === batch.batchId);
				if (!risk || daysBetween(date, risk.effectiveExpirationDate) > 2 || reachableQuantity <= 0) continue;
				const potentialUse = Math.min(reachableQuantity, risk.quantity);
				riskIngredients.push({ inventoryItemId: ingredient.inventoryItemId, itemName: ingredient.itemName, displayUnit: ingredient.displayUnit, batchId: batch.batchId, cutoff: risk.effectiveExpirationDate, predictedWaste: risk.quantity, potentialUse, score: potentialUse / risk.quantity / Math.max(1, daysBetween(date, risk.effectiveExpirationDate)) });
			}
		}
		if (riskIngredients.length) recommendations.push({ ...dish, riskIngredients, discountedPriceCents: Math.round(dish.basePriceCents * 0.9), score: riskIngredients.reduce((total, ingredient) => total + ingredient.score, 0) });
	}
	return recommendations.sort((firstDish, secondDish) => secondDish.score - firstDish.score);
}

export function activateSpecial(database, menuItemId, actorUserId) {
	requireHighYaw(database);
	refreshSpecials(database);
	const date = localDate();
	const recommendation = specialRecommendations(database).find(dish => dish.menuItemId === menuItemId);
	const dish = recommendation || listMenu(database).find(item => item.menuItemId === menuItemId);
	requireValue(dish && dish.feasibleServings >= 1, "This dish does not have enough usable stock for a special.", 409);
	if (dish.activeSpecialId) return { specialId: dish.activeSpecialId };

	// Link either the rule-based risk batches or all currently usable batches for the dish's ingredients
	const batchIds = recommendation
		? [...new Set(recommendation.riskIngredients.map(i => i.batchId))]
		: [...new Set(
			dish.recipe.flatMap(ingredient =>
				listBatches(database, ingredient.inventoryItemId)
					.filter(batch => isUsable(batch, date))
					.map(batch => batch.batchId)
			)
		)];

	requireValue(batchIds.length > 0, "No usable ingredient batches are available for this special.", 409);

	return transaction(database, () => {
		const specialId = Number(database.prepare("INSERT INTO dailySpecials(menuItemId,status,activatedAt,activatedBy,businessDate) VALUES (?,'active',?,?,?)").run(menuItemId, now(), actorUserId, date).lastInsertRowid);
		for (const batchId of batchIds) database.prepare("INSERT INTO specialBatches VALUES (?,?)").run(specialId, batchId);
		return { specialId };
	});
}

export function activateCustomSpecial(database, { dishName, description, basePriceCents, ingredients }, userId) {
	if (!dishName || typeof dishName !== "string" || !dishName.trim()) {
		fail("Dish name is required.");
	}
	if (!Array.isArray(ingredients) || !ingredients.length) {
		fail("At least one valid inventory ingredient is required to activate a custom special.");
	}

	const merged = new Map();
	for (const ing of ingredients) {
		const id = Number(ing.inventoryItemId);
		const qty = Number(ing.quantityPerServing);
		if (!id || !(qty > 0)) continue;
		const existing = merged.get(id);
		merged.set(id, {
			inventoryItemId: id,
			quantity: (existing?.quantity || 0) + qty,
			unit: ing.unit || existing?.unit,
		});
	}

	if (merged.size === 0) {
		fail("At least one valid ingredient quantity is required.");
	}

	const existingDish = database
		.prepare("SELECT menuItemId FROM menuItems WHERE dishName = ? COLLATE NOCASE")
		.get(dishName.trim());

	let menuItemId = existingDish?.menuItemId;

	if (!menuItemId) {
		const created = saveRecipe(database, {
			dishName: dishName.trim(),
			description: description || "AI-recommended chef daily special.",
			basePriceCents: Math.round(Number(basePriceCents) || 1200),
			recipe: [...merged.values()],
		});
		menuItemId = created.menuItemId;
	}

	return activateSpecial(database, menuItemId, userId);
}