import { Component, type ReactNode } from "react";
export default class PageErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div role="alert" className="min-h-[60vh] pt-28 px-4 text-center">
          <h1 className="text-xl font-bold">This page could not load</h1>
          <p className="text-sm text-muted-foreground mt-3">
            Check your connection and try again. Your saved list is kept in this
            browser.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 border border-border rounded px-4 py-2"
          >
            Reload page
          </button>
        </div>
      );
    return this.props.children;
  }
}
