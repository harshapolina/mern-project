import assert from "node:assert/strict";
import test from "node:test";
import { ensureProductionClientUrl } from "../utils/clientUrl.js";

const LIVE = "https://mern-project-nu-nine.vercel.app";
const resolve = (env) => {
  ensureProductionClientUrl(env);
  return env.CLIENT_URL;
};

test("live deployment replaces a missing or localhost CLIENT_URL", () => {
  for (const CLIENT_URL of [undefined, "", "http://localhost:5173", "http://127.0.0.1:5173/"]) {
    assert.equal(resolve({ VERCEL_ENV: "production", CLIENT_URL }), LIVE);
  }
});

test("live deployment keeps a real configured address", () => {
  const CLIENT_URL = "https://hr.example.com";
  assert.equal(resolve({ VERCEL_ENV: "production", CLIENT_URL }), CLIENT_URL);
});

test("local development and previews are left alone", () => {
  const CLIENT_URL = "http://localhost:5173";
  assert.equal(resolve({ CLIENT_URL }), CLIENT_URL);
  assert.equal(resolve({ VERCEL_ENV: "preview", CLIENT_URL }), CLIENT_URL);
});
