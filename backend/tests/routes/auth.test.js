import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import request from "supertest";
import app, { createApp } from "../../src/app.js";
import { makeGoogleToken, mockGoogleKeys } from "../helpers/googleToken.js";
import { prismaMock } from "../helpers/prismaMock.js";
import { OTHER_USER_ID, USER_ID, makeSession } from "../helpers/testData.js";

const NONCE = "nonce-of-this-browser";
const USER = { id: USER_ID, email: "asha@gmail.com", name: "Asha" };
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

let googleKeys;

beforeEach(() => {
  googleKeys = mockGoogleKeys();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function hash(token) {
  return createHash("sha256").update(token).digest("hex");
}

// Returns the full "Set-Cookie" text of one cookie.
function getSetCookie(response, name) {
  return (response.headers["set-cookie"] || []).find((text) => text.startsWith(`${name}=`));
}

function signIn(credential, { cookie = `taskflow_login_nonce=${NONCE}`, server = app } = {}) {
  return request(server)
    .post("/api/auth/google")
    .set("X-TaskFlow-Request", "1")
    .set("Cookie", cookie)
    .send({ credential });
}

// The database answers of a login that works.
function prepareLogin() {
  prismaMock.user.upsert.mockResolvedValue(USER);
  prismaMock.session.deleteMany.mockResolvedValue({ count: 0 });
  prismaMock.session.create.mockResolvedValue({});
}

describe("GET /api/auth/nonce", () => {
  test("gives a random value and remembers it in a cookie that scripts can't read", async () => {
    const first = await request(app).get("/api/auth/nonce");
    const second = await request(app).get("/api/auth/nonce");

    const { nonce } = first.body.data;
    expect(nonce).toMatch(/^[\w-]{43}$/);
    expect(second.body.data.nonce).not.toBe(nonce);
    expect(getSetCookie(first, "taskflow_login_nonce")).toMatch(
      new RegExp(`^taskflow_login_nonce=${nonce}; .*HttpOnly; SameSite=Strict`)
    );
  });

  test("keeps the value for a second tab of the same browser", async () => {
    const response = await request(app)
      .get("/api/auth/nonce")
      .set("Cookie", `taskflow_login_nonce=${NONCE}`);

    expect(response.body.data.nonce).toBe(NONCE);
  });
});

describe("POST /api/auth/google with a valid account", () => {
  test("creates or finds the user by Google's ID and starts a session", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T06:30:00.000Z") });
    prepareLogin();

    const response = await signIn(makeGoogleToken({ nonce: NONCE }));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: USER });

    // The same request works for new and returning users: the database decides.
    const profile = { email: "asha@gmail.com", name: "Asha" };
    expect(prismaMock.user.upsert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        where: { googleSub: "google-user-1" },
        create: { googleSub: "google-user-1", ...profile },
        update: profile,
      })
    );

    // Only the hash is stored. The token itself is only in the cookie.
    const sessionCookie = getSetCookie(response, "taskflow_session");
    const token = sessionCookie.match(/^taskflow_session=([\w-]{43});/)[1];
    expect(prismaMock.session.create).toHaveBeenCalledWith({
      data: {
        tokenHash: hash(token),
        userId: USER_ID,
        expiresAt: new Date(Date.now() + THIRTY_DAYS),
      },
    });
    expect(sessionCookie).toContain("Path=/; ");
    expect(sessionCookie).toContain("HttpOnly; SameSite=Strict");
    expect(response.text).not.toContain(token);

    // The nonce works only once.
    expect(getSetCookie(response, "taskflow_login_nonce")).toContain("Expires=Thu, 01 Jan 1970");
  });

  test("ends the previous session of this browser and removes expired ones", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T06:30:00.000Z") });
    prepareLogin();

    await signIn(makeGoogleToken({ nonce: NONCE }), {
      cookie: `taskflow_login_nonce=${NONCE}; taskflow_session=old-token`,
    });

    expect(prismaMock.session.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ expiresAt: { lte: new Date() } }, { tokenHash: hash("old-token") }] },
    });
  });

  test("a deployed website only uses cookies that need HTTPS", async () => {
    prepareLogin();
    const server = createApp({ allowedOrigins: [], isProduction: true });

    const nonceAnswer = await request(server).get("/api/auth/nonce");
    const loginAnswer = await signIn(makeGoogleToken({ nonce: NONCE }), {
      cookie: `__Host-taskflow_login_nonce=${NONCE}`,
      server,
    });

    expect(getSetCookie(nonceAnswer, "__Host-taskflow_login_nonce")).toContain("; Secure;");
    expect(getSetCookie(loginAnswer, "__Host-taskflow_session")).toContain("; Secure;");
  });

  test("uses the first part of the address when Google sends no name", async () => {
    prepareLogin();

    await signIn(makeGoogleToken({ nonce: NONCE, name: undefined }));

    expect(prismaMock.user.upsert.mock.calls[0][0].create.name).toBe("asha");
  });
});

