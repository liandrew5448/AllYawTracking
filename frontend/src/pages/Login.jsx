import React, { useState } from "react";
import { Brand } from "../components/Layout.jsx";
import { Button, Field, Icon, Feedback } from "../components/ui.jsx";
import { api, useAction } from "../services/api.js";

export default function Login({ onLogin }) {
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const action = useAction();
	async function signIn(event) {
		event.preventDefault();
		await action.run(async () => onLogin(await api("/auth/login", "POST", { username, password })), "Signed in.");
	}
	return <main className="login-layout">
		<section className="login-form"><Brand/><div className="login-inner"><div className="eyebrow">WELCOME TO YOUR KITCHEN</div><h1>Good to see you.</h1><p>Sign in to manage stock, prevent shortages and reduce waste.</p>
			<form onSubmit={signIn}><Field label="Username"><input autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} placeholder="Enter your username"/></Field><Field label="Password"><input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter your password"/></Field><Feedback action={action}/><Button type="submit" disabled={action.busy}>{action.busy ? "Signing in…" : "Sign in"}<Icon name="chevron" size={16}/></Button></form>
			<div className="demo-logins"><strong>Classroom demo accounts</strong><p>Use the default seeded credentials, or your team's local .env overrides.</p><div className="demo-account-buttons"><Button variant="secondary" onClick={() => { setUsername("manager"); setPassword("manager123"); }}>Manager</Button><Button variant="secondary" onClick={() => { setUsername("employee"); setPassword("employee123"); }}>Employee</Button></div><small>No registration required. Demo credentials only.</small></div>
		</div><small className="login-footer">Team All Yaw · Local demonstration</small></section>
		<section className="login-visual"><div className="visual-label"><Icon name="leaf"/> SMARTER KITCHEN OPERATIONS</div><div className="login-decoration"><svg viewBox="0 0 420 260" aria-hidden="true"><circle cx="210" cy="130" r="111" fill="#e7f4d9"/><circle cx="210" cy="130" r="92" fill="#fffdf4" stroke="#9dbba4" strokeWidth="2"/><path d="M210 50c-54 0-84 33-84 80s33 82 84 82 84-35 84-82-33-80-84-80z" fill="#dbe9c6"/><g fill="#4d845a"><ellipse cx="173" cy="110" rx="23" ry="45" transform="rotate(-35 173 110)"/><ellipse cx="239" cy="140" rx="26" ry="48" transform="rotate(38 239 140)"/><ellipse cx="206" cy="151" rx="22" ry="38" transform="rotate(-15 206 151)"/></g><g fill="#e9a16d" stroke="#fff5df" strokeWidth="3"><circle cx="199" cy="92" r="19"/><circle cx="258" cy="116" r="17"/><circle cx="164" cy="158" r="18"/></g><path d="M107 30 71 51l18 31M334 207l-17 30-30-14" stroke="#2a624b" strokeWidth="4" fill="none" strokeLinecap="round"/><g stroke="#628c6b" strokeWidth="2"><path d="M39 131c25-21 42-14 46 4-24 19-41 11-46-4zM337 57c13-27 31-31 43-17-10 29-26 34-43 17z" fill="#b6d5a9"/><path d="m45 132 36 3m261-78 35-15"/></g></svg></div><h2>Less waste.<br/>More room to grow.</h2><p>Track what you have, predict what you'll need, and make the most of every ingredient.</p><div className="visual-pills"><span>Live inventory</span><span>Historical forecasts</span><span>Smart restocking</span></div></section>
	</main>;
}
