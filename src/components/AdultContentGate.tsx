import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const WARNING_STEPS = [
  {
    title: "NOO PLS — it’s 18+ 😭",
    message: "Well, I warned you. Continue only if you are 18 or older.",
  },
  {
    title: "Nooo, please think about it 😭",
    message: "That was one more reminder. This area is still for adults only.",
  },
  {
    title: "Pls noo — are you really sure?",
    message: "You can still go back and keep everything blurred.",
  },
  {
    title: "Okay, one last warning!",
    message: "This is the final reminder: continue only if you are 18 or older.",
  },
] as const;

export default function AdultContentGate({
  children,
  isAdult = true,
  className = "",
}: {
  children: ReactNode;
  isAdult?: boolean;
  className?: string;
}) {
  const { isLoggedIn, isLoading, login, adultContentUnlocked, confirmAdultContent } = useAuth();
  const [confirmStep, setConfirmStep] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const dialogTitleId = useId();
  const locked = isAdult && (!isLoggedIn || !adultContentUnlocked);

  useEffect(() => {
    if (contentRef.current) contentRef.current.inert = locked;
    if (!locked) setConfirmStep(0);
  }, [locked]);

  if (!isAdult || adultContentUnlocked) return <>{children}</>;

  const cancelConfirmation = () => setConfirmStep(0);
  const advanceConfirmation = () => {
    if (confirmStep < 5) {
      setConfirmStep((step) => (step + 1) as 1 | 2 | 3 | 4 | 5);
      return;
    }
    confirmAdultContent();
    setConfirmStep(0);
  };
  const activeWarning = confirmStep >= 2 ? WARNING_STEPS[confirmStep - 2] : null;

  return (
    <div className={`relative isolate overflow-hidden ${className}`}>
      <div
        ref={contentRef}
        aria-hidden="true"
        className="pointer-events-none select-none blur-xl"
      >
        {children}
      </div>
      <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/75 p-4 text-center backdrop-blur-sm">
        <div className="max-w-sm rounded-xl border border-border bg-card/95 p-5 shadow-xl">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-accent" aria-hidden="true" />
          <h2 className="text-base font-bold text-foreground">18+ content</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {isLoading
              ? "Checking your sign-in…"
              : isLoggedIn
                ? "Sign in confirmed. Confirm that you are 18 or older to view this title."
                : "Sign in with AniList, then confirm that you are 18 or older to view this title."}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            This is a self-declaration, not age verification.
          </p>
          {!isLoading && !isLoggedIn && (
            <button
              type="button"
              onClick={login}
              className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent/90"
            >
              Sign in with AniList
            </button>
          )}
          {!isLoading && isLoggedIn && (
            <button
              type="button"
              onClick={() => setConfirmStep(1)}
              className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent/90"
            >
              I am 18 or older — continue
            </button>
          )}
        </div>
      </div>

      {confirmStep > 0 && isLoggedIn && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-2xl"
          >
            <ShieldAlert className="mx-auto mb-3 h-9 w-9 text-accent" aria-hidden="true" />
            {confirmStep === 1 ? (
              <>
                <h2 id={dialogTitleId} className="text-lg font-bold text-foreground">Are you sure?</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  This area is for adults. Are you confirming that you are 18 or older?
                </p>
                <div className="mt-5 flex justify-center gap-3">
                  <button type="button" onClick={cancelConfirmation} className="rounded-lg border border-border px-4 py-2 text-sm font-semibold">
                    No, go back
                  </button>
                  <button type="button" onClick={() => setConfirmStep(2)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground">
                    Yes
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id={dialogTitleId} className="text-lg font-bold text-foreground">{activeWarning?.title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{activeWarning?.message}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button type="button" onClick={cancelConfirmation} className="rounded-lg border border-border px-4 py-2 text-sm font-semibold">
                    No, keep it blurred
                  </button>
                  <button type="button" onClick={advanceConfirmation} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground">
                    {confirmStep === 5 ? "I understand — unlock 18+ content" : "Yes, continue"}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>,
        document.body,
      )}
    </div>
  );
}
