import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

/**
 * Custom plugin to proxy external images and bypass COEP restrictions.
 * This fetches external images server-side and serves them with proper CORS headers.
 */
function imageProxyPlugin(): Plugin {
  return {
    name: 'image-proxy',
    configureServer(server) {
      server.middlewares.use('/api/image-proxy', async (req, res, next) => {
        const url = new URL(req.url || '', 'http://localhost').searchParams.get('url');
        
        if (!url) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Missing url parameter' }));
          return;
        }

        try {
          // Fetch the image server-side (no COEP restrictions on server)
          const response = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; ImageProxy/1.0)',
            },
          });

          if (!response.ok) {
            res.statusCode = response.status;
            res.end(JSON.stringify({ error: `Failed to fetch: ${response.statusText}` }));
            return;
          }

          // Get content type
          const contentType = response.headers.get('content-type') || 'application/octet-stream';
          
          // Stream the response with proper CORS headers
          res.setHeader('Content-Type', contentType);
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
          res.setHeader('Cache-Control', 'public, max-age=31536000'); // Cache for 1 year
          
          // Get the array buffer and send
          const buffer = await response.arrayBuffer();
          res.end(Buffer.from(buffer));
        } catch (err) {
          console.error('[ImageProxy] Error fetching image:', url, err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'Failed to fetch image' }));
        }
      });
    },
  };
}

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
  plugins: [
    react(),
    imageProxyPlugin(),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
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
