import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { writeFileSync } from "node:fs";

// Each deploy gets its own id. The built app compares its id with the live
// `/version.json`, so a tab that has been open for hours can tell the visitor a
// newer build exists instead of failing later on a stale asset.
const BUILD_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function versionFile() {
  return {
    name: "animeastral-version-file",
    apply: "build" as const,
    closeBundle() {
      writeFileSync(
        path.resolve(import.meta.dirname, "dist/version.json"),
        `${JSON.stringify({ build: BUILD_ID })}\n`,
      );
    },
  };
}

// `npm run dev` has no Vercel functions, and the /api proxy below points at the
// Railway backend, which does not own this route. Mount the real Server 3
// handler locally so it can be exercised before deploying.
function server3DevApi() {
  return {
    name: "animeastral-server3-dev-api",
    apply: "serve" as const,
    configureServer(server: { middlewares: { use: (path: string, handler: unknown) => void } }) {
      // Each specifier is a literal so the config bundler can resolve it;
      // import(<variable>) would look next to the bundled config instead.
      const mount = (
        route: string,
        load: () => Promise<{ default: (req: unknown, res: unknown) => unknown }>,
      ) => {
        server.middlewares.use(route, (req: unknown, res: unknown) => {
          void (async () => {
            const response = res as {
              statusCode: number;
              setHeader: (key: string, value: string) => void;
              end: (body?: string) => void;
            };
            try {
              const mod = await load();
              await mod.default(req, response);
            } catch {
              response.statusCode = 500;
              response.setHeader("Content-Type", "application/json");
              response.end(JSON.stringify({ ok: false, error: "Server 3 resolver crashed" }));
            }
          })();
        });
      };
      mount("/api/stream", () => import("./api/stream.js"));
      mount("/api/hls", () => import("./api/hls.js"));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile(), server3DevApi()],
  define: { "import.meta.env.VITE_BUILD_ID": JSON.stringify(BUILD_ID) },
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
  },
  server: {
    port: 8715,
    host: "0.0.0.0",
    allowedHosts: [".e2b.app"],
    proxy: {
      "/api": { target: "https://animeastral.qzz.io", changeOrigin: true, secure: false },
      "/uploads": { target: "https://animeastral.qzz.io", changeOrigin: true, secure: false },
    },
  },
  preview: { port: 8715, host: "0.0.0.0" },
});
