import { useEffect, useState } from "react";
import App from "../App.jsx";
import * as api from "../api/api.js";
import EmptyState from "./EmptyState.jsx";
import LoginScreen from "./LoginScreen.jsx";

// Decides what the visitor sees: the login page or the app.
//
// status:
// - "checking":  asking the backend who is signed in, for example after a reload
// - "failed":    that question got no answer
// - "signedOut": only the login page
// - "signedIn":  the app
// - "expired":   the login page on top of the app, so unsaved edits stay in memory
function AuthGate() {
  const [status, setStatus] = useState("checking");
  const [errorMessage, setErrorMessage] = useState("");
  const [user, setUser] = useState(null);
  // Goes up with every login. The app then loads its data again and saves waiting edits.
  const [signInCount, setSignInCount] = useState(0);
  // Increasing this number asks the backend again.
  const [checkCount, setCheckCount] = useState(0);

  function showApp(signedInUser) {
    // From now on, every request belongs to this user (see api.js).
    api.setSession(signedInUser, () => setStatus("expired"));
    setUser(signedInUser);
    setSignInCount((count) => count + 1);
    setStatus("signedIn");
  }

  // The cookie of an earlier login may still be valid.
  useEffect(() => {
    let isCancelled = false;

    api
      .fetchCurrentUser()
      .then((currentUser) => {
        if (isCancelled) {
          return;
        }
        if (currentUser) {
          showApp(currentUser);
        } else {
          setStatus("signedOut");
        }
      })
      .catch((error) => {
        if (!isCancelled) {
          setErrorMessage(error.message);
          setStatus("failed");
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [checkCount]);

  function checkAgain() {
    setStatus("checking");
    setCheckCount((count) => count + 1);
  }

  // Throws an error when the backend can't be reached. The user is then still signed in.
  async function handleSignOut() {
    await api.signOut();
    api.setSession(null);
    setUser(null);
    setStatus("signedOut");
  }

  if (status === "checking") {
    return (
      <p className="visually-hidden" role="status">
        Loading TaskFlow
      </p>
    );
  }

  if (status === "failed") {
    return (
      <EmptyState
        tone="error"
        title="TaskFlow could not be opened"
        message={errorMessage}
        action={{ label: "Try again", onClick: checkAgain }}
      />
    );
  }

  return (
    <>
      {/* The key makes React build a completely new app for another user,
          so nothing of the previous user stays in memory or on the screen. */}
      {user && (
        <App key={user.id} user={user} signInCount={signInCount} onSignOut={handleSignOut} />
      )}
      {status !== "signedIn" && (
        <LoginScreen key={status} isExpired={status === "expired"} onSignedIn={showApp} />
      )}
    </>
  );
}

export default AuthGate;
