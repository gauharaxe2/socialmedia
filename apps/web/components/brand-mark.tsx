import { brand } from "@snapglint/shared";
import Link from "next/link";

export function BrandMark({
  href,
  size = 48,
  word = true,
  stacked = false,
  wordClassName = "font-display italic leading-none text-gold",
}: {
  href?: string;
  size?: number;
  word?: boolean;
  stacked?: boolean;
  wordClassName?: string;
}) {
  const mark = (
    <span className={stacked ? "inline-flex flex-col items-start gap-2" : "inline-flex items-center gap-3"}>
      <img
        src="/logo.png"
        alt={word ? "" : brand.name}
        width={size}
        height={size}
        className="shrink-0"
        style={{ width: size, height: size }}
      />
      {word ? <span className={wordClassName}>{brand.name}</span> : null}
    </span>
  );
  if (!href) return mark;
  return (
    <Link href={href} className="inline-flex max-w-full items-center" aria-label={brand.name}>
      {mark}
    </Link>
  );
}
