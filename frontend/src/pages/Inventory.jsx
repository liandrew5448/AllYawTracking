import React, { useState } from "react";
import { api, useAction, useResource } from "../services/api.js";
import { displayAmount, quantityText, prettyDate, prettyTime } from "../services/format.js";
import { PageHeading, Panel, Button, Icon, Table, Badge, StockStatus, Field, Modal, Feedback, Empty, Resource, ExpirationFields, makeBatch } from "../components/ui.jsx";

function ItemForm({ item, suppliers, onClose }) {
	const action = useAction();
	const [form, setForm] = useState(() => item ? { ...item, lowStockThreshold: displayAmount(item.lowStockThreshold, item.displayUnit), targetStockQuantity: displayAmount(item.targetStockQuantity, item.displayUnit), isPerishable: Boolean(item.isPerishable), defaultShelfLifeMinDays: item.defaultShelfLifeMinDays ?? "", defaultShelfLifeMaxDays: item.defaultShelfLifeMaxDays ?? "" } : { itemName: "", category: "Produce", displayUnit: "kg", isPerishable: true, lowStockThreshold: 0, targetStockQuantity: 0, supplierId: suppliers[0]?.supplierId || "", defaultShelfLifeMinDays: "", defaultShelfLifeMaxDays: "" });
	const [batch, setBatch] = useState(() => makeBatch(form, 0));
	function change(fieldName, value) {
		setForm(previous => ({ ...previous, [fieldName]: value }));
		if (fieldName === "isPerishable") setBatch(previous => ({ ...previous, expirationMethod: value ? "known" : "none" }));
		if (fieldName === "displayUnit") setBatch(previous => ({ ...previous, unit: value }));
	}
	async function save(event) {
		event.preventDefault();
		if (await action.run(() => api(item ? `/inventory/${item.inventoryItemId}` : "/inventory", item ? "PUT" : "POST", { ...form, initialBatch: item ? undefined : batch }), "Ingredient saved.")) onClose();
	}
	return <Modal title={item ? `Edit ${item.itemName}` : "Add ingredient"} onClose={onClose} busy={action.busy}><form onSubmit={save}>
		<div className="form-grid"><Field label="Ingredient name"><input required value={form.itemName} onChange={event => change("itemName", event.target.value)}/></Field><Field label="Category"><input required value={form.category} onChange={event => change("category", event.target.value)}/></Field></div>
		<div className="form-grid"><Field label="Display unit"><select value={form.displayUnit} onChange={event => change("displayUnit", event.target.value)}>{["g", "kg", "mL", "L", "each"].map(unit => <option key={unit}>{unit}</option>)}</select></Field><Field label="Preferred supplier"><select required value={form.supplierId} onChange={event => change("supplierId", Number(event.target.value))}>{suppliers.map(supplier => <option key={supplier.supplierId} value={supplier.supplierId}>{supplier.supplierName}</option>)}</select></Field></div>
		<div className="form-grid"><Field label={`Low-stock threshold (${form.displayUnit})`}><input type="number" required min="0" step={form.displayUnit === "each" ? 1 : "any"} value={form.lowStockThreshold} onChange={event => change("lowStockThreshold", event.target.value)}/></Field><Field label={`Target stock (${form.displayUnit})`}><input type="number" required min="0" step={form.displayUnit === "each" ? 1 : "any"} value={form.targetStockQuantity} onChange={event => change("targetStockQuantity", event.target.value)}/></Field></div>
		<label className="check-field"><input type="checkbox" checked={form.isPerishable} onChange={event => change("isPerishable", event.target.checked)}/> Perishable ingredient</label>
		<div className="form-grid"><Field label="Minimum shelf-life days (optional)"><input type="number" min="0" max="3650" value={form.defaultShelfLifeMinDays} onChange={event => change("defaultShelfLifeMinDays", event.target.value)}/></Field><Field label="Maximum shelf-life days (optional)"><input type="number" min="0" max="3650" value={form.defaultShelfLifeMaxDays} onChange={event => change("defaultShelfLifeMaxDays", event.target.value)}/></Field></div>
		<p className="hint">Shelf-life defaults are planning estimates. Check actual supplier dates. Changes affect future batches only.</p>
		{!item && <><h3>Initial batch</h3><Field label={`Initial quantity (${form.displayUnit})`}><input type="number" min="0" step={form.displayUnit === "each" ? 1 : "any"} required value={batch.quantity} onChange={event => setBatch({ ...batch, quantity: event.target.value })}/></Field>{Number(batch.quantity) > 0 && <ExpirationFields item={form} batch={batch} onChange={setBatch}/>}</>}
		<Feedback action={action}/><div className="form-actions"><Button variant="secondary" onClick={onClose} disabled={action.busy}>Cancel</Button><Button type="submit" disabled={action.busy}>Save ingredient</Button></div>
	</form></Modal>;
}

