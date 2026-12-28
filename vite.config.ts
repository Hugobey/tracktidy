import { readFileSync } from 'node:fs';
import mdx from '@mdx-js/rollup';
import react from '@vitejs/plugin-react';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMdxFrontmatter from 'remark-mdx-frontmatter';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { handleCheckPro } from './api/check-pro.js';
import { handleConfirmCheckout } from './api/confirm-checkout.js';
import { handleDiscogsCover } from './api/discogs-cover.js';
import { handleCatalog } from './api/catalog.js';
import { handleLookup, handleLookupStats } from './api/lookup.js';
import { handleDiscogsFile, handleDiscogsGenre } from './api/discogs-genre.js';
import { handleAudioGenre } from './server/audio-genre.js';
import { createLocalCheckout } from './api/dev-checkout.js';
import { posthogBuildPair, productionPostHogReady } from './src/lib/posthog-build.ts';
import { prerenderDist } from './scripts/prerender-routes.ts';

function wranglerPostHog(): { VITE_POSTHOG_KEY?: string; VITE_POSTHOG_HOST?: string } {
  try {
    const parsed = JSON.parse(readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf8')) as {
      vars?: Record<string, unknown>;
    };
    const vars = parsed.vars ?? {};
    const key = vars.VITE_POSTHOG_KEY;
    const host = vars.VITE_POSTHOG_HOST;
    return {
      VITE_POSTHOG_KEY: typeof key === 'string' ? key : undefined,
      VITE_POSTHOG_HOST: typeof host === 'string' ? host : undefined,
    };
  } catch {
    return {};
  }
}

function guideSource() {
  return {
    name: 'guide-source',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (!id.includes('.mdx') || !id.includes('guide-source')) return;
      return { code: `export default ${JSON.stringify(code)}`, map: null };
    },
  };
}

function guideMdx() {
  const plugin = mdx({
    remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter, remarkGfm],
  });
  return {
    ...plugin,
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (id.includes('guide-source')) return;
      return plugin.transform.call(this, code, id);
    },
  };
}

