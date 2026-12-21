import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { execSync } from "child_process";

// Build identity: bake the exact commit into deployed HTML so production
// freshness is verifiable with one curl instead of invisible. Dirty local
// builds are marked instead of masquerading as exact commits.
function buildCommit() {
  try {
    const sha = execSync('git rev-parse --short=10 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const raw = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    // vite drops a timestamped temp bundle next to TypeScript configs while
    // evaluating them — that artifact is the build itself, not user dirt.
    const dirty = raw.split('\n').filter((line) => line.trim() && !/vite\.config\.[cm]?[jt]s\.timestamp-/.test(line)).join('\n').trim();
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return 'unknown';
  }
}
const commit = buildCommit();

function apiConnectSource(configuredApiBaseUrl?: string) {
  if (configuredApiBaseUrl === 'same-origin' || configuredApiBaseUrl === 'local-only') return '';
  if (!configuredApiBaseUrl) return 'https://myarchives-backend.onrender.com';
  try {
    const url = new URL(configuredApiBaseUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : '';
  } catch {
    return '';
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), 'VITE_');
  const configuredApiBaseUrl = (process.env.VITE_API_BASE_URL ?? fileEnv.VITE_API_BASE_URL)?.trim();
  const connectSrc = ["'self'", apiConnectSource(configuredApiBaseUrl)].filter(Boolean).join(' ');

  return {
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
            { tag: 'meta', attrs: { name: 'build-commit', content: commit }, injectTo: 'head-prepend' },
            // Static hosts can't set response headers; CSP travels inside the HTML.
            // script-src 'self' kills inline/event-handler injection. connect-src
            // mirrors the exact compile-time API deployment plus same-origin calls.
            {
              tag: 'meta',
              attrs: {
                'http-equiv': 'Content-Security-Policy',
                content: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src ${connectSrc}; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; manifest-src 'self'`,
              },
              injectTo: 'head-prepend',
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
  };
});
