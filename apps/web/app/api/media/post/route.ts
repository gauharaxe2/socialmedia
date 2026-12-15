import { imageDataUrl, saveCloudPost } from "@/lib/cloud-media";
import { readGoogleAccount } from "@/lib/google-account";

export async function POST(request: Request) {
  const google = request.headers.get("x-google-token");
  if (!google) return Response.json({ error: { message: "Sign in with Google again" } }, { status: 401 });
  try {
    const account = await readGoogleAccount(google);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: { message: "Choose a photo" } }, { status: 400 });
    const imageUrl = await imageDataUrl(google, file);
    const post = await saveCloudPost(google, {
      caption: String(form.get("caption") || ""),
      imageUrl,
      handle: String(form.get("handle") || ""),
      displayName: String(form.get("displayName") || account.name),
      avatarUrl: String(form.get("avatarUrl") || "") || null,
    });
    return Response.json(post);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not publish that photo";
    return Response.json({ error: { message } }, { status: 400 });
  }
}
