import { transaction } from "../database/database.js";
import { listInventory, getItem, insertBatch } from "./inventoryService.js";
import { incomingStock } from "./predictionService.js";
import { now, localDate, addDays, timestampValue, integerValue, toBase, requireValue } from "./utilities.js";
import { randomUUID, createHash } from "node:crypto";

export function currentPlan(database) {
	return database.prepare("SELECT subscriptionPlan FROM restaurants WHERE restaurantId=1").get().subscriptionPlan;
}

export function requireHighYaw(database) {
	requireValue(currentPlan(database) === "HighYaw", "This feature requires HighYaw.", 403);
}

export function getSupplier(database, supplierId) {
	const supplier = database.prepare("SELECT * FROM suppliers WHERE supplierId=?").get(supplierId);
	requireValue(supplier, "Supplier not found.", 404);
	return supplier;
}

export function recommendedRestocks(database) {
	return listInventory(database).filter(item => item.lowStock).map(item => {
		const supplier = getSupplier(database, item.supplierId);
		const incomingQuantity = incomingStock(database, item.inventoryItemId).reduce((total, delivery) => total + delivery.quantity, 0);
		const recommendedQuantity = Math.max(0, item.targetStockQuantity - item.usableQuantity - incomingQuantity);
		return { inventoryItemId: item.inventoryItemId, itemName: item.itemName, displayUnit: item.displayUnit, usableQuantity: item.usableQuantity, lowStockThreshold: item.lowStockThreshold, targetStockQuantity: item.targetStockQuantity, incomingQuantity, recommendedQuantity, supplierId: supplier.supplierId, supplierName: supplier.supplierName };
	});
}

function saveLines(database, purchaseOrderId, lines) {
	database.prepare("DELETE FROM purchaseOrderItems WHERE purchaseOrderId=?").run(purchaseOrderId);
	for (const line of lines) database.prepare("INSERT INTO purchaseOrderItems(purchaseOrderId,inventoryItemId,requestedQuantity) VALUES (?,?,?)").run(purchaseOrderId, line.inventoryItemId, line.requestedQuantity);
}

function signature(lines) {
	// A changed quantity or batch cutoff changes the signature; a cancelled draft stays cancelled until then.
	return JSON.stringify(lines.map(line => [line.inventoryItemId, line.recommendedQuantity, line.usableQuantity, line.incomingQuantity]));
}

export function reconcileRestocks(database, regenerate = false) {
	if (currentPlan(database) !== "HighYaw") return;
	transaction(database, () => {
		const suggestions = recommendedRestocks(database).filter(line => line.recommendedQuantity > 0);
		for (const supplier of database.prepare("SELECT * FROM suppliers").all()) {
			const lines = suggestions.filter(line => line.supplierId === supplier.supplierId);
			const recommendationSignature = signature(lines);
			const draft = database.prepare("SELECT * FROM purchaseOrders WHERE supplierId=? AND orderType='automatic' AND status IN ('draft','suspended')").get(supplier.supplierId);
			if (draft?.isEdited && !regenerate) {
				if (draft.status === "suspended") database.prepare("UPDATE purchaseOrders SET status='draft' WHERE purchaseOrderId=?").run(draft.purchaseOrderId);
				continue;
			}
			if (!lines.length) {
				if (draft) database.prepare("UPDATE purchaseOrders SET status='cancelled',recommendationSignature=? WHERE purchaseOrderId=?").run(recommendationSignature, draft.purchaseOrderId);
				continue;
			}
			const previous = database.prepare("SELECT * FROM purchaseOrders WHERE supplierId=? AND orderType='automatic' ORDER BY purchaseOrderId DESC LIMIT 1").get(supplier.supplierId);
			if (!draft && !regenerate && previous?.status === "cancelled" && previous.recommendationSignature === recommendationSignature) continue;
			if (draft && draft.status === "draft" && !regenerate && draft.recommendationSignature === recommendationSignature) continue;
			const expectedDeliveryAt = `${addDays(localDate(), supplier.leadTimeDays)}T18:00:00.000Z`;
			const purchaseOrderId = draft?.purchaseOrderId || Number(database.prepare("INSERT INTO purchaseOrders(supplierId,orderType,status,createdAt,expectedDeliveryAt,recommendationSignature) VALUES (?,'automatic','draft',?,?,?)").run(supplier.supplierId, now(), expectedDeliveryAt, recommendationSignature).lastInsertRowid);
			database.prepare("UPDATE purchaseOrders SET status='draft',isEdited=0,recommendationSignature=?,expectedDeliveryAt=? WHERE purchaseOrderId=?").run(recommendationSignature, expectedDeliveryAt, purchaseOrderId);
			saveLines(database, purchaseOrderId, lines.map(line => ({ ...line, requestedQuantity: line.recommendedQuantity })));
		}
	});
}

