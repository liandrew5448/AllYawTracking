import React, { useState, useEffect, useCallback } from "react";
import { api, useResource, useAction } from "../services/api.js";
import { quantityText, prettyDate, money } from "../services/format.js";
import { PageHeading, Panel, Button, Badge, Icon, Feedback, Empty, Resource, Table } from "../components/ui.jsx";

export default function Specials({ session, navigate }) {
	const manager = session.user.role === "admin";
	const resource = useResource("/specials");
	const action = useAction();

	const [aiData, setAiData] = useState(null);
	const [aiLoading, setAiLoading] = useState(false);
	const [aiError, setAiError] = useState("");
	const [aiRateLimited, setAiRateLimited] = useState(false);
	const [daysThreshold, setDaysThreshold] = useState(3);

	const loadAiSpecials = useCallback(async (days = daysThreshold) => {
		setAiLoading(true);
		setAiError("");
		setAiRateLimited(false);
		try {
			const result = await api(`/specials/ai-recommendations?days=${days}&count=3`);
			setAiData(result);
		} catch (error) {
			if (error.status === 429) {
				setAiRateLimited(true);
				setAiError(
					error.message ||
						"The AI is temporarily overloaded from frequent reloads. Please wait a moment before trying again."
				);
			} else {
				setAiError(error.message);
			}
		} finally {
			setAiLoading(false);
		}
	}, [daysThreshold]);

	useEffect(() => {
		loadAiSpecials(daysThreshold);
	}, [loadAiSpecials, daysThreshold]);

	return (
		<>
			<PageHeading
				eyebrow="HIGHYAW · WASTE REDUCTION"
				title="Daily specials"
				description="Promote dishes that use ingredients predicted to go unused before their conservative expiration cutoff."
				actions={
					<Button variant="secondary" onClick={() => navigate("/pos")}>
						Open simulated POS <Icon name="chevron" size={16} />
					</Button>
				}
			/>
			<Feedback action={action} />
			<Resource resource={resource}>
				{(data) => (
					<>
						<Panel
							title="Active specials"
							description="A 10% discount is applied by the server in the simulated POS. Specials end automatically when the local business day or eligible stock ends."
						>
							{data.active.length ? (
								<Table
									headings={[
										"Dish",
										"Original",
										"Current POS price",
										"Status",
										...(manager ? ["Action"] : []),
									]}
								>
									{data.active.map((dish) => (
										<tr key={dish.menuItemId}>
											<td>{dish.dishName}</td>
											<td>
												<del>{money(dish.basePriceCents)}</del>
											</td>
											<td>
												<strong>{money(dish.effectivePriceCents)}</strong>
											</td>
											<td>
												<Badge tone="good">Active · 10% off</Badge>
											</td>
											{manager && (
												<td>
													<Button
														variant="secondary"
														disabled={action.busy}
														onClick={() =>
															action.run(
																() =>
																	api(
																		`/specials/${dish.activeSpecialId}/deactivate`,
																		"POST"
																	),
																"Special ended. Normal price restored."
															)
														}
													>
														Deactivate
													</Button>
												</td>
											)}
										</tr>
									))}
								</Table>
							) : (
								<Empty>No active daily specials.</Empty>
							)}
						</Panel>

						<div className="section-row">
							<div>
								<h2>AI chef recommendations</h2>
								<p className="muted">
									Tailored to your restaurant’s cooking style using non-expired ingredients expiring within{" "}
									<select
										aria-label="Expiration window"
										style={{ width: "auto", padding: "3px 8px", display: "inline-block" }}
										value={daysThreshold}
										disabled={aiLoading}
										onChange={(event) => setDaysThreshold(Number(event.target.value))}
									>
										<option value={2}>2 days</option>
										<option value={3}>3 days</option>
										<option value={5}>5 days</option>
										<option value={7}>7 days</option>
									</select>
									.
								</p>
							</div>
							<div className="actions">
								{aiData?.cuisineDetected && aiData.cuisineDetected !== "N/A" && (
									<Badge tone="good">Style: {aiData.cuisineDetected}</Badge>
								)}
								<Button
									variant="secondary"
									disabled={aiLoading}
									onClick={() => loadAiSpecials(daysThreshold)}
								>
									<Icon name="specials" size={16} />{" "}
									{aiLoading ? "Generating…" : "Refresh AI ideas"}
								</Button>
							</div>
						</div>

						<Feedback action={action} />

						{aiError && (
							<div
								className={`feedback ${aiRateLimited ? "warning" : "error"}`}
								role="alert"
							>
								{aiError}
							</div>
						)}

						{aiLoading && !aiData ? (
							<Panel>
								<div className="loading" role="status">
									Analyzing expiring ingredients and matching recipes…
								</div>
							</Panel>
						) : aiData?.specials?.length ? (
							<div className="card-grid">
								{aiData.specials.map((special, index) => {
									const existingDish =
										special.isExistingMenuItem && special.menuItemId
											? data.active.find((d) => d.menuItemId === special.menuItemId) ||
											  data.recommendations.find((d) => d.menuItemId === special.menuItemId)
											: data.active.find(
													(d) =>
														d.dishName.trim().toLowerCase() ===
														special.dishName.trim().toLowerCase()
											  );
									const alreadyActive = Boolean(existingDish?.activeSpecialId);

									return (
										<Panel className="special-card" key={`${special.dishName}-${index}`}>
											<div className="special-card-art">
												<Icon name="specials" size={43} />
												<Badge tone={special.isExistingMenuItem ? "good" : "warning"}>
													{special.isExistingMenuItem
														? "Menu dish · 10% off"
														: "Off-menu chef special"}
												</Badge>
												<span className="rank">AI #{index + 1}</span>
											</div>
											<h2>{special.dishName}</h2>
											<p>{special.description}</p>
											{special.suggestedPriceCents > 0 && (
												<div className="price-row">
													<strong>{money(Math.round(special.suggestedPriceCents * 0.9))}</strong>
													<del>{money(special.suggestedPriceCents)}</del>
												</div>
											)}
											<p className="hint">{special.reasoning}</p>

											<Table headings={["Expiring ingredient", "Per serving"]}>
												{special.expiringIngredientsUsed.map((ing, i) => (
													<tr key={i}>
														<td>
															<strong>{ing.itemName}</strong>
														</td>
														<td>
															{ing.quantityPerServing} {ing.unit}
														</td>
													</tr>
												))}
												{special.otherInventoryUsed?.map((ing, i) => (
													<tr key={`other-${i}`}>
														<td>
															{ing.itemName} <small>(pantry)</small>
														</td>
														<td>
															{ing.quantityPerServing} {ing.unit}
														</td>
													</tr>
												))}
											</Table>

											{manager && (
												<Button
													disabled={action.busy || alreadyActive}
													onClick={() =>
														special.isExistingMenuItem && special.menuItemId
															? action.run(
																	() =>
																		api("/specials/activate", "POST", {
																			menuItemId: special.menuItemId,
																		}),
																	`${special.dishName} is now 10% off in the POS.`
															  )
															: action.run(
																	() =>
																		api("/specials/activate-custom", "POST", {
																			dishName: special.dishName,
																			description: special.description,
																			basePriceCents: special.suggestedPriceCents,
																			ingredients: [
																				...(special.expiringIngredientsUsed || []),
																				...(special.otherInventoryUsed || []),
																			],
																		}),
																	`${special.dishName} was added to the menu and activated at 10% off.`
															  )
													}
												>
													{alreadyActive
														? "Already active"
														: special.isExistingMenuItem
														? "Activate 10% daily special"
														: "Add & activate 10% special"}
												</Button>
											)}
										</Panel>
									);
								})}
							</div>
						) : (
							<Panel>
								<Empty>
									{aiData?.message ||
										`No non-expired ingredients expiring within ${daysThreshold} days.`}
								</Empty>
							</Panel>
						)}

						<div className="section-row">
							<div>
								<h2>Recommended dishes</h2>
								<p className="muted">
									Ranked by urgency and proportion of at-risk stock that can be used.
								</p>
							</div>
							<Badge>Rule-based forecasts</Badge>
						</div>
						{data.recommendations.length ? (
							<div className="card-grid">
								{data.recommendations.map((dish, rank) => (
									<Panel className="special-card" key={dish.menuItemId}>
										<div className="special-card-art">
											<Icon name="leaf" size={43} />
											<Badge tone="good">10% off</Badge>
											<span className="rank">#{rank + 1}</span>
										</div>
										<h2>{dish.dishName}</h2>
										<p>{dish.description}</p>
										<div className="price-row">
											<strong>{money(dish.discountedPriceCents)}</strong>
											<del>{money(dish.basePriceCents)}</del>
										</div>
										<p>
											<strong>{dish.feasibleServings}</strong> feasible servings using
											current stock.
										</p>
										<Table
											headings={[
												"At-risk batch",
												"Cutoff",
												"Predicted unused",
												"Potential use",
											]}
										>
											{dish.riskIngredients.map((ingredient) => (
												<tr key={ingredient.batchId}>
													<td>
														{ingredient.itemName} #{ingredient.batchId}
													</td>
													<td>{prettyDate(ingredient.cutoff)}</td>
													<td>
														{quantityText(
															ingredient.predictedWaste,
															ingredient.displayUnit
														)}
													</td>
													<td>
														{quantityText(
															ingredient.potentialUse,
															ingredient.displayUnit
														)}
													</td>
												</tr>
											))}
										</Table>
										{manager && (
											<Button
												disabled={action.busy || !!dish.activeSpecialId}
												onClick={() =>
													action.run(
														() =>
															api("/specials/activate", "POST", {
																menuItemId: dish.menuItemId,
															}),
														`${dish.dishName} is now 10% off in the POS.`
													)
												}
											>
												{dish.activeSpecialId
													? "Already active"
													: "Activate 10% daily special"}
											</Button>
										)}
									</Panel>
								))}
							</div>
						) : (
							<Panel>
								<Empty>
									No dishes match currently usable stock with positive predicted waste
									within two days.
								</Empty>
							</Panel>
						)}
						<p className="hint">
							Predicted waste and potential use are estimates, not guaranteed reductions. The
							algorithm excludes expired stock and verifies all recipe ingredients. Real food
							inspection remains necessary.
						</p>
					</>
				)}
			</Resource>
		</>
	);
}