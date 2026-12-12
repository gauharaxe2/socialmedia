import { readGoogleAccount, saveProfileDetails } from "@/lib/google-account";
import { jwtVerify } from "jose";

export async function POST(request: Request) {
  const header = request.headers.get("authorization");
  const google = request.headers.get("x-google-token");
  if (!header?.startsWith("Bearer ") || !google) {
    return Response.json({ error: { message: "Log in required" } }, { status: 401 });
  }
  try {
    const secret = new TextEncoder().encode(process.env.JWT_SECRET || "dev-only-change-me-please");
    const { payload } = await jwtVerify(header.slice(7), secret);
    const userId = String(payload.sub || "");
    const body = (await request.json()) as { displayName?: string; bio?: string };
    await readGoogleAccount(google);
    const user = await saveProfileDetails(google, userId, String(body.displayName || ""), String(body.bio || ""));
    return Response.json(user);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save your profile";
    return Response.json({ error: { message } }, { status: 400 });
  }
}
