import { isLocalDevOrigin } from "./corsOrigins.js";

const PRODUCTION_CLIENT_URL = "https://mern-project-nu-nine.vercel.app";

/**
 * Invitation, activation and offer links are built from CLIENT_URL. On the live
 * deployment a missing or localhost value sends people links they cannot open,
 * so use the live web app instead. Any other configured address is kept.
 */
export function ensureProductionClientUrl(env = process.env) {
  if (env.VERCEL_ENV !== "production") return;
  const configured = (env.CLIENT_URL || "").trim();
  if (configured && !isLocalDevOrigin(configured)) return;

  console.warn("[Config] CLIENT_URL is missing or points to localhost; using the live web app address.");
  env.CLIENT_URL = PRODUCTION_CLIENT_URL;
}