describe("POST /api/auth/google refuses", () => {
  // The fake database fails the test if one of these logins reaches it.
  const anHourAgo = Math.floor(Date.now() / 1000) - 3600;

  test.each([
    ["an expired token", { iat: anHourAgo - 3600, exp: anHourAgo }],
    ["a token for another website", { aud: "other-client.apps.googleusercontent.com" }],
    ["a token that Google did not issue", { iss: "https://accounts.example.com" }],
    ["a token of another login", { nonce: "nonce-of-another-browser" }],
    ["a token without a nonce", { nonce: undefined }],
  ])("%s", async (description, changes) => {
    const response = await signIn(makeGoogleToken({ nonce: NONCE, ...changes }));

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: "The Google sign-in could not be verified",
    });
    expect(getSetCookie(response, "taskflow_session")).toBeUndefined();
  });

  test("a token with a wrong signature or that is no token, without logging it", async () => {
    const forgedToken = makeGoogleToken({ nonce: NONCE }, { hasWrongSignature: true });

    for (const credential of [forgedToken, "abc", "a.b.c"]) {
      const response = await signIn(credential);
      expect(response.status).toBe(401);
    }
    expect(console.error).not.toHaveBeenCalled();
  });

  test("a login without the nonce cookie, even when the token has no nonce either", async () => {
    for (const nonce of [NONCE, undefined]) {
      const response = await signIn(makeGoogleToken({ nonce }), { cookie: "other=1" });
      expect(response.status).toBe(401);
    }
  });

  test.each([
    ["an address that is not verified", { email_verified: false }],
    ["an address that is only verified as text", { email_verified: "true" }],
    ["a company account", { email: "asha@company.example", hd: "company.example" }],
    ["a company account with a Gmail address", { hd: "company.example" }],
    ["another provider", { email: "asha@outlook.com" }],
    ["googlemail.com", { email: "asha@googlemail.com" }],
    ["a subdomain", { email: "asha@mail.gmail.com" }],
    ["a domain that ends the same way", { email: "asha@notgmail.com" }],
    ["a domain that starts the same way", { email: "asha@gmail.com.example" }],
    ["two @ signs", { email: "asha@company.example@gmail.com" }],
  ])("%s", async (description, changes) => {
    const response = await signIn(makeGoogleToken({ nonce: NONCE, ...changes }));

    expect(response.status).toBe(403);
    expect(response.body.message).toContain("@gmail.com");
    expect(getSetCookie(response, "taskflow_session")).toBeUndefined();
  });

  test.each([undefined, "", 123, { token: "x" }])("the credential %j", async (credential) => {
    const response = await signIn(credential);

    expect(response.status).toBe(400);
  });

  test("a request without a body", async () => {
    const response = await request(app).post("/api/auth/google").set("X-TaskFlow-Request", "1");

    expect(response.status).toBe(400);
  });

  test("everybody while Google's keys can't be loaded, without blaming the token", async () => {
    googleKeys.mockRejectedValue(new Error("secret-token in the error"));

    const response = await signIn(makeGoogleToken({ nonce: NONCE }));

    expect(response.status).toBe(503);
    expect(response.body.message).toContain("not available right now");
    expect(JSON.stringify(console.error.mock.calls)).not.toContain("secret-token");
  });
});

