"use client";

import { useClerk } from "@clerk/nextjs";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

/** Signs out of Clerk (Google) and dev sign-in, then leaves with a full page
 *  load to /signed-out (which clears the dev cookie and the browser's cached
 *  pages, then goes to /login). A full load, not an in-app move, so the pages
 *  this app kept in memory go with it and Back can't show them signed out. */
function SignOutButton({ className }: { className?: string }) {
  const clerk = useClerk();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function signOut() {
    setError(null);
    startTransition(async () => {
      const leave = () => window.location.replace("/signed-out");
      try {
        // Clerk calls this instead of doing its own (in-app) navigation.
        if (clerk.session) await clerk.signOut(leave);
        else leave();
      } catch {
        // Still signed in (e.g. offline): say so instead of an error page.
        setError("Couldn't sign out — check your connection and try again.");
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="link"
        className={className}
        disabled={pending}
        onClick={signOut}
      >
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-paper px-4 py-2 text-center text-body text-primary"
        >
          {error}
        </p>
      ) : null}
    </>
  );
}

export { SignOutButton };
