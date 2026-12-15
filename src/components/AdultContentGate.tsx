import { useState } from "react";
import { Link } from "wouter";
import { confirmAdultAccess, hasAdultAccess } from "@/lib/adult-content";

export function useAdultAccess() {
  const [allowed, setAllowed] = useState(hasAdultAccess);

  function confirm() {
    confirmAdultAccess();
    setAllowed(true);
  }

  return { allowed, confirm };
}

export default function AdultContentGate({
  onConfirm,
  backHref = "/home",
}: {
  onConfirm: () => void;
  backHref?: string;
}) {
  return (
    <main className="min-h-[70vh] bg-background px-4 pt-28 pb-16 flex items-start justify-center">
      <section
        aria-labelledby="adult-content-title"
        className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 sm:p-8 text-center shadow-xl"
      >
        <p className="text-xs font-bold tracking-widest uppercase text-accent">Adults only · 18+</p>
        <h1 id="adult-content-title" className="mt-3 text-2xl font-bold text-foreground">
          Mature content ahead
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          This title or category is marked for adults. Confirm that you are 18 or older to continue.
          This confirmation is kept for this browser tab only.
        </p>
        <p className="mt-3 text-xs text-muted-foreground">
          This is a self-declaration, not identity or age verification.
        </p>
        <div className="mt-6 flex flex-col-reverse sm:flex-row justify-center gap-3">
          <Link
            href={backHref}
            className="rounded-lg border border-border px-4 py-3 text-sm font-semibold text-foreground hover:bg-muted"
          >
            I am under 18 — go back
          </Link>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground hover:bg-accent/90"
          >
            I am 18 or older — continue
          </button>
        </div>
      </section>
    </main>
  );
}
