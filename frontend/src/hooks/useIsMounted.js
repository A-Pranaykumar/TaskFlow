import { useEffect, useRef } from "react";

// Tells code that waited for the server whether its component is still on the page.
// Read it as isMountedRef.current.
export function useIsMounted() {
  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  return isMountedRef;
}
