"use client";

import { api } from "@/lib/api";
import type { OAuthProviderId } from "@snapglint/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "./ui";

const providers: { id: OAuthProviderId; mark: string }[] = [
  { id: "google", mark: "G" },
  { id: "meta", mark: "f" },
  { id: "x", mark: "X" },
  { id: "microsoft", mark: "M" },
];

export function SocialAuth() {
  const tr = useT();
  const router = useRouter();
  const [error, setError] = useState("");

  return (
    <div className="grid gap-2">
      {providers.map((provider) => (
        <button
          key={provider.id}
          type="button"
          className="flex items-center justify-center gap-3 rounded-full border border-line px-4 py-2.5 text-sm"
          onClick={async () => {
            setError("");
            try {
              const prepared = await api.oauthPrepare(provider.id);
              if (prepared.mode === "redirect") {
                window.location.href = prepared.url;
                return;
              }
              router.push(`/auth/dev?provider=${prepared.provider}&state=${encodeURIComponent(prepared.state)}`);
            } catch (err) {
              setError(err instanceof Error ? err.message : tr("couldNotPublish"));
            }
          }}
        >
          <span className="grid h-6 w-6 place-items-center rounded-full bg-gold text-xs font-semibold text-navy">{provider.mark}</span>
          {tr("signInWith", { name: tr(provider.id) })}
        </button>
      ))}
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
    </div>
  );
}
