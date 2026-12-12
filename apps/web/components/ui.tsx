"use client";

import { formatWhen, t, type Lang, type UserCard } from "@snapglint/shared";
import { useSession } from "./providers";

export function useT() {
  const { lang } = useSession();
  return (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => t(lang, key, vars);
}

export function when(lang: Lang, iso: string) {
  return formatWhen(lang, iso);
}

export function Avatar({ user, size = 36 }: { user: Pick<UserCard, "displayName" | "avatarUrl">; size?: number }) {
  if (user.avatarUrl) {
    return (
      <img
        src={user.avatarUrl}
        alt=""
        width={size}
        height={size}
        className="rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="grid place-items-center rounded-full bg-gold font-display text-navy"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {user.displayName.slice(0, 1)}
    </span>
  );
}

export function Icon({ name }: { name: "home" | "search" | "plus" | "send" | "user" | "heart" | "bookmark" | "comment" | "more" | "bell" }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (name === "home") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path {...common} d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (name === "search") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <circle {...common} cx="11" cy="11" r="6" />
        <path {...common} d="m16 16 4 4" />
      </svg>
    );
  }
  if (name === "plus") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <rect {...common} x="4" y="4" width="16" height="16" rx="4" />
        <path {...common} d="M12 8v8M8 12h8" />
      </svg>
    );
  }
  if (name === "send") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path {...common} d="M5 6.5 19 12 5 17.5V14l8-2-8-2z" />
      </svg>
    );
  }
  if (name === "heart") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path {...common} d="M12 19s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z" />
      </svg>
    );
  }
  if (name === "bookmark") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path {...common} d="M7 4h10a1 1 0 0 1 1 1v15l-6-3-6 3V5a1 1 0 0 1 1-1z" />
      </svg>
    );
  }
  if (name === "comment") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path {...common} d="M6 17.5 4 20V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8A2.5 2.5 0 0 1 17.5 17H8z" />
      </svg>
    );
  }
  if (name === "bell") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path {...common} d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 19a2 2 0 0 0 4 0" />
      </svg>
    );
  }
  if (name === "more") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <circle cx="6" cy="12" r="1.2" fill="currentColor" />
        <circle cx="12" cy="12" r="1.2" fill="currentColor" />
        <circle cx="18" cy="12" r="1.2" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
      <circle {...common} cx="12" cy="8" r="3" />
      <path {...common} d="M5.5 19a6.5 6.5 0 0 1 13 0" />
    </svg>
  );
}

export async function copyLink(path: string) {
  const url = `${window.location.origin}${path}`;
  if (navigator.share) {
    try {
      await navigator.share({ url });
      return true;
    } catch {
      /* fall through to clipboard */
    }
  }
  await navigator.clipboard.writeText(url);
  return true;
}
