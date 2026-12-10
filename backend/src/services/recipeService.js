import { transaction } from "../database/database.js";
import { getItem, inventorySummary } from "./inventoryService.js";
import { textValue, integerValue, toBase, requireValue } from "./utilities.js";

export function listMenu(database) {
	return database.prepare("SELECT * FROM menuItems WHERE isArchived=0 ORDER BY dishName").all().map(dish => {
		const recipe = database.prepare(`SELECT recipeIngredients.*,itemName,displayUnit FROM recipeIngredients JOIN inventoryItems USING(inventoryItemId) WHERE menuItemId=?`).all(dish.menuItemId);
		const special = database.prepare("SELECT * FROM dailySpecials WHERE menuItemId=? AND status='active'").get(dish.menuItemId);
		const feasibleServings = recipe.length ? Math.min(...recipe.map(ingredient => Math.floor(inventorySummary(database, getItem(database, ingredient.inventoryItemId)).usableQuantity / ingredient.quantityPerServing))) : 0;
		return { ...dish, recipe, feasibleServings, activeSpecialId: special?.specialId || null, effectivePriceCents: special ? Math.round(dish.basePriceCents * 0.9) : dish.basePriceCents };
	});
}

export function saveRecipe(database, input, menuItemId = null) {
	return transaction(database, () => {
		const dishName = textValue(input.dishName, "Dish name");
		const basePriceCents = integerValue(input.basePriceCents, "Menu price");
		const description = String(input.description || "").slice(0, 500);
		requireValue(Array.isArray(input.recipe) && input.recipe.length > 0, "At least one ingredient is required.");
		const uniqueIngredients = new Set();
		const recipe = input.recipe.map(ingredient => {
			const item = getItem(database, ingredient.inventoryItemId);
			requireValue(!uniqueIngredients.has(item.inventoryItemId), "Combine duplicate recipe ingredients.");
			uniqueIngredients.add(item.inventoryItemId);
			const quantityPerServing = toBase(ingredient.quantity, ingredient.unit || item.displayUnit, item.displayUnit, "Quantity per serving", 0.001);
			requireValue(quantityPerServing > 0, "Recipe quantity must be positive.");
			return { inventoryItemId: item.inventoryItemId, quantityPerServing };
		});
		const duplicate = database.prepare("SELECT menuItemId,isArchived FROM menuItems WHERE dishName=? COLLATE NOCASE").get(dishName);
		// Archived dishes keep their names for order history, so the name stays reserved.
		requireValue(!duplicate || duplicate.menuItemId === menuItemId, duplicate?.isArchived ? "An archived dish already uses that name. Choose a different name." : "A dish with this name already exists.");
		if (menuItemId) {
			requireValue(database.prepare("SELECT 1 FROM menuItems WHERE menuItemId=? AND isArchived=0").get(menuItemId), "Dish not found.", 404);
			database.prepare("UPDATE menuItems SET dishName=?,description=?,basePriceCents=? WHERE menuItemId=?").run(dishName, description, basePriceCents, menuItemId);
			database.prepare("DELETE FROM recipeIngredients WHERE menuItemId=?").run(menuItemId);
		} else {
			menuItemId = Number(database.prepare("INSERT INTO menuItems(dishName,description,basePriceCents) VALUES (?,?,?)").run(dishName, description, basePriceCents).lastInsertRowid);
		}
		for (const ingredient of recipe) database.prepare("INSERT INTO recipeIngredients VALUES (?,?,?)").run(menuItemId, ingredient.inventoryItemId, ingredient.quantityPerServing);
		return { menuItemId };
	});
}

export function archiveRecipe(database, menuItemId) {
	requireValue(database.prepare("UPDATE menuItems SET isArchived=1 WHERE menuItemId=? AND isArchived=0").run(menuItemId).changes, "Dish not found.", 404);
}
