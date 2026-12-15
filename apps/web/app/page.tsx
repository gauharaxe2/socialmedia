"use client";

import { brand } from "@snapglint/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/components/providers";
import { BrandMark } from "@/components/brand-mark";
import { SocialAuth } from "@/components/social-auth";
import { useT } from "@/components/ui";

export default function LandingPage() {
  const { user, ready, lang, setLang, theme, setTheme } = useSession();
  const tr = useT();
  const router = useRouter();
  useEffect(() => {
    if (ready && user) router.replace("/home");
  }, [ready, user, router]);

  return (
    <div className="home-backdrop flex min-h-full flex-1 flex-col">
    <main className="flex min-h-full flex-1 flex-col">
      <section className="relative flex flex-1 flex-col justify-center">
        <div className="mx-auto w-full max-w-xl px-6 py-6">
        <h1 className="font-normal">
          <BrandMark size={188} />
        </h1>
        <p className="mt-4 max-w-md text-lg text-muted">{brand.tagline[lang]}</p>
        <p className="mt-3 max-w-md text-sm text-muted">{tr("feedNote")}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/signup" className="rounded-full bg-gold px-5 py-2.5 font-medium text-navy">
            {tr("signUp")}
          </Link>
          <Link href="/login" className="rounded-full border border-line bg-[#070b14]/70 px-5 py-2.5 backdrop-blur-sm">
            {tr("logIn")}
          </Link>
          <Link href="/explore" className="rounded-full border border-line bg-[#070b14]/70 px-5 py-2.5 backdrop-blur-sm">
            {tr("explore")}
          </Link>
        </div>
        <div className="mt-8 max-w-md">
          <SocialAuth />
        </div>
        <div className="mt-6 flex gap-2 text-sm">
          <button className={lang === "en" ? "text-gold" : "text-muted"} onClick={() => setLang("en")}>
            English
          </button>
          <span className="text-muted">/</span>
          <button className={lang === "ur" ? "text-gold" : "text-muted"} onClick={() => setLang("ur")}>
            اردو
          </button>
          <button className="ms-4 text-muted" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? tr("light") : tr("dark")}
          </button>
        </div>
        </div>
        <a
          href="https://www.gauharaxe.org"
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-4 end-4 inline-flex items-center rounded-full border border-line bg-[#070b14]/70 px-3 py-1.5 text-xs text-muted backdrop-blur-sm hover:border-gold hover:text-gold"
        >
          powered by: Axe&apos;s Era Enterprises
        </a>
      </section>
    </main>
    </div>
  );
}
