import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // An .mjs asset (the pdfjs worker the Business settings preview
        // loads) is written as .js: the production nginx sent .mjs as
        // application/octet-stream, and a browser runs a worker only when it
        // comes as JavaScript. The browser goes by the type, not the name.
        assetFileNames: (asset) => {
          const name = asset.names?.[0] ?? asset.name ?? ""
          return name.endsWith(".mjs")
            ? "assets/[name]-[hash].js"
            : "assets/[name]-[hash][extname]"
        },
      },
    },
  },
}));
