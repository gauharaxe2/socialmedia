import { imageDataUrl, saveAvatarUrl } from "@/lib/cloud-media";

export async function POST(request: Request) {
  const google = request.headers.get("x-google-token");
  if (!google) return Response.json({ error: { message: "Sign in with Google again" } }, { status: 401 });
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: { message: "Choose a photo" } }, { status: 400 });
    const avatarUrl = await saveAvatarUrl(google, await imageDataUrl(google, file));
    return Response.json({ avatarUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save your profile picture";
    return Response.json({ error: { message } }, { status: 400 });
  }
}
