import React, { useState, useEffect, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { api, useResource } from "./services/api.js";
import { Button, Empty, Panel } from "./components/ui.jsx";
import Layout, { navigation } from "./components/Layout.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Inventory from "./pages/Inventory.jsx";
import Menu from "./pages/Menu.jsx";
import POS from "./pages/POS.jsx";
import Forecasts from "./pages/Forecasts.jsx";
import Orders, { ManualOrder } from "./pages/Orders.jsx";
import Deliveries from "./pages/Deliveries.jsx";
import Specials from "./pages/Specials.jsx";
import Settings from "./pages/Settings.jsx";
import "./styles/main.css";

function Workspace({ session, refreshSession, logout }) {
	const [path, setPath] = useState(window.location.pathname.replace(/\/$/, "") || "/");
	const [manualPrefill, setManualPrefill] = useState(null);
	const dashboard = useResource("/dashboard");
	const manager = session.user.role === "admin";
	const plan = session.restaurant.subscriptionPlan;
	function navigate(nextPath) {
		if (window.location.pathname !== nextPath) window.history.pushState({}, "", nextPath);
		setPath(nextPath);
		window.scrollTo(0, 0);
	}
	useEffect(() => {
		const onHistory = () => setPath(window.location.pathname.replace(/\/$/, "") || "/");
		window.addEventListener("popstate", onHistory);
		return () => window.removeEventListener("popstate", onHistory);
	}, []);
	const destination = navigation.find(item => item.path === path);
	const allowed = destination && (!destination.managerOnly || manager) && (!destination.premium || plan === "HighYaw");
	let page;
	if (!allowed) page = <Panel><Empty>{destination ? "This page is unavailable for your role or subscription." : "Page not found."}</Empty><Button onClick={() => navigate("/")}>Return to overview</Button></Panel>;
	else {
		switch (path) {
			case "/inventory": page = <Inventory session={session}/>; break;
			case "/menu": page = <Menu session={session}/>; break;
			case "/pos": page = <POS/>; break;
			case "/forecasts": page = <Forecasts/>; break;
			case "/orders": page = <Orders session={session} navigate={navigate} setManualPrefill={setManualPrefill}/>; break;
			case "/manual-order": page = <ManualOrder session={session} prefill={manualPrefill} navigate={navigate} clearPrefill={() => setManualPrefill(null)}/>; break;
			case "/deliveries": page = <Deliveries session={session}/>; break;
			case "/specials": page = <Specials session={session} navigate={navigate}/>; break;
			case "/settings": page = <Settings session={session} refreshSession={refreshSession} navigate={navigate}/>; break;
			default: page = <Dashboard resource={dashboard} session={session} navigate={navigate}/>;
		}
	}
	return <Layout session={session} path={path} navigate={navigate} dashboard={dashboard.data} logout={logout}><div key={path} className="page">{page}</div></Layout>;
}

function App() {
	const [session, setSession] = useState(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const refreshSession = useCallback(async () => {
		try {
			const result = await api("/auth/session");
			setSession(result);
			setError("");
		} catch (sessionError) {
			if (sessionError.status === 401) { setSession(null); setError(""); }
			else setError(sessionError.message);
		} finally {
			setLoading(false);
		}
	}, []);
	useEffect(() => {
		refreshSession();
		const timer = setInterval(refreshSession, 5000);
		const expired = () => { setSession(null); setLoading(false); };
		window.addEventListener("ayt-session-expired", expired);
		return () => { clearInterval(timer); window.removeEventListener("ayt-session-expired", expired); };
	}, [refreshSession]);
	async function signOut() {
		try {
			await api("/auth/logout", "POST");
			setSession(null);
		} catch (logoutError) {
			setError(logoutError.message);
		}
	}
	if (loading) return <div className="startup">Opening AllYawTracking…</div>;
	if (!session) return <>{error && <div className="feedback error login-error">{error} <Button variant="secondary" onClick={refreshSession}>Retry connection</Button></div>}<Login onLogin={setSession}/></>;
	return <>{error && <div className="feedback error">Connection issue: {error}</div>}<Workspace session={session} refreshSession={refreshSession} logout={signOut}/></>;
}
createRoot(document.getElementById("root")).render(<App/>);
