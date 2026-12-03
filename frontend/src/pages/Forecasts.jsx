import React, { useState } from "react";
import { useResource } from "../services/api.js";
import { quantityText, displayAmount, prettyDate, prettyTime } from "../services/format.js";
import { PageHeading, Panel, Field, Table, Resource, Badge, Empty } from "../components/ui.jsx";

function ForecastChart({ forecast }) {
	const values = [{ day: 0, predictedQuantity: forecast.usableQuantity, baselineQuantity: forecast.usableQuantity }, ...forecast.horizons];
	const maximum = Math.max(1, ...values.flatMap(point => [point.predictedQuantity || 0, point.baselineQuantity || 0]));
	const positionX = day => 58 + day / 30 * 526;
	const positionY = quantity => 220 - quantity / maximum * 178;
	const points = field => values.map(point => `${positionX(point.day)},${positionY(point[field] || 0)}`).join(" ");
	return <div className="chart-container"><svg viewBox="0 0 610 255" role="img" aria-label={`Projected usable ${forecast.itemName} over 30 days, with and without expected deliveries`}>
		{[0, 0.25, 0.5, 0.75, 1].map(fraction => <g key={fraction}><line x1="58" x2="584" y1={positionY(maximum * fraction)} y2={positionY(maximum * fraction)} stroke="#e2e9e3"/><text x="50" y={positionY(maximum * fraction) + 4} textAnchor="end">{displayAmount(maximum * fraction, forecast.displayUnit).toFixed(1)}</text></g>)}
		<polygon points={`58,220 ${points("predictedQuantity")} 584,220`} fill="#dff1e5"/>
		<polyline points={points("baselineQuantity")} fill="none" stroke="#82968a" strokeDasharray="6 5" strokeWidth="2"/>
		<polyline points={points("predictedQuantity")} fill="none" stroke="#285a46" strokeWidth="3" strokeLinejoin="round"/>
		{values.map(point => <g key={point.day}><circle cx={positionX(point.day)} cy={positionY(point.predictedQuantity || 0)} r="4" fill="#285a46"/><text x={positionX(point.day)} y="242" textAnchor="middle">{point.day === 0 ? "Now" : `${point.day}d`}</text></g>)}
		<text x="58" y="22">Quantity ({forecast.displayUnit})</text>
	</svg><div className="chart-legend"><span><i className="legend-line"/> Including expected deliveries</span><span><i className="legend-line dashed"/> Current batches only</span></div></div>;
}

export default function Forecasts() {
	const inventory = useResource("/inventory");
	const [selectedId, setSelectedId] = useState("");
	const ingredientId = (inventory.data?.some(item => item.inventoryItemId === selectedId) ? selectedId : null) || inventory.data?.find(item => item.itemName === "Lettuce")?.inventoryItemId || inventory.data?.[0]?.inventoryItemId;
	const forecast = useResource(ingredientId ? `/forecasts/${ingredientId}` : null);
	return <><PageHeading eyebrow="HISTORICAL INTELLIGENCE" title="Inventory forecasts" description="Plan ahead with seven completed days of sales consumption, batch expiration and expected arrivals."/>
		<Panel><Resource resource={inventory}>{items => <Field label="Select ingredient"><select value={ingredientId || ""} onChange={event => setSelectedId(Number(event.target.value))}>{items.map(item => <option key={item.inventoryItemId} value={item.inventoryItemId}>{item.itemName} ({item.displayUnit})</option>)}</select></Field>}</Resource></Panel>
		{ingredientId && <Resource resource={forecast}>{item => <>
			<div className="metric-grid">{[{ label: "Current usable stock", value: quantityText(item.usableQuantity, item.displayUnit) }, { label: "Average daily usage", value: item.averageDailyUsage == null ? "Unknown" : quantityText(item.averageDailyUsage, item.displayUnit) }, { label: "Estimated stockout", value: item.firstStockoutDay == null ? "Not predicted" : `${item.firstStockoutDay} days` }, { label: "Predicted waste", value: item.predictedWasteQuantity == null ? "Unknown" : quantityText(item.predictedWasteQuantity, item.displayUnit) }].map(metric => <article className="metric static" key={metric.label}><span>{metric.label}</span><strong>{metric.value}</strong></article>)}</div>
			<Panel title={`${item.itemName} · 30-day outlook`} description={`${item.observedDays} of 7 completed days observed · Last 24 hours: ${quantityText(item.last24HourUsage, item.displayUnit)} consumed`}>
				{item.averageDailyUsage === null ? <Empty>Insufficient completed demand history. Record customer orders to build a forecast.</Empty> : <><ForecastChart forecast={item}/><Table headings={["Horizon", "Without arrivals", "Expected stock", "Cumulative unmet demand"]}>{item.horizons.map(point => <tr key={point.day}><td>{point.day} day{point.day === 1 ? "" : "s"}</td><td>{quantityText(point.baselineQuantity, item.displayUnit)}</td><td>{quantityText(point.predictedQuantity, item.displayUnit)}</td><td>{quantityText(point.unmetDemand, item.displayUnit)}</td></tr>)}</Table></>}
				<p className="hint">Daily calendar buckets assume normal average consumption; the first unavailable day is the expiration cutoff. Expected arrivals are not actual stock. Forecasting does not write inventory.</p>
			</Panel>
			<div className="dashboard-columns"><Panel title="Potential food waste" description="Estimated remaining quantity at the cutoff under normal demand, without future arrivals.">{item.predictedWaste.length ? <Table headings={["Batch", "Cutoff", "Predicted unused"]}>{item.predictedWaste.map(waste => <tr key={waste.batchId}><td>#{waste.batchId}</td><td>{prettyDate(waste.effectiveExpirationDate)}</td><td>{quantityText(waste.quantity, item.displayUnit)}</td></tr>)}</Table> : <Empty>{item.predictedWasteQuantity === null ? "Risk unknown: insufficient history." : "No positive predicted waste in modeled batches."}</Empty>}<p className="hint">Expired physical stock: {quantityText(item.expiredQuantity, item.displayUnit)}. These estimates cannot detect unexpected spoilage.</p></Panel>
			<Panel title="Expected receipts" description="Only confirmed supplier orders are considered.">{item.arrivals.length ? <Table headings={["Delivery", "Expected arrival", "Quantity", "Planning status"]}>{item.arrivals.map(arrival => <tr key={arrival.deliveryId}><td>#{arrival.deliveryId}</td><td>{prettyTime(arrival.expectedArrivalAt)}</td><td>{quantityText(arrival.quantity, item.displayUnit)}</td><td><Badge tone={arrival.overdue || arrival.unknownExpiration ? "warning" : "neutral"}>{arrival.overdue ? "Overdue · excluded" : arrival.unknownExpiration ? "Expiry unknown" : arrival.effectiveExpirationDate ? "Estimated expiry" : "Scheduled"}</Badge></td></tr>)}</Table> : <Empty>No outstanding deliveries for this ingredient.</Empty>}</Panel></div>
			<Panel title="Seven-day consumption history" description="Seeded demonstration usage plus actual recorded sales; receipts and waste are excluded."><Table headings={["Completed local day", "Customer consumption"]}>{item.dailyUsage.map(day => <tr key={day.date}><td>{prettyDate(day.date)}</td><td>{quantityText(day.consumedQuantity, item.displayUnit)}</td></tr>)}</Table></Panel>
		</>}</Resource>}
	</>;
}
