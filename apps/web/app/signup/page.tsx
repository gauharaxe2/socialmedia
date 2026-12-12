"use client";

import { BrandMark } from "@/components/brand-mark";
import { useSession } from "@/components/providers";
import { SocialAuth } from "@/components/social-auth";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { ApiClientError } from "@snapglint/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SignupPage() {
  const tr = useT();
  const { login, lang } = useSession();
  const router = useRouter();
  const [error, setError] = useState("");
  return (
    <main className="mx-auto grid min-h-screen max-w-md place-items-center px-6 py-10">
      <form
        className="w-full rounded-[2rem] border border-line bg-card p-6 shadow-card"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            const result = await api.signup({
              email: String(form.get("email") || ""),
              password: String(form.get("password") || ""),
              handle: String(form.get("handle") || ""),
              displayName: String(form.get("displayName") || ""),
              language: lang,
            });
            login(result.token, result.user);
            router.push("/home");
          } catch (err) {
            setError(err instanceof ApiClientError ? err.message : tr("couldNotPublish"));
          }
        }}
      >
        <BrandMark href="/" size={64} wordClassName="font-display text-4xl italic leading-none text-gold" />
        <h1 className="mt-4 text-xl">{tr("createAccount")}</h1>
        <label className="mt-5 grid gap-1 text-sm">
          {tr("displayName")}
          <input name="displayName" required maxLength={50} className="rounded-2xl border border-line bg-transparent px-3 py-2" />
        </label>
        <label className="mt-3 grid gap-1 text-sm">
          {tr("handle")}
          <input name="handle" required pattern="[A-Za-z0-9._]{3,24}" className="rounded-2xl border border-line bg-transparent px-3 py-2" />
          <span className="text-xs text-muted">{tr("handleHint")}</span>
        </label>
        <label className="mt-3 grid gap-1 text-sm">
          {tr("email")}
          <input name="email" type="email" required className="rounded-2xl border border-line bg-transparent px-3 py-2" />
        </label>
        <label className="mt-3 grid gap-1 text-sm">
          {tr("password")}
          <input name="password" type="password" required minLength={8} className="rounded-2xl border border-line bg-transparent px-3 py-2" />
          <span className="text-xs text-muted">{tr("passwordHint")}</span>
        </label>
        {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
        <button className="mt-5 w-full rounded-full bg-gold py-2.5 font-medium text-navy">{tr("signUp")}</button>
        <p className="my-4 text-center text-xs uppercase tracking-[0.2em] text-muted">{tr("orContinue")}</p>
        <SocialAuth />
        <p className="mt-4 text-sm text-muted">
          <Link href="/login" className="text-gold">
            {tr("logIn")}
          </Link>
        </p>
      </form>
    </main>
  );
}
