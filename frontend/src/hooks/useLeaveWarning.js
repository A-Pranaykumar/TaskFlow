import { useEffect } from "react";

// Lets the browser ask before the page is closed or reloaded, while isNeeded is true.
export function useLeaveWarning(isNeeded) {
  useEffect(() => {
    if (!isNeeded) {
      return undefined;
    }

    function handleBeforeUnload(event) {
      event.preventDefault();
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isNeeded]);
}
