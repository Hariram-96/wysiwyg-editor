import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    // Required headers for WebContainers to enable SharedArrayBuffer
    // WebContainers use SharedArrayBuffer internally for running Node.js in the browser
    // Without these headers, you get: "WebAssembly.Memory cannot be serialized"
    headers: {
      // COOP: Isolates the browsing context to same-origin documents only
      // This prevents cross-origin documents from accessing the window object
      "Cross-Origin-Opener-Policy": "same-origin",
      // COEP: credentialless allows cross-origin resources (like Monaco CDN workers)
      // without requiring them to have CORP headers, while still enabling SharedArrayBuffer
      // This is less strict than "require-corp" and works with CDN resources
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  // Preview server also needs the same headers for production builds
  preview: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Optimize Monaco Editor chunks for better loading in cross-origin isolated context
  optimizeDeps: {
    include: ["monaco-editor"],
  },
}));
