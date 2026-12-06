import React, { useEffect, useRef, useState } from "react";
import { addDays, localDate, quantityText, prettyDate } from "../services/format.js";

export function Icon({ name, size = 20 }) {
	const paths = {
		dashboard: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
		inventory: <><path d="m12 3 9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8M7.5 5.5l9 5"/></>,
		menu: <><path d="M4 3v7c0 4 6 4 6 0V3M7 3v18M19 3c-4 2-5 6-5 11h5M19 3v18"/></>,
		pos: <><rect x="3" y="3" width="18" height="13" rx="2"/><path d="M8 21h8M12 16v5M7 7h10"/></>,
		forecast: <><path d="M3 3v18h18M6 15l5-6 4 3 6-7"/><path d="M17 5h4v4"/></>,
		orders: <><rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 10h6M9 14h6M9 18h4"/></>,
		truck: <><path d="M3 6h12v12H3zM15 10h4l3 4v4h-7"/><circle cx="7" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></>,
		specials: <><path d="m12 2 2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2zM19 2v5M16.5 4.5h5"/></>,
		settings: <><circle cx="12" cy="12" r="3"/><path d="m10 3-.6 2.5-2 .9L5 5l-2 3 2 1.8v2.5L3 14l2 3 2.4-1.4 2 .9L10 19h4l.6-2.5 2-.9L19 17l2-3-2-1.7V9.8L21 8l-2-3-2.4 1.4-2-.9L14 3z"/></>,
		alert: <><path d="M12 3 2 20h20zM12 9v5M12 17h.01"/></>,
		leaf: <><path d="M12 2v20" strokeDasharray="2 1.6"/><path d="M3.5 4.2 20.7 14" strokeDasharray="2 1.6"/><path d="M5 15.5 21 2.4" strokeDasharray="2 1.6"/><path d="M8.5 16.6Q12 9.8 15.8 16.2"/><path d="M8.5 16.6C8 19.5 11 20 14 19.4 17 19 19 18 20.5 16.8M18.6 15.9 21 16.7 19.6 19"/></>,
		logout: <><path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/></>,
		chevron: <path d="m9 5 7 7-7 7"/>,
		collapse: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></>,
		plus: <path d="M12 5v14M5 12h14"/>,
		clock: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
		check: <path d="m4 12 5 5L20 6"/>,
		cart: <><path d="M2 3h3l3 12h11l3-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>
	};
	return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.leaf}</svg>;
}

