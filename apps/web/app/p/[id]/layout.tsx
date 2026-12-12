import { brand } from "@snapglint/shared";
import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const base = process.env.API_INTERNAL_URL || "http://127.0.0.1:4000";
  try {
    const response = await fetch(`${base}/posts/${id}`, { cache: "no-store" });
    if (!response.ok) return { title: brand.name };
    const post = (await response.json()) as { caption?: string; author?: { displayName?: string; handle?: string } };
    const who = post.author?.displayName || brand.name;
    return {
      title: `${who} · ${brand.name}`,
      description: post.caption || brand.tagline.en,
    };
  } catch {
    return { title: brand.name };
  }
}

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return children;
}
