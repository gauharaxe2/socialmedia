import { ProfileView } from "@/components/profile-view";
import { brand } from "@snapglint/shared";
import type { Metadata } from "next";

async function loadUser(handle: string) {
  const base = process.env.API_INTERNAL_URL || "http://127.0.0.1:4000";
  const response = await fetch(`${base}/users/${encodeURIComponent(handle)}`, { cache: "no-store" });
  if (!response.ok) return null;
  return (await response.json()) as { displayName: string; handle: string; bio: string };
}

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const user = await loadUser(handle).catch(() => null);
  if (!user) return { title: brand.name };
  return {
    title: `${user.displayName} (@${user.handle}) · ${brand.name}`,
    description: user.bio || brand.tagline.en,
  };
}

export default async function UserPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <ProfileView handle={handle} />;
}
