import { listInventory } from "./inventoryService.js";
import { forecastItem } from "./predictionService.js";
import { listPurchases, listDeliveries, currentPlan, recommendedRestocks } from "./purchaseOrderService.js";
import { specialRecommendations } from "./recommendationService.js";

export function dashboard(database) {
	const inventory = listInventory(database);
	const forecasts = inventory.map(item => forecastItem(database, item.inventoryItemId));
	const purchases = listPurchases(database);
	const deliveries = listDeliveries(database);
	const lowStock = inventory.filter(item => item.lowStock);
	const expiring = inventory.filter(item => item.expiringQuantity > 0 || item.expiredQuantity > 0);
	const pending = purchases.filter(order => order.status === "draft");
	const incoming = deliveries.filter(delivery => delivery.status === "incoming");
	const shortages = forecasts.filter(item => {
		const supplier = database.prepare("SELECT leadTimeDays FROM suppliers WHERE supplierId=?").get(item.supplierId);
		return item.firstStockoutDay !== null && item.firstStockoutDay <= supplier.leadTimeDays;
	});
	const overdue = incoming.filter(delivery => Date.parse(delivery.expectedArrivalAt) < Date.now());
	return {
		metrics: { totalItems: inventory.length, lowStock: lowStock.length, expiring: expiring.length, pending: pending.length, incoming: incoming.length, shortages: shortages.length, overdue: overdue.length },
		attention: inventory.filter(item => item.lowStock || item.expiredQuantity > 0 || item.expiringQuantity > 0),
		restockRecommendations: recommendedRestocks(database),
		specials: currentPlan(database) === "HighYaw" ? specialRecommendations(database).slice(0, 3) : [],
		recentActivity: database.prepare(`SELECT movementType,quantityChange,occurredAt,itemName,displayUnit,reason,reference FROM inventoryMovements JOIN inventoryItems USING(inventoryItemId) ORDER BY occurredAt DESC,movementId DESC LIMIT 8`).all(),
		shortages: shortages.map(item => ({ inventoryItemId: item.inventoryItemId, itemName: item.itemName, firstStockoutDay: item.firstStockoutDay }))
	};
}
