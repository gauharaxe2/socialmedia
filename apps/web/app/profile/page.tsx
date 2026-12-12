"use client";

import { ProfileView } from "@/components/profile-view";
import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import Link from "next/link";

export default function ProfilePage() {
  const { user, ready } = useSession();
  const tr = useT();
  if (!ready) return <main className="p-8 text-muted">{tr("profile")}</main>;
  if (!user) {
    return (
      <main className="p-8">
        <Link href="/login" className="text-gold">
          {tr("logIn")}
        </Link>
      </main>
    );
  }
  return <ProfileView handle={user.handle} mine />;
}
