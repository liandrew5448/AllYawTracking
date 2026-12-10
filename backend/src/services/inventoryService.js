import { transaction } from "../database/database.js";
import { localDate, localDayStart, sumMovements, addDays, now, baseUnit, toBase, fromBase, textValue, numberValue, integerValue, dateValue, requireValue } from "./utilities.js";

export function getItem(database, inventoryItemId) {
	const item = database.prepare("SELECT * FROM inventoryItems WHERE inventoryItemId=? AND isArchived=0").get(inventoryItemId);
	requireValue(item, "Inventory item not found.", 404);
	return item;
}

export function listBatches(database, inventoryItemId) {
	return database.prepare(`SELECT * FROM inventoryBatches WHERE inventoryItemId=? AND remainingQuantity>0
		ORDER BY effectiveExpirationDate IS NULL, effectiveExpirationDate, receivedAt, batchId`).all(inventoryItemId);
}

export function isUsable(batch, date = localDate()) {
	return batch.remainingQuantity > 0 && (!batch.effectiveExpirationDate || batch.effectiveExpirationDate > date);
}

export function inventorySummary(database, item, date = localDate()) {
	const batches = listBatches(database, item.inventoryItemId);
	const usableBatches = batches.filter(batch => isUsable(batch, date));
	const physicalQuantity = batches.reduce((total, batch) => total + batch.remainingQuantity, 0);
	const usableQuantity = usableBatches.reduce((total, batch) => total + batch.remainingQuantity, 0);
	const nearestExpirationDate = usableBatches.find(batch => batch.effectiveExpirationDate)?.effectiveExpirationDate || null;
	const expiredQuantity = physicalQuantity - usableQuantity;
	const expiringQuantity = usableBatches.filter(batch => batch.effectiveExpirationDate && batch.effectiveExpirationDate <= addDays(date, 2)).reduce((total, batch) => total + batch.remainingQuantity, 0);
	// Indexed SQL sums over exact local-day / 24-hour windows. Loading the item's whole movement
	// history here made every poll slower as sales accumulated (see TEST_STATUS.md).
	const todayChange = sumMovements(database, item.inventoryItemId, { startTimestamp: localDayStart(date), endTimestamp: localDayStart(addDays(date, 1)) });
	const last24HourNet = sumMovements(database, item.inventoryItemId, { startTimestamp: new Date(Date.now() - 86400000).toISOString() });
	return { ...item, batches, physicalQuantity, usableQuantity, expiredQuantity, expiringQuantity, nearestExpirationDate, openingQuantity: physicalQuantity - todayChange, last24HourNet, lowStock: usableQuantity <= item.lowStockThreshold };
}

export function listInventory(database) {
	return database.prepare("SELECT * FROM inventoryItems WHERE isArchived=0 ORDER BY itemName").all().map(item => inventorySummary(database, item));
}

export function recordMovement(database, { inventoryItemId, batchId = null, movementType, quantityChange, actorUserId = null, reference = null, reason = null, occurredAt = now() }) {
	database.prepare(`INSERT INTO inventoryMovements(inventoryItemId,batchId,movementType,quantityChange,occurredAt,actorUserId,reference,reason)
		VALUES (?,?,?,?,?,?,?,?)`).run(inventoryItemId, batchId, movementType, quantityChange, new Date(occurredAt).toISOString(), actorUserId, reference, reason);
}

// Shelf-life defaults only prefill new receipts. Corrections to an existing batch must state
// explicit dates, otherwise a default counted from today could extend a known cutoff (Section 4.2).
export function expirationDetails(item, input, receivedDate = localDate(), allowDefaults = true) {
	const expirationMethod = input.expirationMethod || (item.isPerishable ? "range" : "none");
	if (expirationMethod === "none") {
		requireValue(!item.isPerishable, "Perishable ingredients require an expiration date or range.");
		return { expirationMethod, earliestExpirationDate: null, latestExpirationDate: null, effectiveExpirationDate: null };
	}
	if (expirationMethod === "known") {
		const date = dateValue(input.earliestExpirationDate, "Expiration date");
		return { expirationMethod, earliestExpirationDate: date, latestExpirationDate: date, effectiveExpirationDate: date };
	}
	requireValue(expirationMethod === "range", "Choose a valid expiration method.");
	if (!allowDefaults) requireValue(input.earliestExpirationDate && input.latestExpirationDate, "Enter both estimated expiration dates when correcting a batch.");
	const earliestExpirationDate = dateValue(input.earliestExpirationDate || (item.defaultShelfLifeMinDays !== null ? addDays(receivedDate, item.defaultShelfLifeMinDays) : null), "Earliest expiration date");
	const latestExpirationDate = dateValue(input.latestExpirationDate || (item.defaultShelfLifeMaxDays !== null ? addDays(receivedDate, item.defaultShelfLifeMaxDays) : null), "Latest expiration date");
	requireValue(earliestExpirationDate <= latestExpirationDate, "Earliest expiration cannot follow latest expiration.");
	return { expirationMethod, earliestExpirationDate, latestExpirationDate, effectiveExpirationDate: earliestExpirationDate };
}

