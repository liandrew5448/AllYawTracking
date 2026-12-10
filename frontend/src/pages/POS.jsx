import React, { useState, useRef } from "react";
import { api, useResource, useAction } from "../services/api.js";
import { money, prettyTime } from "../services/format.js";
import { PageHeading, Panel, Button, Icon, Badge, Empty, Resource, Feedback, Table, MenuImage } from "../components/ui.jsx";

// crypto.randomUUID only exists in secure contexts (HTTPS or localhost). A tablet opening the
// demo over a LAN address (http://192.168.x.x) would otherwise fail on every order.
function newEventId() {
	if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
	const randomBytes = crypto.getRandomValues(new Uint8Array(16));
	return `pos-${Array.from(randomBytes, byteValue => byteValue.toString(16).padStart(2, "0")).join("")}`;
}

export default function POS() {
	const menu = useResource("/menu");
	const history = useResource("/customer-orders");
	const [cart, setCart] = useState({});
	const eventId = useRef(null);
	const action = useAction();
	const [lastOrder, setLastOrder] = useState(null);
	function updateQuantity(menuItemId, servingQuantity) {
		setCart(previous => ({ ...previous, [menuItemId]: Math.max(0, Math.floor(Number(servingQuantity) || 0)) }));
		eventId.current = null;
	}
	async function submit(dishes) {
		const lines = dishes.filter(dish => cart[dish.menuItemId] > 0).map(dish => ({ menuItemId: dish.menuItemId, servingQuantity: cart[dish.menuItemId] }));
		if (!eventId.current) eventId.current = newEventId();
		if (await action.run(async () => setLastOrder(await api("/customer-orders", "POST", { externalOrderId: eventId.current, lines })), "Order recorded. Ingredients deducted automatically.")) {
			setCart({});
			eventId.current = null;
		}
	}
	return <><PageHeading eyebrow="INTEGRATION DEMO" title="Restaurant POS" description="Simulate an order from a cashier tablet. Actual ingredient deductions are handled by AllYawTracking." actions={<Badge>Simulated terminal · no payments</Badge>}/>
		<Resource resource={menu}>{dishes => {
			const selectedDishes = dishes.filter(dish => cart[dish.menuItemId] > 0);
			const totalCents = selectedDishes.reduce((total, dish) => total + dish.effectivePriceCents * cart[dish.menuItemId], 0);
			const totalServings = selectedDishes.reduce((total, dish) => total + cart[dish.menuItemId], 0);
			return <div className="pos-layout"><div className="card-grid pos-menu-grid">{dishes.map(dish => <article className="pos-dish" key={dish.menuItemId}><div className="pos-dish-art"><MenuImage name={dish.dishName} size={42}/>{dish.activeSpecialId && <Badge tone="good">10% special</Badge>}</div><div className="pos-dish-body"><h3>{dish.dishName}</h3><p>{dish.description}</p><div className="price-row"><strong>{money(dish.effectivePriceCents)}</strong>{dish.activeSpecialId && <del>{money(dish.basePriceCents)}</del>}</div><small>{dish.feasibleServings} servings possible from current stock</small><Button variant="secondary" disabled={dish.feasibleServings <= 0 || action.busy} onClick={() => updateQuantity(dish.menuItemId, (cart[dish.menuItemId] || 0) + 1)}><Icon name="plus" size={16}/> Add to order</Button></div></article>)}</div>
			<Panel title="Current customer order" description={`${totalServings} servings selected`} className="cart-panel">{selectedDishes.length ? selectedDishes.map(dish => <div className="cart-line" key={dish.menuItemId}><div><strong>{dish.dishName}</strong><small>{money(dish.effectivePriceCents)} each</small></div><div className="quantity-controls"><Button variant="secondary" disabled={action.busy} onClick={() => updateQuantity(dish.menuItemId, cart[dish.menuItemId] - 1)} aria-label={`Remove one ${dish.dishName}`}>−</Button><input type="number" min="0" max="1000" step="1" aria-label={`${dish.dishName} servings`} disabled={action.busy} value={cart[dish.menuItemId]} onChange={event => updateQuantity(dish.menuItemId, event.target.value)}/><Button variant="secondary" disabled={action.busy} onClick={() => updateQuantity(dish.menuItemId, cart[dish.menuItemId] + 1)} aria-label={`Add one ${dish.dishName}`}>+</Button></div></div>) : <Empty>Add menu items to get started.</Empty>}
				<div className="cart-total"><span>Order total</span><strong>{money(totalCents)}</strong></div><Button disabled={action.busy || !selectedDishes.length} onClick={() => submit(dishes)}>{action.busy ? "Submitting…" : "Submit customer order"}</Button><Feedback action={action}/>{lastOrder && action.message && <p className="hint">Order #{lastOrder.customerOrderId} saved. Open Inventory in another tab to see the update.</p>}<p className="hint">Stock is validated for the entire order. An insufficient ingredient rejects the whole order.</p></Panel></div>;
		}}</Resource>
		<Panel title="Recent customer orders" description="Recorded prices are preserved even when daily specials end."><Resource resource={history}>{orders => orders.length ? <Table headings={["Order", "Time", "Dishes", "Total"]}>{orders.map(order => <tr key={order.customerOrderId}><td>#{order.customerOrderId}</td><td>{prettyTime(order.submittedAt)}</td><td>{order.lines.map(line => `${line.servingQuantity} × ${line.dishName}`).join(", ")}</td><td>{money(order.lines.reduce((total, line) => total + line.appliedUnitPriceCents * line.servingQuantity, 0))}</td></tr>)}</Table> : <Empty>No customer orders submitted yet.</Empty>}</Resource></Panel>
	</>;
}