function BatchForm({ item, batch, onClose }) {
	const action = useAction();
	const [form, setForm] = useState(() => batch ? { ...batch, quantity: displayAmount(batch.remainingQuantity, item.displayUnit), unit: item.displayUnit, movementType: "adjustment", reason: "" } : makeBatch(item));
	async function save(event) {
		event.preventDefault();
		const path = `/inventory/${item.inventoryItemId}/batches${batch ? `/${batch.batchId}` : ""}`;
		if (await action.run(() => api(path, batch ? "PUT" : "POST", form), "Batch saved.")) onClose();
	}
	return <Modal title={batch ? `Adjust batch #${batch.batchId}` : `Add ${item.itemName} batch`} onClose={onClose} busy={action.busy}><form onSubmit={save}>
		<Field label={`${batch ? "Actual remaining" : "Received"} quantity (${item.displayUnit})`}><input type="number" min={batch ? 0 : 0.001} step={item.displayUnit === "each" ? 1 : "any"} required value={form.quantity} onChange={event => setForm({ ...form, quantity: event.target.value })}/></Field>
		<ExpirationFields item={item} batch={form} onChange={setForm}/>
		{batch && <><Field label="Movement type"><select value={form.movementType} onChange={event => setForm({ ...form, movementType: event.target.value })}><option value="adjustment">Stock or date correction</option><option value="waste">Discarded / spoiled stock</option></select></Field><Field label="Reason"><input required value={form.reason} onChange={event => setForm({ ...form, reason: event.target.value })} placeholder="Explain the correction"/></Field></>}
		<Feedback action={action}/><div className="form-actions"><Button variant="secondary" onClick={onClose} disabled={action.busy}>Cancel</Button><Button type="submit" disabled={action.busy}>Save batch</Button></div>
	</form></Modal>;
}