export function insertBatch(database, item, input, actorUserId = null, movementType = "receipt", deliveryItemId = null) {
	const quantity = toBase(input.quantity, input.unit || item.displayUnit, item.displayUnit, "Batch quantity", 0.001);
	requireValue(quantity > 0, "Batch quantity must be positive.");
	const expiration = expirationDetails(item, input);
	const batchId = Number(database.prepare(`INSERT INTO inventoryBatches(inventoryItemId,receivedQuantity,remainingQuantity,expirationMethod,earliestExpirationDate,latestExpirationDate,effectiveExpirationDate,receivedAt,deliveryItemId)
		VALUES (?,?,?,?,?,?,?,?,?)`).run(item.inventoryItemId, quantity, quantity, expiration.expirationMethod, expiration.earliestExpirationDate, expiration.latestExpirationDate, expiration.effectiveExpirationDate, now(), deliveryItemId).lastInsertRowid);
	recordMovement(database, { inventoryItemId: item.inventoryItemId, batchId, movementType, quantityChange: quantity, actorUserId, reference: deliveryItemId ? `Delivery item ${deliveryItemId}` : null });
	return batchId;
}

function itemFields(database, input, existingItem = null) {
	const itemName = textValue(input.itemName, "Ingredient name");
	const category = textValue(input.category || "General", "Category");
	const displayUnit = input.displayUnit;
	requireValue(baseUnit(displayUnit), "Select a supported unit.");
	if (existingItem) requireValue(baseUnit(existingItem.displayUnit) === baseUnit(displayUnit), "Cannot change an ingredient's measurement dimension.");
	const lowStockThreshold = toBase(input.lowStockThreshold, displayUnit, displayUnit, "Low-stock threshold");
	const targetStockQuantity = toBase(input.targetStockQuantity, displayUnit, displayUnit, "Target quantity");
	requireValue(targetStockQuantity >= lowStockThreshold, "Target must be at least the threshold.");
	const supplierId = integerValue(input.supplierId, "Supplier", 1);
	requireValue(database.prepare("SELECT 1 FROM suppliers WHERE supplierId=?").get(supplierId), "Supplier not found.");
	const minDays = input.defaultShelfLifeMinDays === "" || input.defaultShelfLifeMinDays == null ? null : integerValue(input.defaultShelfLifeMinDays, "Minimum shelf life");
	const maxDays = input.defaultShelfLifeMaxDays === "" || input.defaultShelfLifeMaxDays == null ? null : integerValue(input.defaultShelfLifeMaxDays, "Maximum shelf life");
	requireValue((minDays === null && maxDays === null) || (minDays !== null && maxDays !== null && minDays <= maxDays && maxDays <= 3650), "Enter both valid shelf-life limits in ascending order (up to 3650 days).");
	const duplicate = database.prepare("SELECT inventoryItemId,isArchived FROM inventoryItems WHERE itemName=? COLLATE NOCASE").get(itemName);
	// Archived ingredients keep their names for history, so the name stays reserved.
	requireValue(!duplicate || duplicate.inventoryItemId === existingItem?.inventoryItemId, duplicate?.isArchived ? "An archived ingredient already uses that name. Choose a different name." : "An ingredient with that name already exists.");
	const isPerishable = input.isPerishable ? 1 : 0;
	if (existingItem && isPerishable && !existingItem.isPerishable) requireValue(!listBatches(database, existingItem.inventoryItemId).some(batch => !batch.effectiveExpirationDate), "Set expiration dates on existing batches first.");
	return [itemName, category, displayUnit, isPerishable, lowStockThreshold, targetStockQuantity, supplierId, minDays, maxDays];
}

