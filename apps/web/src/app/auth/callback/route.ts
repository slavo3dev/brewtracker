import { NextResponse } from "next/server";

import { safeInternalRedirect } from "@/lib/auth/safe-redirect";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);

  const code = requestUrl.searchParams.get("code");

  const next = safeInternalRedirect(
    requestUrl.searchParams.get("next"),
    "/",
  );

  if (code) {
    const supabase = await createClient();

    await supabase.auth.exchangeCodeForSession(code);
  }

  return NextResponse.redirect(
    new URL(next, requestUrl.origin),
  );
}