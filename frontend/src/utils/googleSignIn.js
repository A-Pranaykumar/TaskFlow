// Shows Google's own "Continue with Google" button ("Google Identity Services").
// See https://developers.google.com/identity/gsi/web

const SCRIPT_URL = "https://accounts.google.com/gsi/client";
// Google's own limit.
const MAX_BUTTON_WIDTH = 400;
// Wait until the user has finished resizing the window (in milliseconds).
const RESIZE_DELAY = 150;

// The script is only loaded when somebody has to sign in.
let scriptPromise = null;

function loadGoogleScript() {
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.onload = resolve;
      script.onerror = () => {
        // Forget this attempt, so "Try again" really loads it again.
        script.remove();
        scriptPromise = null;
        reject(
          new Error(
            "Google sign-in could not be loaded. Check your connection, and that no browser extension blocks it."
          )
        );
      };
      document.head.append(script);
    });
  }
  return scriptPromise;
}

// Loads the script and returns a function that draws the button.
export async function prepareGoogleButton() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new Error("Google sign-in is not set up yet: VITE_GOOGLE_CLIENT_ID is missing.");
  }
  await loadGoogleScript();

  // nonce: a random value from our backend. Google puts it into the ID token.
  // onCredential receives the ID token after the user has chosen an account.
  // Returns a function that stops watching the size of the container.
  return function drawButton({ container, nonce, onCredential }) {
    const googleId = window.google.accounts.id;
    googleId.initialize({
      client_id: clientId,
      nonce,
      ux_mode: "popup",
      auto_select: false,
      callback: ({ credential }) => onCredential(credential),
    });

    let drawnWidth;
    function draw() {
      drawnWidth = container.clientWidth;
      // Remove a button that was drawn earlier.
      container.replaceChildren();
      googleId.renderButton(container, {
        type: "standard",
        theme: "filled_blue",
        size: "large",
        text: "continue_with",
        shape: "pill",
        width: Math.min(drawnWidth, MAX_BUTTON_WIDTH),
      });
    }
    draw();

    // Google's button has a fixed width. Without a new one it would be too wide
    // after turning a phone or making the window smaller.
    let timerId;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timerId);
      if (container.clientWidth !== drawnWidth) {
        timerId = window.setTimeout(draw, RESIZE_DELAY);
      }
    });
    observer.observe(container);

    return () => {
      window.clearTimeout(timerId);
      observer.disconnect();
    };
  };
}
