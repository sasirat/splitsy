import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/server/session";

/** The last stop of signing out, reached with a full page load: clears the dev
 *  sign-in cookie and tells the browser to drop its cached copies of the
 *  site's pages, so Back can't bring a signed-in page (bank details and all)
 *  back from memory. Then on to /login. Public, since it runs signed out. */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.url), 303);
  response.cookies.delete(SESSION_COOKIE);
  response.headers.set("Clear-Site-Data", '"cache"');
  response.headers.set("Cache-Control", "no-store");
  return response;
}
