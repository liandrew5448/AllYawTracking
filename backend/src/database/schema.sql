PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS restaurants (
	restaurantId INTEGER PRIMARY KEY CHECK (restaurantId = 1),
	name TEXT NOT NULL,
	shippingAddress TEXT NOT NULL,
	timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
	subscriptionPlan TEXT NOT NULL CHECK (subscriptionPlan IN ('LowYaw', 'HighYaw'))
);
CREATE TABLE IF NOT EXISTS users (
	userId INTEGER PRIMARY KEY,
	username TEXT NOT NULL COLLATE NOCASE UNIQUE,
	passwordHash TEXT NOT NULL,
	role TEXT NOT NULL CHECK (role IN ('admin','user'))
);
CREATE TABLE IF NOT EXISTS sessions (
	tokenHash TEXT PRIMARY KEY,
	userId INTEGER NOT NULL REFERENCES users(userId) ON DELETE CASCADE,
	expiresAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS suppliers (
	supplierId INTEGER PRIMARY KEY,
	supplierName TEXT NOT NULL UNIQUE COLLATE NOCASE,
	leadTimeDays INTEGER NOT NULL CHECK (leadTimeDays BETWEEN 0 AND 30)
);
CREATE TABLE IF NOT EXISTS inventoryItems (
	inventoryItemId INTEGER PRIMARY KEY,
	itemName TEXT NOT NULL UNIQUE COLLATE NOCASE,
	category TEXT NOT NULL,
	displayUnit TEXT NOT NULL CHECK (displayUnit IN ('g','kg','mL','L','each')),
	isPerishable INTEGER NOT NULL CHECK (isPerishable IN (0,1)),
	lowStockThreshold REAL NOT NULL CHECK (lowStockThreshold >= 0),
	targetStockQuantity REAL NOT NULL CHECK (targetStockQuantity >= lowStockThreshold),
	supplierId INTEGER NOT NULL REFERENCES suppliers(supplierId),
	defaultShelfLifeMinDays INTEGER,
	defaultShelfLifeMaxDays INTEGER,
	historyStartDate TEXT NOT NULL,
	isArchived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS inventoryBatches (
	batchId INTEGER PRIMARY KEY,
	inventoryItemId INTEGER NOT NULL REFERENCES inventoryItems(inventoryItemId),
	receivedQuantity REAL NOT NULL CHECK (receivedQuantity >= 0),
	remainingQuantity REAL NOT NULL CHECK (remainingQuantity >= 0),
	expirationMethod TEXT NOT NULL CHECK (expirationMethod IN ('known','range','none')),
	earliestExpirationDate TEXT,
	latestExpirationDate TEXT,
	effectiveExpirationDate TEXT,
	receivedAt TEXT NOT NULL,
	deliveryItemId INTEGER REFERENCES deliveryItems(deliveryItemId)
);
CREATE TABLE IF NOT EXISTS inventoryMovements (
	movementId INTEGER PRIMARY KEY,
	inventoryItemId INTEGER NOT NULL REFERENCES inventoryItems(inventoryItemId),
	batchId INTEGER REFERENCES inventoryBatches(batchId),
	movementType TEXT NOT NULL CHECK (movementType IN ('sale','receipt','adjustment','waste','opening')),
	quantityChange REAL NOT NULL,
	occurredAt TEXT NOT NULL,
	actorUserId INTEGER REFERENCES users(userId),
	reference TEXT,
	reason TEXT
);
CREATE INDEX IF NOT EXISTS movementHistory ON inventoryMovements(inventoryItemId, occurredAt);
-- Dashboard "recent activity" sorts all movements by time; without this it scans the whole ledger.
CREATE INDEX IF NOT EXISTS movementTimeline ON inventoryMovements(occurredAt, movementId);
CREATE TABLE IF NOT EXISTS menuItems (
	menuItemId INTEGER PRIMARY KEY,
	dishName TEXT NOT NULL COLLATE NOCASE UNIQUE,
	description TEXT NOT NULL,
	basePriceCents INTEGER NOT NULL CHECK (basePriceCents >= 0),
	isArchived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS recipeIngredients (
	menuItemId INTEGER NOT NULL REFERENCES menuItems(menuItemId),
	inventoryItemId INTEGER NOT NULL REFERENCES inventoryItems(inventoryItemId),
	quantityPerServing REAL NOT NULL CHECK (quantityPerServing > 0),
	PRIMARY KEY(menuItemId, inventoryItemId)
);
CREATE TABLE IF NOT EXISTS customerOrders (
	customerOrderId INTEGER PRIMARY KEY,
	externalOrderId TEXT NOT NULL UNIQUE,
	submittedAt TEXT NOT NULL,
	submittedBy INTEGER NOT NULL REFERENCES users(userId)
);
CREATE TABLE IF NOT EXISTS customerOrderItems (
	customerOrderItemId INTEGER PRIMARY KEY,
	customerOrderId INTEGER NOT NULL REFERENCES customerOrders(customerOrderId),
	menuItemId INTEGER NOT NULL REFERENCES menuItems(menuItemId),
	servingQuantity INTEGER NOT NULL CHECK (servingQuantity > 0),
	originalUnitPriceCents INTEGER NOT NULL,
	appliedUnitPriceCents INTEGER NOT NULL,
	discountPercent INTEGER NOT NULL,
	specialId INTEGER REFERENCES dailySpecials(specialId)
);
CREATE TABLE IF NOT EXISTS purchaseOrders (
	purchaseOrderId INTEGER PRIMARY KEY,
	supplierId INTEGER NOT NULL REFERENCES suppliers(supplierId),
	orderType TEXT NOT NULL CHECK (orderType IN ('automatic','manual')),
	status TEXT NOT NULL CHECK (status IN ('draft','suspended','submitted','cancelled','received')),
	createdAt TEXT NOT NULL,
	approvedAt TEXT,
	approvedBy INTEGER REFERENCES users(userId),
	expectedDeliveryAt TEXT,
	reference TEXT,
	notes TEXT NOT NULL DEFAULT '',
	isEdited INTEGER NOT NULL DEFAULT 0,
	recommendationSignature TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS singleAutoDraft ON purchaseOrders(supplierId) WHERE orderType='automatic' AND status IN ('draft','suspended');
CREATE TABLE IF NOT EXISTS purchaseOrderItems (
	purchaseOrderItemId INTEGER PRIMARY KEY,
	purchaseOrderId INTEGER NOT NULL REFERENCES purchaseOrders(purchaseOrderId),
	inventoryItemId INTEGER NOT NULL REFERENCES inventoryItems(inventoryItemId),
	requestedQuantity REAL NOT NULL CHECK (requestedQuantity > 0),
	UNIQUE(purchaseOrderId, inventoryItemId)
);
CREATE TABLE IF NOT EXISTS deliveries (
	deliveryId INTEGER PRIMARY KEY,
	purchaseOrderId INTEGER NOT NULL UNIQUE REFERENCES purchaseOrders(purchaseOrderId),
	status TEXT NOT NULL CHECK (status IN ('incoming','received')),
	expectedArrivalAt TEXT NOT NULL,
	receivedAt TEXT,
	receivedBy INTEGER REFERENCES users(userId),
	discrepancyNote TEXT
);
CREATE TABLE IF NOT EXISTS deliveryItems (
	deliveryItemId INTEGER PRIMARY KEY,
	deliveryId INTEGER NOT NULL REFERENCES deliveries(deliveryId),
	purchaseOrderItemId INTEGER NOT NULL REFERENCES purchaseOrderItems(purchaseOrderItemId),
	receivedQuantity REAL,
	UNIQUE(deliveryId,purchaseOrderItemId)
);
CREATE TABLE IF NOT EXISTS dailySpecials (
	specialId INTEGER PRIMARY KEY,
	menuItemId INTEGER NOT NULL REFERENCES menuItems(menuItemId),
	discountPercent INTEGER NOT NULL DEFAULT 10,
	status TEXT NOT NULL CHECK (status IN ('active','inactive')),
	activatedAt TEXT NOT NULL,
	activatedBy INTEGER NOT NULL REFERENCES users(userId),
	businessDate TEXT NOT NULL,
	deactivatedAt TEXT,
	deactivationReason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS oneActiveSpecial ON dailySpecials(menuItemId) WHERE status='active';
CREATE TABLE IF NOT EXISTS specialBatches (
	specialId INTEGER NOT NULL REFERENCES dailySpecials(specialId),
	batchId INTEGER NOT NULL REFERENCES inventoryBatches(batchId),
	PRIMARY KEY(specialId,batchId)
);
