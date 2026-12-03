import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { openDatabase } from "./database/database.js";
import { seedDatabase } from "./database/seed.js";
import { switchPlan } from "./services/purchaseOrderService.js";
import { createApp, reconcileState } from "./app.js";

const rootDirectory = fileURLToPath(new URL("../../", import.meta.url));
// Only an explicit shell/profile override changes an already persisted plan.
const explicitPlan = process.env.SUBSCRIPTION_PLAN;
const envPath = resolve(rootDirectory, ".env");
if (existsSync(envPath)) process.loadEnvFile(envPath);
const initialPlan = process.env.SUBSCRIPTION_PLAN || "HighYaw";
if (!["HighYaw", "LowYaw"].includes(initialPlan)) throw new Error("SUBSCRIPTION_PLAN must be LowYaw or HighYaw.");
const databasePath = resolve(rootDirectory, process.env.DATABASE_PATH || "data/allyawtracking.sqlite");
const database = openDatabase(databasePath);
seedDatabase(database, {
	initialPlan,
	managerUsername: process.env.DEMO_MANAGER_USERNAME || "manager",
	managerPassword: process.env.DEMO_MANAGER_PASSWORD || "manager123",
	employeeUsername: process.env.DEMO_EMPLOYEE_USERNAME || "employee",
	employeePassword: process.env.DEMO_EMPLOYEE_PASSWORD || "employee123"
});
if (explicitPlan) switchPlan(database, explicitPlan);
reconcileState(database);
const app = createApp(database, { demoMode: process.env.DEMO_MODE !== "false" });
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
const server = app.listen(port, host, () => {
	console.log(`AllYawTracking API: http://${host}:${port}`);
	console.log(`SQLite: ${databasePath}`);
});
const maintenance = setInterval(() => {
	try {
		reconcileState(database);
	} catch (error) {
		console.error("Inventory maintenance failed:", error.message);
	}
}, 5000);
function shutdown() {
	clearInterval(maintenance);
	server.close(() => database.close());
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
