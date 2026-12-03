import React, { useState } from "react";
import { api, useResource, useAction } from "../services/api.js";
import { displayAmount, quantityText, dateTimeInput, arrivalTimestamp, prettyTime } from "../services/format.js";
import { PageHeading, Panel, Button, Icon, Badge, Table, Field, Modal, Feedback, Empty, Resource, IngredientLines } from "../components/ui.jsx";

function DraftEditor({ order, inventory, restaurant, onClose }) {
	const action = useAction();
	const [lines, setLines] = useState(() => order.lines.map(line => ({ inventoryItemId: line.inventoryItemId, quantity: displayAmount(line.requestedQuantity, line.displayUnit), unit: line.displayUnit })));
	const [expectedArrival, setExpectedArrival] = useState(() => dateTimeInput(order.expectedDeliveryAt));
	const [notes, setNotes] = useState(order.notes || "");
	async function save(event) {
		event.preventDefault();
		if (await action.run(() => api(`/purchase-orders/${order.purchaseOrderId}`, "PUT", { lines, expectedDeliveryAt: arrivalTimestamp(expectedArrival), notes }), "Draft updated.")) onClose();
	}
	return <Modal title={`Review purchase request #${order.purchaseOrderId}`} onClose={onClose} busy={action.busy}><form onSubmit={save}>
		<p><strong>Supplier:</strong> {order.supplierName}</p><p className="hint">Shipping to {restaurant.shippingAddress}. No real external order will be sent.</p>
		<IngredientLines inventory={inventory} lines={lines} onChange={setLines}/><Field label="Expected arrival (Pacific time)"><input type="datetime-local" required value={expectedArrival} onChange={event => setExpectedArrival(event.target.value)}/></Field><Field label="Order notes"><textarea value={notes} onChange={event => setNotes(event.target.value)}/></Field>
		<Feedback action={action}/><div className="form-actions"><Button variant="secondary" disabled={action.busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={action.busy}>Save reviewed draft</Button></div>
	</form></Modal>;
}

export default function Orders({ session, navigate, setManualPrefill }) {
	const manager = session.user.role === "admin";
	const highYaw = session.restaurant.subscriptionPlan === "HighYaw";
	const recommendations = useResource("/restock-recommendations");
	const purchases = useResource("/purchase-orders");
	const inventory = useResource("/inventory");
	const action = useAction();
	const [editing, setEditing] = useState(null);
	const [approving, setApproving] = useState(null);
	function recordRecommendation(line) {
		setManualPrefill({ supplierId: line.supplierId, lines: [{ inventoryItemId: line.inventoryItemId, quantity: displayAmount(line.recommendedQuantity, line.displayUnit), unit: line.displayUnit }] });
		navigate("/manual-order");
	}
	return <><PageHeading eyebrow="SUPPLY MANAGEMENT" title={highYaw ? "Order requests" : "Restock recommendations"} description={highYaw ? "Automatically prepared purchase requests await your explicit approval." : "Get suggested quantities, place your own supplier orders, then record them here."} actions={manager && <Button onClick={() => { setManualPrefill(null); navigate("/manual-order"); }}><Icon name="plus" size={17}/> Record manual order</Button>}/><Feedback action={action}/>
		<Panel title="Restock recommendations" description="Target minus usable stock and outstanding orders. These suggestions do not add inventory."><Resource resource={recommendations}>{lines => lines.length ? <Table headings={["Ingredient", "Usable stock", "Threshold", "Target", "Incoming", "Suggested order", "Supplier", ...(manager ? ["Action"] : [])]}>{lines.map(line => <tr key={line.inventoryItemId}><td><strong>{line.itemName}</strong></td><td>{quantityText(line.usableQuantity, line.displayUnit)}</td><td>{quantityText(line.lowStockThreshold, line.displayUnit)}</td><td>{quantityText(line.targetStockQuantity, line.displayUnit)}</td><td>{quantityText(line.incomingQuantity, line.displayUnit)}</td><td><strong>{quantityText(line.recommendedQuantity, line.displayUnit)}</strong>{!line.recommendedQuantity && <small>Covered by orders</small>}</td><td>{line.supplierName}</td>{manager && <td><Button variant="secondary" disabled={!line.recommendedQuantity} onClick={() => recordRecommendation(line)}>Record manually</Button></td>}</tr>)}</Table> : <Empty>All ingredients are above their restock thresholds.</Empty>}</Resource></Panel>
		{highYaw && <Panel title="Automatic purchase requests" description="Grouped by preferred supplier. Review the full list before approving a simulated order." actions={manager && <Button variant="secondary" disabled={action.busy} onClick={() => { if (window.confirm("Regenerate drafts from current recommendations? Unsaved and manually edited draft quantities will be replaced.")) action.run(() => api("/purchase-orders/regenerate", "POST"), "Drafts refreshed."); }}>Regenerate</Button>}>
			<Resource resource={purchases}>{orders => {
				const drafts = orders.filter(order => order.status === "draft");
				return drafts.length ? drafts.map(order => <article className="order-card" key={order.purchaseOrderId}><div className="section-row"><div><h3>Request #{order.purchaseOrderId} · {order.supplierName}</h3><p>Expected {prettyTime(order.expectedDeliveryAt)} PT</p></div><Badge tone="warning">Awaiting approval</Badge></div>{order.stale && <div className="feedback warning">Stock changed since this draft was prepared. Review quantities before approving.</div>}<Table headings={["Ingredient", "Usable now", "Quantity to order"]}>{order.lines.map(line => <tr key={line.purchaseOrderItemId}><td>{line.itemName}</td><td>{quantityText(inventory.data?.find(item => item.inventoryItemId === line.inventoryItemId)?.usableQuantity, line.displayUnit)}</td><td><strong>{quantityText(line.requestedQuantity, line.displayUnit)}</strong></td></tr>)}</Table>{order.notes && <p className="hint">{order.notes}</p>}{manager && <div className="row-actions"><Button variant="secondary" disabled={!inventory.data || action.busy} onClick={() => setEditing(order)}>Edit request</Button><Button variant="ghost" disabled={action.busy} onClick={() => { if (window.confirm("Cancel this request? It will stay cancelled until recommendations change or you regenerate.")) action.run(() => api(`/purchase-orders/${order.purchaseOrderId}/cancel`, "POST"), "Request cancelled."); }}>Cancel request</Button><Button disabled={action.busy} onClick={() => setApproving(order)}>Approve &amp; send (demo)</Button></div>}</article>) : <Empty>No automatic requests awaiting approval.</Empty>;
			}}</Resource>
		</Panel>}
		<Panel title="Purchase history" description="Manual external records and simulated submitted purchases."><Resource resource={purchases}>{orders => {
			const history = orders.filter(order => order.status !== "draft");
			return history.length ? <Table headings={["Order", "Supplier", "Origin", "Status", "Items", "Reference"]}>{history.map(order => <tr key={order.purchaseOrderId}><td>#{order.purchaseOrderId}</td><td>{order.supplierName}</td><td>{order.orderType === "manual" ? "External manual" : "Simulated automatic"}</td><td><Badge tone={order.status === "received" ? "good" : "neutral"}>{order.status}</Badge></td><td>{order.lines.map(line => `${line.itemName}: ${quantityText(line.requestedQuantity, line.displayUnit)}`).join(" · ")}</td><td>{order.reference || "—"}</td></tr>)}</Table> : <Empty>No purchase history.</Empty>;
		}}</Resource></Panel>
		{editing && <DraftEditor order={editing} inventory={inventory.data} restaurant={session.restaurant} onClose={() => setEditing(null)}/>}
		{approving && <Modal title={`Confirm order #${approving.purchaseOrderId}`} onClose={() => setApproving(null)} busy={action.busy}><p>Send this request to the simulated supplier, {approving.supplierName}?</p><Table headings={["Ingredient", "Quantity"]}>{approving.lines.map(line => <tr key={line.purchaseOrderItemId}><td>{line.itemName}</td><td>{quantityText(line.requestedQuantity, line.displayUnit)}</td></tr>)}</Table><p className="hint">An incoming delivery will be created. Stock will not increase until you confirm receipt.</p><Feedback action={action}/><div className="form-actions"><Button variant="secondary" onClick={() => setApproving(null)} disabled={action.busy}>Go back</Button><Button disabled={action.busy} onClick={async () => { if (await action.run(() => api(`/purchase-orders/${approving.purchaseOrderId}/approve`, "POST", { revision: approving.revision }), "Simulated order sent. Check Deliveries.")) setApproving(null); }}>Confirm simulated submission</Button></div></Modal>}
	</>;
}

export function ManualOrder({ session, prefill, navigate, clearPrefill }) {
	const inventory = useResource("/inventory");
	const settings = useResource("/settings");
	const action = useAction();
	const [supplierId, setSupplierId] = useState(prefill?.supplierId || "");
	const [lines, setLines] = useState(prefill?.lines || [{ inventoryItemId: "", quantity: "", unit: "" }]);
	const [arrival, setArrival] = useState(() => dateTimeInput());
	const [reference, setReference] = useState("");
	const [notes, setNotes] = useState("");
	const [newIngredient, setNewIngredient] = useState(false);
	const [newItem, setNewItem] = useState({ itemName: "", category: "General", displayUnit: "kg", isPerishable: true, lowStockThreshold: 0, targetStockQuantity: 0 });
	const activeSupplier = supplierId || settings.data?.suppliers[0]?.supplierId || "";
	async function save(event) {
		event.preventDefault();
		if (await action.run(() => api("/purchase-orders/manual", "POST", { supplierId: activeSupplier, lines, expectedDeliveryAt: arrivalTimestamp(arrival), reference, notes }), "External order recorded.")) {
			clearPrefill();
			navigate("/deliveries");
		}
	}
	return <><PageHeading eyebrow="MANUAL PURCHASES" title="Record manual order" description="After placing an order with a supplier outside AYT, record what you actually ordered. This does not send a purchase."/>
		<Panel title="Externally placed supplier order" description="Both plans support manual records. Stock remains unchanged until delivery receipt."><Resource resource={settings}>{data => <Resource resource={inventory}>{items => <form onSubmit={save}>
			<div className="form-grid"><Field label="Supplier"><select required value={activeSupplier} onChange={event => setSupplierId(Number(event.target.value))}>{data.suppliers.map(supplier => <option key={supplier.supplierId} value={supplier.supplierId}>{supplier.supplierName}</option>)}</select></Field><Field label="Expected arrival (Pacific time)"><input required type="datetime-local" value={arrival} onChange={event => setArrival(event.target.value)}/></Field></div>
			<p className="hint">Shipping address: {session.restaurant.shippingAddress}</p><div className="section-row"><h3>Ordered ingredients</h3><Button variant="ghost" onClick={() => setNewIngredient(true)}>Define a new ingredient</Button></div>
			<IngredientLines inventory={items} lines={lines} onChange={setLines}/>
			<Field label="External order reference (optional)"><input value={reference} onChange={event => setReference(event.target.value)} placeholder="Supplier confirmation number"/></Field><Field label="Notes (optional)"><textarea value={notes} onChange={event => setNotes(event.target.value)} rows="3"/></Field>
			<Feedback action={action}/><div className="form-actions"><Button variant="secondary" onClick={() => navigate("/orders")} disabled={action.busy}>Cancel</Button><Button type="submit" disabled={action.busy}>Save manual order / mark ordered</Button></div>
		</form>}</Resource>}</Resource></Panel>
		{newIngredient && <Modal title="Define new ingredient" onClose={() => setNewIngredient(false)} busy={action.busy}><form onSubmit={async event => {
			event.preventDefault();
			if (await action.run(async () => {
				const item = await api("/inventory", "POST", { ...newItem, supplierId: activeSupplier });
				setLines(previous => [...previous.filter(line => line.inventoryItemId), { inventoryItemId: item.inventoryItemId, quantity: "", unit: item.displayUnit }]);
			})) setNewIngredient(false);
		}}><p className="hint">The ingredient will start at zero stock. A later delivery receipt will create its first batch.</p><Field label="Ingredient name"><input required value={newItem.itemName} onChange={event => setNewItem({ ...newItem, itemName: event.target.value })}/></Field><Field label="Category"><input value={newItem.category} onChange={event => setNewItem({ ...newItem, category: event.target.value })}/></Field><Field label="Measurement unit"><select value={newItem.displayUnit} onChange={event => setNewItem({ ...newItem, displayUnit: event.target.value })}>{["g", "kg", "mL", "L", "each"].map(unit => <option key={unit}>{unit}</option>)}</select></Field><label className="check-field"><input type="checkbox" checked={newItem.isPerishable} onChange={event => setNewItem({ ...newItem, isPerishable: event.target.checked })}/> Perishable</label><Feedback action={action}/><div className="form-actions"><Button variant="secondary" onClick={() => setNewIngredient(false)}>Cancel</Button><Button type="submit" disabled={action.busy}>Create ingredient</Button></div></form></Modal>}
	</>;
}