function validateLines(database, inputLines) {
	requireValue(Array.isArray(inputLines) && inputLines.length > 0, "Add at least one ingredient.");
	const uniqueItems = new Set();
	return inputLines.map(line => {
		const item = getItem(database, line.inventoryItemId);
		requireValue(!uniqueItems.has(item.inventoryItemId), "Combine duplicate order ingredients.");
		uniqueItems.add(item.inventoryItemId);
		const requestedQuantity = toBase(line.quantity, line.unit || item.displayUnit, item.displayUnit, "Ordered quantity", 0.001);
		requireValue(requestedQuantity > 0, "Ordered quantity must be positive.");
		return { inventoryItemId: item.inventoryItemId, requestedQuantity };
	});
}

function orderRevision(order, lines) {
	return createHash("sha256").update(JSON.stringify([order.purchaseOrderId, order.expectedDeliveryAt, order.notes, lines.map(line => [line.inventoryItemId, line.requestedQuantity])])).digest("hex");
}

export function listPurchases(database) {
	return database.prepare(`SELECT purchaseOrders.*,supplierName FROM purchaseOrders JOIN suppliers USING(supplierId)
		WHERE status!='suspended' ORDER BY purchaseOrderId DESC`).all().map(order => {
		const lines = database.prepare(`SELECT purchaseOrderItems.*,itemName,displayUnit FROM purchaseOrderItems JOIN inventoryItems USING(inventoryItemId) WHERE purchaseOrderId=? ORDER BY purchaseOrderItemId`).all(order.purchaseOrderId);
		const stale = order.status === "draft" && order.recommendationSignature !== signature(recommendedRestocks(database).filter(line => line.supplierId === order.supplierId && line.recommendedQuantity > 0));
		return { ...order, lines, stale, revision: orderRevision(order, lines) };
	});
}

function requireDraft(database, purchaseOrderId) {
	requireHighYaw(database);
	const order = database.prepare("SELECT * FROM purchaseOrders WHERE purchaseOrderId=?").get(purchaseOrderId);
	requireValue(order && order.orderType === "automatic" && order.status === "draft", "This request is no longer awaiting approval.", 409);
	return order;
}

export function editDraft(database, purchaseOrderId, input) {
	return transaction(database, () => {
		requireDraft(database, purchaseOrderId);
		const lines = validateLines(database, input.lines);
		const expectedDeliveryAt = timestampValue(input.expectedDeliveryAt);
		database.prepare("UPDATE purchaseOrders SET isEdited=1,expectedDeliveryAt=?,notes=? WHERE purchaseOrderId=?").run(expectedDeliveryAt, String(input.notes || "").slice(0, 1000), purchaseOrderId);
		saveLines(database, purchaseOrderId, lines);
		return { purchaseOrderId };
	});
}

export function cancelDraft(database, purchaseOrderId) {
	const order = requireDraft(database, purchaseOrderId);
	const currentSignature = signature(recommendedRestocks(database).filter(line => line.supplierId === order.supplierId && line.recommendedQuantity > 0));
	database.prepare("UPDATE purchaseOrders SET status='cancelled',recommendationSignature=? WHERE purchaseOrderId=?").run(currentSignature, purchaseOrderId);
}

function createDelivery(database, purchaseOrderId, expectedArrivalAt) {
	const deliveryId = Number(database.prepare("INSERT INTO deliveries(purchaseOrderId,status,expectedArrivalAt) VALUES (?,'incoming',?)").run(purchaseOrderId, expectedArrivalAt).lastInsertRowid);
	const lines = database.prepare("SELECT purchaseOrderItemId FROM purchaseOrderItems WHERE purchaseOrderId=?").all(purchaseOrderId);
	for (const line of lines) database.prepare("INSERT INTO deliveryItems(deliveryId,purchaseOrderItemId) VALUES (?,?)").run(deliveryId, line.purchaseOrderItemId);
	return deliveryId;
}

export function approveDraft(database, purchaseOrderId, actorUserId, expectedRevision = null) {
	return transaction(database, () => {
		const order = requireDraft(database, purchaseOrderId);
		const lines = database.prepare("SELECT * FROM purchaseOrderItems WHERE purchaseOrderId=? ORDER BY purchaseOrderItemId").all(purchaseOrderId);
		if (expectedRevision !== null) requireValue(expectedRevision === orderRevision(order, lines), "This draft changed since you reviewed it. Close and review the updated request.", 409);
		requireValue(lines.length > 0, "Order must contain ingredients.");
		const reference = `SIM-${randomUUID().slice(0, 8).toUpperCase()}`;
		const expectedArrivalAt = timestampValue(order.expectedDeliveryAt);
		database.prepare("UPDATE purchaseOrders SET status='submitted',approvedAt=?,approvedBy=?,reference=? WHERE purchaseOrderId=?").run(now(), actorUserId, reference, purchaseOrderId);
		const deliveryId = createDelivery(database, purchaseOrderId, expectedArrivalAt);
		return { purchaseOrderId, deliveryId, reference };
	});
}

