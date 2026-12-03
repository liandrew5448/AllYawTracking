import { sessionUser } from "../services/authenticationService.js";
import { requireValue } from "../services/utilities.js";

export function sessionToken(request) {
	const cookie = (request.headers.cookie || "").split(";").map(value => value.trim()).find(value => value.startsWith("aytSession="));
	return cookie ? cookie.slice("aytSession=".length) : null;
}

export function requireAuthentication(database) {
	return (request, response, next) => {
		const user = sessionUser(database, sessionToken(request));
		requireValue(user, "Please sign in.", 401);
		request.user = user;
		next();
	};
}

export function requireManager(request, response, next) {
	requireValue(request.user?.role === "admin", "This action requires manager access.", 403);
	next();
}
