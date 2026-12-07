import { lazy, Suspense, useEffect } from "react";
import PageErrorBoundary from "@/components/PageErrorBoundary";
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

const HomePage = lazy(() => import("@/pages/home"));
const FrontPage = lazy(() => import("@/pages/frontpage"));
const RankingsPage = lazy(() => import("@/pages/rankings"));
const ProfilePage = lazy(() => import("@/pages/profile"));
const WikiPage = lazy(() => import("@/pages/wiki"));
const WikiDetailPage = lazy(() => import("@/pages/wiki-detail"));
const WatchPage = lazy(() => import("@/pages/watch"));
const OAuthCallbackPage = lazy(() => import("@/pages/oauth"));
const AnimePage = lazy(() => import("@/pages/anime"));
const MoviesPage = lazy(() => import("@/pages/movies"));
const NotFound = lazy(() => import("@/pages/not-found"));

const MovieDetailPage = lazy(() => import("@/pages/movie-detail"));
const TvDetailPage = lazy(() => import("@/pages/tv-detail"));
const WatchlistPage = lazy(() => import("@/pages/watchlist"));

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
        <PageErrorBoundary key={location.split("?")[0]}>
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
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
