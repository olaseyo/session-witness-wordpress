// The dashboard built into the WordPress plugin: one script and one
// stylesheet in wordpress/session-witness/assets/app/, loaded on the
// plugin's admin pages. Every style is scoped to #sw-app so the dashboard
// and WordPress's admin styles leave each other alone.
import { defineConfig, type Plugin as VitePlugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import type { Plugin as PostcssPlugin, Rule } from 'postcss';

const SCOPE = '#sw-app';

/** Prefixes every selector with #sw-app; html, body and :root become #sw-app. */
function scopeTo(scope: string): PostcssPlugin {
  return {
    postcssPlugin: 'sw-scope',
    Rule(rule: Rule) {
      if ((rule as Rule & { swScoped?: boolean }).swScoped) return;
      (rule as Rule & { swScoped?: boolean }).swScoped = true;
      const parent = rule.parent;
      if (parent && parent.type === 'atrule' && /keyframes$/i.test((parent as unknown as { name: string }).name)) return;
      rule.selectors = rule.selectors.map((sel) => {
        const s = sel.trim();
        if (s.startsWith(scope)) return s;
        if (/^(html|body|:root|:host)$/.test(s)) return scope;
        if (/^(html|body|:root)\s+/.test(s)) return s.replace(/^(html|body|:root)\s+/, `${scope} `);
        return `${scope} ${s}`;
      });
    },
  };
}

// The plugin loads app.js as a classic script after the page, so no module
// preload helper is wanted.
const noModulePreload: VitePlugin = { name: 'sw-no-preload', apply: 'build' };

export default defineConfig({
  // public/ holds pages for sessionwitness.xyz (terms, privacy), not for the plugin.
  publicDir: false,
  plugins: [react(), noModulePreload],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  base: './',
  css: {
    postcss: { plugins: [tailwindcss(), autoprefixer(), scopeTo(SCOPE)] },
  },
  build: {
    outDir: path.resolve(__dirname, '../wordpress/session-witness/assets/app'),
    emptyOutDir: true,
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    sourcemap: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/wordpress.tsx'),
      output: {
        format: 'iife',
        entryFileNames: 'app.js',
        assetFileNames: 'app[extname]',
        inlineDynamicImports: true,
      },
    },
  },
});
