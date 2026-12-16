import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { ASSET_RELOAD_PARAM } from "./lib/lazy-with-retry";

if ("scrollRestoration" in history) history.scrollRestoration = "manual";

// A stale deploy reload adds a cache-busting marker so fresh HTML is fetched.
// Strip it before React mounts so routes and shareable URLs stay clean.
const currentUrl = new URL(window.location.href);
if (currentUrl.searchParams.has(ASSET_RELOAD_PARAM)) {
  currentUrl.searchParams.delete(ASSET_RELOAD_PARAM);
  window.history.replaceState(
    window.history.state,
    "",
    `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
  );
}

window.scrollTo(0, 0);

createRoot(document.getElementById("root")!).render(<App />);
