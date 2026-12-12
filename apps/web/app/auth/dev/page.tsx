"use client";

import { BrandMark } from "@/components/brand-mark";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { type OAuthProviderId } from "@snapglint/shared";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

function DevSignIn() {
  const params = useSearchParams();
  const provider = (params.get("provider") || "google") as OAuthProviderId;
  const state = params.get("state") || "";
  const tr = useT();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  return (
    <main className="mx-auto grid min-h-screen max-w-md place-items-center px-6">
      <form
        className="w-full rounded-[2rem] border border-line bg-card p-6 shadow-card"
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            const issued = await api.oauthDev({ provider, state, displayName: name || undefined });
            router.replace(`/auth/finish?code=${issued.code}`);
          } catch (err) {
            setError(err instanceof Error ? err.message : tr("couldNotPublish"));
          }
        }}
      >
        <BrandMark size={56} wordClassName="font-display text-3xl italic leading-none text-gold" />
        <h1 className="mt-4 text-xl">{tr("signInWith", { name: tr(provider) })}</h1>
        <p className="mt-2 text-sm leading-8 text-muted">{tr("oauthDevNote")}</p>
        <label className="mt-4 grid gap-2 text-sm">
          {tr("displayName")}
          <input value={name} onChange={(event) => setName(event.target.value)} className="rounded-2xl border border-line bg-transparent px-3 py-2" />
        </label>
        {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
        <button className="mt-5 w-full rounded-full bg-gold py-2.5 font-medium text-navy">{tr("continueProvider")}</button>
      </form>
    </main>
  );
}

export default function DevSignInPage() {
  return (
    <Suspense>
      <DevSignIn />
    </Suspense>
  );
}
