import React, { useState } from "react";
import { Icon, Badge, Button } from "./ui.jsx";

export const navigation = [
	{ path: "/", label: "Overview", icon: "dashboard" },
	{ path: "/inventory", label: "Inventory", icon: "inventory" },
	{ path: "/menu", label: "Menu & recipes", icon: "menu" },
	{ path: "/pos", label: "Simulated POS", icon: "pos" },
	{ path: "/forecasts", label: "Forecasts", icon: "forecast" },
	{ path: "/orders", label: "Order requests", icon: "orders" },
	{ path: "/manual-order", label: "Manual order", icon: "cart", managerOnly: true },
	{ path: "/deliveries", label: "Deliveries", icon: "truck" },
	{ path: "/specials", label: "Daily specials", icon: "specials", premium: true },
	{ path: "/settings", label: "Settings", icon: "settings", managerOnly: true }
];
export function Brand() {
	return <div className="brand"><span className="brand-mark"><Icon name="leaf" size={30}/></span><span>AllYaw<span className="brand-accent">Tracking</span><small>INVENTORY ASSISTANT</small></span></div>;
}
export default function Layout({ session, path, navigate, dashboard, logout, children }) {
	const [collapsed, setCollapsed] = useState(false);
	const manager = session.user.role === "admin";
	const plan = session.restaurant.subscriptionPlan;
	const metrics = dashboard?.metrics;
	const alerts = metrics ? [
		{ count: metrics.lowStock, label: "low stock", path: "/inventory" },
		{ count: metrics.expiring, label: "expiration alerts", path: "/inventory" },
		{ count: metrics.shortages, label: "forecast shortages", path: "/forecasts" },
		{ count: metrics.pending, label: "purchase requests", path: "/orders" },
		{ count: metrics.overdue, label: "overdue deliveries", path: "/deliveries" }
	].filter(alert => alert.count > 0) : [];
	return <div className={`app-shell ${collapsed ? "collapsed" : ""}`}>
		<aside className="sidebar"><Brand/><div className="workspace-label">WORKSPACE</div><nav aria-label="Main navigation">
			{navigation.filter(item => (!item.managerOnly || manager) && (!item.premium || plan === "HighYaw")).map(item => <a key={item.path} href={item.path} title={item.label} aria-label={item.label} className={path === item.path ? "nav-link selected" : "nav-link"} aria-current={path === item.path ? "page" : undefined} onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey) { event.preventDefault(); navigate(item.path); } }}><Icon name={item.icon}/><span>{item.label}</span>{item.premium && <span className="tiny-dot"/>}</a>)}
		</nav><div className="sidebar-footer"><div className="plan-card"><Icon name="leaf"/><div><strong>{plan}</strong><small>{plan === "HighYaw" ? "Automation enabled" : "Manual ordering"}</small></div></div><small className="tagline">Make the right choice.<br/>We'll handle what's left.</small></div></aside>
		<div className="main-shell"><header className="topbar"><div className="header-start"><button className="icon-button" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} onClick={() => setCollapsed(!collapsed)}><Icon name="collapse"/></button><span className="restaurant-name">{session.restaurant.name}</span></div><div className="header-end"><Badge tone="good">{plan}</Badge><span className="user-avatar">{session.user.username.slice(0, 1).toUpperCase()}</span><div className="user-label"><strong>{session.user.username}</strong><small>{manager ? "Manager" : "Employee"}</small></div><Button variant="ghost" onClick={logout}><Icon name="logout" size={18}/> Sign out</Button></div></header>
			<main className="main-content">
				{alerts.length > 0 && <div className="alert-banner"><Icon name="alert" size={20}/><strong>Kitchen alerts</strong><div>{alerts.map(alert => <button key={alert.label} type="button" onClick={() => navigate(alert.path)}>{alert.count} {alert.label} <Icon name="chevron" size={12}/></button>)}</div></div>}
				{children}
				<footer className="content-footer">AllYawTracking · Local demo · No real supplier orders or AI services</footer>
			</main>
		</div>
	</div>;
}
