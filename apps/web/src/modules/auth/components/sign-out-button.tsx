"use client";

import { useClerk } from "@clerk/nextjs";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

/** Signs out of Clerk (Google) and dev sign-in, then leaves with a full page
 *  load to /signed-out (which clears the dev cookie and the browser's cached
 *  pages, then goes to /login). A full load, not an in-app move, so the pages
 *  this app kept in memory go with it and Back can't show them signed out. */
function SignOutButton({ className }: { className?: string }) {
  const clerk = useClerk();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="link"
      className={className}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const leave = () => window.location.replace("/signed-out");
          // Clerk calls this instead of doing its own (in-app) navigation.
          if (clerk.session) await clerk.signOut(leave);
          else leave();
        })
      }
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}

export { SignOutButton };
