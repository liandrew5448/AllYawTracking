export function unitFactor(unit) {
	return { kg: 1000, L: 1000, g: 1, mL: 1, each: 1 }[unit] || 1;
}
export function displayAmount(quantity, unit) {
	return quantity == null ? "" : Number((quantity / unitFactor(unit)).toFixed(6));
}
export function quantityText(quantity, unit) {
	return quantity == null ? "—" : `${displayAmount(quantity, unit).toLocaleString("en-US", { maximumFractionDigits: 3 })} ${unit}`;
}
export function recipeUnit(unit) {
	return { kg: "g", L: "mL" }[unit] || unit;
}
export function money(cents) {
	return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}
export function localDate() {
	return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
export function addDays(date, days) {
	const result = new Date(`${date}T12:00:00Z`);
	result.setUTCDate(result.getUTCDate() + Number(days));
	return result.toISOString().slice(0, 10);
}
export function prettyDate(date) {
	return date ? new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";
}
export function prettyTime(timestamp) {
	return timestamp ? new Date(timestamp).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
}
// Inputs are interpreted in the restaurant timezone even if the presenter is elsewhere.
export function dateTimeInput(timestamp = new Date(Date.now() + 2 * 86400000).toISOString()) {
	const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(timestamp));
	const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
	return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}
export function arrivalTimestamp(value) {
	// Find the UTC instant whose displayed Pacific date/time matches the input.
	const initial = Date.parse(`${value}:00Z`);
	for (const offsetHours of [7, 8]) {
		const candidate = new Date(initial + offsetHours * 3600000).toISOString();
		if (dateTimeInput(candidate) === value) return candidate;
	}
	throw new Error("Choose a valid Pacific date and time.");
}
