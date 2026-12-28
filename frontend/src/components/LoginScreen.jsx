import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Info, LoaderCircle, LockKeyhole } from "lucide-react";
import * as api from "../api/api.js";
import { useIsMounted } from "../hooks/useIsMounted.js";
import { useTheme } from "../hooks/useTheme.js";
import { prepareGoogleButton } from "../utils/googleSignIn.js";
import LoginPreview from "./LoginPreview.jsx";
import "./LoginScreen.css";

// The random value of a login works for an hour (NONCE_LIFETIME in the backend).
// Asking for it again a little earlier keeps it working while the page stays open.
const RENEWAL_TIME = 50 * 60 * 1000;

// Returns the user when this browser is signed in already, for example through another tab.
// The backend answers "nobody" when it is another account than the one this page still shows.
async function findSignedInUser() {
  try {
    return await api.fetchCurrentUser();
  } catch {
    // Without an answer, the user simply signs in here.
    return null;
  }
}

// Returns { user } when nobody has to sign in, or else what Google's button needs.
// isOutdated tells if the result is still wanted. Then nothing more is requested.
async function loadLogin(checksSession, isOutdated) {
  const user = checksSession ? await findSignedInUser() : null;
  if (user || isOutdated()) {
    return { user };
  }
  const [nonce, drawButton] = await Promise.all([api.fetchNonce(), prepareGoogleButton()]);
  return { nonce, drawButton };
}

// Explains why our backend did not accept the login.
function getSignInErrorMessage(error) {
  if (error.isSignedOut) {
    return "Google could not confirm this sign-in. Please try again.";
  }
  if (error.isUncertain) {
    return "The sign-in did not finish. Please try again.";
  }
  return error.message;
}

