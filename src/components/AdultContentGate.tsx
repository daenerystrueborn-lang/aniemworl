import { useEffect, useRef, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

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
  const contentRef = useRef<HTMLDivElement>(null);
  const locked = isAdult && (!isLoggedIn || !adultContentUnlocked);

  useEffect(() => {
    if (contentRef.current) contentRef.current.inert = locked;
  }, [locked]);

  if (!isAdult || adultContentUnlocked) return <>{children}</>;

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
              onClick={confirmAdultContent}
              className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent/90"
            >
              I am 18 or older — continue
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