export function createItem(database, input, actorUserId) {
	return transaction(database, () => {
		const fields = itemFields(database, input);
		const inventoryItemId = Number(database.prepare(`INSERT INTO inventoryItems(itemName,category,displayUnit,isPerishable,lowStockThreshold,targetStockQuantity,supplierId,defaultShelfLifeMinDays,defaultShelfLifeMaxDays,historyStartDate)
			VALUES (?,?,?,?,?,?,?,?,?,?)`).run(...fields, localDate()).lastInsertRowid);
		const item = getItem(database, inventoryItemId);
		if (input.initialBatch && numberValue(input.initialBatch.quantity, "Initial quantity") > 0) insertBatch(database, item, input.initialBatch, actorUserId, "opening");
		return inventorySummary(database, item);
	});
}

export function updateItem(database, inventoryItemId, input) {
	const existingItem = getItem(database, inventoryItemId);
	const fields = itemFields(database, input, existingItem);
	database.prepare(`UPDATE inventoryItems SET itemName=?,category=?,displayUnit=?,isPerishable=?,lowStockThreshold=?,targetStockQuantity=?,supplierId=?,defaultShelfLifeMinDays=?,defaultShelfLifeMaxDays=? WHERE inventoryItemId=?`).run(...fields, inventoryItemId);
	return inventorySummary(database, getItem(database, inventoryItemId));
}

export function archiveItem(database, inventoryItemId) {
	getItem(database, inventoryItemId);
	const recipe = database.prepare(`SELECT 1 FROM recipeIngredients JOIN menuItems USING(menuItemId) WHERE inventoryItemId=? AND menuItems.isArchived=0`).get(inventoryItemId);
	const purchase = database.prepare(`SELECT 1 FROM purchaseOrderItems JOIN purchaseOrders USING(purchaseOrderId) WHERE inventoryItemId=? AND status IN ('draft','suspended','submitted')`).get(inventoryItemId);
	requireValue(!recipe && !purchase, "Remove this ingredient from active recipes and open orders before archiving.", 409);
	requireValue(inventorySummary(database, getItem(database, inventoryItemId)).physicalQuantity === 0, "Record disposal or correct remaining stock before archiving.", 409);
	database.prepare("UPDATE inventoryItems SET isArchived=1 WHERE inventoryItemId=?").run(inventoryItemId);
}

export function adjustBatch(database, inventoryItemId, batchId, input, actorUserId) {
	return transaction(database, () => {
		const item = getItem(database, inventoryItemId);
		const batch = database.prepare("SELECT * FROM inventoryBatches WHERE batchId=? AND inventoryItemId=?").get(batchId, inventoryItemId);
		requireValue(batch, "Batch not found.", 404);
		const reason = textValue(input.reason, "Adjustment reason");
		const quantity = toBase(input.quantity, input.unit || item.displayUnit, item.displayUnit, "Actual remaining quantity");
		if (input.movementType === "waste") requireValue(quantity <= batch.remainingQuantity, "Waste cannot increase stock.");
		const expiration = input.expirationMethod ? expirationDetails(item, input, localDate(batch.receivedAt), false) : batch;
		database.prepare(`UPDATE inventoryBatches SET remainingQuantity=?,expirationMethod=?,earliestExpirationDate=?,latestExpirationDate=?,effectiveExpirationDate=? WHERE batchId=?`).run(quantity, expiration.expirationMethod, expiration.earliestExpirationDate, expiration.latestExpirationDate, expiration.effectiveExpirationDate, batchId);
		recordMovement(database, { inventoryItemId, batchId, movementType: input.movementType === "waste" ? "waste" : "adjustment", quantityChange: quantity - batch.remainingQuantity, actorUserId, reason });
		return inventorySummary(database, item);
	});
}

export function consumeIngredient(database, item, quantity, actorUserId, reference) {
	let remainingToConsume = quantity;
	for (const batch of listBatches(database, item.inventoryItemId).filter(batch => isUsable(batch))) {
		if (remainingToConsume <= 0.000001) break;
		const consumedQuantity = Math.min(batch.remainingQuantity, remainingToConsume);
		database.prepare("UPDATE inventoryBatches SET remainingQuantity=? WHERE batchId=?").run(Math.max(0, Math.round((batch.remainingQuantity - consumedQuantity) * 1000) / 1000), batch.batchId);
		recordMovement(database, { inventoryItemId: item.inventoryItemId, batchId: batch.batchId, movementType: "sale", quantityChange: -consumedQuantity, actorUserId, reference });
		remainingToConsume -= consumedQuantity;
	}
	requireValue(remainingToConsume < 0.000001, `Not enough usable ${item.itemName}.`, 409);
}
