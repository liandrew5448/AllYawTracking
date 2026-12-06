import React, { useState } from "react";
import { api, useAction, useResource } from "../services/api.js";
import { money, quantityText, recipeUnit } from "../services/format.js";
import { PageHeading, Panel, Button, Icon, Table, Badge, Field, Modal, Feedback, Empty, Resource, IngredientLines, MenuImage } from "../components/ui.jsx";

function RecipeEditor({ dish, inventory, onClose }) {
	const action = useAction();
	const [form, setForm] = useState(() => ({ dishName: dish?.dishName || "", description: dish?.description || "", price: dish ? (dish.basePriceCents / 100).toFixed(2) : "", recipe: dish ? dish.recipe.map(ingredient => ({ inventoryItemId: ingredient.inventoryItemId, quantity: ingredient.quantityPerServing, unit: recipeUnit(ingredient.displayUnit) })) : [{ inventoryItemId: "", quantity: "", unit: "" }] }));
	async function save(event) {
		event.preventDefault();
		if (await action.run(() => api(dish ? `/menu/${dish.menuItemId}` : "/menu", dish ? "PUT" : "POST", { ...form, basePriceCents: Math.round(Number(form.price) * 100) }))) onClose();
	}
	return <Modal title={dish ? `Edit ${dish.dishName}` : "Create menu item"} onClose={onClose} busy={action.busy}><form onSubmit={save}>
		<div className="form-grid"><Field label="Dish name"><input required value={form.dishName} onChange={event => setForm({ ...form, dishName: event.target.value })}/></Field><Field label="Menu price ($)"><input type="number" required min="0" step="0.01" value={form.price} onChange={event => setForm({ ...form, price: event.target.value })}/></Field></div>
		<Field label="Description"><textarea rows="2" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })}/></Field>
		<h3>Ingredients per serving</h3><p className="hint">The backend uses these quantities for every customer order. Use compatible units.</p><IngredientLines inventory={inventory} lines={form.recipe} recipe onChange={recipe => setForm({ ...form, recipe })}/>
		<Feedback action={action}/><div className="form-actions"><Button variant="secondary" disabled={action.busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={action.busy}>Save recipe</Button></div>
	</form></Modal>;
}

export default function Menu({ session }) {
	const manager = session.user.role === "admin";
	const resource = useResource("/menu");
	const inventory = useResource("/inventory");
	const action = useAction();
	const [editor, setEditor] = useState(null);
	return <><PageHeading eyebrow="KITCHEN SETUP" title="Menu & recipes" description="Define how much of each ingredient a dish consumes, once." actions={manager && <Button disabled={!inventory.data} onClick={() => setEditor({ dish: null })}><Icon name="plus" size={17}/> New recipe</Button>}/><Feedback action={action}/>
		<Resource resource={resource}>{dishes => dishes.length ? <div className="card-grid menu-grid">{dishes.map(dish => <Panel key={dish.menuItemId} className="dish-card"><div className="dish-card-top"><span className="dish-icon"><MenuImage name={dish.dishName} size={30}/></span><Badge tone={dish.feasibleServings > 0 ? "good" : "danger"}>{dish.feasibleServings} servings available</Badge></div><h2>{dish.dishName}</h2><p>{dish.description}</p><strong className="price">{money(dish.basePriceCents)}</strong><Table headings={["Ingredient", "Per serving"]}>{dish.recipe.map(ingredient => <tr key={ingredient.inventoryItemId}><td>{ingredient.itemName}</td><td>{quantityText(ingredient.quantityPerServing, recipeUnit(ingredient.displayUnit))}</td></tr>)}</Table>{manager && <div className="row-actions"><Button variant="secondary" disabled={!inventory.data} onClick={() => setEditor({ dish })}>Edit recipe</Button><Button variant="ghost" disabled={action.busy} onClick={() => { if (window.confirm(`Archive ${dish.dishName}?`)) action.run(() => api(`/menu/${dish.menuItemId}`, "DELETE"), "Dish archived."); }}>Archive</Button></div>}</Panel>)}</div> : <Panel><Empty>No dishes configured.</Empty></Panel>}</Resource>
		{editor && <RecipeEditor dish={editor.dish} inventory={inventory.data} onClose={() => setEditor(null)}/>}
	</>;
}
