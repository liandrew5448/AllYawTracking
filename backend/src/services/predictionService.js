// Brandon's module: seven completed days of demand, FEFO and predicted waste.
import { addDays, daysBetween, localDate, localDayStart, sumMovements } from "./utilities.js";
import { getItem, inventorySummary, isUsable } from "./inventoryService.js";

export const predictionHorizons = [1, 2, 3, 7, 15, 30];

export function usageHistory(database, item, date = localDate()) {
	// One indexed SQL sum per completed local day, instead of loading and rescanning the item's
	// whole sales history for each of the seven days.
	const dailyUsage = [];
	for (let daysAgo = 7; daysAgo >= 1; daysAgo--) {
		const usageDate = addDays(date, -daysAgo);
		if (usageDate < item.historyStartDate) continue;
		const consumedQuantity = 0 - sumMovements(database, item.inventoryItemId, { startTimestamp: localDayStart(usageDate), endTimestamp: localDayStart(addDays(usageDate, 1)), saleOnly: true });
		dailyUsage.push({ date: usageDate, consumedQuantity });
	}
	const observedDays = dailyUsage.length;
	const averageDailyUsage = observedDays ? dailyUsage.reduce((total, day) => total + day.consumedQuantity, 0) / observedDays : null;
	const last24HourUsage = 0 - sumMovements(database, item.inventoryItemId, { startTimestamp: new Date(Date.now() - 86400000).toISOString(), saleOnly: true });
	return { dailyUsage, observedDays, averageDailyUsage, last24HourUsage };
}

export function incomingStock(database, inventoryItemId) {
	return database.prepare(`SELECT deliveries.deliveryId,expectedArrivalAt,requestedQuantity AS quantity,inventoryItemId
		FROM deliveries JOIN deliveryItems USING(deliveryId) JOIN purchaseOrderItems USING(purchaseOrderItemId)
		WHERE deliveries.status='incoming' AND inventoryItemId=? ORDER BY expectedArrivalAt`).all(inventoryItemId);
}

function sortBatches(batches) {
	return batches.sort((firstBatch, secondBatch) => (firstBatch.effectiveExpirationDate || "9999-12-31").localeCompare(secondBatch.effectiveExpirationDate || "9999-12-31") || String(firstBatch.receivedAt || "").localeCompare(String(secondBatch.receivedAt || "")) || (firstBatch.batchId || 0) - (secondBatch.batchId || 0));
}

// Pure simulation: never mutate the actual database or the caller's batches.
export function simulateForecast(currentBatches, averageDailyUsage, date, arrivals = [], duration = 30) {
	const batches = currentBatches.filter(batch => isUsable(batch, date)).map(batch => ({ ...batch }));
	const predictedWaste = [];
	const projections = [];
	let unmetDemand = 0;
	let firstStockoutDay = null;
	function expireBatches(cutoffDate) {
		for (const batch of batches) {
			if (batch.remainingQuantity > 0 && batch.effectiveExpirationDate && batch.effectiveExpirationDate <= cutoffDate) {
				predictedWaste.push({ batchId: batch.batchId ?? null, effectiveExpirationDate: batch.effectiveExpirationDate, quantity: batch.remainingQuantity, provisional: !!batch.provisional });
				batch.remainingQuantity = 0;
			}
		}
	}
	for (let dayNumber = 1; dayNumber <= duration; dayNumber++) {
		const demandDate = addDays(date, dayNumber - 1);
		expireBatches(demandDate);
		for (const arrival of arrivals.filter(arrival => localDate(arrival.expectedArrivalAt) === demandDate)) {
			batches.push({ remainingQuantity: arrival.quantity, effectiveExpirationDate: arrival.effectiveExpirationDate, provisional: true });
		}
		expireBatches(demandDate);
		let remainingDemand = averageDailyUsage;
		for (const batch of sortBatches(batches)) {
			const consumedQuantity = Math.min(batch.remainingQuantity, remainingDemand);
			batch.remainingQuantity -= consumedQuantity;
			remainingDemand -= consumedQuantity;
			if (remainingDemand <= 0) break;
		}
		unmetDemand += Math.max(0, remainingDemand);
		expireBatches(addDays(date, dayNumber));
		const predictedQuantity = batches.reduce((total, batch) => total + batch.remainingQuantity, 0);
		if (firstStockoutDay === null && (remainingDemand > 0 || predictedQuantity <= 0)) firstStockoutDay = dayNumber;
		projections.push({ day: dayNumber, predictedQuantity, unmetDemand });
	}
	return { projections, predictedWaste, firstStockoutDay };
}

export function forecastItem(database, inventoryItemId, date = localDate()) {
	const item = getItem(database, inventoryItemId);
	const summary = inventorySummary(database, item, date);
	const history = usageHistory(database, item, date);
	const arrivals = incomingStock(database, inventoryItemId).map(arrival => ({ ...arrival, overdue: Date.parse(arrival.expectedArrivalAt) < Date.now(), effectiveExpirationDate: item.defaultShelfLifeMinDays !== null ? addDays(localDate(arrival.expectedArrivalAt), item.defaultShelfLifeMinDays) : null, unknownExpiration: !!item.isPerishable && item.defaultShelfLifeMinDays === null }));
	const eligibleArrivals = arrivals.filter(arrival => !arrival.overdue);
	if (history.averageDailyUsage === null) return { ...summary, ...history, arrivals, horizons: predictionHorizons.map(day => ({ day, predictedQuantity: null, baselineQuantity: null, unmetDemand: null })), predictedWaste: [], predictedWasteQuantity: null, firstStockoutDay: null };
	const expected = simulateForecast(summary.batches, history.averageDailyUsage, date, eligibleArrivals);
	const baseline = simulateForecast(summary.batches, history.averageDailyUsage, date);
	// Simulate all currently stored cutoff dates, including dates beyond the 30-day display horizon.
	const lastCutoff = summary.batches.filter(batch => isUsable(batch, date) && batch.effectiveExpirationDate).reduce((maximum, batch) => Math.max(maximum, daysBetween(date, batch.effectiveExpirationDate)), 0);
	const riskSimulation = lastCutoff > 30 ? simulateForecast(summary.batches, history.averageDailyUsage, date, [], Math.min(3650, lastCutoff)) : baseline;
	const predictedWaste = riskSimulation.predictedWaste.filter(batch => batch.batchId !== null);
	const horizons = expected.projections.filter(projection => predictionHorizons.includes(projection.day)).map(projection => ({ ...projection, baselineQuantity: baseline.projections[projection.day - 1].predictedQuantity }));
	return { ...summary, ...history, arrivals, horizons, predictedWaste, predictedWasteQuantity: predictedWaste.reduce((total, batch) => total + batch.quantity, 0), firstStockoutDay: expected.firstStockoutDay };
}
