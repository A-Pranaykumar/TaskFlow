import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mockGoogle } from "../helpers/mockGoogle.js";

let prepareGoogleButton;

// The file remembers that the script was loaded, so every test starts with a fresh copy.
beforeEach(async () => {
  vi.resetModules();
  ({ prepareGoogleButton } = await import("../../src/utils/googleSignIn.js"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test("loads Google's script once and draws the official button", async () => {
  const google = mockGoogle();
  const container = document.createElement("div");
  const onCredential = vi.fn();

  const [drawButton] = await Promise.all([prepareGoogleButton(), prepareGoogleButton()]);
  drawButton({ container, nonce: "nonce-1", onCredential });
  drawButton({ container, nonce: "nonce-2", onCredential });

  expect(google.append).toHaveBeenCalledOnce();
  expect(google.append.mock.calls[0][0].src).toBe("https://accounts.google.com/gsi/client");
  expect(google.initialize).toHaveBeenLastCalledWith(
    expect.objectContaining({
      client_id: "test-client.apps.googleusercontent.com",
      nonce: "nonce-2",
      ux_mode: "popup",
    })
  );
  expect(google.renderButton).toHaveBeenLastCalledWith(
    container,
    expect.objectContaining({
      theme: "filled_blue",
      size: "large",
      shape: "pill",
      text: "continue_with",
    })
  );

  // Only the newest button is left.
  expect(container.children).toHaveLength(1);
  container.firstChild.click();
  expect(onCredential).toHaveBeenCalledExactlyOnceWith("google-token");
});

test("draws the button again when its place gets another width, at most 400px", async () => {
  const google = mockGoogle();
  let reportResize;
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback) {
        reportResize = callback;
      }
      observe() {}
      disconnect = disconnect;
    }
  );
  const container = document.createElement("div");
  const clientWidth = vi.spyOn(container, "clientWidth", "get").mockReturnValue(500);
  const drawButton = await prepareGoogleButton();
  vi.useFakeTimers();

  const stopWatchingSize = drawButton({ container, nonce: "nonce-1", onCredential: vi.fn() });
  reportResize();
  vi.advanceTimersByTime(1000);
  expect(google.renderButton).toHaveBeenCalledOnce();

  clientWidth.mockReturnValue(272);
  reportResize();
  reportResize();
  vi.advanceTimersByTime(1000);
  expect(google.renderButton.mock.calls.map(([, options]) => options.width)).toEqual([400, 272]);
  expect(container.children).toHaveLength(1);
  // The login itself is only prepared once.
  expect(google.initialize).toHaveBeenCalledOnce();

  // Nothing is drawn after the login page was closed.
  clientWidth.mockReturnValue(300);
  reportResize();
  stopWatchingSize();
  vi.advanceTimersByTime(1000);
  expect(google.renderButton).toHaveBeenCalledTimes(2);
  expect(disconnect).toHaveBeenCalledOnce();
});

test("a blocked script gives a clear message and can be loaded again", async () => {
  let isBlocked = true;
  mockGoogle({ canLoad: () => !isBlocked });

  await expect(prepareGoogleButton()).rejects.toThrow("Google sign-in could not be loaded");
  isBlocked = false;
  await expect(prepareGoogleButton()).resolves.toBeTypeOf("function");
});

test("says when the client ID is missing", async () => {
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");

  await expect(prepareGoogleButton()).rejects.toThrow("VITE_GOOGLE_CLIENT_ID is missing");
});
