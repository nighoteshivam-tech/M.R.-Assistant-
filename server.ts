import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeDocumentWithHelium,
  formatGeminiError,
  resolveAllowedDocMime,
  searchMapsWithHelium,
  searchWebWithHelium,
} from './server/gemini';
import {
  ALLOWED_SEARCH_MEDIA_MIMES,
  smartSearchAndMatch,
} from './server/embeddings';
import {
  scoreCallItemsWithDecision2,
  type DecisionCandidateInput,
} from './server/decisions';
import type { SimilarityCandidate } from './src/utils/similarity';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));

// Security headers (never set X-Frame-Options because preview runs in an iframe)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB max
});

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max for image/audio query
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

app.post('/api/docs/analyze', docUpload.single('file'), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file.' });
      return;
    }

    const mimeType = resolveAllowedDocMime(file.originalname, file.mimetype);
    if (!mimeType) {
      res.status(400).json({
        error: 'Unsupported file format. Upload .pdf, .docx, .xlsx, or .pptx files only.',
      });
      return;
    }

    const modeRaw = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'summarize';
    const mode = modeRaw === 'qa' ? 'qa' : 'summarize';
    const question = typeof req.body?.question === 'string' ? req.body.question.slice(0, 1000) : '';

    let history: Array<{ role: 'user' | 'assistant'; text: string }> = [];
    if (typeof req.body?.history === 'string' && req.body.history.trim()) {
      try {
        const parsed = JSON.parse(req.body.history);
        if (Array.isArray(parsed)) {
          history = parsed
            .filter(
              (item): item is { role: 'user' | 'assistant'; text: string } =>
                item &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.text === 'string'
            )
            .slice(-6)
            .map((item) => ({ role: item.role, text: item.text.slice(0, 1200) }));
        }
      } catch {
        history = [];
      }
    }

    const output = await analyzeDocumentWithHelium({
      buffer: file.buffer,
      mimeType,
      fileName: file.originalname,
      mode,
      question,
      history,
    });

    res.json({
      fileName: file.originalname,
      mimeType,
      fileSize: file.size,
      ...output,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('[/api/docs/analyze]', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function validateCandidates(raw: unknown): SimilarityCandidate[] {
  if (!Array.isArray(raw)) return [];
  const valid: SimilarityCandidate[] = [];
  for (const item of raw.slice(0, 250)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.slice(0, 120) : '';
    const type = obj.type === 'doctor' || obj.type === 'product' || obj.type === 'doc' ? obj.type : null;
    const title = typeof obj.title === 'string' ? obj.title.slice(0, 200) : '';
    const subtitle = typeof obj.subtitle === 'string' ? obj.subtitle.slice(0, 200) : '';
    const text = typeof obj.text === 'string' ? obj.text.slice(0, 2000) : '';
    if (!id || !type || !title) continue;

    let meta: Record<string, string | number | boolean> | undefined;
    if (obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta)) {
      meta = {};
      for (const [k, v] of Object.entries(obj.meta as Record<string, unknown>).slice(0, 10)) {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          meta[k.slice(0, 40)] = typeof v === 'string' ? v.slice(0, 160) : v;
        }
      }
    }

    valid.push({ id, type, title, subtitle, text, meta });
  }
  return valid;
}

app.post('/api/search/match', mediaUpload.single('media'), async (req: Request, res: Response) => {
  try {
    const queryText = typeof req.body?.query === 'string' ? req.body.query.slice(0, 1000) : '';
    const topKRaw = Number(req.body?.topK);
    const topK = Number.isFinite(topKRaw) ? Math.max(1, Math.min(30, Math.floor(topKRaw))) : 12;
    const typeFilterRaw = typeof req.body?.typeFilter === 'string' ? req.body.typeFilter : 'all';
    const typeFilter =
      typeFilterRaw === 'doctor' || typeFilterRaw === 'product' || typeFilterRaw === 'doc'
        ? typeFilterRaw
        : 'all';

    let rawCandidates: unknown = req.body?.candidates;
    if (typeof rawCandidates === 'string') {
      try {
        rawCandidates = JSON.parse(rawCandidates);
      } catch {
        res.status(400).json({ error: 'Invalid candidates payload.' });
        return;
      }
    }

    const candidates = validateCandidates(rawCandidates);
    if (candidates.length === 0) {
      res.status(400).json({ error: 'No searchable items were provided.' });
      return;
    }

    let mediaBuffer: Buffer | undefined;
    let mediaMimeType: string | undefined;
    if (req.file) {
      const normalized = req.file.mimetype.split(';')[0].trim().toLowerCase();
      if (!ALLOWED_SEARCH_MEDIA_MIMES.has(normalized)) {
        res.status(400).json({
          error: 'Unsupported query media. Upload PNG, JPG, WebP images or MP3, WAV, WebM, M4A, OGG audio.',
        });
        return;
      }
      mediaBuffer = req.file.buffer;
      mediaMimeType = normalized;
    }

    if (!queryText.trim() && !mediaBuffer) {
      res.status(400).json({ error: 'Enter a search phrase or attach an image/audio clip.' });
      return;
    }

    const result = await smartSearchAndMatch({
      queryText,
      mediaBuffer,
      mediaMimeType,
      candidates,
      topK,
      typeFilter,
    });

    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('[/api/search/match]', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/search/web', async (req: Request, res: Response) => {
  try {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!rawQuery) {
      res.status(400).json({ error: 'Please enter a search query.' });
      return;
    }
    if (rawQuery.length > 600) {
      res.status(400).json({ error: 'Search query must be 600 characters or fewer.' });
      return;
    }
    const rawFocus = typeof req.body?.focus === 'string' ? req.body.focus.trim() : 'general';
    const focus = ['clinical', 'brands', 'local', 'general'].includes(rawFocus)
      ? rawFocus
      : 'general';

    const result = await searchWebWithHelium({ query: rawQuery, focus });
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('[/api/search/web]', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/search/maps', async (req: Request, res: Response) => {
  try {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!rawQuery) {
      res.status(400).json({ error: 'Please enter a place, clinic, pharmacy, or area query.' });
      return;
    }
    if (rawQuery.length > 500) {
      res.status(400).json({ error: 'Maps search query must be 500 characters or fewer.' });
      return;
    }

    const latRaw = req.body?.latitude;
    const lngRaw = req.body?.longitude;
    const latitude =
      typeof latRaw === 'number' && Number.isFinite(latRaw) && latRaw >= -90 && latRaw <= 90
        ? latRaw
        : undefined;
    const longitude =
      typeof lngRaw === 'number' && Number.isFinite(lngRaw) && lngRaw >= -180 && lngRaw <= 180
        ? lngRaw
        : undefined;

    const result = await searchMapsWithHelium({ query: rawQuery, latitude, longitude });
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('[/api/search/maps]', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function validateDecisionItems(raw: unknown): DecisionCandidateInput[] {
  if (!Array.isArray(raw)) return [];
  const valid: DecisionCandidateInput[] = [];
  for (const entry of raw.slice(0, 12)) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 80) : '';
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 180) : '';
    const subtitle = typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 200) : undefined;
    const doctorSr =
      typeof obj.doctorSr === 'number' && Number.isInteger(obj.doctorSr) && obj.doctorSr > 0
        ? obj.doctorSr
        : undefined;
    if (!id || !label) continue;

    const safePayload: Record<string, unknown> = {};
    if (obj.payload && typeof obj.payload === 'object' && !Array.isArray(obj.payload)) {
      for (const [k, v] of Object.entries(obj.payload as Record<string, unknown>).slice(0, 18)) {
        const key = k.slice(0, 48);
        if (typeof v === 'string') {
          safePayload[key] = v.slice(0, 1200);
        } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
          safePayload[key] = v;
        }
      }
    }
    valid.push({ id, label, subtitle, doctorSr, payload: safePayload });
  }
  return valid;
}

app.post('/api/decisions/score-calls', async (req: Request, res: Response) => {
  try {
    const items = validateDecisionItems(req.body?.items);
    if (items.length === 0) {
      res.status(400).json({ error: 'Provide at least one doctor call or field note to score.' });
      return;
    }

    const result = await scoreCallItemsWithDecision2(items);
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('[/api/decisions/score-calls]', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Handle multer upload errors cleanly
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'Uploaded file exceeds the allowed size limit (25 MB for documents, 10 MB for media).' });
    return;
  }
  next(err);
});

async function startServer() {
  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
