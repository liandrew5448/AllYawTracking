// backend/src/services/aiService.js
import { GoogleGenAI, Type } from "@google/genai";
import { listInventory, isUsable } from "./inventoryService.js";
import { listMenu } from "./recipeService.js";
import { getSettings } from "./settingsService.js";
import { localDate, addDays, fail, fromBase } from "./utilities.js";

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

function handleGeminiError(error) {
	const rawMessage = String(error?.message || "");
	const status = error?.status || error?.code;

	const isOverloadedOrRateLimited =
		status === 503 ||
		status === 429 ||
		rawMessage.includes('"code":503') ||
		rawMessage.includes('"code":429') ||
		rawMessage.includes("UNAVAILABLE") ||
		rawMessage.includes("RESOURCE_EXHAUSTED") ||
		rawMessage.toLowerCase().includes("high demand") ||
		rawMessage.toLowerCase().includes("too many requests");

	if (isOverloadedOrRateLimited) {
		fail(
			"The AI chef is temporarily busy due to high demand or frequent reloads. Please wait a bit before generating more AI ideas.",
			429
		);
	}

	throw error;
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

	try {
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
	} catch (error) {
		handleGeminiError(error);
	}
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
					suggestedPriceCents: 1299,
					expiringIngredientsUsed: [{ inventoryItemId: 1, itemName: "Sample Ingredient", quantityPerServing: 0.1, unit: "kg" }],
					otherInventoryUsed: [],
					reasoning: "Mock response for load testing.",
				},
			],
			mocked: true,
		};
	}

	const today = localDate();
	const cutoffDate = addDays(today, daysThreshold);

	const { restaurant } = getSettings(database);
	const inventory = listInventory(database);
	const menu = listMenu(database);

	// Calculate average menu price in cents
	const avgMenuPriceCents = menu.length
		? Math.round(menu.reduce((sum, item) => sum + item.basePriceCents, 0) / menu.length)
		: 1200;

	// Strictly exclude expired batches and convert base units -> display units using unitMultiplier
	const expiringIngredients = inventory
		.map(item => {
			const nonExpiredBatches = item.batches.filter(batch => isUsable(batch, today));
			const totalNonExpiredDisplay = fromBase(
				nonExpiredBatches.reduce((sum, b) => sum + b.remainingQuantity, 0),
				item.displayUnit
			);

			const expiringBatches = nonExpiredBatches.filter(
				batch => batch.effectiveExpirationDate && batch.effectiveExpirationDate <= cutoffDate
			);
			const expiringDisplay = fromBase(
				expiringBatches.reduce((sum, b) => sum + b.remainingQuantity, 0),
				item.displayUnit
			);

			return {
				inventoryItemId: item.inventoryItemId,
				itemName: item.itemName,
				category: item.category,
				displayUnit: item.displayUnit,
				expiringQuantity: expiringDisplay,
				nearestExpirationDate: expiringBatches[0]?.effectiveExpirationDate || null,
				totalUsableQuantity: totalNonExpiredDisplay,
			};
		})
		.filter(item => item.expiringQuantity > 0);

	if (expiringIngredients.length === 0) {
		return {
			cuisineDetected: "N/A",
			expiringIngredientsCount: 0,
			specials: [],
			message: `No non-expired ingredients expiring within the next ${daysThreshold} day(s).`,
			mocked: false,
		};
	}

	const compactMenu = menu
		.filter(dish => dish.feasibleServings > 0)
		.map(dish => ({
			menuItemId: dish.menuItemId,
			dishName: dish.dishName,
			description: dish.description,
			basePriceCents: dish.basePriceCents,
			feasibleServings: dish.feasibleServings,
			activeSpecialId: dish.activeSpecialId,
			ingredients: dish.recipe.map(r => ({
				inventoryItemId: r.inventoryItemId,
				itemName: r.itemName,
				quantityPerServing: fromBase(r.quantityPerServing, r.displayUnit),
				unit: r.displayUnit,
			})),
		}));

	const availablePantry = inventory
		.map(item => {
			const nonExpiredDisplay = fromBase(
				item.batches
					.filter(batch => isUsable(batch, today))
					.reduce((sum, b) => sum + b.remainingQuantity, 0),
				item.displayUnit
			);
			return {
				inventoryItemId: item.inventoryItemId,
				itemName: item.itemName,
				category: item.category,
				usableQuantity: nonExpiredDisplay,
				unit: item.displayUnit,
			};
		})
		.filter(item => item.usableQuantity > 0);

	const ai = getGeminiClient();

	const payload = {
		restaurantName: restaurant?.name || "Restaurant",
		averageMenuPriceCents: avgMenuPriceCents,
		expiringIngredients,
		existingMenu: compactMenu,
		availablePantry,
	};

	const ingredientUsageSchema = {
		type: Type.OBJECT,
		properties: {
			inventoryItemId: { type: Type.INTEGER },
			itemName: { type: Type.STRING },
			quantityPerServing: { type: Type.NUMBER },
			unit: { type: Type.STRING },
		},
		required: ["inventoryItemId", "itemName", "quantityPerServing", "unit"],
	};

	try {
		const response = await ai.models.generateContent({
			model: "gemini-3.5-flash-lite",
			contents: `Recommend ${count} Daily Specials based on this restaurant's non-expired expiring ingredients, pantry, and menu:\n${JSON.stringify(payload)}`,
			config: {
				systemInstruction: `You are an executive chef and restaurant inventory optimizer.
1. Infer the restaurant's specific culinary style/cuisine from 'restaurantName' and 'existingMenu'.
2. Recommend ${count} "Daily Specials" that use as much of 'expiringIngredients' as possible before they expire. Never exceed available 'usableQuantity' and keep 'quantityPerServing' realistic for a single restaurant portion (e.g., 0.05 to 0.3 kg, not 40 kg).
3. STRICT CUISINE MATCHING: Every recommended special MUST match the restaurant's detected style of cooking.
4. INCLUDE OFF-MENU SPECIALS: Recommend a mix of existing dishes from 'existingMenu' AND new off-menu chef specials not currently on 'existingMenu' (at least half of the recommendations must be off-menu).
5. PRICING:
   - If "isExistingMenuItem": true, set "menuItemId" to its exact ID and "suggestedPriceCents" to its existing "basePriceCents".
   - If "isExistingMenuItem": false, set "menuItemId": null and calculate a realistic "suggestedPriceCents" (integer cents, e.g. 1350 for $13.50) anchored around 'averageMenuPriceCents' while accounting for the portion sizes and ingredient types of 'expiringIngredientsUsed' and 'otherInventoryUsed'.
6. Every ingredient in 'expiringIngredientsUsed' and 'otherInventoryUsed' MUST use the exact 'inventoryItemId', 'itemName', and 'unit' from 'expiringIngredients' or 'availablePantry'.`,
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
									suggestedPriceCents: { type: Type.INTEGER },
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
									"suggestedPriceCents",
									"expiringIngredientsUsed",
									"otherInventoryUsed",
									"reasoning",
								],
							},
						},
					},
					required: ["cuisineDetected", "specials"],
				},
				temperature: 0.5,
			},
		});

		const parsed = JSON.parse(response.text);

		return {
			...parsed,
			expiringIngredientsCount: expiringIngredients.length,
			mocked: false,
		};
	} catch (error) {
		handleGeminiError(error);
	}
}