function ItemDetail({ itemId, manager, onClose }) {
	const resource = useResource(`/inventory/${itemId}`);
	const forecast = useResource(`/forecasts/${itemId}`, { recordPath: `/inventory/${itemId}` });
	const action = useAction();
	const [batchEditor, setBatchEditor] = useState(null);
	return <Modal title={resource.data?.itemName || "Ingredient details"} onClose={onClose}><Resource resource={resource}>{item => <>
		<div className="mini-metrics"><div><small>Physical stock</small><strong>{quantityText(item.physicalQuantity, item.displayUnit)}</strong></div><div><small>Usable stock</small><strong>{quantityText(item.usableQuantity, item.displayUnit)}</strong></div><div><small>Expired stock</small><strong>{quantityText(item.expiredQuantity, item.displayUnit)}</strong></div></div>
		{forecast.data && <p className="hint">Predicted future waste: <strong>{forecast.data.predictedWasteQuantity === null ? "Insufficient history" : quantityText(forecast.data.predictedWasteQuantity, item.displayUnit)}</strong>. Based on {forecast.data.observedDays} completed demand days.</p>}
		<div className="section-row"><h3>Inventory batches</h3>{manager && <Button variant="secondary" onClick={() => setBatchEditor({ item, batch: null })}><Icon name="plus" size={16}/> Add batch</Button>}</div>
		{item.batches.length ? <Table headings={["Batch", "Remaining", "Cutoff", "Method", "Status", ...(manager ? ["Action"] : [])]}>{item.batches.map(batch => <tr key={batch.batchId}><td>#{batch.batchId}</td><td>{quantityText(batch.remainingQuantity, item.displayUnit)}</td><td>{prettyDate(batch.effectiveExpirationDate)}</td><td>{batch.expirationMethod === "range" ? `${prettyDate(batch.earliestExpirationDate)} – ${prettyDate(batch.latestExpirationDate)}` : batch.expirationMethod}</td><td><Badge tone={batch.effectiveExpirationDate && batch.effectiveExpirationDate <= new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date()) ? "danger" : "good"}>{batch.effectiveExpirationDate && batch.effectiveExpirationDate <= new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date()) ? "Expired" : "Usable"}</Badge></td>{manager && <td><Button variant="ghost" onClick={() => setBatchEditor({ item, batch })}>Adjust</Button></td>}</tr>)}</Table> : <Empty>No remaining batches.</Empty>}
		<h3>Movement history</h3><Table headings={["Time", "Type", "Change", "Reason / reference"]}>{item.movements.map(movement => <tr key={movement.movementId}><td>{prettyTime(movement.occurredAt)}</td><td>{movement.movementType}</td><td>{quantityText(movement.quantityChange, item.displayUnit)}</td><td>{movement.reason || movement.reference || "—"}</td></tr>)}</Table>
		{manager && <div className="form-actions"><Button variant="danger" disabled={action.busy} onClick={async () => { if (window.confirm(`Archive ${item.itemName}? Historical records will remain.`) && await action.run(() => api(`/inventory/${item.inventoryItemId}`, "DELETE"))) onClose(); }}>Archive ingredient</Button></div>}<Feedback action={action}/>
		{batchEditor && <BatchForm {...batchEditor} onClose={() => setBatchEditor(null)}/>}
	</>}</Resource></Modal>;
}

export default function Inventory({ session }) {
	const manager = session.user.role === "admin";
	const resource = useResource("/inventory");
	const settings = useResource("/settings");
	const [search, setSearch] = useState("");
	const [filter, setFilter] = useState("all");
	const [cutoff, setCutoff] = useState("");
	const [quantityLimit, setQuantityLimit] = useState("");
	const [comparison, setComparison] = useState("below");
	const [columns, setColumns] = useState(["Usable", "Status"]);
	const [editor, setEditor] = useState(null);
	const [selectedItemId, setSelectedItemId] = useState(null);
	const optionalColumns = ["Category", "Usable", "Expired", "Threshold", "Target", "Opening stock", "24h net change", "Status"];
	function cell(item, column) {
		if (column === "Category") return item.category;
		if (column === "Status") return <StockStatus item={item}/>;
		const fields = { Usable: "usableQuantity", Expired: "expiredQuantity", Threshold: "lowStockThreshold", Target: "targetStockQuantity", "Opening stock": "openingQuantity", "24h net change": "last24HourNet" };
		return quantityText(item[fields[column]], item.displayUnit);
	}
	return <><PageHeading eyebrow="STOCK MANAGEMENT" title="Inventory" description="Track physical stock, usable batches and conservative expiration dates." actions={manager && <Button disabled={!settings.data} onClick={() => setEditor({ item: null })}><Icon name="plus" size={17}/> Add ingredient</Button>}/>
		<Panel title="Current inventory" description="Open a row to review batches and movement history. Quantities are estimated from recorded activity.">
			<div className="toolbar"><input aria-label="Search ingredients" placeholder="Search ingredients…" value={search} onChange={event => setSearch(event.target.value)}/><select aria-label="Filter status" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All statuses</option><option value="low">Low stock</option><option value="expiring">Expiring soon</option><option value="expired">Expired stock</option></select><details className="column-picker"><summary>Columns & filters</summary><div className="column-options">{optionalColumns.map(column => <label className="check-field" key={column}><input type="checkbox" checked={columns.includes(column)} onChange={event => setColumns(previous => event.target.checked ? [...previous, column] : previous.filter(value => value !== column))}/>{column}</label>)}<Field label="Expiration before"><input type="date" value={cutoff} onChange={event => setCutoff(event.target.value)}/></Field><Field label="Quantity in displayed unit"><input type="number" min="0" step="any" value={quantityLimit} onChange={event => setQuantityLimit(event.target.value)}/></Field><select aria-label="Quantity comparison" value={comparison} onChange={event => setComparison(event.target.value)}><option value="below">At or below</option><option value="above">At or above</option></select></div></details></div>
			<Resource resource={resource}>{items => {
				const visibleItems = items.filter(item => item.itemName.toLowerCase().includes(search.toLowerCase()) && (filter === "all" || (filter === "low" && item.lowStock) || (filter === "expiring" && item.expiringQuantity > 0) || (filter === "expired" && item.expiredQuantity > 0)) && (!cutoff || (item.nearestExpirationDate && item.nearestExpirationDate < cutoff)) && (quantityLimit === "" || (comparison === "below" ? displayAmount(item.physicalQuantity, item.displayUnit) <= Number(quantityLimit) : displayAmount(item.physicalQuantity, item.displayUnit) >= Number(quantityLimit))));
				return visibleItems.length ? <Table headings={["Ingredient", "Current quantity", "Nearest expiration", ...columns, "Actions"]}>{visibleItems.map(item => <tr key={item.inventoryItemId}><td><button type="button" className="text-link" onClick={() => setSelectedItemId(item.inventoryItemId)}>{item.itemName}</button></td><td className="quantity">{quantityText(item.physicalQuantity, item.displayUnit)}</td><td>{prettyDate(item.nearestExpirationDate)}{item.batches.find(batch => batch.effectiveExpirationDate === item.nearestExpirationDate)?.expirationMethod === "range" && <small>Estimated cutoff</small>}</td>{columns.map(column => <td key={column}>{cell(item, column)}</td>)}<td><div className="row-actions"><Button variant="ghost" onClick={() => setSelectedItemId(item.inventoryItemId)}>Batches</Button>{manager && <Button variant="ghost" disabled={!settings.data} onClick={() => setEditor({ item })}>Edit</Button>}</div></td></tr>)}</Table> : <Empty>No ingredients match these filters.</Empty>;
			}}</Resource>
		</Panel>
		{editor && <ItemForm item={editor.item} suppliers={settings.data.suppliers} onClose={() => setEditor(null)}/>}
		{selectedItemId && <ItemDetail itemId={selectedItemId} manager={manager} onClose={() => setSelectedItemId(null)}/>}
	</>;
}
