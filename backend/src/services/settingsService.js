import { textValue, integerValue, requireValue } from "./utilities.js";

export function getSettings(database) {
	return { restaurant: database.prepare("SELECT * FROM restaurants WHERE restaurantId=1").get(), suppliers: database.prepare("SELECT * FROM suppliers ORDER BY supplierName").all() };
}

export function saveRestaurant(database, input) {
	const name = textValue(input.name, "Restaurant name");
	const shippingAddress = textValue(input.shippingAddress, "Shipping address");
	database.prepare("UPDATE restaurants SET name=?,shippingAddress=? WHERE restaurantId=1").run(name, shippingAddress);
	return getSettings(database);
}

export function saveSupplier(database, input, supplierId = null) {
	const supplierName = textValue(input.supplierName, "Supplier name");
	const leadTimeDays = integerValue(input.leadTimeDays, "Lead time");
	requireValue(leadTimeDays <= 30, "Lead time cannot exceed 30 days.");
	const duplicate = database.prepare("SELECT supplierId FROM suppliers WHERE supplierName=? COLLATE NOCASE").get(supplierName);
	requireValue(!duplicate || duplicate.supplierId === supplierId, "Supplier already exists.");
	if (supplierId) {
		requireValue(database.prepare("UPDATE suppliers SET supplierName=?,leadTimeDays=? WHERE supplierId=?").run(supplierName, leadTimeDays, supplierId).changes, "Supplier not found.", 404);
	} else {
		supplierId = Number(database.prepare("INSERT INTO suppliers(supplierName,leadTimeDays) VALUES (?,?)").run(supplierName, leadTimeDays).lastInsertRowid);
	}
	return { supplierId };
}
