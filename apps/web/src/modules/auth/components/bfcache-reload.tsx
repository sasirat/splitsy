"use client";

import { useEffect } from "react";

/** Reloads a page the browser restored whole from its back-forward cache
 *  (Safari does this even for no-store pages), so the sign-in check runs
 *  again instead of showing a signed-in page after signing out. In-app
 *  navigation never uses that cache, so this only costs a refetch on Back
 *  after a full page load. */
function BfcacheReload() {
  useEffect(() => {
    const reloadIfRestored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", reloadIfRestored);
    return () => window.removeEventListener("pageshow", reloadIfRestored);
  }, []);
  return null;
}

export { BfcacheReload };
