import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const dir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: '/',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: {
        main: resolve(dir, 'index.html'),
        articles: resolve(dir, 'articles/index.html'),
        paywall: resolve(dir, 'articles/why-a-stripe-subscriber-hits-a-paywall/index.html'),
        mapping: resolve(dir, 'articles/mapping-supabase-auth-to-revenuecat/index.html'),
        refunds: resolve(dir, 'articles/refunds-transfers-and-which-webhook-updates-access/index.html'),
        sandbox: resolve(dir, 'articles/testing-subscriptions-in-sandbox-and-play-internal/index.html'),
        playreview: resolve(dir, 'articles/play-review-item-could-not-be-found/index.html'),
        sameaccess: resolve(dir, 'articles/same-premium-access-on-web-iphone-android-with-stripe-revenuecat/index.html'),
        setup: resolve(dir, 'articles/setup-revenuecat-purchases-capacitor/index.html'),
        grace: resolve(dir, 'articles/grace-periods-and-billing-retry/index.html'),
        productchange: resolve(dir, 'articles/product-changes-upgrades-and-downgrades/index.html'),
        pending: resolve(dir, 'articles/pending-purchases-ask-to-buy-and-stripe-incomplete/index.html'),
        trials: resolve(dir, 'articles/free-trials-and-introductory-offers/index.html'),
        hire: resolve(dir, 'hire/index.html'),
        about: resolve(dir, 'about/index.html'),
        privacy: resolve(dir, 'privacy/index.html'),
        checklist: resolve(dir, 'checklist/index.html'),
        unsubscribe: resolve(dir, 'unsubscribe/index.html'),
      },
    },
  },
});
