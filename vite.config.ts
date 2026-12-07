import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function localApiChatPlugin(geminiApiKey: string): Plugin {
  return {
    name: 'local-api-chat',
    configureServer(server) {
      if (geminiApiKey && !process.env.GEMINI_API_KEY) {
        process.env.GEMINI_API_KEY = geminiApiKey;
      }

      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (pathname !== '/api/chat') return next();

        const apiRes = res as ServerResponse & {
          status: (code: number) => typeof apiRes;
          json: (payload: unknown) => void;
        };
        apiRes.status = (code: number) => {
          apiRes.statusCode = code;
          return apiRes;
        };
        apiRes.json = (payload: unknown) => {
          apiRes.setHeader('Content-Type', 'application/json');
          apiRes.end(JSON.stringify(payload));
        };

        try {
          const reqWithBody = req as IncomingMessage & { body?: unknown };
          if (req.method === 'POST') {
            reqWithBody.body = await readJsonBody(req);
          }
          const mod = await server.ssrLoadModule('/api/chat.ts');
          await mod.default(reqWithBody, apiRes);
        } catch (err) {
          console.error('[vite local-api-chat] Error:', err);
          if (!res.headersSent) {
            apiRes.status(500).json({ error: 'Local /api/chat middleware error' });
          } else {
            res.end();
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const geminiApiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || '';

  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [react(), localApiChatPlugin(geminiApiKey)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
