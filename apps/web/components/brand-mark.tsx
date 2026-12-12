import { brand } from "@snapglint/shared";
import Link from "next/link";

export function BrandMark({ href, size = 48 }: { href?: string; size?: number }) {
  const name = Math.max(18, Math.round(size * 0.34));
  const era = Math.max(9, Math.round(name * 0.34));
  const mark = (
    <span className="inline-flex flex-col items-center">
      <img src="/logo.png" alt="" width={size} height={size} className="block" style={{ width: size, height: size }} />
      <span className="relative mt-2 inline-block" style={{ paddingBottom: era + 4 }}>
        <span className="block text-center font-display italic leading-none text-gold" style={{ fontSize: name }}>
          {brand.name}
        </span>
        <span
          className="absolute bottom-0 right-0 font-medium leading-none tracking-[0.04em] text-gold"
          style={{ fontSize: era }}
        >
          Axe&apos;s Era
        </span>
      </span>
    </span>
  );
  if (!href) return mark;
  return (
    <Link href={href} className="inline-flex max-w-full" aria-label={brand.name}>
      {mark}
    </Link>
  );
}
