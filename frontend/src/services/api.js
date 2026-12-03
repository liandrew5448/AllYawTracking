import { useEffect, useState } from "react";

export async function api(path, method = "GET", body = {}) {
	const options = { method, credentials: "same-origin" };
	if (method !== "GET") {
		options.headers = { "Content-Type": "application/json" };
		options.body = JSON.stringify(body);
	}
	const response = await fetch(`/api${path}`, options);
	const result = await response.json().catch(() => ({ error: "The backend returned an invalid response. Is it running?" }));
	if (!response.ok) {
		if (response.status === 401 && path !== "/auth/login" && path !== "/auth/session") window.dispatchEvent(new Event("ayt-session-expired"));
		const error = new Error(result.error || `Request failed (${response.status}).`);
		error.status = response.status;
		throw error;
	}
	if (method !== "GET") window.dispatchEvent(new Event("ayt-refresh"));
	return result;
}

// Poll live records without replacing any draft form state held by page components.
export function useResource(path, interval = 5000) {
	const [state, setState] = useState({ path, data: null, error: "", loading: true });
	useEffect(() => {
		let active = true;
		let pending = false;
		async function load() {
			if (pending || !path) return;
			pending = true;
			try {
				const data = await api(path);
				if (active) setState({ path, data, error: "", loading: false });
			} catch (error) {
				if (active) setState(previous => ({ path, data: previous.path === path ? previous.data : null, error: error.message, loading: false }));
			} finally {
				pending = false;
			}
		}
		load();
		const timer = interval ? setInterval(load, interval) : null;
		window.addEventListener("ayt-refresh", load);
		return () => {
			active = false;
			if (timer) clearInterval(timer);
			window.removeEventListener("ayt-refresh", load);
		};
	}, [path, interval]);
	return state.path === path ? state : { data: null, error: "", loading: true };
}

export function useAction() {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [message, setMessage] = useState("");
	async function run(operation, successMessage = "Saved.") {
		if (busy) return false;
		setBusy(true);
		setError("");
		setMessage("");
		try {
			await operation();
			setMessage(successMessage);
			return true;
		} catch (actionError) {
			setError(actionError.message);
			return false;
		} finally {
			setBusy(false);
		}
	}
	return { busy, error, message, run, clear: () => { setError(""); setMessage(""); } };
}
