import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Info, LoaderCircle, LockKeyhole } from "lucide-react";
import * as api from "../api/api.js";
import { useTheme } from "../hooks/useTheme.js";
import { prepareGoogleButton } from "../utils/googleSignIn.js";
import LoginPreview from "./LoginPreview.jsx";
import "./LoginScreen.css";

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
  const [isButtonReady, setIsButtonReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  // Increasing this number prepares the button again.
  const [attempt, setAttempt] = useState(0);

  const dialogRef = useRef(null);
  const buttonRef = useRef(null);

  // The browser's own <dialog> also covers other open windows, such as the task details,
  // and makes everything behind it unreachable.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function prepareAgain() {
    setIsButtonReady(false);
    setAttempt((count) => count + 1);
  }

  const handleCredential = useEffectEvent(async (credential) => {
    setErrorMessage("");
    setIsSigningIn(true);

    let user;
    try {
      user = await api.signIn(credential);
    } catch (error) {
      setErrorMessage(getSignInErrorMessage(error));
      setIsSigningIn(false);
      // The random value works only once, so the button needs a new one.
      prepareAgain();
      return;
    }
    onSignedIn(user);
  });

  // Prepare Google's button.
  useEffect(() => {
    let isCancelled = false;
    let stopWatchingSize = null;

    Promise.all([api.fetchNonce(), prepareGoogleButton()])
      .then(([nonce, drawButton]) => {
        if (isCancelled) {
          return;
        }
        stopWatchingSize = drawButton({
          container: buttonRef.current,
          nonce,
          onCredential: (credential) => handleCredential(credential),
        });
        setIsButtonReady(true);
      })
      .catch((error) => {
        if (!isCancelled) {
          setErrorMessage(error.message);
        }
      });

    return () => {
      isCancelled = true;
      stopWatchingSize?.();
    };
  }, [attempt]);

  function handleTryAgain() {
    setErrorMessage("");
    prepareAgain();
  }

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
            <button type="button" className="button button--secondary" onClick={handleTryAgain}>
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
