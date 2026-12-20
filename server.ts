import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  tr: 'Turkish',
  es: 'Spanish',
  de: 'German',
  fr: 'French',
  pt: 'Portuguese',
  ru: 'Russian',
  zh: 'Simplified Chinese',
  ja: 'Japanese',
  ko: 'Korean',
  ar: 'Arabic',
  hi: 'Hindi',
  it: 'Italian',
};

interface DriverSummaryInput {
  infName: string;
  originalName: string;
  provider: string;
  className: string;
  version: string;
  date: string;
  sizeMB: number;
  status: string;
  risk: string;
  locked: boolean;
  leftoverKeys?: number;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/recommend', async (req: Request, res: Response) => {
    try {
      const { drivers, junkTotalMB, language = 'en', focus = 'general' } = req.body as {
        drivers?: DriverSummaryInput[];
        junkTotalMB?: number;
        language?: string;
        focus?: string;
      };

      if (!Array.isArray(drivers)) {
        res.status(400).json({ error: 'Invalid drivers payload.' });
        return;
      }

      const ALLOWED_FOCUS = new Set(['general', 'space', 'safety', 'performance', 'cleanup']);
      const safeFocus = ALLOWED_FOCUS.has(String(focus)) ? String(focus) : 'general';
      const targetLang = LANGUAGE_NAMES[language] || 'English';
      const ai = getGeminiClient();

      const clip = (val: unknown, max = 120) =>
        String(val ?? '').replace(/[\r\n\x00-\x1F\x7F]+/g, ' ').trim().slice(0, max);

      const compactDrivers = drivers.slice(0, 40).map((d) => ({
        inf: clip(d.infName, 32),
        name: clip(d.originalName, 80),
        provider: clip(d.provider, 80),
        class: clip(d.className, 60),
        version: clip(d.version, 40),
        date: clip(d.date, 30),
        sizeMB: Number.isFinite(Number(d.sizeMB)) ? Math.max(0, Number(d.sizeMB)) : 0,
        status: clip(d.status, 24),
        risk: clip(d.risk, 16),
        locked: Boolean(d.locked),
        leftovers: Number.isFinite(Number(d.leftoverKeys)) ? Math.max(0, Number(d.leftoverKeys)) : 0,
      }));

      const safeJunkMB = Number.isFinite(Number(junkTotalMB)) ? Math.max(0, Math.round(Number(junkTotalMB))) : 0;

      const prompt = [
        `You are a Windows 11 DriverStore system maintenance specialist.`,
        `Analyze the following scanned driver packages (${compactDrivers.length} shown) and ${safeJunkMB} MB of pending junk files.`,
        `Focus mode: ${safeFocus}.`,
        `Respond strictly in ${targetLang}.`,
        `Provide practical, safety-first advice for removing stale/locked drivers with pnputil (without /force by default) while avoiding BSOD or losing display/network access.`,
        `Drivers JSON: ${JSON.stringify(compactDrivers)}`,
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'Return concise, accurate Windows 11 driver maintenance guidance strictly matching the JSON schema. Never advise deleting active boot-critical storage, chipset, or primary display drivers without warning.',
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: '2-3 sentence executive health summary.' },
              safetyVerdict: {
                type: 'string',
                enum: ['safe', 'caution', 'critical'],
                description: 'Overall removal safety level.',
              },
              recommendedOrder: {
                type: 'array',
                items: { type: 'string' },
                description: 'Ordered list of concrete steps (3-5 items).',
              },
              priorityInfs: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 6 INF filenames safest to remove first.',
              },
              warnings: {
                type: 'array',
                items: { type: 'string' },
                description: 'Specific caution warnings for locked or critical drivers.',
              },
              optimizationTip: {
                type: 'string',
                description: 'One actionable Windows 11 performance or backup tip.',
              },
            },
            required: [
              'summary',
              'safetyVerdict',
              'recommendedOrder',
              'priorityInfs',
              'warnings',
              'optimizationTip',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response from Gemini API.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : '';
      const status =
        rawMsg.includes('API_KEY') || rawMsg.includes('PERMISSION_DENIED')
          ? 403
          : rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')
          ? 429
          : 500;
      const safeError =
        status === 403
          ? 'AI service is not configured for this environment.'
          : status === 429
          ? 'AI request rate limit reached. Please try again shortly.'
          : 'Failed to generate AI recommendation.';
      res.status(status).json({ error: safeError });
    }
  });

  app.post('/api/ai/explain-driver', async (req: Request, res: Response) => {
    try {
      const { driver, language = 'en' } = req.body as {
        driver?: DriverSummaryInput;
        language?: string;
      };

      if (!driver || typeof driver.infName !== 'string' || !/^oem\d+\.inf$/i.test(driver.infName.trim())) {
        res.status(400).json({ error: 'Invalid driver object.' });
        return;
      }

      const clip = (val: unknown, max = 120) =>
        String(val ?? '').replace(/[\r\n\x00-\x1F\x7F]+/g, ' ').trim().slice(0, max);

      const safeDriver = {
        infName: clip(driver.infName, 32),
        originalName: clip(driver.originalName, 80),
        provider: clip(driver.provider, 80),
        className: clip(driver.className, 60),
        version: clip(driver.version, 40),
        date: clip(driver.date, 30),
        sizeMB: Number.isFinite(Number(driver.sizeMB)) ? Math.max(0, Number(driver.sizeMB)) : 0,
        status: clip(driver.status, 24),
        risk: clip(driver.risk, 16),
        locked: Boolean(driver.locked),
      };

      const targetLang = LANGUAGE_NAMES[language] || 'English';
      const ai = getGeminiClient();

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Explain this Windows 11 driver package strictly in ${targetLang}: ${JSON.stringify(safeDriver)}`,
        system_instruction:
          'You are a Windows 11 kernel and DriverStore engineer. Explain what the package does, why it might be locked or duplicated, and whether removing it is safe. Respond strictly matching the JSON schema.',
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              purpose: { type: 'string' },
              removalRisk: { type: 'string', enum: ['low', 'medium', 'high'] },
              lockedReason: { type: 'string' },
              commandAdvice: { type: 'string' },
              recommendation: { type: 'string' },
            },
            required: ['purpose', 'removalRisk', 'lockedReason', 'commandAdvice', 'recommendation'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response from AI service.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch {
      res.status(500).json({ error: 'Failed to analyze driver.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR !== 'false';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    if (disableHmr) {
      // Vite 8's /@vite/client unconditionally opens an HMR WebSocket even when hmr/ws are false.
      // Serve a compatible no-WebSocket client shim preserving style injection and HMR stubs.
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript').send(`
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function updateStyle(id, content) {
  let style = document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]');
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]');
  if (style) style.remove();
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const [pathname, searchAndHash = ''] = url.split('?');
  const [search, hash] = searchAndHash.split('#');
  const nextSearch = search ? search + '&' + queryToInject : queryToInject;
  return pathname + '?' + nextSearch + (hash ? '#' + hash : '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WinSweep Driver Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
