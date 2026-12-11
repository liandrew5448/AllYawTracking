import express from "express";
import { login, logout } from "./services/authenticationService.js";
import { sessionToken, requireAuthentication, requireManager } from "./middleware/authentication.js";
import { listInventory, getItem, inventorySummary, createItem, updateItem, archiveItem, insertBatch, adjustBatch } from "./services/inventoryService.js";
import { listMenu, saveRecipe, archiveRecipe } from "./services/recipeService.js";
import { submitCustomerOrder, listCustomerOrders } from "./services/customerOrderService.js";
import { forecastItem } from "./services/predictionService.js";
import { recommendedRestocks, reconcileRestocks, listPurchases, editDraft, cancelDraft, approveDraft, recordManualOrder, listDeliveries, receiveDelivery, switchPlan, requireHighYaw } from "./services/purchaseOrderService.js";
import { specialRecommendations, activateSpecial, activateCustomSpecial, deactivateSpecial, refreshSpecials } from "./services/recommendationService.js";
import { getSettings, saveRestaurant, saveSupplier } from "./services/settingsService.js";
import { dashboard } from "./services/dashboardService.js";
import { seedDatabase } from "./database/seed.js";
import { transaction } from "./database/database.js";
import { integerValue, requireValue } from "./services/utilities.js";

//for AI, currently testing
import { generateAIResponse, generateAIDailySpecials } from "./services/aiService.js";

export function reconcileState(database) {
	reconcileRestocks(database);
	refreshSpecials(database);
}

