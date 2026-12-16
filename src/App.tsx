import { Suspense, useEffect } from "react";
import PageErrorBoundary from "@/components/PageErrorBoundary";
import { lazyWithRetry } from "@/lib/lazy-with-retry";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NavBar from "@/components/NavBar";
import SplashScreen from "@/components/SplashScreen";
import Footer from "@/components/Footer";
import PageTransition from "@/components/PageTransition";
import { AuthProvider } from "@/lib/auth-context";
import WhatsAppPopup from "@/components/WhatsAppPopup";
import UpdateBanner from "@/components/UpdateBanner";

const HomePage = lazyWithRetry(() => import("@/pages/home"));
const FrontPage = lazyWithRetry(() => import("@/pages/frontpage"));
const RankingsPage = lazyWithRetry(() => import("@/pages/rankings"));
const ProfilePage = lazyWithRetry(() => import("@/pages/profile"));
const WikiPage = lazyWithRetry(() => import("@/pages/wiki"));
const WikiDetailPage = lazyWithRetry(() => import("@/pages/wiki-detail"));
const WatchPage = lazyWithRetry(() => import("@/pages/watch"));
const OAuthCallbackPage = lazyWithRetry(() => import("@/pages/oauth"));
const AnimePage = lazyWithRetry(() => import("@/pages/anime"));
const MoviesPage = lazyWithRetry(() => import("@/pages/movies"));
const NotFound = lazyWithRetry(() => import("@/pages/not-found"));

const MovieDetailPage = lazyWithRetry(() => import("@/pages/movie-detail"));
const TvDetailPage = lazyWithRetry(() => import("@/pages/tv-detail"));
const WatchlistPage = lazyWithRetry(() => import("@/pages/watchlist"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

export function RouterInner() {
  const [location] = useLocation();
  const isFrontPage = location === "/";
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [location.split("?")[0]]);

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      {!isFrontPage && <NavBar />}
      <PageTransition />
      <main id="main-content" tabIndex={-1}>
        <PageErrorBoundary resetKey={location}>
          <Suspense
            fallback={
              <div
                role="status"
                className="min-h-[65vh] flex items-center justify-center text-muted-foreground"
              >
                Loading page…
              </div>
            }
          >
            <Switch>
              <Route path="/" component={FrontPage} />
              <Route path="/home" component={HomePage} />
              <Route path="/rankings" component={RankingsPage} />
              <Route path="/profile" component={ProfilePage} />
              <Route path="/anime" component={AnimePage} />
              <Route path="/watchlist" component={WatchlistPage} />
              <Route path="/movies/:id" component={MovieDetailPage} />
              <Route path="/movies" component={MoviesPage} />
              <Route path="/tv/:id" component={TvDetailPage} />
              <Route path="/watch/:id" component={WatchPage} />
              <Route path="/oauth" component={OAuthCallbackPage} />
              <Route path="/wiki/:id" component={WikiDetailPage} />
              <Route path="/wiki" component={WikiPage} />
              <Route component={NotFound} />
            </Switch>
          </Suspense>
        </PageErrorBoundary>
      </main>
      {!isFrontPage && <Footer />}
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <SplashScreen />
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <RouterInner />
          </WouterRouter>
          <WhatsAppPopup />
          <UpdateBanner />
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
