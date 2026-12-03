import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDatabase(databasePath) {
	if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });
	const database = new DatabaseSync(databasePath);
	database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
	database.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
	return database;
}

export function transaction(database, operation) {
	database.exec("BEGIN IMMEDIATE");
	try {
		const result = operation();
		database.exec("COMMIT");
		return result;
	} catch (error) {
		database.exec("ROLLBACK");
		throw error;
	}
}
