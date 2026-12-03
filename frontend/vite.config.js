import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const envPath = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);
const backendPort = process.env.PORT || "3000";

export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	plugins: [react()],
	server: { host: "127.0.0.1", port: 5173, strictPort: true, proxy: { "/api": `http://127.0.0.1:${backendPort}` } }
});