export function Button({ children, variant = "primary", type = "button", ...properties }) {
	return <button type={type} className={`button ${variant}`} {...properties}>{children}</button>;
}
export function PageHeading({ eyebrow, title, description, actions }) {
	return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{actions && <div className="actions">{actions}</div>}</div>;
}
export function Panel({ title, description, actions, children, className = "" }) {
	return <section className={`panel ${className}`}>
		{title && <div className="panel-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{actions}</div>}
		{children}
	</section>;
}
export function Badge({ children, tone = "neutral" }) {
	return <span className={`badge ${tone}`}>{children}</span>;
}
export function Empty({ children }) {
	return <div className="empty"><Icon name="leaf" size={26}/><p>{children}</p></div>;
}
const menuImageExtensions = ["jpg", "jpeg", "png", "webp"];
export function MenuImage({ name, size = 30 }) {
	const [attempt, setAttempt] = useState(0);
	const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
	if (attempt >= menuImageExtensions.length) return <Icon name="menu" size={size}/>;
	return <img className="menu-image" src={`/menu/${slug}.${menuImageExtensions[attempt]}`} alt={name} onError={() => setAttempt(attempt + 1)}/>;
}
export function Feedback({ action }) {
	return <>{action.error && <div className="feedback error" role="alert">{action.error}</div>}{action.message && <div className="feedback success" role="status">{action.message}</div>}</>;
}
export function Resource({ resource, children }) {
	if (resource.loading && !resource.data) return <div className="loading" role="status">Loading kitchen records…</div>;
	return <>{resource.error && <div className="feedback error" role="alert">{resource.error}</div>}{resource.data && children(resource.data)}</>;
}
export function Field({ label, hint, children }) {
	return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function Modal({ title, children, onClose, busy = false }) {
	const dialogReference = useRef(null);
	useEffect(() => {
		const dialog = dialogReference.current;
		dialog.showModal();
		return () => { if (dialog.open) dialog.close(); };
	}, []);
	return <dialog className="modal" aria-label={title} ref={dialogReference} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
		<div className="modal-heading"><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button></div>
		{children}
	</dialog>;
}
export function Table({ headings, children }) {
	return <div className="table-scroll"><table><thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function StockStatus({ item }) {
	return <div className="badge-group">
		{item.lowStock && <Badge tone="warning">Low stock</Badge>}
		{item.expiringQuantity > 0 && <Badge tone="warning">Expiring soon</Badge>}
		{item.expiredQuantity > 0 && <Badge tone="danger">Expired stock</Badge>}
		{!item.lowStock && !item.expiringQuantity && !item.expiredQuantity && <Badge tone="good">Healthy</Badge>}
	</div>;
}
export function makeBatch(item, quantity = "") {
	return { quantity, unit: item.displayUnit, expirationMethod: item.isPerishable ? (item.defaultShelfLifeMinDays == null || item.defaultShelfLifeMinDays === "" ? "known" : "range") : "none", earliestExpirationDate: item.defaultShelfLifeMinDays == null || item.defaultShelfLifeMinDays === "" ? "" : addDays(localDate(), item.defaultShelfLifeMinDays), latestExpirationDate: item.defaultShelfLifeMaxDays == null || item.defaultShelfLifeMaxDays === "" ? "" : addDays(localDate(), item.defaultShelfLifeMaxDays) };
}
export function ExpirationFields({ item, batch, onChange }) {
	return <>
		<Field label="Expiration method"><select value={batch.expirationMethod} onChange={event => onChange({ ...batch, expirationMethod: event.target.value })}><option value="known">Known supplier date</option><option value="range">Estimated range</option>{!item.isPerishable && <option value="none">No expiration (nonperishable)</option>}</select></Field>
		{batch.expirationMethod !== "none" && <div className="form-grid">
			<Field label={batch.expirationMethod === "range" ? "Earliest estimated date" : "Known expiration date"}><input type="date" required={Number(batch.quantity) > 0} value={batch.earliestExpirationDate || ""} onChange={event => onChange({ ...batch, earliestExpirationDate: event.target.value })}/></Field>
			{batch.expirationMethod === "range" && <Field label="Latest estimated date"><input type="date" min={batch.earliestExpirationDate || undefined} required={Number(batch.quantity) > 0} value={batch.latestExpirationDate || ""} onChange={event => onChange({ ...batch, latestExpirationDate: event.target.value })}/></Field>}
		</div>}
		{batch.expirationMethod === "range" && <div className="hint">Conservative planning cutoff: <strong>{prettyDate(batch.earliestExpirationDate)}</strong>. Verify the dates against the received ingredients.</div>}
		{batch.earliestExpirationDate && batch.expirationMethod !== "none" && batch.earliestExpirationDate <= localDate() && <div className="feedback warning">This batch will be treated as expired/unusable. Verify before saving.</div>}
	</>;
}
export function IngredientLines({ inventory, lines, onChange, recipe = false }) {
	function replaceLine(lineIndex, changedLine) {
		onChange(lines.map((line, index) => index === lineIndex ? changedLine : line));
	}
	return <div className="line-editor">
		{lines.map((line, lineIndex) => {
			const item = inventory.find(ingredient => ingredient.inventoryItemId === Number(line.inventoryItemId));
			const compatibleUnits = item ? ({ kg: ["kg", "g"], g: ["g", "kg"], L: ["L", "mL"], mL: ["mL", "L"], each: ["each"] }[item.displayUnit]) : [];
			return <div className="ingredient-line" key={lineIndex}>
				<Field label="Ingredient"><select required value={line.inventoryItemId} onChange={event => {
					const chosenItem = inventory.find(ingredient => ingredient.inventoryItemId === Number(event.target.value));
					replaceLine(lineIndex, { inventoryItemId: Number(event.target.value), quantity: "", unit: recipe ? ({ kg: "g", L: "mL" }[chosenItem.displayUnit] || chosenItem.displayUnit) : chosenItem.displayUnit });
				}}><option value="" disabled>Choose ingredient</option>{inventory.map(ingredient => <option key={ingredient.inventoryItemId} value={ingredient.inventoryItemId}>{ingredient.itemName}</option>)}</select></Field>
				<Field label={recipe ? "Per serving" : "Quantity"}><input type="number" required min={line.unit === "each" ? 1 : 0.001} step={line.unit === "each" ? 1 : "any"} value={line.quantity} onChange={event => replaceLine(lineIndex, { ...line, quantity: event.target.value })}/></Field>
				<Field label="Unit"><select value={line.unit} onChange={event => replaceLine(lineIndex, { ...line, unit: event.target.value })}>{compatibleUnits.map(unit => <option key={unit}>{unit}</option>)}</select></Field>
				<Button variant="ghost" aria-label={`Remove ingredient ${lineIndex + 1}`} onClick={() => onChange(lines.filter((unusedLine, index) => index !== lineIndex))}>Remove</Button>
				{item && !recipe && <small className="line-stock">Usable stock: {quantityText(item.usableQuantity, item.displayUnit)}</small>}
			</div>;
		})}
		<Button variant="secondary" onClick={() => onChange([...lines, { inventoryItemId: "", quantity: "", unit: "" }])}><Icon name="plus" size={16}/> Add ingredient</Button>
	</div>;
}
