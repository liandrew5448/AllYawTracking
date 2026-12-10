// Worker thread used by stress.test.js: a second "backend process" writing the same SQLite file.
import { parentPort, workerData } from "node:worker_threads";
import { openDatabase } from "../../src/database/database.js";
import { submitCustomerOrder } from "../../src/services/customerOrderService.js";

const database = openDatabase(workerData.databasePath);
const outcomes = { accepted: 0, duplicate: 0, rejected: 0, unexpected: [] };
for (let orderIndex = 0; orderIndex < workerData.orderCount; orderIndex++) {
	// Every worker also replays a shared event ID to exercise cross-process idempotency.
	const externalOrderId = orderIndex % 10 === 0 ? `shared-${orderIndex}` : `worker-${workerData.workerIndex}-${orderIndex}`;
	try {
		const result = submitCustomerOrder(database, { externalOrderId, lines: [{ menuItemId: 1, servingQuantity: 1 }] }, 2);
		if (orderIndex === 0) outcomes.sharedOrder = result;
		if (result.duplicate) outcomes.duplicate++;
		else outcomes.accepted++;
	} catch (error) {
		if (error.status === 409) outcomes.rejected++;
		else outcomes.unexpected.push(error.message);
	}
}
database.close();
parentPort.postMessage(outcomes);
