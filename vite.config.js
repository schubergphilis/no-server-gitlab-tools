import { defineConfig } from 'vite';

// Relative base so the built dist/ works regardless of the path it's served
// from (web root, a sub-folder, or mounted into nginx).
export default defineConfig({
    base: './',
    build: {
        outDir: 'dist',
        emptyOutDir: true,
    },
    css: {
        // Use Sass's modern compiler API (the legacy API is deprecated and
        // removed in Dart Sass 2.0).
        preprocessorOptions: {
            scss: { api: 'modern-compiler' },
        },
    },
});
