import { Component, type ReactNode } from "react";
import {
  describeError,
  isStaleAssetError,
  reloadForFreshAssets,
} from "@/lib/lazy-with-retry";

type BoundaryState = { failed: boolean; message: string; recovering: boolean };

export default class PageErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  BoundaryState
> {
  state: BoundaryState = { failed: false, message: "", recovering: false };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return {
      failed: true,
      message: describeError(error),
      // A missing route file is fixed by fetching fresh HTML, not by re-rendering.
      recovering: isStaleAssetError(error),
    };
  }

  componentWillUnmount() {
    window.removeEventListener("popstate", this.handlePopState);
  }

  componentDidUpdate(
    previousProps: Readonly<this["props"]>,
    previousState: Readonly<BoundaryState>,
  ) {
    if (this.state.failed && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false, message: "", recovering: false });
    } else if (previousState.failed && !this.state.failed) {
      window.removeEventListener("popstate", this.handlePopState);
    }
  }

  private handlePopState = () => {
    if (this.state.failed) this.reset();
  };

  private reset = () => {
    this.setState({ failed: false, message: "", recovering: false });
  };

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    window.addEventListener("popstate", this.handlePopState);
    // Keep the actual render failure visible in the browser console so it can
    // be diagnosed instead of presenting every crash as a connection issue.
    console.error("Page render failed", error, info.componentStack);
    if (isStaleAssetError(error) && reloadForFreshAssets()) {
      this.setState({ recovering: true });
    }
  }

  private copyDetails = () => {
    const details = [
      `Page: ${window.location.href}`,
      `Error: ${this.state.message}`,
      `Browser: ${navigator.userAgent}`,
    ].join("\n");
    void navigator.clipboard?.writeText(details).catch(() => {
      /* clipboard access is optional */
    });
  };

  render() {
    if (this.state.failed)
      return (
        <div role="alert" className="min-h-[60vh] pt-28 px-4 text-center">
          <h1 className="text-xl font-bold">
            {this.state.recovering ? "Loading a fresh copy of this page" : "This page could not load"}
          </h1>
          <p className="text-sm text-muted-foreground mt-3">
            {this.state.recovering
              ? "The site was updated since this tab was opened, so the page is reloading with the current files"
              : "Something went wrong while rendering this page, your saved list is kept in this browser"}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              onClick={this.reset}
              className="border border-border rounded px-4 py-2"
            >
              Try again
            </button>
            <button
              onClick={() => reloadForFreshAssets(true)}
              className="border border-border rounded px-4 py-2"
            >
              Reload app
            </button>
          </div>
          {!this.state.recovering && (
            <div className="mx-auto mt-6 max-w-xl text-left">
              <details className="rounded border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">
                  Technical details
                </summary>
                <p className="mt-2 break-words font-mono text-[11px] text-foreground/80">
                  {this.state.message || "No error message was reported"}
                </p>
                <button
                  onClick={this.copyDetails}
                  className="mt-2 underline hover:text-foreground"
                >
                  Copy details
                </button>
              </details>
              <p className="mt-3 text-xs text-muted-foreground">
                A hard refresh (Ctrl+Shift+R, or Cmd+Shift+R on a Mac) usually
                clears this after a site update
              </p>
            </div>
          )}
        </div>
      );
    return this.props.children;
  }
}
