import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDatabase(databasePath) {
	if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });
	const database = new DatabaseSync(databasePath);
	database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
	database.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
	if (database.prepare("PRAGMA user_version").get().user_version < 1) {
		transaction(database, () => {
			// Legacy seed movements omitted milliseconds. Normalize once so indexed text
			// comparisons follow chronological order even within the same second.
			if (database.prepare("PRAGMA user_version").get().user_version >= 1) return;
			database.exec(`UPDATE inventoryMovements
				SET occurredAt = substr(occurredAt, 1, 19) || '.000Z'
				WHERE occurredAt GLOB '????-??-??T??:??:??Z';
				PRAGMA user_version = 1;`);
		});
	}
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
