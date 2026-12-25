/**
 * Runs the API against a throwaway local MongoDB, never the database in .env.
 * Data is reset and demo data reloaded on every restart (SKIP_DEMO_DATA=true to skip).
 * Outgoing SMTP from .env is disabled. Logins default to the sample SEED_* values in
 * .env.example; set SEED_HR_ADMIN_PASSWORD / SEED_EMPLOYEE_PASSWORD in .env to change them.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(scriptsDir, "../.env") });
// Payroll writes use transactions, which need a replica set (Atlas always is one).
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });

// These win over .env: later dotenv calls do not override variables that are already set.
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
  SEED_HR_ADMIN_PASSWORD: process.env.SEED_HR_ADMIN_PASSWORD || "change-me",
  SEED_EMPLOYEE_EMAIL: "employee@acme.test",
  SEED_EMPLOYEE_PASSWORD: process.env.SEED_EMPLOYEE_PASSWORD || "change-me",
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

if (process.env.SKIP_DEMO_DATA !== "true") {
  const baseUrl = `http://localhost:${process.env.PORT || 5000}`;
  for (let i = 0; i < 60; i += 1) {
    const up = await fetch(`${baseUrl}/api/health`).then((res) => res.ok, () => false);
    if (up) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const { loadDemoData } = await import("./seedDemo.js");
  const { employees, failures } = await loadDemoData(baseUrl);
  console.log(`Demo data loaded: ${employees} employees with live locations.`);
  failures.forEach((failure) => console.warn(`[demo] ${failure}`));
}
