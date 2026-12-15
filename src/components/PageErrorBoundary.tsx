import { Component, type ReactNode } from "react";

type BoundaryState = { failed: boolean };

export default class PageErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  BoundaryState
> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentWillUnmount() {
    window.removeEventListener("popstate", this.handlePopState);
  }

  componentDidUpdate(
    previousProps: Readonly<this["props"]>,
    previousState: Readonly<BoundaryState>,
  ) {
    if (this.state.failed && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    } else if (previousState.failed && !this.state.failed) {
      window.removeEventListener("popstate", this.handlePopState);
    }
  }

  private handlePopState = () => {
    if (this.state.failed) this.setState({ failed: false });
  };

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    window.addEventListener("popstate", this.handlePopState);
    // Keep the actual render failure visible in the browser console so it can
    // be diagnosed instead of presenting every crash as a connection issue.
    console.error("Page render failed", error, info.componentStack);
  }

  render() {
    if (this.state.failed)
      return (
        <div role="alert" className="min-h-[60vh] pt-28 px-4 text-center">
          <h1 className="text-xl font-bold">This page could not load</h1>
          <p className="text-sm text-muted-foreground mt-3">
            Something went wrong while rendering this page. Your saved list is
            kept in this browser.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              onClick={() => this.setState({ failed: false })}
              className="border border-border rounded px-4 py-2"
            >
              Try again
            </button>
            <button
              onClick={() => window.location.reload()}
              className="border border-border rounded px-4 py-2"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    return this.props.children;
  }
}
