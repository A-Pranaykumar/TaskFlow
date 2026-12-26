// Load variables from .env into process.env before they are read below.
// On a hosting platform there is no .env file, and this line simply does nothing.
import "dotenv/config";

// All settings that come from environment variables are read and checked here.
// If something is wrong, the app stops immediately with a clear message.
//
// SAFETY: messages name the variable, but never show its value,
// because DATABASE_URL contains the database password.

const DEFAULT_PORT = 5000;
const LOCAL_FRONTEND = "http://localhost:5173"; // where Vite runs during development
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// Give up when the database does not answer within this time (in milliseconds).
// A sleeping Neon database needs a moment to wake up, so don't make this very short.
const DATABASE_CONNECT_TIMEOUT = 10000;
const DATABASE_QUERY_TIMEOUT = 10000;

function parseUrl(text) {
  return URL.canParse(text) ? new URL(text) : null;
}

function isLocalUrl(url) {
  return LOCAL_HOSTS.includes(url.hostname.toLowerCase());
}

// The functions below return the checked value and add a message to "problems" if it is wrong.

function readPort(env, problems) {
  if (!env.PORT) {
    return DEFAULT_PORT;
  }

  const port = Number(env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    problems.push("PORT must be a number between 0 and 65535");
  }
  return port;
}

function readDatabaseUrl(env, isProduction, problems) {
  if (!env.DATABASE_URL) {
    problems.push("DATABASE_URL is not set");
    return "";
  }

  const url = parseUrl(env.DATABASE_URL);
  if (!url || !["postgresql:", "postgres:"].includes(url.protocol)) {
    problems.push("DATABASE_URL must be a PostgreSQL address that starts with postgresql://");
  } else if (isProduction && isLocalUrl(url)) {
    problems.push("DATABASE_URL must not point to localhost in production");
  }
  return env.DATABASE_URL;
}

// The client ID from the Google Cloud Console. It is not a secret, but it must be the same
// as VITE_GOOGLE_CLIENT_ID in the frontend.
function readGoogleClientId(env, problems) {
  const clientId = (env.GOOGLE_CLIENT_ID || "").trim();
  if (!clientId.endsWith(".apps.googleusercontent.com")) {
    problems.push("GOOGLE_CLIENT_ID must be set and end with .apps.googleusercontent.com");
  }
  return clientId;
}

// CLIENT_URL lists the websites that may call this API from a browser, separated by commas.
// In production it may stay empty: a frontend on the same address needs no permission.
function readAllowedOrigins(env, isProduction, problems) {
  if (!env.CLIENT_URL) {
    return isProduction ? [] : [LOCAL_FRONTEND];
  }

  const origins = [];
  for (const text of env.CLIENT_URL.split(",")) {
    const url = parseUrl(text.trim());
    const isWebsite = url !== null && ["http:", "https:"].includes(url.protocol);

    if (!isWebsite || url.pathname !== "/") {
      problems.push("CLIENT_URL must contain addresses like https://example.com, without a path");
    } else if (isProduction && (url.protocol !== "https:" || isLocalUrl(url))) {
      problems.push("CLIENT_URL must use https and must not point to localhost in production");
    } else {
      // "origin" is the address in the exact form that browsers send, without a slash at the end.
      origins.push(url.origin);
    }
  }
  return origins;
}

// env is normally process.env. Tests pass their own object.
export function readSettings(env) {
  // Vercel previews are on the internet too, so they follow the same strict rules.
  const isProduction =
    env.NODE_ENV === "production" || ["production", "preview"].includes(env.VERCEL_ENV);

  const problems = [];
  const port = readPort(env, problems);
  const databaseUrl = readDatabaseUrl(env, isProduction, problems);
  const allowedOrigins = readAllowedOrigins(env, isProduction, problems);
  const googleClientId = readGoogleClientId(env, problems);

  if (problems.length > 0) {
    throw new Error(`Please check the environment variables: ${problems.join("; ")}`);
  }

  return {
    port,
    isProduction,
    allowedOrigins,
    googleClientId,
    // These names belong to the "pg" package, which receives this object.
    database: {
      connectionString: databaseUrl,
      connectionTimeoutMillis: DATABASE_CONNECT_TIMEOUT,
      query_timeout: DATABASE_QUERY_TIMEOUT,
    },
  };
}

export const settings = readSettings(process.env);
