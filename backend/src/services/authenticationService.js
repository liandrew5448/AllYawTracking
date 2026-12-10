import { randomBytes, scrypt, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { now, requireValue } from "./utilities.js";

const deriveKey = promisify(scrypt);

export function hashPassword(password) {
	const salt = randomBytes(16).toString("hex");
	return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

async function verifyPassword(password, passwordHash) {
	const [salt, storedHash] = passwordHash.split(":");
	return timingSafeEqual(Buffer.from(storedHash, "hex"), await deriveKey(password, salt, 64));
}

function hashToken(token) {
	return createHash("sha256").update(token).digest("hex");
}

export async function login(database, credentials) {
	const { username, password } = credentials;
	requireValue(typeof username === "string" && typeof password === "string" && password.length <= 256, "Invalid username or password.", 401);
	const user = database.prepare("SELECT * FROM users WHERE username=?").get(username.trim());
	requireValue(user && await verifyPassword(password, user.passwordHash), "Invalid username or password.", 401);
	const token = randomBytes(32).toString("hex");
	const expiresAt = new Date(Date.now() + 12 * 3600000).toISOString();
	database.prepare("DELETE FROM sessions WHERE expiresAt <= ?").run(now());
	database.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(hashToken(token), user.userId, expiresAt);
	return { token, user: { userId: user.userId, username: user.username, role: user.role } };
}

export function sessionUser(database, token) {
	if (!token || typeof token !== "string") return null;
	return database.prepare(`SELECT users.userId, username, role FROM sessions JOIN users USING(userId)
		WHERE tokenHash=? AND expiresAt>?`).get(hashToken(token), now()) || null;
}

export function logout(database, token) {
	if (token) database.prepare("DELETE FROM sessions WHERE tokenHash=?").run(hashToken(token));
}