describe("GET /api/auth/me", () => {
  function askWho(headers = {}) {
    return request(app)
      .get("/api/auth/me")
      .set({ Cookie: "taskflow_session=abc", ...headers });
  }

  test("returns the user of the session", async () => {
    prismaMock.session.findUnique.mockResolvedValue(makeSession());

    const response = await askWho();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: USER });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(prismaMock.session.findUnique.mock.calls[0][0].where).toEqual({
      tokenHash: hash("abc"),
    });
  });

  test("returns 401 without a cookie, and doesn't ask the database", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ success: false, message: "Please sign in" });
  });

  test.each([
    ["an unknown session", null],
    ["a session that ended just now", makeSession({ expiresAt: new Date("2026-12-25T06:30:00Z") })],
  ])("returns 401 for %s", async (description, session) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T06:30:00.000Z") });
    prismaMock.session.findUnique.mockResolvedValue(session);

    expect((await askWho()).status).toBe(401);
  });

  test("returns 401 when the page still shows another account", async () => {
    prismaMock.session.findUnique.mockResolvedValue(makeSession());

    expect((await askWho({ "X-TaskFlow-User": USER_ID })).status).toBe(200);
    const response = await askWho({ "X-TaskFlow-User": OTHER_USER_ID });
    expect(response.status).toBe(401);
    expect(response.text).not.toContain("asha");
  });
});

describe("POST /api/auth/logout", () => {
  function signOut(cookie, headers = {}) {
    return request(app)
      .post("/api/auth/logout")
      .set({ "X-TaskFlow-Request": "1", Cookie: cookie, ...headers });
  }

  test("deletes the session and the cookie", async () => {
    prismaMock.session.findUnique.mockResolvedValue(makeSession());
    prismaMock.session.deleteMany.mockResolvedValue({ count: 1 });

    const response = await signOut("taskflow_session=abc");

    expect(response.status).toBe(200);
    expect(prismaMock.session.deleteMany).toHaveBeenCalledWith({
      where: { tokenHash: hash("abc") },
    });
    expect(getSetCookie(response, "taskflow_session")).toContain("Expires=Thu, 01 Jan 1970");
  });

  test("an old tab does not end the session of another account", async () => {
    // Another tab has signed in with another account since this page was opened.
    prismaMock.session.findUnique.mockResolvedValue(makeSession({ userId: OTHER_USER_ID }));

    const response = await signOut("taskflow_session=abc", { "X-TaskFlow-User": USER_ID });

    expect(response.status).toBe(200);
    expect(prismaMock.session.deleteMany).not.toHaveBeenCalled();
    expect(getSetCookie(response, "taskflow_session")).toBeUndefined();
  });

  test.each([
    ["the account that the page shows", makeSession()],
    ["a session that no longer exists", null],
  ])("deletes the cookie of %s", async (description, session) => {
    prismaMock.session.findUnique.mockResolvedValue(session);
    prismaMock.session.deleteMany.mockResolvedValue({ count: 1 });

    const response = await signOut("taskflow_session=abc", { "X-TaskFlow-User": USER_ID });

    expect(response.status).toBe(200);
    expect(prismaMock.session.deleteMany).toHaveBeenCalledWith({
      where: { tokenHash: hash("abc") },
    });
    expect(getSetCookie(response, "taskflow_session")).toContain("Expires=Thu, 01 Jan 1970");
  });

  test("also works when nobody is signed in", async () => {
    expect((await signOut("other=1")).status).toBe(200);
  });

  test("keeps the cookie when the database fails, so the user can try again", async () => {
    prismaMock.session.findUnique.mockResolvedValue(makeSession());
    prismaMock.session.deleteMany.mockRejectedValue(new Error("secret-host refused"));

    const response = await signOut("taskflow_session=abc");

    expect(response.status).toBe(500);
    expect(getSetCookie(response, "taskflow_session")).toBeUndefined();
  });
});
