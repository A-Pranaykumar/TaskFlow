import { once } from "node:events";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import express from "express";
import request from "supertest";
import { startServer } from "../../src/startServer.js";

const SIGNALS = ["SIGINT", "SIGTERM"];
let servers;
let listenersBefore;

beforeEach(() => {
  servers = [];
  listenersBefore = SIGNALS.map((signal) => process.listeners(signal));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  // A test must never stop the test program itself.
  vi.spyOn(process, "exit").mockImplementation(() => {});
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  process.exitCode = undefined;

  // Remove the signal listeners that this test added.
  SIGNALS.forEach((signal, index) => {
    for (const listener of process.listeners(signal)) {
      if (!listenersBefore[index].includes(listener)) {
        process.removeListener(signal, listener);
      }
    }
  });
  for (const server of servers) {
    await new Promise((resolve) => server.close(resolve));
  }
});

// Port 0 means: use any free port.
function start({ app = express(), port = 0, disconnectDatabase = vi.fn() } = {}) {
  const server = startServer(app, { port, disconnectDatabase });
  servers.push(server);
  return { server, disconnectDatabase };
}

// Does the same as a real signal, but without stopping the test program.
function sendSignal(signal) {
  return process.listeners(signal).at(-1)();
}

test("starts the server and shows its address", async () => {
  const app = express();
  app.get("/", (req, res) => res.send("Hello"));
  const { server } = start({ app });
  await once(server, "listening");

  const response = await request(server).get("/");

  expect(response.text).toBe("Hello");
  expect(console.log).toHaveBeenCalledWith(
    `TaskFlow API running on http://localhost:${server.address().port}`
  );
});

test("a port that is already in use is reported as an error, not as a running server", async () => {
  const { server: firstServer } = start();
  await once(firstServer, "listening");
  const { port } = firstServer.address();
  console.log.mockClear();

  const { server: secondServer } = start({ port });
  await vi.waitFor(() => expect(console.error).toHaveBeenCalled());

  expect(console.error.mock.calls[0][0]).toContain(`Port ${port} is already in use`);
  expect(console.log).not.toHaveBeenCalled();
  expect(secondServer.listening).toBe(false);
  expect(process.exitCode).toBe(1);
});

test("other start errors are reported too", () => {
  const { server } = start();

  server.emit("error", new Error("No permission"));

  expect(console.error).toHaveBeenCalledWith("The server could not start:", "No permission");
  expect(process.exitCode).toBe(1);
});

test.each(SIGNALS)("%s finishes running requests before closing the database", async (signal) => {
  const answer = Promise.withResolvers();
  const requestArrived = Promise.withResolvers();
  const app = express();
  app.get("/slow", async (req, res) => {
    requestArrived.resolve();
    await answer.promise;
    res.set("Connection", "close").send("Finished");
  });
  const { server, disconnectDatabase } = start({ app });
  await once(server, "listening");

  // then() sends the request immediately.
  const responsePromise = request(server)
    .get("/slow")
    .then((response) => response);
  await requestArrived.promise;
  const stopping = sendSignal(signal);
  expect(server.listening).toBe(false);
  expect(disconnectDatabase).not.toHaveBeenCalled();

  answer.resolve();
  expect((await responsePromise).text).toBe("Finished");
  await stopping;
  expect(disconnectDatabase).toHaveBeenCalledOnce();
  expect(process.exit).not.toHaveBeenCalled();
});

test("a second signal does not start stopping twice", async () => {
  const { server, disconnectDatabase } = start();
  await once(server, "listening");

  await Promise.all([sendSignal("SIGINT"), sendSignal("SIGTERM")]);

  expect(disconnectDatabase).toHaveBeenCalledOnce();
});

test("a database error while stopping is reported without its details", async () => {
  const disconnectDatabase = vi.fn().mockRejectedValue(new Error("secret-host"));
  const { server } = start({ disconnectDatabase });
  await once(server, "listening");

  await sendSignal("SIGTERM");

  expect(console.error).toHaveBeenCalledExactlyOnceWith(
    "The database connections could not be closed properly."
  );
  expect(process.exitCode).toBe(1);
});

test("stops anyway when stopping takes too long", async () => {
  const { server } = start({ disconnectDatabase: () => new Promise(() => {}) });
  await once(server, "listening");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  sendSignal("SIGTERM");
  vi.advanceTimersByTime(9999);
  expect(process.exit).not.toHaveBeenCalled();

  vi.advanceTimersByTime(1);
  expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
});