export function createApp(database, { demoMode = true } = {}) {
	const app = express();
	app.disable("x-powered-by");
	app.use(express.json({ limit: "256kb" }));
	app.use("/api", (request, response, next) => {
		response.setHeader("Cache-Control", "no-store");
		response.setHeader("X-Content-Type-Options", "nosniff");
		if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
			// SameSite cookies plus JSON-only writes protect the local demo from form-based CSRF.
			requireValue(request.is("application/json"), "Use application/json for API writes.", 415);
		}
		next();
	});

	const api = express.Router();
	const sessionCookieOptions = { httpOnly: true, sameSite: "strict", path: "/", maxAge: 12 * 3600000 };
	api.get("/health", (request, response) => response.json({ status: "ok" }));
	api.post("/auth/login", async (request, response, next) => {
		try {
			const result = await login(database, request.body || {});
			response.cookie("aytSession", result.token, sessionCookieOptions);
			response.json({ user: result.user, ...getSettings(database), demoMode });
		} catch (error) {
			next(error);
		}
	});
	api.use(requireAuthentication(database));
	api.post("/auth/logout", (request, response) => {
		logout(database, sessionToken(request));
		response.clearCookie("aytSession", { httpOnly: true, sameSite: "strict", path: "/" });
		response.json({ success: true });
	});
	api.get("/auth/session", (request, response) => response.json({ user: request.user, ...getSettings(database), demoMode }));


	app.post("/api/ai/chat", async (req, res) => {
  		try {
    		const { prompt, contextData } = req.body;

    		if (!prompt || typeof prompt !== "string") {
      			return res.status(400).json({ error: "A valid 'prompt' string is required." });
    		}

			const result = await generateAIResponse({ prompt, contextData });
			return res.status(200).json(result);
		} catch (error) {
			const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
			if (status === 500) console.error("AI Service Error:", error);
			return res.status(status).json({
				error: status === 500 ? "Failed to generate AI response." : error.message,
				details: error.message,
			});
		}
	});


	// Handlers are synchronous because SQLite transactions are synchronous. The wrapper
	// centralizes result formatting and state reconciliation after successful writes.
	function read(path, operation) {
		api.get(path, (request, response) => response.json(operation(request)));
	}
	function mutate(method, path, operation, managerOnly = true) {
		const handler = (request, response) => {
			const result = operation(request);
			reconcileState(database);
			response.json(result ?? { success: true });
		};
		if (managerOnly) api[method](path, requireManager, handler);
		else api[method](path, handler);
	}
	const identifier = request => integerValue(request.params.id, "Record ID", 1);

	read("/dashboard", () => dashboard(database));
	read("/inventory", () => listInventory(database));
	read("/inventory/:id", request => {
		const inventoryItemId = identifier(request);
		return { ...inventorySummary(database, getItem(database, inventoryItemId)), movements: database.prepare("SELECT * FROM inventoryMovements WHERE inventoryItemId=? ORDER BY occurredAt DESC,movementId DESC LIMIT 100").all(inventoryItemId) };
	});
	mutate("post", "/inventory", request => createItem(database, request.body, request.user.userId));
	mutate("put", "/inventory/:id", request => updateItem(database, identifier(request), request.body));
	mutate("delete", "/inventory/:id", request => archiveItem(database, identifier(request)));
	mutate("post", "/inventory/:id/batches", request => transaction(database, () => ({ batchId: insertBatch(database, getItem(database, identifier(request)), request.body, request.user.userId) })));
	mutate("put", "/inventory/:id/batches/:batchId", request => adjustBatch(database, identifier(request), integerValue(request.params.batchId, "Batch ID", 1), request.body, request.user.userId));
	read("/forecasts/:id", request => forecastItem(database, identifier(request)));
	read("/menu", () => { refreshSpecials(database); return listMenu(database); });
	mutate("post", "/menu", request => saveRecipe(database, request.body));
	mutate("put", "/menu/:id", request => saveRecipe(database, request.body, identifier(request)));
	mutate("delete", "/menu/:id", request => archiveRecipe(database, identifier(request)));
	read("/customer-orders", () => listCustomerOrders(database));
	mutate("post", "/customer-orders", request => submitCustomerOrder(database, request.body, request.user.userId), false);
	read("/restock-recommendations", () => recommendedRestocks(database));
	read("/purchase-orders", () => { reconcileRestocks(database); return listPurchases(database); });
	mutate("post", "/purchase-orders/manual", request => recordManualOrder(database, request.body, request.user.userId));
	mutate("post", "/purchase-orders/regenerate", () => { requireHighYaw(database); reconcileRestocks(database, true); });
	mutate("put", "/purchase-orders/:id", request => {
		requireHighYaw(database);
		return editDraft(database, identifier(request), request.body);
	});
	mutate("post", "/purchase-orders/:id/approve", request => {
		// Plan restrictions are checked before input validation so LowYaw always receives 403 (T03).
		requireHighYaw(database);
		requireValue(typeof request.body.revision === "string", "Review the latest purchase request before approving.");
		return approveDraft(database, identifier(request), request.user.userId, request.body.revision);
	});
	mutate("post", "/purchase-orders/:id/cancel", request => {
		requireHighYaw(database);
		cancelDraft(database, identifier(request));
	});
	read("/deliveries", () => listDeliveries(database));
	mutate("post", "/deliveries/:id/receive", request => receiveDelivery(database, identifier(request), request.body, request.user.userId));
	read("/specials", () => {
		const recommendations = specialRecommendations(database);
		const active = listMenu(database).filter(dish => dish.activeSpecialId);
		return { recommendations, active };
	});

	api.get("/specials/ai-recommendations", async (request, response, next) => {
		try {
			const daysThreshold = request.query.days ? integerValue(request.query.days, "Days threshold", 1) : 3;
			const count = request.query.count ? integerValue(request.query.count, "Count", 1) : 3;
			const result = await generateAIDailySpecials(database, { daysThreshold, count });
			response.json(result);
		} catch (error) {
			next(error);
		}
	});

	mutate("post", "/specials/activate", request => {
		requireHighYaw(database);
		return activateSpecial(database, integerValue(request.body.menuItemId, "Dish ID", 1), request.user.userId);
	});

	mutate("post", "/specials/activate-custom", request => {
		requireHighYaw(database);
		return activateCustomSpecial(database, request.body, request.user.userId);
	});
	
	mutate("post", "/specials/:id/deactivate", request => { requireHighYaw(database); deactivateSpecial(database, identifier(request)); });
	read("/settings", () => getSettings(database));
	mutate("put", "/settings/restaurant", request => saveRestaurant(database, request.body));
	mutate("post", "/settings/suppliers", request => saveSupplier(database, request.body));
	mutate("put", "/settings/suppliers/:id", request => saveSupplier(database, request.body, identifier(request)));
	mutate("post", "/settings/plan", request => {
		requireValue(demoMode, "Plan switching is only enabled in demo mode.", 403);
		switchPlan(database, request.body.subscriptionPlan);
		return getSettings(database);
	});
	mutate("post", "/settings/reset", request => {
		requireValue(demoMode, "Demo reset is disabled.", 403);
		requireValue(request.body.confirmation === "RESET", "Explicit reset confirmation is required.");
		seedDatabase(database, { reset: true });
		return getSettings(database);
	});
	app.use("/api", api);
	app.use((request, response) => response.status(404).json({ error: "Route not found." }));
	app.use((error, request, response, next) => {
		const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
		if (status === 500) console.error(error);
		response.status(status).json({ error: status === 500 ? "An unexpected server error occurred. Check the backend console." : error.message });
	});
	return app;
}
