import React, { useState } from "react";
import { api, useResource, useAction } from "../services/api.js";
import { displayAmount, quantityText, prettyTime, prettyDate } from "../services/format.js";
import { PageHeading, Panel, Button, Icon, Badge, Table, Field, Modal, Feedback, Empty, Resource, ExpirationFields, makeBatch } from "../components/ui.jsx";

function ReceiptForm({ delivery, onClose, onReceived }) {
	const action = useAction();
	const [lines, setLines] = useState(() => delivery.lines.map(line => ({ deliveryItemId: line.deliveryItemId, batches: [makeBatch(line, displayAmount(line.requestedQuantity, line.displayUnit))] })));
	const [discrepancyNote, setDiscrepancyNote] = useState("");
	function changeBatch(lineIndex, batchIndex, batch) {
		setLines(previous => previous.map((line, index) => index === lineIndex ? { ...line, batches: line.batches.map((currentBatch, indexOfBatch) => indexOfBatch === batchIndex ? batch : currentBatch) } : line));
	}
	const discrepancy = lines.some((line, lineIndex) => Math.abs(line.batches.reduce((total, batch) => total + Number(batch.quantity || 0), 0) - displayAmount(delivery.lines[lineIndex].requestedQuantity, delivery.lines[lineIndex].displayUnit)) > 0.000001);
	async function receive(event) {
		event.preventDefault();
		if (await action.run(() => api(`/deliveries/${delivery.deliveryId}/receive`, "POST", { lines, discrepancyNote }), "Delivery received. Inventory updated.")) onReceived();
	}
	return <Modal title={`Receive delivery #${delivery.deliveryId}`} onClose={onClose} busy={action.busy}><form onSubmit={receive}>
		<div className="feedback warning">Confirm only ingredients actually received. Inspect goods and verify expiration information. This final receipt closes the shipment; unreceived quantities will not remain on backorder.</div>
		{lines.map((line, lineIndex) => {
			const expected = delivery.lines[lineIndex];
			return <section className="receipt-line" key={line.deliveryItemId}><div className="section-row"><h3>{expected.itemName}</h3><Badge>Ordered: {quantityText(expected.requestedQuantity, expected.displayUnit)}</Badge></div>
				{line.batches.map((batch, batchIndex) => <div className="batch-form" key={batchIndex}><div className="section-row"><strong>Batch {batchIndex + 1}</strong>{line.batches.length > 1 && <Button variant="ghost" onClick={() => setLines(previous => previous.map((currentLine, index) => index === lineIndex ? { ...currentLine, batches: currentLine.batches.filter((unusedBatch, indexOfBatch) => indexOfBatch !== batchIndex) } : currentLine))}>Remove batch</Button>}</div>
					<Field label={`Actual received (${expected.displayUnit})`}><input type="number" required min="0" step={expected.displayUnit === "each" ? 1 : "any"} value={batch.quantity} onChange={event => changeBatch(lineIndex, batchIndex, { ...batch, quantity: event.target.value })}/></Field>{Number(batch.quantity) > 0 && <ExpirationFields item={expected} batch={batch} onChange={updatedBatch => changeBatch(lineIndex, batchIndex, updatedBatch)}/>}
				</div>)}<Button variant="secondary" onClick={() => setLines(previous => previous.map((currentLine, index) => index === lineIndex ? { ...currentLine, batches: [...currentLine.batches, makeBatch(expected, 0)] } : currentLine))}>+ Split into another batch</Button>
			</section>;
		})}
		{discrepancy && <div className="feedback warning">One or more received quantities differ from the original order. Record the reason below.</div>}
		<Field label={`Discrepancy / receipt notes${discrepancy ? " (required)" : " (optional)"}`}><textarea required={discrepancy} rows="2" value={discrepancyNote} onChange={event => setDiscrepancyNote(event.target.value)}/></Field><Feedback action={action}/><div className="form-actions"><Button variant="secondary" onClick={onClose} disabled={action.busy}>Cancel</Button><Button type="submit" disabled={action.busy}>Confirm delivery received</Button></div>
	</form></Modal>;
}

export default function Deliveries({ session }) {
	const manager = session.user.role === "admin";
	const resource = useResource("/deliveries");
	const [tab, setTab] = useState("incoming");
	const [receipt, setReceipt] = useState(null);
	const [message, setMessage] = useState("");
	return <><PageHeading eyebrow="SUPPLIER SHIPMENTS" title="Deliveries" description="Track outstanding orders and confirm actual received quantities. Shipping details are simulated or manually recorded."/>{message && <div className="feedback success" role="status">{message}</div>}
		<Panel title="Shipment records" actions={<div className="segmented"><button type="button" className={tab === "incoming" ? "active" : ""} onClick={() => setTab("incoming")}>Incoming</button><button type="button" className={tab === "received" ? "active" : ""} onClick={() => setTab("received")}>History</button></div>}><Resource resource={resource}>{deliveries => {
			const visibleDeliveries = deliveries.filter(delivery => delivery.status === tab);
			return visibleDeliveries.length ? visibleDeliveries.map(delivery => <article className="order-card" key={delivery.deliveryId}><div className="section-row"><div><h3>Delivery #{delivery.deliveryId} · {delivery.supplierName}</h3><p>{delivery.reference} · {delivery.orderType === "manual" ? "External order record" : "Simulated supplier"}</p></div><Badge tone={delivery.status === "received" ? "good" : "warning"}>{delivery.status === "received" ? "Received" : Date.parse(delivery.expectedArrivalAt) < Date.now() ? "Overdue" : "Incoming"}</Badge></div><div className="delivery-meta"><Icon name="truck" size={18}/><span>Expected arrival: {prettyTime(delivery.expectedArrivalAt)} PT</span>{delivery.receivedAt && <span>Received: {prettyTime(delivery.receivedAt)} PT</span>}</div><Table headings={["Ingredient", "Ordered quantity", ...(delivery.status === "received" ? ["Received quantity"] : [])]}>{delivery.lines.map(line => <tr key={line.deliveryItemId}><td>{line.itemName}</td><td>{quantityText(line.requestedQuantity, line.displayUnit)}</td>{delivery.status === "received" && <td>{quantityText(line.receivedQuantity, line.displayUnit)}</td>}</tr>)}</Table>{delivery.discrepancyNote && <p className="hint">Receipt note: {delivery.discrepancyNote}</p>}{delivery.status === "incoming" && manager && <div className="row-actions"><Button onClick={() => setReceipt(delivery)}>Confirm receipt</Button></div>}{delivery.status === "incoming" && !manager && <p className="hint">Only a manager may confirm receipt.</p>}</article>) : <Empty>No {tab === "incoming" ? "incoming deliveries" : "completed deliveries"}.</Empty>;
		}}</Resource></Panel>
		{receipt && <ReceiptForm delivery={receipt} onClose={() => setReceipt(null)} onReceived={() => { setReceipt(null); setMessage("Delivery received. Inventory updated."); }}/>} 
	</>;
}
