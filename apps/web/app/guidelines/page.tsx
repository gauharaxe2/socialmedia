"use client";

import { useT } from "@/components/ui";
import { brand } from "@snapglint/shared";

export default function GuidelinesPage() {
  const tr = useT();
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <p className="text-xs uppercase tracking-[0.2em] text-gold">{brand.name}</p>
      <h1 className="mt-2 font-display text-5xl">{tr("guidelines")}</h1>
      <p className="mt-3 text-muted">{tr("guidelinesLead")}</p>
      <ol className="mt-6 grid list-decimal gap-3 ps-5 text-sm">
        <li>{tr("g1")}</li>
        <li>{tr("g2")}</li>
        <li>{tr("g3")}</li>
        <li>{tr("g4")}</li>
        <li>{tr("g5")}</li>
      </ol>
      <p className="mt-8 text-sm text-muted">{tr("founderNote")}</p>
      <p className="mt-2 text-sm">
        <a className="text-gold" href={`mailto:${brand.supportEmail}`}>
          {brand.supportEmail}
        </a>
      </p>
    </main>
  );
}
