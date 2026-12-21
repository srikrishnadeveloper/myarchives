import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { execSync } from "child_process";

// Build identity: bake the exact commit into deployed HTML so production
// freshness is verifiable with one curl instead of invisible.
function buildCommit() {
  try {
    return execSync('git rev-parse --short=10 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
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
      transformIndexHtml() {
        return [{ tag: 'meta', attrs: { name: 'build-commit', content: commit }, injectTo: 'head' }];
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
