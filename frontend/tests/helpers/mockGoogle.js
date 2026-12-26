import { vi } from "vitest";

// Replaces Google's sign-in script. Nothing is loaded from the internet.
// The fake button immediately returns the ID token "google-token".
//
// canLoad: receives no arguments. Return false to act as if the script was blocked.
export function mockGoogle({ canLoad = () => true } = {}) {
  let callback;
  const googleId = {
    initialize: vi.fn((options) => {
      callback = options.callback;
    }),
    renderButton: vi.fn((container) => {
      const button = document.createElement("button");
      button.textContent = "Continue with Google";
      button.onclick = () => callback({ credential: "google-token" });
      container.append(button);
    }),
  };
  vi.stubGlobal("google", { accounts: { id: googleId } });

  const append = vi.spyOn(document.head, "append").mockImplementation((script) => {
    queueMicrotask(() => (canLoad() ? script.onload() : script.onerror()));
  });

  return { ...googleId, append };
}