// The login page.
//
// isExpired: the session ended while the app was open. The page then covers the app, which
// stays in memory, so edits that are not saved yet are not lost.
// onSignedIn receives the user: { id, email, name }.
function LoginScreen({ isExpired = false, onSignedIn }) {
  // Applies the light or dark theme to the page.
  useTheme();
  // What the button needs: { nonce, drawButton }, or null while it is being prepared.
  const [login, setLogin] = useState(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const dialogRef = useRef(null);
  const buttonRef = useRef(null);
  const isMountedRef = useIsMounted();
  // The step that is running now, or null. Only one runs at a time, except that signing in
  // replaces a preparation. That one then notices that it is outdated.
  const currentStepRef = useRef(null);

  // The browser's own <dialog> also covers other open windows, such as the task details,
  // and makes everything behind it unreachable.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // Gets the random value and Google's script. The same value again changes nothing,
  // so the button is only drawn when it is necessary.
  function prepareLogin({ checksSession = false } = {}) {
    if (currentStepRef.current) {
      return;
    }
    const step = {};
    currentStepRef.current = step;
    const isOutdated = () => currentStepRef.current !== step || !isMountedRef.current;

    loadLogin(checksSession, isOutdated)
      .then(({ user, nonce, drawButton }) => {
        if (isOutdated()) {
          return;
        }
        if (user) {
          onSignedIn(user);
        } else {
          setLogin((current) => (current?.nonce === nonce ? current : { nonce, drawButton }));
        }
      })
      .catch((error) => {
        // A button that is already there can stay. It may still work.
        if (!isOutdated() && !login) {
          setErrorMessage(error.message);
        }
      })
      .finally(() => {
        if (currentStepRef.current === step) {
          currentStepRef.current = null;
        }
      });
  }

  // Another tab may have signed in or used the random value in the meantime.
  function renewLogin() {
    if (!login && !currentStepRef.current) {
      setErrorMessage("");
    }
    prepareLogin({ checksSession: true });
  }

  const handleCredential = useEffectEvent(async (credential) => {
    currentStepRef.current = {};
    setErrorMessage("");
    setIsSigningIn(true);

    let user;
    try {
      user = await api.signIn(credential);
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      // Another tab may have used the random value for its own login, or the login worked
      // and only the answer got lost. An account that is not allowed always gets its message.
      user = error.status === 403 ? null : await findSignedInUser();
      if (!isMountedRef.current) {
        return;
      }
      if (!user) {
        currentStepRef.current = null;
        setErrorMessage(getSignInErrorMessage(error));
        setIsSigningIn(false);
        // The random value works only once, so the button needs a new one.
        setLogin(null);
        prepareLogin();
        return;
      }
    }
    if (isMountedRef.current) {
      onSignedIn(user);
    }
  });

  // Prepare the first login. The app has just found out that nobody is signed in.
  const prepareFirstLogin = useEffectEvent(() => prepareLogin());
  useEffect(() => {
    prepareFirstLogin();
  }, []);

  // Draw Google's button.
  useEffect(() => {
    if (!login) {
      return undefined;
    }
    // An open Google popup may call back after this button has been replaced or removed.
    let active = true;
    const stopWatchingSize = login.drawButton({
      container: buttonRef.current,
      nonce: login.nonce,
      onCredential: (credential) => {
        if (active) {
          handleCredential(credential);
        }
      },
    });
    return () => {
      active = false;
      stopWatchingSize();
    };
  }, [login]);

  // Keep the login working while the page stays open. A hidden page does nothing until the
  // user returns to it.
  const renewVisibleLogin = useEffectEvent(() => {
    if (document.visibilityState === "visible") {
      renewLogin();
    }
  });
  useEffect(() => {
    const handleRenewal = () => renewVisibleLogin();
    const intervalId = window.setInterval(handleRenewal, RENEWAL_TIME);
    document.addEventListener("visibilitychange", handleRenewal);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleRenewal);
    };
  }, []);

  // Escape must not close the login page.
  function handleCancel(event) {
    event.preventDefault();
  }

  // Some browsers close a dialog anyway when Escape is pressed twice. Open it again.
  function handleClose() {
    if (dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal();
    }
  }

  const isButtonReady = login !== null;
  const isLoading = !isButtonReady && !errorMessage;
  const NoteIcon = isExpired ? Info : LockKeyhole;

  return (
    <dialog
      ref={dialogRef}
      className="login"
      aria-labelledby="login-title"
      onCancel={handleCancel}
      onClose={handleClose}
    >
      <LoginPreview />

      <main className="login__auth">
        <p className="login__brand">
          <img src="/taskflow-icon.svg" alt="" />
          TaskFlow
        </p>
        <h1 className="login__title" id="login-title">
          {isExpired ? "Welcome back" : "Welcome to TaskFlow"}
        </h1>
        <p className="login__text">
          {isExpired
            ? "Your session has ended. Sign in with the same account to continue."
            : "Sign in with your personal Gmail account."}
        </p>

        {errorMessage && (
          <p className="error-message login__error" role="alert">
            {errorMessage}
          </p>
        )}

        <div className="login__action">
          {(isLoading || isSigningIn) && (
            <p className="login__status" role="status">
              <LoaderCircle size={18} className="spinner" aria-hidden="true" />
              {isSigningIn ? "Signing you in…" : "Loading Google sign-in…"}
            </p>
          )}

          {/* Google draws its button here, so React must not put anything inside. */}
          <div
            ref={buttonRef}
            className={`login__google ${isButtonReady && !isSigningIn ? "" : "login__google--waiting"}`}
          />

          {!isButtonReady && errorMessage && (
            <button type="button" className="button button--secondary" onClick={renewLogin}>
              Try again
            </button>
          )}
        </div>

        <p className="login__note">
          <NoteIcon size={16} aria-hidden="true" />
          {isExpired
            ? "Unsaved edits are kept here. Another account discards them."
            : "Only you can see your tasks."}
        </p>
      </main>
    </dialog>
  );
}

export default LoginScreen;
