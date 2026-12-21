import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { execSync } from "child_process";

// Build identity: bake the exact commit into deployed HTML so production
// freshness is verifiable with one curl instead of invisible.
function buildCommit() {
  try {
    const sha = execSync('git rev-parse --short=10 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const raw = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    // vite drops a timestamped temp bundle next to TypeScript configs while
    // evaluating them — that artifact is the build itself, not user dirt.
    const dirty = raw.split('\n').filter((l) => l && !l.includes('.timestamp-')).join('\n').trim();
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return 'unknown';
  }
}
const commit = buildCommit();

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    {
      name: 'build-identity-meta',
      apply: 'build',
      transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { name: 'build-commit', content: commit }, injectTo: 'head' },
          // Static hosts can't set response headers; CSP travels inside the HTML.
          // script-src 'self' kills inline/event-handler injection. connect-src
          // admits the render backend plus any same-origin relative calls.
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://myarchives-backend.onrender.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; manifest-src 'self'",
            },
            injectTo: 'head',
          },
        ];
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
