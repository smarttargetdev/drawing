import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import dns from 'dns/promises';
import net from 'net';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

app.use(express.json({ limit: '10mb' }));

// Helper to initialize GoogleGenAI with required User-Agent
function getGenAI() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ALLOWED_AI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

function resolveAiModel(requestedModel?: unknown): string {
  if (typeof requestedModel === 'string' && ALLOWED_AI_MODELS.has(requestedModel)) {
    return requestedModel;
  }
  return 'gemini-4-hydrogen';
}

function resolveThinkingLevel(requestedLevel?: unknown): ThinkingLevel {
  if (requestedLevel === 'LOW') return ThinkingLevel.LOW;
  if (requestedLevel === 'MEDIUM') return ThinkingLevel.MEDIUM;
  return ThinkingLevel.HIGH;
}

function formatGeminiError(error: any): { status: number; message: string } {
  const msg = String(error?.message || 'Gemini API request failed');
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit or quota exceeded. Please try again shortly or switch models in System Settings.',
    };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API key missing or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  return { status: 500, message: msg };
}

// Vector Generation & Editing with configurable Gemini model & thinking level
app.post('/api/gemini/generate-vector', async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      prompt,
      currentSvg,
      action = 'create',
      model: requestedModel,
      thinkingLevel: requestedThinking,
      precision = 2,
      customInstructions = '',
      canvasSize,
    } = req.body;

    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required' });
      return;
    }

    const model = resolveAiModel(requestedModel);
    const thinkingLevel = resolveThinkingLevel(requestedThinking);
    const safePrecision = Math.min(6, Math.max(0, Number(precision) || 2));
    const width = Number(canvasSize?.width) > 0 ? Number(canvasSize.width) : 800;
    const height = Number(canvasSize?.height) > 0 ? Number(canvasSize.height) : 600;

    const ai = getGenAI();

    let systemInstruction = `You are a world-class SVG vector artist, mathematician, and motion graphics engineer.
Your task is to produce high-precision, production-grade SVG artwork based on user specifications.

Guidelines:
1. Return ONLY clean SVG markup enclosed within \`\`\`xml ... \`\`\` or \`\`\`svg ... \`\`\` code fence, followed optionally by a 1-sentence note of what was created or transformed.
2. Ensure the root element is <svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">.
3. Use precise path coordinates rounded to ${safePrecision} decimal places, cubic beziers ('C', 'S'), quadratic beziers ('Q'), arcs ('A'), and smooth geometry.
4. Utilize rich modern styling: gradients (<defs><linearGradient> or <radialGradient>), clean stroke caps, stroke-linejoin, and proper grouping (<g id="...">).
5. Ensure every major group or path has an id and descriptive title/class for easy layer management in Drawing Studio.
6. If the user asked to animate or keyframe, include SVG <animate> or <animateTransform> elements or CSS keyframes within a <style> tag.
7. Avoid markdown headers, explanation essays, or code comments. Focus on producing pristine, valid SVG code.`;

    if (typeof customInstructions === 'string' && customInstructions.trim()) {
      systemInstruction += `\n\nStudio Style Directives:\n${customInstructions.trim().slice(0, 600)}`;
    }

    let userContent = `User Request: ${prompt}`;
    if (currentSvg && (action === 'modify' || action === 'enhance')) {
      userContent += `\n\nExisting Canvas SVG context to modify/enhance:\n${currentSvg}`;
    }

    const config: Record<string, any> = {
      systemInstruction,
    };
    if (model.startsWith('gemini-4-')) {
      config.thinkingConfig = { thinkingLevel };
    }

    const response = await ai.models.generateContent({
      model,
      contents: userContent,
      config,
    });

    const responseText = response.text || '';

    // Extract SVG from response
    let extractedSvg = '';
    const xmlMatch = responseText.match(/```(?:xml|svg)?\s*([\s\S]*?)```/i);
    if (xmlMatch && xmlMatch[1].includes('<svg')) {
      extractedSvg = xmlMatch[1].trim();
    } else {
      const rawSvgMatch = responseText.match(/<svg[\s\S]*?<\/svg>/i);
      if (rawSvgMatch) {
        extractedSvg = rawSvgMatch[0].trim();
      }
    }

    res.json({
      success: true,
      model,
      rawOutput: responseText,
      svg: extractedSvg,
    });
  } catch (error: any) {
    console.error('Error generating vector artwork:', error);
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// SVG Optimization & Path Clean-Up
app.post('/api/gemini/optimize-svg', async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      svgCode,
      model: requestedModel,
      thinkingLevel: requestedThinking,
      precision = 2,
      customInstructions = '',
    } = req.body;

    if (!svgCode) {
      res.status(400).json({ error: 'svgCode is required' });
      return;
    }

    const model = resolveAiModel(requestedModel);
    const thinkingLevel = resolveThinkingLevel(requestedThinking);
    const safePrecision = Math.min(6, Math.max(0, Number(precision) || 2));

    const ai = getGenAI();

    let systemInstruction =
      'You are an SVG optimization engine. Output ONLY the cleaned SVG inside an ```xml code block.';
    if (typeof customInstructions === 'string' && customInstructions.trim()) {
      systemInstruction += `\n\nStudio Directives:\n${customInstructions.trim().slice(0, 600)}`;
    }

    const config: Record<string, any> = {
      systemInstruction,
    };
    if (model.startsWith('gemini-4-')) {
      config.thinkingConfig = { thinkingLevel };
    }

    const response = await ai.models.generateContent({
      model,
      contents: `Clean, optimize, and mathematically simplify the following SVG while preserving visual fidelity. Remove redundant nested <g> tags, normalize decimal precisions to ${safePrecision} decimal places, simplify path strings, and ensure valid well-formed XML:\n\n${svgCode}`,
      config,
    });

    const responseText = response.text || '';
    const xmlMatch = responseText.match(/```(?:xml|svg)?\s*([\s\S]*?)```/i);
    const cleanedSvg = xmlMatch ? xmlMatch[1].trim() : responseText.match(/<svg[\s\S]*?<\/svg>/i)?.[0] || svgCode;

    res.json({
      success: true,
      model,
      svg: cleanedSvg,
    });
  } catch (error: any) {
    console.error('Error optimizing SVG:', error);
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    const lower = normalized.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

// Fetch external SVG securely via server proxy (avoids browser CORS limits)
app.post('/api/fetch-svg', async (req: Request, res: Response): Promise<void> => {
  try {
    const { url } = req.body;
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'A valid SVG URL is required' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(url.trim());
    } catch {
      res.status(400).json({ error: 'Invalid URL format' });
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      res.status(400).json({ error: 'Only HTTP and HTTPS URLs are supported' });
      return;
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      isPrivateOrBlockedIp(hostname)
    ) {
      res.status(403).json({ error: 'Private or local network URLs are not permitted' });
      return;
    }

    // Resolve DNS and verify target IP is public
    try {
      const addresses = await dns.lookup(hostname, { all: true });
      if (addresses.some(addr => isPrivateOrBlockedIp(addr.address))) {
        res.status(403).json({ error: 'Target host resolves to a restricted network address' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Could not resolve target hostname' });
      return;
    }

    const upstream = await fetch(parsed.toString(), {
      method: 'GET',
      headers: {
        'Accept': 'image/svg+xml, application/xml, text/xml, text/plain, */*',
        'User-Agent': 'VectorStudio-SVG-Importer/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `Remote server returned HTTP ${upstream.status}` });
      return;
    }

    const contentLength = Number(upstream.headers.get('content-length') || 0);
    if (contentLength > 2 * 1024 * 1024) {
      res.status(413).json({ error: 'SVG file exceeds 2 MB size limit' });
      return;
    }

    const text = await upstream.text();
    if (Buffer.byteLength(text, 'utf8') > 2 * 1024 * 1024) {
      res.status(413).json({ error: 'SVG file exceeds 2 MB size limit' });
      return;
    }

    const svgMatch = text.match(/<svg[\s\S]*?<\/svg>/i);
    if (!svgMatch) {
      res.status(422).json({ error: 'URL did not return valid SVG markup (<svg> root element not found)' });
      return;
    }

    const pathPart = parsed.pathname.split('/').filter(Boolean).pop() || 'web_vector.svg';
    const cleanFilename = pathPart.replace(/\.[^/.]+$/, '') || 'web_vector';

    res.json({
      success: true,
      svg: svgMatch[0],
      title: cleanFilename,
    });
  } catch (error: any) {
    console.error('Error fetching SVG URL:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch SVG from URL' });
  }
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'Drawing Studio API' });
});

app.use(
  '/downloads',
  express.static(path.resolve(__dirname, 'public', 'downloads'), {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.apk')) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      }
    },
  })
);

app.get('/api/download/android-apk/info', (_req: Request, res: Response) => {
  const apkPath = path.resolve(__dirname, 'public', 'downloads', 'drawing_studio.apk');
  if (!fs.existsSync(apkPath)) {
    res.json({ available: false });
    return;
  }
  const stat = fs.statSync(apkPath);
  let version = '1.0.0-genesis';
  try {
    const vRaw = fs.readFileSync(path.resolve(__dirname, '.version.json'), 'utf-8');
    const v = JSON.parse(vRaw);
    version = `${v.major}.${v.minor}.${v.release}-${v.codename}`;
  } catch {
    // fallback version
  }
  res.json({
    available: true,
    fileName: `drawing_studio-${version}.apk`,
    downloadUrl: '/api/download/android-apk',
    staticUrl: '/downloads/drawing_studio.apk',
    packageName: 'br.com.smarttarget.drawing',
    version,
    sizeBytes: stat.size,
    sizeMb: (stat.size / (1024 * 1024)).toFixed(2),
  });
});

app.get('/api/download/android-apk', (_req: Request, res: Response) => {
  const apkPath = path.resolve(__dirname, 'public', 'downloads', 'drawing_studio.apk');
  if (fs.existsSync(apkPath)) {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.download(apkPath, 'drawing_studio.apk');
  } else {
    res.status(404).json({ error: 'Android APK not found' });
  }
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Drawing Studio running at http://0.0.0.0:${port}`);
  });
}

startServer();
