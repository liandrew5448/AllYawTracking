import { currentPlan, requireHighYaw } from "./purchaseOrderService.js";
import { listMenu } from "./recipeService.js";
import { forecastItem } from "./predictionService.js";
import { listInventory, isUsable } from "./inventoryService.js";
import { localDate, daysBetween, now, requireValue } from "./utilities.js";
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
	const recommendation = specialRecommendations(database).find(dish => dish.menuItemId === menuItemId);
	requireValue(recommendation, "This dish is no longer eligible for a special.", 409);
	if (recommendation.activeSpecialId) return { specialId: recommendation.activeSpecialId };
	return transaction(database, () => {
		const specialId = Number(database.prepare("INSERT INTO dailySpecials(menuItemId,status,activatedAt,activatedBy,businessDate) VALUES (?,'active',?,?,?)").run(menuItemId, now(), actorUserId, localDate()).lastInsertRowid);
		for (const ingredient of recommendation.riskIngredients) database.prepare("INSERT INTO specialBatches VALUES (?,?)").run(specialId, ingredient.batchId);
		return { specialId };
	});
}
