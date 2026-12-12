"use client";

import { BrandMark } from "@/components/brand-mark";
import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { ApiClientError } from "@snapglint/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SetupUsernamePage() {
  const { user, refresh, login } = useSession();
  const tr = useT();
  const router = useRouter();
  const [handle, setHandle] = useState("");
  const [error, setError] = useState("");

  if (!user) {
    return (
      <main className="grid min-h-screen place-items-center">
        <Link href="/login" className="text-gold">
          {tr("logIn")}
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto grid min-h-screen max-w-md place-items-center px-6">
      <form
        className="w-full rounded-[2rem] border border-line bg-card p-6 shadow-card"
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            const google = sessionStorage.getItem("snapglint.google");
            if (google) {
              const token = localStorage.getItem("snapglint.token") || "";
              const response = await fetch("/api/auth/username", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "x-google-token": google },
                body: JSON.stringify({ handle }),
              });
              const updated = await response.json();
              if (!response.ok) throw new Error(updated.error?.message || tr("couldNotPublish"));
              login(token, updated);
              router.replace("/profile");
              return;
            }
            await api.setUsername(handle);
            await refresh();
            router.replace("/profile");
          } catch (err) {
            setError(err instanceof ApiClientError ? err.message : tr("couldNotPublish"));
          }
        }}
      >
        <BrandMark size={96} />
        <h1 className="mt-4 text-xl">{tr("setupUsername")}</h1>
        <p className="mt-2 text-sm leading-8 text-muted">{tr("chooseUsername")}</p>
        <label className="mt-4 grid gap-2 text-sm">
          {tr("username")}
          <input
            value={handle}
            onChange={(event) => setHandle(event.target.value.toLowerCase())}
            required
            pattern="[a-z0-9._]{3,24}"
            className="rounded-2xl border border-line bg-transparent px-3 py-2"
            dir="ltr"
          />
          <span className="text-xs leading-8 text-muted">{tr("usernameHint")}</span>
        </label>
        {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
        <button className="mt-5 w-full rounded-full bg-gold py-2.5 font-medium text-navy">{tr("saveChanges")}</button>
      </form>
    </main>
  );
}
