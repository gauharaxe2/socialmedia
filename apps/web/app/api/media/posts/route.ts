import { listCloudPosts } from "@/lib/cloud-media";

export async function GET() {
  const posts = await listCloudPosts();
  return Response.json({ posts });
}
