/**
 * Runs the API against a throwaway local MongoDB, never the database in .env.
 * Data is reset on every restart. Outgoing SMTP from .env is disabled.
 * Logins are the sample SEED_* values documented in .env.example.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const mongo = await MongoMemoryServer.create();

// dotenv does not override variables that are already set, so these win over .env.
Object.assign(process.env, {
  MONGO_URI: mongo.getUri(),
  CENTRAL_DB_NAME: "platform",
  NODE_ENV: "development",
  ALLOW_INSECURE_FACE_BIOMETRIC_FALLBACK: "true",
  CLIENT_URL: process.env.CLIENT_URL || "http://localhost:5173",
  SMTP_USER: "",
  SMTP_APP_PASSWORD: "",
  SEED_COMPANY_CODE: "acme",
  SEED_COMPANY_NAME: "Acme",
  SEED_DATABASE_NAME: "company_acme",
  SEED_HR_ADMIN_EMAIL: "hr@acme.test",
  SEED_HR_ADMIN_PASSWORD: "change-me",
  SEED_EMPLOYEE_EMAIL: "employee@acme.test",
  SEED_EMPLOYEE_PASSWORD: "change-me",
});

// Async on purpose: blocking here would stop draining mongod's output and stall it.
const seed = spawn(process.execPath, [path.join(scriptsDir, "seedAuth.js")], {
  stdio: "inherit",
  env: process.env,
});
const [seedExitCode] = await once(seed, "exit");
if (seedExitCode !== 0) {
  await mongo.stop();
  process.exit(1);
}

console.log(`Using throwaway local database at ${mongo.getUri()}`);
await import("../server.js");
