import { openGoogleSession } from "@/lib/google-account";
import { jwtVerify } from "jose";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { idToken?: string };
  if (!body.idToken) return Response.json({ error: { message: "Missing Google sign-in" } }, { status: 400 });
  let linkUserId: string | null = null;
  const header = request.headers.get("authorization");
  if (header?.startsWith("Bearer ")) {
    try {
      const secret = new TextEncoder().encode(process.env.JWT_SECRET || "dev-only-change-me-please");
      const { payload } = await jwtVerify(header.slice(7), secret);
      linkUserId = typeof payload.sub === "string" ? payload.sub : null;
    } catch {
      linkUserId = null;
    }
  }
  try {
    const session = await openGoogleSession(body.idToken, linkUserId);
    return Response.json(session);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google sign-in could not be verified";
    return Response.json({ error: { message } }, { status: 401 });
  }
}
