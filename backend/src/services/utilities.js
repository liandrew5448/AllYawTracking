export const restaurantTimezone = "America/Los_Angeles";
export const now = () => new Date().toISOString();

const restaurantDateFormatter = new Intl.DateTimeFormat("en-CA", {
	timeZone: restaurantTimezone, year: "numeric", month: "2-digit", day: "2-digit"
});

export function localDate(timestamp = new Date()) {
	return restaurantDateFormatter.format(new Date(timestamp));
}

export function addDays(date, days) {
	const calendarDate = new Date(`${date}T12:00:00Z`);
	calendarDate.setUTCDate(calendarDate.getUTCDate() + days);
	return calendarDate.toISOString().slice(0, 10);
}

// UTC timestamp of local midnight that starts the given restaurant date. Pacific midnight is
// 07:00 or 08:00 UTC depending on daylight saving time; DST never changes at midnight.
export function localDayStart(date) {
	for (const offsetHours of [7, 8]) {
		const candidate = new Date(`${date}T0${offsetHours}:00:00.000Z`);
		if (localDate(candidate) === date && localDate(candidate.getTime() - 1) !== date) return candidate.toISOString();
	}
	throw new Error(`Cannot determine the start of ${date} in ${restaurantTimezone}.`);
}

// Movement timestamps are ISO-8601 UTC strings, so a [start, end) range can use the occurredAt index.
export function sumMovements(database, inventoryItemId, { startTimestamp, endTimestamp = "9999", saleOnly = false }) {
	return database.prepare(`SELECT COALESCE(SUM(quantityChange), 0) AS total FROM inventoryMovements
		WHERE inventoryItemId=? AND occurredAt>=? AND occurredAt<?${saleOnly ? " AND movementType='sale'" : ""}`).get(inventoryItemId, startTimestamp, endTimestamp).total;
}

export function daysBetween(startDate, endDate) {
	return Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000);
}

export function fail(message, status = 400) {
	const error = new Error(message);
	error.status = status;
	throw error;
}

export function requireValue(condition, message, status = 400) {
	if (!condition) fail(message, status);
}

export function numberValue(value, label, minimum = 0) {
	requireValue(value !== "" && value !== null && value !== undefined && typeof value !== "boolean", `${label} is required.`);
	const parsedValue = Number(value);
	requireValue(Number.isFinite(parsedValue) && parsedValue >= minimum && parsedValue <= 1000000000, `${label} must be a valid number of at least ${minimum}.`);
	return parsedValue;
}

export function integerValue(value, label, minimum = 0) {
	const parsedValue = numberValue(value, label, minimum);
	requireValue(Number.isInteger(parsedValue), `${label} must be a whole number.`);
	return parsedValue;
}

export function textValue(value, label) {
	requireValue(typeof value === "string" && value.trim().length > 0 && value.trim().length <= 200, `${label} is required (maximum 200 characters).`);
	return value.trim();
}

export function dateValue(value, label) {
	requireValue(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)), `${label} must be a valid date.`);
	requireValue(new Date(value).toISOString().slice(0, 10) === value, `${label} must be a valid date.`);
	return value;
}

// Require an ISO date-time with an explicit timezone. Date.parse alone accepts values such as "1"
// (read as the year 2001) or a local time whose meaning depends on the server's timezone.
const isoTimestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function timestampValue(value) {
	requireValue(typeof value === "string" && isoTimestampPattern.test(value) && Number.isFinite(Date.parse(value)), "A valid expected arrival date and time is required.");
	dateValue(value.slice(0, 10), "Expected arrival date");
	return new Date(value).toISOString();
}

export function unitFactor(unit) {
	return { g: 1, kg: 1000, mL: 1, L: 1000, each: 1 }[unit];
}

export function baseUnit(unit) {
	return { g: "g", kg: "g", mL: "mL", L: "mL", each: "each" }[unit];
}

export function toBase(value, unit, displayUnit, label = "Quantity", minimum = 0) {
	requireValue(baseUnit(unit) && baseUnit(unit) === baseUnit(displayUnit), "Incompatible measurement units.");
	const quantity = numberValue(value, label, minimum);
	if (unit === "each") requireValue(Number.isInteger(quantity), "Piece quantities must be whole numbers.");
	const baseQuantity = Math.round(quantity * unitFactor(unit) * 1000) / 1000;
	requireValue(quantity === 0 || baseQuantity > 0, `${label} is too small for the stored precision.`);
	return baseQuantity;
}

export function fromBase(value, unit) {
	return Math.round(value / unitFactor(unit) * 1000) / 1000;
}
