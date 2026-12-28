/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** Core 3D libraries, in their own long-cached vendor chunk (CLAUDE.md §8.2). */
const CORE_3D =
  /[\\/](three|@react-three[\\/](fiber|drei)|three-stdlib|three-mesh-bvh|camera-controls|troika[^\\/]*|maath|meshline|stats-gl|suspend-react|its-fine|zustand)[\\/]/;
/** Loaded on demand after first render; must not be pulled into the initial vendor chunks. */
const LAZY = /postprocessing|n8ao|ContactShadows|HorizontalBlurShader|VerticalBlurShader/;

/**
 * The site's address for the sharing preview (owner review 10): `SITE_URL=https://example.org pnpm
 * build`. Sharing previews need absolute URLs; without it they are relative (fine for previews).
 */
const siteUrl = (process.env.SITE_URL ?? "").replace(/\/$/, "");
const siteUrlPlugin = {
  name: "zoatomy-site-url",
  transformIndexHtml: (html: string) => html.replaceAll("__SITE_URL__", siteUrl),
};

export default defineConfig({
  // Relative base so the static build works from any path (Cloudflare Pages, previews).
  base: "./",
  plugins: [react(), tailwindcss(), siteUrlPlugin],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    target: "es2023",
    // No source maps in the published build (owner review 10: the repository stays private, so
    // the site doesn't publish the source either).
    sourcemap: false,
    rolldownOptions: {
      output: {
        // three.js + R3F in their own long-cached vendor chunk (CLAUDE.md §8.2).
        codeSplitting: {
          groups: [
            {
              name: "vendor-3d",
              test: (id: string) => /node_modules/.test(id) && !LAZY.test(id) && CORE_3D.test(id),
              priority: 20,
            },
            {
              name: "vendor",
              test: (id: string) => /node_modules/.test(id) && !LAZY.test(id),
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
});