function readBody(req: import('node:http').IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readJson(req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) {
        resolve({});
        return;
      }
      try {
        const parsed: unknown = JSON.parse(text);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function stripeDevApi(secret: string, paymentLink: string, discogsToken: string): Plugin {
  return {
    name: 'stripe-dev-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const raw = req.url ?? '';
        if (raw.startsWith('/api/dev-checkout')) {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Use a POST request.' }));
            return;
          }
          void readJson(req)
            .then((body) =>
              createLocalCheckout({
                secret,
                origin: typeof body.origin === 'string' ? body.origin : '',
                email: typeof body.email === 'string' ? body.email : '',
                paymentLinkUrl: typeof body.paymentLink === 'string' ? body.paymentLink : paymentLink,
              }),
            )
            .then((result) => {
              res.statusCode = result.status;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify(result.body));
            })
            .catch(() => {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'The checkout request could not be read.' }));
            });
          return;
        }
        if (raw.startsWith('/api/discogs-cover')) {
          if (req.method !== 'GET') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Use a GET request.' }));
            return;
          }
          const src = new URL(raw, 'http://127.0.0.1').searchParams.get('src');
          void handleDiscogsCover(src)
            .then((result) => {
              res.statusCode = result.status;
              res.setHeader('Cache-Control', result.status === 200 ? 'public, max-age=86400' : 'no-store');
              if (result.status !== 200 || !result.body) {
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'That cover could not be loaded.' }));
                return;
              }
              res.setHeader('Content-Type', result.type);
              res.end(Buffer.from(result.body));
            })
            .catch(() => {
              if (res.writableEnded) return;
              res.statusCode = 502;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify({ error: 'That cover could not be loaded.' }));
            });
          return;
        }
        if (raw.startsWith('/api/audio-genre')) {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ labels: [], error: 'Use a POST request.' }));
            return;
          }
          void readBody(req, 80_000_000)
            .then((bytes) => handleAudioGenre(bytes))
            .then((result) => {
              res.statusCode = result.status;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify(result.body));
            })
            .catch(() => {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ labels: [], error: 'The audio could not be read.' }));
            });
          return;
        }
        if (raw.startsWith('/api/lookup-stats')) {
          if (req.method !== 'GET') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Use a GET request.' }));
            return;
          }
          void handleLookupStats()
            .then((result) => {
              res.statusCode = result.status;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify(result.body));
            })
            .catch(() => {
              if (res.writableEnded) return;
              res.statusCode = 502;
              res.end(JSON.stringify({ error: 'Stats could not be read.' }));
            });
          return;
        }
        const lookupUrl = new URL(raw, 'http://127.0.0.1');
        if (lookupUrl.pathname === '/api/lookup') {
          if (req.method !== 'GET') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Use a GET request.' }));
            return;
          }
          const params = lookupUrl.searchParams;
          void handleLookup(params.get('artist'), params.get('title'), {
            skipDiscogs: params.get('skipDiscogs') === '1',
            genre: params.get('genre') ?? '',
            token: discogsToken,
          })
            .then((result) => {
              res.statusCode = result.status;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify(result.body));
            })
            .catch(() => {
              if (res.writableEnded) return;
              res.statusCode = 502;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify({ artist: '', title: '', album: '', cover: '', tags: [], styles: [], lookupFailed: true }));
            });
          return;
        }
        if (raw.startsWith('/api/catalog')) {
          if (req.method !== 'GET') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ artist: '', title: '', album: '', cover: '', tags: [], error: 'Use a GET request.' }));
            return;
          }
          const params = new URL(raw, 'http://127.0.0.1').searchParams;
          void handleCatalog(params.get('artist'), params.get('title'))
            .then((result) => {
              res.statusCode = result.status;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify(result.body));
            })
            .catch(() => {
              if (res.writableEnded) return;
              res.statusCode = 502;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify({ artist: '', title: '', album: '', cover: '', tags: [], lookupFailed: true }));
            });
          return;
        }
        if (raw.startsWith('/api/discogs-genre')) {
          if (req.method !== 'GET') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ styles: [], error: 'Use a GET request.' }));
            return;
          }
          const params = new URL(raw, 'http://127.0.0.1').searchParams;
          const file = params.get('file');
          const pending = file
            ? handleDiscogsFile(file, discogsToken)
            : handleDiscogsGenre(params.get('artist'), params.get('title'), discogsToken);
          void pending
            .then((result) => {
              res.statusCode = result.status;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify(result.body));
            })
            .catch(() => {
              if (res.writableEnded) return;
              res.statusCode = 502;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify({ styles: [], error: 'Discogs could not be reached. Try again.' }));
            });
          return;
        }
        if (raw.startsWith('/api/confirm-checkout')) {
          if (req.method !== 'GET') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ pro: false, error: 'Use a GET request.' }));
            return;
          }
          const params = new URL(raw, 'http://127.0.0.1').searchParams;
          void handleConfirmCheckout({
            sessionId: params.get('session_id') ?? '',
            reference: params.get('reference') ?? '',
            secret,
          }).then((result) => {
            res.statusCode = result.status;
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify(result.body));
          });
          return;
        }
        if (!raw.startsWith('/api/check-pro')) {
          next();
          return;
        }
        const email = new URL(raw, 'http://127.0.0.1').searchParams.get('email') ?? '';
        void handleCheckPro(email, secret).then((result) => {
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        });
      });
    },
  };
}

function prerenderRoutes() {
  return {
    name: 'prerender-routes',
    apply: 'build' as const,
    closeBundle() {
      prerenderDist();
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const paymentLink = env.NEXT_PUBLIC_STRIPE_PAYMENT_LINK || process.env.NEXT_PUBLIC_STRIPE_PAYMENT_LINK || '';
  const stripeSecret = env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY || '';
  const discogsToken = env.DISCOGS_TOKEN || process.env.DISCOGS_TOKEN || '';
  const built = posthogBuildPair(env, process.env, wranglerPostHog());
  const posthogHost = built.host || 'https://eu.i.posthog.com';
  const posthogKey = built.key;
  // A Worker secret is not visible while Vite runs. An empty key is filled from /api/posthog-config.
  if (mode === 'production' && posthogKey && !productionPostHogReady(posthogKey, posthogHost)) {
    throw new Error(
      'Production build refused: VITE_POSTHOG_KEY or VITE_POSTHOG_HOST is not a real PostHog project setting.',
    );
  }
  return {
    define: {
      'process.env.NEXT_PUBLIC_STRIPE_PAYMENT_LINK': JSON.stringify(paymentLink),
      'import.meta.env.VITE_POSTHOG_KEY': JSON.stringify(posthogKey),
      'import.meta.env.VITE_POSTHOG_HOST': JSON.stringify(posthogHost),
    },
    plugins: [guideSource(), guideMdx(), react(), prerenderRoutes(), stripeDevApi(stripeSecret, paymentLink, discogsToken)],
    server: {
      port: 5173,
      strictPort: true,
    },
    test: {
      include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    },
  };
});
