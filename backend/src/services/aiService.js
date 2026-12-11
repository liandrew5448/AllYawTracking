// backend/src/services/aiService.js
import { GoogleGenAI, Type } from "@google/genai";
import { listInventory } from "./inventoryService.js";
import { listMenu } from "./recipeService.js";
import { getSettings } from "./settingsService.js";
import { localDate, addDays } from "./utilities.js";

let aiClient = null;

function getGeminiClient() {
	if (!aiClient) {
		if (!process.env.GEMINI_API_KEY) {
			throw new Error("GEMINI_API_KEY is missing from your .env file.");
		}
		aiClient = new GoogleGenAI({
			apiKey: process.env.GEMINI_API_KEY,
		});
	}
	return aiClient;
}

export async function generateAIResponse({ prompt, contextData }) {
	if (process.env.MOCK_AI === "true") {
		return {
			reply: "[MOCK AI RESPONSE] Stress test mode active.",
			mocked: true,
		};
	}

	const ai = getGeminiClient();

	const fullPrompt = contextData
		? `Context Data:\n${JSON.stringify(contextData)}\n\nRequest: ${prompt}`
		: prompt;

	const response = await ai.models.generateContent({
		model: "gemini-3.5-flash-lite",
		contents: fullPrompt,
		config: {
			systemInstruction:
				"You are an AI assistant for an inventory, ordering, and forecasting system. Give concise, actionable answers based on the provided data.",
			temperature: 0.3,
		},
	});

	return {
		reply: response.text,
		mocked: false,
	};
}

export async function generateAIDailySpecials(database, { daysThreshold = 3, count = 3 } = {}) {
	if (process.env.MOCK_AI === "true") {
		return {
			cuisineDetected: "Mock Cuisine",
			expiringIngredientsCount: 1,
			specials: [
				{
					dishName: "[MOCK] Chef's Expiring-Stock Special",
					description: "Stress test mock special using expiring inventory.",
					isExistingMenuItem: false,
					menuItemId: null,
					expiringIngredientsUsed: [{ itemName: "Sample Ingredient", quantityPerServing: 1, unit: "each" }],
					otherInventoryUsed: [],
					reasoning: "Mock response for load testing.",
				},
			],
			mocked: true,
		};
	}

	const today = localDate();
	const cutoffDate = addDays(today, daysThreshold);

	// 1. Fetch live restaurant settings, inventory (with batches), and menu/recipes
	const { restaurant } = getSettings(database);
	const inventory = listInventory(database);
	const menu = listMenu(database);

	// 2. Find usable inventory items with batches expiring on or before cutoffDate
	const expiringIngredients = inventory
		.map(item => {
			const expiringBatches = item.batches.filter(
				batch =>
					batch.remainingQuantity > 0 &&
					batch.effectiveExpirationDate &&
					batch.effectiveExpirationDate > today &&
					batch.effectiveExpirationDate <= cutoffDate
			);
			const expiringQuantity = expiringBatches.reduce((sum, b) => sum + b.remainingQuantity, 0);
			return {
				inventoryItemId: item.inventoryItemId,
				itemName: item.itemName,
				category: item.category,
				displayUnit: item.displayUnit,
				expiringQuantity,
				nearestExpirationDate: expiringBatches[0]?.effectiveExpirationDate || null,
				totalUsableQuantity: item.usableQuantity,
			};
		})
		.filter(item => item.expiringQuantity > 0);

	if (expiringIngredients.length === 0) {
		return {
			cuisineDetected: "N/A",
			expiringIngredientsCount: 0,
			specials: [],
			message: `No ingredients expiring within the next ${daysThreshold} day(s).`,
			mocked: false,
		};
	}

	// 3. Build compact context for Gemini (cuisine inference + expiring items + available pantry)
	const compactMenu = menu.map(dish => ({
		menuItemId: dish.menuItemId,
		dishName: dish.dishName,
		description: dish.description,
		basePriceCents: dish.basePriceCents,
		feasibleServings: dish.feasibleServings,
		activeSpecialId: dish.activeSpecialId,
		ingredients: dish.recipe.map(r => ({
			inventoryItemId: r.inventoryItemId,
			itemName: r.itemName,
			quantityPerServing: r.quantityPerServing,
			unit: r.displayUnit,
		})),
	}));

	const availablePantry = inventory
		.filter(item => item.usableQuantity > 0)
		.map(item => ({
			inventoryItemId: item.inventoryItemId,
			itemName: item.itemName,
			category: item.category,
			usableQuantity: item.usableQuantity,
			unit: item.displayUnit,
		}));

	const ai = getGeminiClient();

	const payload = {
		restaurantName: restaurant?.name || "Restaurant",
		expiringIngredients,
		existingMenu: compactMenu,
		availablePantry,
	};

	const ingredientUsageSchema = {
		type: Type.OBJECT,
		properties: {
			itemName: { type: Type.STRING },
			quantityPerServing: { type: Type.NUMBER },
			unit: { type: Type.STRING },
		},
		required: ["itemName", "quantityPerServing", "unit"],
	};

	const response = await ai.models.generateContent({
		model: "gemini-3.5-flash-lite",
		contents: `Recommend ${count} Daily Specials based on this restaurant's expiring ingredients, pantry, and menu:\n${JSON.stringify(payload)}`,
		config: {
			systemInstruction: `You are an executive chef and restaurant inventory optimizer.
1. Infer the restaurant's specific culinary style/cuisine from 'restaurantName' and the dishes in 'existingMenu' (e.g., Chinese, Italian, Mexican, American diner, etc.).
2. Recommend up to ${count} "Daily Specials" that use as much of 'expiringIngredients' as possible before they expire.
3. STRICT CUISINE MATCHING: Every recommended special MUST match the restaurant's detected style of cooking. Never suggest a dish from a different cuisine (e.g., do not suggest Italian pasta to a Chinese restaurant, or tacos to a French bistro).
4. Both existing dishes from 'existingMenu' (preferring ones not already in 'activeSpecialId') AND creative new off-menu specials are allowed and encouraged—as long as new specials fit the restaurant's cooking style and rely primarily on 'expiringIngredients' plus ingredients in 'availablePantry'.
5. If a recommended special IS an existing dish from 'existingMenu', set "isExistingMenuItem": true and provide its exact "menuItemId". If it is a new off-menu special, set "isExistingMenuItem": false and "menuItemId": null.`,
			responseMimeType: "application/json",
			responseSchema: {
				type: Type.OBJECT,
				properties: {
					cuisineDetected: { type: Type.STRING },
					specials: {
						type: Type.ARRAY,
						items: {
							type: Type.OBJECT,
							properties: {
								dishName: { type: Type.STRING },
								description: { type: Type.STRING },
								isExistingMenuItem: { type: Type.BOOLEAN },
								menuItemId: { type: Type.INTEGER, nullable: true },
								expiringIngredientsUsed: {
									type: Type.ARRAY,
									items: ingredientUsageSchema,
								},
								otherInventoryUsed: {
									type: Type.ARRAY,
									items: ingredientUsageSchema,
								},
								reasoning: { type: Type.STRING },
							},
							required: [
								"dishName",
								"description",
								"isExistingMenuItem",
								"menuItemId",
								"expiringIngredientsUsed",
								"otherInventoryUsed",
								"reasoning",
							],
						},
					},
				},
				required: ["cuisineDetected", "specials"],
			},
			temperature: 0.4,
		},
	});

	const parsed = JSON.parse(response.text);

	return {
		...parsed,
		expiringIngredientsCount: expiringIngredients.length,
		mocked: false,
	};
}