export function recordManualOrder(database, input, actorUserId) {
	return transaction(database, () => {
		const supplier = getSupplier(database, integerValue(input.supplierId, "Supplier", 1));
		const lines = validateLines(database, input.lines);
		const expectedArrivalAt = timestampValue(input.expectedDeliveryAt);
		const reference = String(input.reference || `MAN-${randomUUID().slice(0, 8).toUpperCase()}`).slice(0, 200);
		const purchaseOrderId = Number(database.prepare(`INSERT INTO purchaseOrders(supplierId,orderType,status,createdAt,approvedAt,approvedBy,expectedDeliveryAt,reference,notes)
			VALUES (?,'manual','submitted',?,?,?,?,?,?)`).run(supplier.supplierId, now(), now(), actorUserId, expectedArrivalAt, reference, String(input.notes || "").slice(0, 1000)).lastInsertRowid);
		saveLines(database, purchaseOrderId, lines);
		return { purchaseOrderId, deliveryId: createDelivery(database, purchaseOrderId, expectedArrivalAt), reference };
	});
}

export function listDeliveries(database) {
	return database.prepare(`SELECT deliveries.*,supplierName,purchaseOrders.reference,purchaseOrders.orderType FROM deliveries JOIN purchaseOrders USING(purchaseOrderId) JOIN suppliers USING(supplierId) ORDER BY deliveryId DESC`).all().map(delivery => ({ ...delivery, lines: database.prepare(`SELECT deliveryItems.*,requestedQuantity,inventoryItemId,itemName,displayUnit,isPerishable,defaultShelfLifeMinDays,defaultShelfLifeMaxDays
		FROM deliveryItems JOIN purchaseOrderItems USING(purchaseOrderItemId) JOIN inventoryItems USING(inventoryItemId) WHERE deliveryId=?`).all(delivery.deliveryId) }));
}

export function receiveDelivery(database, deliveryId, input, actorUserId) {
	return transaction(database, () => {
		const delivery = database.prepare("SELECT * FROM deliveries WHERE deliveryId=?").get(deliveryId);
		requireValue(delivery && delivery.status === "incoming", "Delivery is not awaiting receipt.", 409);
		const expectedLines = listDeliveries(database).find(record => record.deliveryId === deliveryId).lines;
		requireValue(Array.isArray(input.lines) && input.lines.length === expectedLines.length, "Confirm every delivery line.");
		let discrepancy = false;
		for (const expectedLine of expectedLines) {
			const matches = input.lines.filter(line => Number(line.deliveryItemId) === expectedLine.deliveryItemId);
			requireValue(matches.length === 1 && Array.isArray(matches[0].batches), "Provide received batches for each delivery line.");
			const item = getItem(database, expectedLine.inventoryItemId);
			let receivedQuantity = 0;
			for (const batch of matches[0].batches) {
				const quantity = toBase(batch.quantity, batch.unit || item.displayUnit, item.displayUnit, "Received quantity");
				if (quantity === 0) continue;
				insertBatch(database, item, batch, actorUserId, "receipt", expectedLine.deliveryItemId);
				receivedQuantity += quantity;
			}
			if (Math.abs(receivedQuantity - expectedLine.requestedQuantity) > 0.0001) discrepancy = true;
			database.prepare("UPDATE deliveryItems SET receivedQuantity=? WHERE deliveryItemId=?").run(receivedQuantity, expectedLine.deliveryItemId);
		}
		const discrepancyNote = String(input.discrepancyNote || "").trim().slice(0, 1000);
		requireValue(!discrepancy || discrepancyNote, "Add a note explaining the delivery discrepancy.");
		database.prepare("UPDATE deliveries SET status='received',receivedAt=?,receivedBy=?,discrepancyNote=? WHERE deliveryId=?").run(now(), actorUserId, discrepancyNote || null, deliveryId);
		database.prepare("UPDATE purchaseOrders SET status='received' WHERE purchaseOrderId=?").run(delivery.purchaseOrderId);
		return { deliveryId, discrepancy };
	});
}

export function switchPlan(database, subscriptionPlan) {
	requireValue(["LowYaw", "HighYaw"].includes(subscriptionPlan), "Invalid subscription plan.");
	transaction(database, () => {
		database.prepare("UPDATE restaurants SET subscriptionPlan=? WHERE restaurantId=1").run(subscriptionPlan);
		if (subscriptionPlan === "LowYaw") {
			database.prepare("UPDATE purchaseOrders SET status='suspended' WHERE status='draft' AND orderType='automatic'").run();
			database.prepare("UPDATE dailySpecials SET status='inactive',deactivatedAt=?,deactivationReason='Plan changed' WHERE status='active'").run(now());
		}
	});
	reconcileRestocks(database);
}
