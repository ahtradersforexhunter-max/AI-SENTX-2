import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs/promises';
import fsSync from 'fs';
import os from 'os';
import crypto from 'crypto';
import net from 'net';
import { spawn } from 'child_process';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
} from '@google/genai';
import { fetchLiveMarkets, fetchLiveNews, fetchLivePlaces, fetchLiveWeather, fetchLiveWebResearch } from './server/liveIntel';

dotenv.config();

const PORT = 3000;
const WORKSPACE_ROOT = path.resolve(process.cwd(), 'sentex_workspace');
const RUNTIME_STATE_DIR = path.resolve(process.cwd(), '.sentex_runtime');
const PUBLIC_AUDIO_DIR = path.resolve(process.cwd(), 'public', 'assets', 'audio');
const PUBLIC_AISTUDIO_AUDIO_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
const DEFAULT_AUTHORIZED_TRACK_FILE =
  'A_premium_futuristic__1-1796296428045_acc87f24.mp3';

const CORE_GEMINI_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen',
    description: 'Balanced high-intelligence flagship model with Google Search & Maps grounding.',
    supportedActions: ['generateContent', 'googleSearch', 'googleMaps'],
  },
  {
    id: 'gemini-3.1-flash-lite',
    displayName: 'Gemini 3.1 Flash Lite',
    description: 'Ultra-low-latency fast response model for instant commands and lightweight tasks.',
    supportedActions: ['generateContent'],
  },
  {
    id: 'gemini-4-neon',
    displayName: 'Gemini 4 Neon',
    description: 'Advanced multimodal vision & complex interactive task reasoning model.',
    supportedActions: ['generateContent'],
  },
  {
    id: 'gemini-4-carbon',
    displayName: 'Gemini 4 Carbon',
    description: 'Deep reasoning powerhouse for complex architecture, coding, and root-cause analysis.',
    supportedActions: ['generateContent'],
  },
];

const MODEL_FALLBACK_CHAIN: Record<string, string[]> = {
  'gemini-4-carbon': ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'],
  'gemini-4-neon': ['gemini-4-neon', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'],
  'gemini-4-hydrogen': ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'],
  'gemini-3.1-flash-lite': ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'],
  'gemini-3.5-flash-lite': ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'],
};

function loadOrCreateVaultKey(): Buffer {
  const envSecret = process.env.SENTEX_VAULT_SECRET || '';
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  const keyFile = path.join(RUNTIME_STATE_DIR, 'vault.key');
  try {
    const existingHex = fsSync.readFileSync(keyFile, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(existingHex)) {
      return Buffer.from(existingHex, 'hex');
    }
  } catch {
    // Generate persistent local key on first boot
  }
  const generated = crypto.randomBytes(32);
  try {
    fsSync.mkdirSync(RUNTIME_STATE_DIR, { recursive: true });
    fsSync.writeFileSync(keyFile, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Fallback to memory key if directory is read-only
  }
  return generated;
}

const VAULT_KEY = loadOrCreateVaultKey();

function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted key format');
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    VAULT_KEY,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function getGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    process.env.AI_STUDIO_API_KEY ||
    ''
  );
}

let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsAiClient: GoogleGenAI | null = null;
let cachedKeyUsed = '';

function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  if (!cachedAiClient || cachedKeyUsed !== apiKey) {
    cachedKeyUsed = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedTtsAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function getGeminiTtsClient(): GoogleGenAI {
  getGeminiClient();
  return cachedTtsAiClient!;
}

function sanitizePublicError(err: unknown, fallback = 'Operation could not be completed.'): string {
  if (!err) return fallback;
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  if (!raw || raw.includes('[object Object]') || /\/(app|home|users|var|tmp|etc|[a-z]:\\)/i.test(raw)) {
    return fallback;
  }
  return raw.slice(0, 220);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorText(err: unknown): string {
  if (!err) return 'Temporary service error.';
  if (typeof err === 'string') {
    return err.includes('[object Object]') ? 'Temporary connection issue. Please try again.' : err;
  }
  if (err instanceof Error) {
    const msg = err.message || 'Temporary service error.';
    return msg.includes('[object Object]') ? 'Temporary connection issue. Please try again.' : msg;
  }
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
    if (obj.error) {
      const nested = extractErrorText(obj.error);
      if (nested) return nested;
    }
    if (typeof obj.reason === 'string' && obj.reason.trim()) return obj.reason;
    try {
      const serialized = JSON.stringify(obj);
      if (serialized && serialized !== '{}') return serialized;
    } catch {
      // ignore circular
    }
  }
  return 'Temporary connection issue. Please try again.';
}

function withTimeout<T>(promise: Promise<T>, ms: number, label = 'Request'): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} TIMEOUT_MS`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isTransientOrFallbackError(err: unknown): boolean {
  const msg = extractErrorText(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('403') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('404') ||
    msg.includes('TIMEOUT_MS')
  );
}

function isStrictAuthError(err: unknown): boolean {
  const msg = extractErrorText(err);
  return msg.includes('API_KEY_INVALID') || msg.includes('API key not valid');
}

async function runWithRetryAndFallback<T>(
  primaryModel: string,
  runner: (modelId: string) => Promise<T>,
  customFallbacks?: string[],
  timeoutMs = 4500
): Promise<{ result: T; usedModel: string }> {
  const candidates =
    customFallbacks ||
    MODEL_FALLBACK_CHAIN[primaryModel] || [
      primaryModel,
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ];
  const uniqueModels = Array.from(new Set(candidates));
  const [firstModel, ...restModels] = uniqueModels;

  try {
    const result = await withTimeout(runner(firstModel), timeoutMs, firstModel);
    return { result, usedModel: firstModel };
  } catch (err) {
    if (isStrictAuthError(err) || !isTransientOrFallbackError(err) || restModels.length === 0) {
      throw err;
    }

    try {
      return await Promise.any(
        restModels.map(async (modelId) => {
          const result = await withTimeout(runner(modelId), Math.max(timeoutMs, 6500), modelId);
          return { result, usedModel: modelId };
        })
      );
    } catch (aggErr) {
      if (aggErr instanceof AggregateError && aggErr.errors.length > 0) {
        throw aggErr.errors[0];
      }
      throw err;
    }
  }
}

function validateExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid provider base URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Provider URL must use http or https.');
  }
  const hostname = parsed.hostname.toLowerCase();
  const blockedHosts = new Set([
    'localhost',
    '127.0.0.1',
    '::1',
    '0.0.0.0',
    '169.254.169.254',
    'metadata.google.internal',
  ]);
  if (blockedHosts.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Private or loopback provider hosts are not permitted.');
  }
  if (net.isIP(hostname)) {
    if (
      hostname.startsWith('10.') ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('127.') ||
      hostname.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)
    ) {
      throw new Error('Private IP ranges are not permitted.');
    }
  }
  return parsed;
}

function resolveSafeWorkspacePath(relativePath: string): string {
  const clean = (relativePath || '').replace(/^\/+/, '');
  const resolved = path.resolve(WORKSPACE_ROOT, clean);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Access denied: path escapes SENTEX workspace boundary.');
  }
  return resolved;
}

async function ensureWorkspaceSeeded() {
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  const subdirs = ['Desktop', 'Documents', 'Downloads', 'Gallery', 'Projects'];
  for (const dir of subdirs) {
    await fs.mkdir(path.join(WORKSPACE_ROOT, dir), { recursive: true });
  }
  const readmePath = path.join(WORKSPACE_ROOT, 'Documents', 'SENTEX_Welcome.md');
  if (!fsSync.existsSync(readmePath)) {
    await fs.writeFile(
      readmePath,
      '# SENTEX AI Workspace\n\nThis is your sandboxed local workspace directory for File Manager, Excel/CSV generation, and Developer Mode projects.\n',
      'utf8'
    );
  }
  const sampleCsv = path.join(WORKSPACE_ROOT, 'Documents', 'Q4_Sales_Template.csv');
  if (!fsSync.existsSync(sampleCsv)) {
    await fs.writeFile(
      sampleCsv,
      'Month,Region,Revenue,Target,Variance\nOctober,North,42000,40000,+2000\nNovember,North,48500,45000,+3500\nDecember,North,53200,50000,+3200\n',
      'utf8'
    );
  }
}

function normalizePhone(raw: string): string {
  const trimmed = (raw || '').trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : `+${digits}`;
}

function formatGeminiError(err: unknown): { status: number; message: string; code?: string } {
  const raw = extractErrorText(err);
  let extracted = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string; code?: number } };
    if (parsed?.error?.message) {
      extracted = parsed.error.message;
    }
  } catch {
    // keep raw
  }

  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      code: 'UNAVAILABLE',
      message: 'All fallback models are temporarily busy right now. Please try again in a few seconds.',
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'API key permission denied or invalid. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'API quota or rate limit reached (429 RESOURCE_EXHAUSTED) for this model or capability on the current API key.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: 'Requested model was unavailable. Switched to active Gemini models.',
    };
  }
  if (raw.includes('TIMEOUT_MS')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'Response took longer than expected. Please try again.',
    };
  }
  return {
    status: 500,
    message: extracted.includes('[object Object]')
      ? 'Temporary AI service error. Please try again.'
      : extracted || 'AI service error',
  };
}

async function startServer() {
  await ensureWorkspaceSeeded();
  await fs.mkdir(PUBLIC_AUDIO_DIR, { recursive: true }).catch(() => null);

  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // 0. Backend & Provider Readiness Health
  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(getGeminiApiKey());
    const whatsappCloudConfigured = Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
    );
    res.json({
      ok: true,
      geminiConfigured,
      workspaceReady: true,
      whatsappCloudConfigured,
      platform: os.platform(),
      timestamp: Date.now(),
    });
  });

  // 1. Live System Telemetry
  let prevCpuTimes = os.cpus().map((c) => ({ ...c.times }));

  app.get('/api/system/telemetry', async (_req, res) => {
    try {
      const currentCpus = os.cpus();
      let idleDiff = 0;
      let totalDiff = 0;

      currentCpus.forEach((cpu, idx) => {
        const prev = prevCpuTimes[idx] || cpu.times;
        const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
        const currTotal =
          cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
        idleDiff += Math.max(0, cpu.times.idle - prev.idle);
        totalDiff += Math.max(1, currTotal - prevTotal);
      });
      prevCpuTimes = currentCpus.map((c) => ({ ...c.times }));

      const cpuPercent = Math.min(
        99,
        Math.max(4, Math.round((1 - idleDiff / Math.max(1, totalDiff)) * 100))
      );
      const totalMemGb = +(os.totalmem() / 1024 ** 3).toFixed(1);
      const freeMemGb = +(os.freemem() / 1024 ** 3).toFixed(1);
      const usedMemGb = +(totalMemGb - freeMemGb).toFixed(1);
      const memPercent = Math.round((usedMemGb / Math.max(0.1, totalMemGb)) * 100);

      let workspaceBytes = 0;
      let workspaceFileCount = 0;
      async function walkSize(dir: string) {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await walkSize(full);
          } else {
            const st = await fs.stat(full);
            workspaceBytes += st.size;
            workspaceFileCount += 1;
          }
        }
      }
      await walkSize(WORKSPACE_ROOT);

      res.json({
        cpuPercent,
        cpuCores: currentCpus.length,
        cpuModel: currentCpus[0]?.model || 'Host CPU',
        usedMemGb,
        totalMemGb,
        memPercent,
        workspaceBytes,
        workspaceFileCount,
        uptimeSeconds: Math.round(os.uptime()),
        platform: os.platform(),
        arch: os.arch(),
        hostname: os.hostname(),
        timestamp: Date.now(),
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Telemetry failed' });
    }
  });

  // 2. Dynamic Gemini Models List + Core Gemini 4 Hydrogen / 3.1 Flash Lite / 4 Neon / 4 Carbon
  app.get('/api/models/gemini', async (_req, res) => {
    try {
      const ai = getGeminiClient();
      const merged = new Map<
        string,
        { id: string; displayName: string; description: string; supportedActions: string[] }
      >();

      for (const m of CORE_GEMINI_MODELS) {
        merged.set(m.id, m);
      }

      try {
        const pager = await ai.models.list({ config: { pageSize: 100 } });
        for await (const m of pager) {
          const rawName = m.name || '';
          const cleanId = rawName.replace(/^models\//, '');
          if (!cleanId) continue;
          if (!merged.has(cleanId)) {
            merged.set(cleanId, {
              id: cleanId,
              displayName: m.displayName || cleanId,
              description: m.description || '',
              supportedActions: m.supportedActions || [],
            });
          }
        }
      } catch {
        // Keep core models if list endpoint experiences transient 503
      }

      res.json({
        models: Array.from(merged.values()),
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({
        models: CORE_GEMINI_MODELS,
        error: formatted.message,
        code: formatted.code,
      });
    }
  });

  // 3. Multi-Turn Chat with Auto Retry & Fallback on 503/429
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const {
        messages = [],
        model = 'gemini-4-hydrogen',
        mode = 'balanced',
        voiceMode = false,
        language = 'roman-ur',
        memories = [],
        notes = [],
        location,
        attachment,
        customAssistant,
      } = req.body as {
        messages: Array<{ role: 'user' | 'assistant'; content: string }>;
        model?: string;
        mode?: 'fast' | 'balanced' | 'deep' | 'vision' | 'search' | 'maps';
        voiceMode?: boolean;
        language?: 'en' | 'ur' | 'roman-ur';
        memories?: Array<{ title: string; content: string; category: string }>;
        notes?: Array<{ title: string; content: string }>;
        location?: { latitude: number; longitude: number };
        attachment?: { data: string; mimeType: string; name?: string };
        customAssistant?: {
          name: string;
          providerName: string;
          modelId: string;
          baseUrl: string;
          encryptedApiKey?: string;
        };
      };

      const languageRule =
        language === 'en'
          ? 'Respond in clear English unless the user speaks Urdu or Roman Urdu, in which case reply in natural Roman Urdu (written in English alphabet).'
          : language === 'ur'
            ? 'Respond in natural Urdu script (اردو). Keep replies clear and friendly.'
            : 'IMPORTANT LANGUAGE RULE: Write your entire visible reply text in natural Roman Urdu using English letters (for example: "Main bilkul theek hoon, bataiye kya kaam karna hai?"). Do NOT reply in full English sentences unless the user explicitly asks to speak English.';

      const voiceDirective = voiceMode
        ? `\nVoice Conversation Mode: Keep replies short, natural, conversational, and free of filler phrases or markdown symbols. ${
            language === 'roman-ur'
              ? 'At the very end of your reply, append [[SPEAK_URDU:<exact same reply translated into natural Urdu script اردو>]] so the voice synthesizer speaks pure Urdu aloud while the chat box displays Roman Urdu text.'
              : ''
          }`
        : language === 'roman-ur'
          ? '\nAt the very end of your reply, append [[SPEAK_URDU:<exact same reply translated into natural Urdu script اردو>]] so audio playback speaks Urdu.'
          : '';

      const memoryContext =
        memories.length > 0
          ? `\n\nSaved User Memories:\n${memories
              .slice(0, 20)
              .map((m) => `- [${m.category}] ${m.title}: ${m.content}`)
              .join('\n')}`
          : '';

      const knowledgeContext =
        notes.length > 0
          ? `\n\nKnowledge Hub Documents:\n${notes
              .slice(0, 8)
              .map((n) => `- ${n.title}: ${n.content.slice(0, 500)}`)
              .join('\n')}`
          : '';

      const systemInstruction = `You are SENTEX AI, a personal AI operating system and command center assistant.
${languageRule}${voiceDirective}
You coordinate memory, native desktop workspace actions, research, coding, automation, voice agent switching ("set male agent" / "set female agent"), and WhatsApp commands.
CRITICAL EXECUTION & HONESTY RULE:
- When the user gives a direct command, act immediately without unnecessary follow-up questions unless it permanently deletes files, runs arbitrary shell commands, shuts down the system, or transfers money.
- NEVER invent live prices, exchange rates, weather readings, or news dates. State only verified facts or honestly state if live data could not be confirmed.
- NEVER pretend a PC action ran unless you emit the exact action tag below so SENTEX can execute it via the integrated desktop runtime (or report desktop availability honestly in web mode):
  * Website: [[OPEN_URL:https://exact-url-here]]
  * App: [[OPEN_APP:<app_name>]]
  * Folder: [[MKDIR:Desktop/<folder_name>]]
  * File: [[CREATE_FILE:Documents/<filename>|<file content>]]
  * Desktop shortcut: [[CREATE_SHORTCUT:Documents/<filename>|<shortcut title>]]
  * Screenshot: [[SCREENSHOT]]
  * Approval-gated destructive/shell: [[DELETE_PATH:<path>]] or [[RUN_SHELL:<command>]]
- If the user asks for an interactive web app, dashboard widget, calculator, or HTML preview right in chat, include a clean self-contained \`\`\`html code block so SENTEX renders it inside a sandboxed preview card directly below your message.
- If the user asks you to generate, draw, or create an image/artwork/diagram directly in chat, emit \`[[GENERATE_IMAGE:<detailed English image prompt>]]\` so SENTEX generates and renders the image inline.
- Always place any [[SPEAK_URDU:...]] tag at the very end after all action tags.
When the user says "Remember this", "yaad rakhna", or asks you to save a preference/fact, confirm clearly in one sentence that it is saved to SENTEX Memory.${memoryContext}${knowledgeContext}`;

      if (customAssistant && customAssistant.baseUrl && customAssistant.modelId) {
        const parsedUrl = validateExternalUrl(customAssistant.baseUrl);
        const endpoint = parsedUrl.toString().replace(/\/+$/, '') + '/chat/completions';
        const apiKey = customAssistant.encryptedApiKey
          ? decryptSecret(customAssistant.encryptedApiKey)
          : '';

        const upstream = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: customAssistant.modelId,
            messages: [
              { role: 'system', content: systemInstruction },
              ...messages.map((m) => ({ role: m.role, content: m.content })),
            ],
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text();
          return res.status(upstream.status).json({
            error: `Custom provider (${customAssistant.providerName}) returned ${upstream.status}: ${errText.slice(0, 300)}`,
          });
        }

        const data = (await upstream.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const reply = data.choices?.[0]?.message?.content || 'No response returned by custom model.';
        return res.json({
          text: reply,
          modelUsed: `${customAssistant.providerName}/${customAssistant.modelId}`,
          groundingLinks: [],
        });
      }

      const ai = getGeminiClient();
      let selectedModel = model || 'gemini-4-hydrogen';
      if (voiceMode || mode === 'fast') selectedModel = 'gemini-3.5-flash-lite';
      else if (mode === 'deep') selectedModel = 'gemini-4-carbon';
      else if (mode === 'vision') selectedModel = 'gemini-4-neon';
      else if (mode === 'search' || mode === 'maps') selectedModel = 'gemini-4-hydrogen';

      const contents = messages.map((m, index) => {
        const isLastUser = index === messages.length - 1 && m.role === 'user';
        const parts: Array<Record<string, unknown>> = [{ text: m.content }];
        if (isLastUser && attachment?.data && attachment?.mimeType) {
          parts.unshift({
            inlineData: {
              data: attachment.data,
              mimeType: attachment.mimeType,
            },
          });
        }
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

      const perAttemptTimeout =
        mode === 'deep' || mode === 'search' || mode === 'maps' || Boolean(attachment)
          ? 14000
          : voiceMode
            ? 7000
            : 10000;

      const searchCandidates =
        mode === 'search'
          ? ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-3.8-flash']
          : mode === 'maps'
            ? ['gemini-4-hydrogen', 'gemini-2.5-flash', 'gemini-3.5-flash-lite']
            : undefined;

      try {
        const { result: response, usedModel } = await runWithRetryAndFallback(
          selectedModel,
          async (candidateModel) => {
            const config: Record<string, unknown> = {
              systemInstruction,
            };

            if (mode === 'search') {
              config.tools = [{ googleSearch: {} }];
            } else if (mode === 'maps') {
              config.tools = [{ googleMaps: {} }];
              if (location?.latitude && location?.longitude) {
                config.toolConfig = {
                  retrievalConfig: {
                    latLng: {
                      latitude: location.latitude,
                      longitude: location.longitude,
                    },
                  },
                };
              }
            }

            if (candidateModel === 'gemini-4-carbon' && mode === 'deep') {
              config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
            }

            return await ai.models.generateContent({
              model: candidateModel,
              contents,
              config,
            });
          },
          searchCandidates,
          perAttemptTimeout
        );

        const chunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const groundingLinks: Array<{
          type: 'web' | 'maps';
          title: string;
          uri: string;
          snippet?: string;
        }> = [];

        for (const chunk of chunks as Array<Record<string, any>>) {
          if (chunk.web?.uri) {
            groundingLinks.push({
              type: 'web',
              title: chunk.web.title || chunk.web.uri,
              uri: chunk.web.uri,
            });
          }
          if (chunk.maps?.uri) {
            const snippet =
              chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.content || undefined;
            groundingLinks.push({
              type: 'maps',
              title: chunk.maps.title || 'Google Maps Place',
              uri: chunk.maps.uri,
              snippet,
            });
          }
        }

        return res.json({
          text: response.text || '',
          modelUsed: usedModel,
          groundingLinks,
        });
      } catch (primaryErr) {
        if (mode === 'search') {
          const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
          const liveResearch = await fetchLiveWebResearch(lastUserMsg);
          if (liveResearch.status === 'live' && liveResearch.sources.length > 0) {
            const groundedPrompt = `Live verified internet search results retrieved right now for "${liveResearch.query}":\n\n${liveResearch.sources
              .map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`)
              .join('\n\n')}\n\nSynthesize a clear, accurate answer to the user's question ("${lastUserMsg}") grounded strictly in these retrieved facts. Do not invent facts outside them.`;
            try {
              const { result: synthRes, usedModel } = await runWithRetryAndFallback(
                'gemini-3.5-flash-lite',
                async (candidateModel) =>
                  await ai.models.generateContent({
                    model: candidateModel,
                    contents: [{ role: 'user', parts: [{ text: groundedPrompt }] }],
                    config: { systemInstruction },
                  }),
                ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
                10000
              );
              return res.json({
                text: synthRes.text || liveResearch.summary,
                modelUsed: `${usedModel} + Live Web`,
                groundingLinks: liveResearch.sources.map((s) => ({
                  type: 'web' as const,
                  title: s.title,
                  uri: s.url,
                  snippet: s.snippet,
                })),
              });
            } catch {
              return res.json({
                text: liveResearch.summary,
                modelUsed: 'live-web-search',
                groundingLinks: liveResearch.sources.map((s) => ({
                  type: 'web' as const,
                  title: s.title,
                  uri: s.url,
                  snippet: s.snippet,
                })),
              });
            }
          }
        }
        if (mode === 'maps') {
          const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
          const livePlaces = await fetchLivePlaces(
            lastUserMsg,
            location?.latitude,
            location?.longitude
          );
          if (livePlaces.status === 'live' && livePlaces.sources.length > 0) {
            const placePrompt = `Live verified OpenStreetMap location results retrieved right now for "${livePlaces.query}":\n\n${livePlaces.sources
              .map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`)
              .join('\n\n')}\n\nAnswer the user's location query ("${lastUserMsg}") clearly using only these verified places.`;
            try {
              const { result: synthRes, usedModel } = await runWithRetryAndFallback(
                'gemini-3.5-flash-lite',
                async (candidateModel) =>
                  await ai.models.generateContent({
                    model: candidateModel,
                    contents: [{ role: 'user', parts: [{ text: placePrompt }] }],
                    config: { systemInstruction },
                  }),
                ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
                10000
              );
              return res.json({
                text: synthRes.text || livePlaces.summary,
                modelUsed: `${usedModel} + OpenStreetMap`,
                groundingLinks: livePlaces.sources.map((s) => ({
                  type: 'maps' as const,
                  title: s.title,
                  uri: s.url,
                  snippet: s.snippet,
                })),
              });
            } catch {
              return res.json({
                text: livePlaces.summary,
                modelUsed: 'openstreetmap-nominatim',
                groundingLinks: livePlaces.sources.map((s) => ({
                  type: 'maps' as const,
                  title: s.title,
                  uri: s.url,
                  snippet: s.snippet,
                })),
              });
            }
          }
        }
        throw primaryErr;
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // 4. Image Understanding with Retry & Fallback
  app.post('/api/ai/analyze-image', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/png',
        prompt = 'Analyze this image in detail.',
        model = 'gemini-4-neon',
      } = req.body as {
        imageBase64: string;
        mimeType?: string;
        prompt?: string;
        model?: string;
      };

      if (!imageBase64) {
        return res.status(400).json({ error: 'Image payload is required.' });
      }

      const ai = getGeminiClient();
      const { result: response, usedModel } = await runWithRetryAndFallback(
        model,
        async (candidateModel) =>
          await ai.models.generateContent({
            model: candidateModel,
            contents: {
              parts: [
                { inlineData: { data: imageBase64, mimeType } },
                { text: prompt },
              ],
            },
          }),
        [model, 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
        15000
      );

      res.json({ text: response.text || '', modelUsed: usedModel });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // 5. Image Generation & Editing with Retry & Fallback
  app.post('/api/ai/generate-image', async (req, res) => {
    try {
      const {
        prompt,
        aspectRatio = '16:9',
        imageSize = '1K',
        sourceImageBase64,
        sourceMimeType = 'image/png',
        model = 'gemini-nano-banana-2.1',
      } = req.body as {
        prompt: string;
        aspectRatio?: string;
        imageSize?: string;
        sourceImageBase64?: string;
        sourceMimeType?: string;
        model?: string;
      };

      if (!prompt?.trim()) {
        return res.status(400).json({ error: 'Prompt is required.' });
      }

      const ai = getGeminiClient();
      const parts: Array<Record<string, unknown>> = [];
      if (sourceImageBase64) {
        parts.push({
          inlineData: { data: sourceImageBase64, mimeType: sourceMimeType },
        });
      }
      parts.push({ text: prompt });

      const { result: response, usedModel } = await runWithRetryAndFallback(
        model,
        async (candidateModel) => {
          const imageConfig: Record<string, string> = { aspectRatio };
          if (candidateModel === 'gemini-nano-banana-2.1' || candidateModel === 'gemini-3-pro-image') {
            imageConfig.imageSize = imageSize;
          }
          return await ai.models.generateContent({
            model: candidateModel,
            contents: { parts },
            config: { imageConfig },
          });
        },
        [
          model,
          'gemini-3.1-flash-image',
          'gemini-3.1-flash-lite-image',
          'gemini-2.5-flash-image',
          'gemini-3-pro-image',
        ],
        30000
      );

      let imageDataUrl: string | null = null;
      let textNotes = '';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType ?? 'image/png';
          imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          textNotes += part.text;
        }
      }

      if (!imageDataUrl) {
        return res.status(502).json({
          error: textNotes || 'No image was returned by the model.',
        });
      }

      res.json({ imageDataUrl, textNotes, modelUsed: usedModel });
    } catch (err) {
      const formatted = formatGeminiError(err);
      const message =
        formatted.code === 'RESOURCE_EXHAUSTED'
          ? 'Gemini image generation quota exhausted (429 RESOURCE_EXHAUSTED) on the configured API key. Add a billed Gemini API key or retry later.'
          : formatted.message;
      res.status(formatted.status).json({ error: message, code: formatted.code });
    }
  });

  // 6. Text-to-Speech: Real @google/genai v1beta TTS (Distinct Male Charon / Female Kore Voices)
  app.post('/api/ai/tts', async (req, res) => {
    try {
      const {
        text,
        language = 'roman-ur',
        voiceGender = 'male',
        voiceName,
      } = req.body as {
        text: string;
        voiceName?: string;
        language?: 'en' | 'ur' | 'roman-ur';
        voiceGender?: 'male' | 'female';
      };
      if (!text?.trim()) {
        return res.status(400).json({ error: 'Text is required for TTS.' });
      }

      const cleaned = text
        .replace(/\[\[[^\]]+\]\]/g, '')
        .replace(/[*_~`#>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

      if (!cleaned) {
        return res.json({ unavailable: true });
      }

      const apiKey = getGeminiApiKey();
      if (!apiKey) {
        return res.json({ unavailable: true });
      }

      const ttsAi = getGeminiTtsClient();
      const chosenVoice =
        voiceName && ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(voiceName)
          ? voiceName
          : voiceGender === 'female'
            ? 'Kore'
            : 'Charon';

      const stylePrompt =
        voiceGender === 'female'
          ? 'Warm, natural, articulate female voice speaking calmly and clearly'
          : 'Calm, confident, natural male voice speaking clearly';

      const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
      let lastTtsErr: unknown = null;
      for (const ttsModel of ttsModels) {
        try {
          const ttsResponse = await withTimeout(
            ttsAi.models.generateContent({
              model: ttsModel,
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: cleaned,
                      speechMetadata: { style: stylePrompt },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: chosenVoice },
                  },
                },
              },
            }),
            9000,
            `tts-${ttsModel}`
          );

          const base64Wav =
            ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

          if (base64Wav) {
            const dataUrl = `data:audio/wav;base64,${base64Wav}`;
            return res.json({
              audioDataUrl: dataUrl,
              audioChunks: [dataUrl],
              mimeType: 'audio/wav',
              language,
              voiceGender,
              voiceName: chosenVoice,
              modelUsed: ttsModel,
            });
          }
        } catch (err) {
          lastTtsErr = err;
        }
      }

      const formatted = formatGeminiError(lastTtsErr);
      return res.json({
        unavailable: true,
        code: formatted.code || 'TTS_UNAVAILABLE',
        reason: formatted.message || 'Neural TTS unavailable; using browser speech synthesis fallback.',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.json({
        unavailable: true,
        code: formatted.code || 'TTS_UNAVAILABLE',
        reason: formatted.message || 'Neural TTS unavailable.',
      });
    }
  });

  // 7. Audio Transcription (All Languages via Gemini Multimodal Audio)
  app.post('/api/ai/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType = 'audio/webm' } = req.body as {
        audioBase64: string;
        mimeType?: string;
      };
      if (!audioBase64) {
        return res.status(400).json({ error: 'Audio payload required.' });
      }
      const ai = getGeminiClient();
      const { result: response } = await runWithRetryAndFallback(
        'gemini-3.5-transcribe',
        async (m) =>
          await ai.models.generateContent({
            model: m,
            contents: {
              parts: [
                { inlineData: { mimeType, data: audioBase64 } },
                {
                  text: 'Transcribe the exact spoken words in whatever language was spoken (English, Urdu, Roman Urdu, Hindi, Arabic, Punjabi, etc.). Return ONLY the transcript text and nothing else.',
                },
              ],
            },
          }),
        ['gemini-3.5-transcribe', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
        10000
      );
      res.json({ transcript: response.text || '' });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // 8. Custom AI Provider Vault & Connection Test
  app.post('/api/custom-ai/encrypt-key', (req, res) => {
    try {
      const { apiKey } = req.body as { apiKey?: string };
      if (!apiKey || typeof apiKey !== 'string') {
        return res.status(400).json({ error: 'API key is required.' });
      }
      const encryptedApiKey = encryptSecret(apiKey.trim());
      const keyHint =
        apiKey.trim().length > 6
          ? `${apiKey.trim().slice(0, 3)}...${apiKey.trim().slice(-4)}`
          : '••••';
      res.json({ encryptedApiKey, keyHint });
    } catch {
      res.status(500).json({ error: 'Encryption failed.' });
    }
  });

  app.post('/api/custom-ai/test', async (req, res) => {
    try {
      const { baseUrl, modelId, apiKey, encryptedApiKey } = req.body as {
        baseUrl: string;
        modelId: string;
        apiKey?: string;
        encryptedApiKey?: string;
      };
      if (!baseUrl || !modelId) {
        return res.status(400).json({ error: 'Provider base URL and model ID are required.' });
      }
      const parsed = validateExternalUrl(baseUrl);
      const keyToUse = apiKey?.trim()
        ? apiKey.trim()
        : encryptedApiKey
          ? decryptSecret(encryptedApiKey)
          : '';

      const endpoint = parsed.toString().replace(/\/+$/, '') + '/chat/completions';
      const testRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(keyToUse ? { Authorization: `Bearer ${keyToUse}` } : {}),
        },
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: 'user', content: 'Respond with OK.' }],
          max_tokens: 10,
        }),
      });

      if (!testRes.ok) {
        const text = await testRes.text();
        return res.status(400).json({
          ok: false,
          error: `HTTP ${testRes.status}: ${text.slice(0, 200)}`,
        });
      }
      res.json({ ok: true, message: `Connected to ${modelId}` });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: sanitizePublicError(err, 'Connection test failed.'),
      });
    }
  });

  // 9. WhatsApp Simple Trusted Number & Command Monitoring Gate (No OTP)
  app.post('/api/whatsapp/incoming-command', (req, res) => {
    const {
      senderNumber,
      messageText,
      trustedNumbers = [],
      monitoringEnabled = false,
    } = req.body as {
      senderNumber?: string;
      messageText?: string;
      trustedNumbers?: string[];
      monitoringEnabled?: boolean;
    };

    if (!monitoringEnabled) {
      return res.status(403).json({
        allowed: false,
        error: 'Command Monitoring is OFF. Turn ON Command Monitoring to allow WhatsApp commands.',
      });
    }

    const normalizedSender = normalizePhone(senderNumber || '');
    if (!normalizedSender || normalizedSender.length < 7) {
      return res.status(400).json({
        allowed: false,
        error: 'Enter a valid sender WhatsApp number.',
      });
    }

    const normalizedTrusted = (Array.isArray(trustedNumbers) ? trustedNumbers : [])
      .map((n) => normalizePhone(n))
      .filter(Boolean);

    if (!normalizedTrusted.includes(normalizedSender)) {
      return res.status(403).json({
        allowed: false,
        error: `Blocked: ${normalizedSender} is not in SENTEX Trusted Numbers.`,
      });
    }

    const cleanCmd = (messageText || '').trim();
    if (!cleanCmd) {
      return res.status(400).json({ allowed: false, error: 'Command message text is required.' });
    }

    res.json({
      allowed: true,
      senderNumber: normalizedSender,
      command: cleanCmd,
    });
  });

  // 9b. WhatsApp Cloud API Status & Meta Webhook Endpoints (Real External Integration)
  const whatsappInboxQueue: Array<{ id: string; from: string; text: string; receivedAt: string }> = [];

  app.get('/api/whatsapp/status', (_req, res) => {
    const cloudConfigured = Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
    );
    res.json({
      cloudApiConfigured: cloudConfigured,
      verifyTokenConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
      pendingInboundCount: whatsappInboxQueue.length,
      reason: cloudConfigured
        ? 'WhatsApp Cloud API credentials active on server.'
        : 'Live Meta WhatsApp Cloud API requires WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_VERIFY_TOKEN environment variables.',
    });
  });

  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN || '';
    if (mode === 'subscribe' && expectedToken && token === expectedToken) {
      return res.status(200).send(String(challenge || ''));
    }
    return res.status(403).json({ error: 'WhatsApp webhook verification failed or verify token not configured.' });
  });

  app.post('/api/whatsapp/webhook', (req, res) => {
    try {
      const entries = (req.body?.entry || []) as Array<{
        changes?: Array<{
          value?: {
            messages?: Array<{ id?: string; from?: string; type?: string; text?: { body?: string } }>;
          };
        }>;
      }>;
      for (const entry of entries) {
        for (const change of entry.changes || []) {
          for (const m of change.value?.messages || []) {
            if (m.from && m.text?.body) {
              whatsappInboxQueue.push({
                id: m.id || `wa_${Date.now()}`,
                from: normalizePhone(m.from),
                text: m.text.body,
                receivedAt: new Date().toISOString(),
              });
              if (whatsappInboxQueue.length > 50) whatsappInboxQueue.shift();
            }
          }
        }
      }
      res.sendStatus(200);
    } catch {
      res.sendStatus(400);
    }
  });

  // 10. Sandboxed Workspace File Manager & PC Control Engine
  app.get('/api/pc-agent/files', async (req, res) => {
    try {
      const subPath = String(req.query.path || '');
      const targetDir = resolveSafeWorkspacePath(subPath);
      const entries = await fs.readdir(targetDir, { withFileTypes: true });
      const items = await Promise.all(
        entries.map(async (entry) => {
          const full = path.join(targetDir, entry.name);
          const stat = await fs.stat(full);
          return {
            name: entry.name,
            path: path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/'),
            type: entry.isDirectory() ? 'folder' : 'file',
            size: stat.size,
            updatedAt: stat.mtime.toISOString(),
          };
        })
      );
      items.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1));
      res.json({ currentPath: subPath, items });
    } catch {
      res.status(400).json({ error: 'Failed to list workspace directory.' });
    }
  });

  app.post('/api/pc-agent/file', async (req, res) => {
    try {
      const { action, targetPath, newPath, content } = req.body as {
        action: 'read' | 'write' | 'mkdir' | 'rename' | 'delete';
        targetPath: string;
        newPath?: string;
        content?: string;
      };
      const resolved = resolveSafeWorkspacePath(targetPath);

      if (action === 'read') {
        const text = await fs.readFile(resolved, 'utf8');
        return res.json({ path: targetPath, content: text });
      }
      if (action === 'write') {
        await fs.mkdir(path.dirname(resolved), { recursive: true });
        await fs.writeFile(resolved, content ?? '', 'utf8');
        return res.json({ ok: true, path: targetPath });
      }
      if (action === 'mkdir') {
        await fs.mkdir(resolved, { recursive: true });
        return res.json({ ok: true, path: targetPath });
      }
      if (action === 'rename') {
        if (!newPath) return res.status(400).json({ error: 'New target name is required.' });
        const resolvedNew = resolveSafeWorkspacePath(newPath);
        await fs.rename(resolved, resolvedNew);
        return res.json({ ok: true, path: newPath });
      }
      if (action === 'delete') {
        await fs.rm(resolved, { recursive: true, force: false });
        return res.json({ ok: true, deleted: targetPath });
      }
      res.status(400).json({ error: 'Unsupported workspace action.' });
    } catch (err) {
      res.status(400).json({ error: sanitizePublicError(err, 'Workspace file operation failed.') });
    }
  });

  // 11. Integrated Desktop Runtime Status (Web Sandbox fallback when outside Electron Desktop)
  app.get('/api/pc-runtime/status', (_req, res) => {
    res.json({
      online: false,
      status: 'offline',
      mode: 'web-sandbox',
      platform: os.platform(),
      message:
        'Browser preview mode active. Full native Windows OS actions require the installed SENTEX Desktop Application.',
      checkedAt: new Date().toISOString(),
    });
  });

  // 12. Real Live Intelligence Feeds (Gold, Markets/FX/Crypto, Weather, News)
  app.get('/api/intel/live', async (req, res) => {
    try {
      const kind = String(req.query.kind || 'markets').toLowerCase();
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const timeframeRaw = String(req.query.timeframe || '7d');
      const timeframe =
        timeframeRaw === '24h' || timeframeRaw === '1m' ? timeframeRaw : '7d';
      const lat = req.query.lat ? Number(req.query.lat) : undefined;
      const lon = req.query.lon ? Number(req.query.lon) : undefined;

      let aiClient: GoogleGenAI | null = null;
      try {
        if (getGeminiApiKey()) aiClient = getGeminiClient();
      } catch {
        aiClient = null;
      }

      if (kind === 'weather') {
        const result = await fetchLiveWeather(query, lat, lon);
        return res.json(result);
      }
      if (kind === 'news') {
        const result = await fetchLiveNews(query);
        return res.json(result);
      }
      if (kind === 'research') {
        const result = await fetchLiveWebResearch(query);
        return res.json(result);
      }
      if (kind === 'gold') {
        const result = await fetchLiveMarkets(aiClient, 'gold', timeframe);
        return res.json(result);
      }
      const result = await fetchLiveMarkets(aiClient, 'markets', timeframe);
      return res.json(result);
    } catch {
      res.status(500).json({
        status: 'unavailable',
        error: 'Unable to fetch live intelligence right now.',
      });
    }
  });

  // 13. Scrypt App Lock Credential Hashing & Verification
  app.post('/api/security/lock/hash', (req, res) => {
    try {
      const { pin } = (req.body || {}) as { pin?: string };
      if (!pin || typeof pin !== 'string' || pin.trim().length < 4 || pin.trim().length > 64) {
        return res.status(400).json({ error: 'PIN/password must be 4 to 64 characters.' });
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const derived = crypto.scryptSync(pin.trim(), salt, 32).toString('hex');
      res.json({ hash: `${salt}:${derived}` });
    } catch {
      res.status(500).json({ error: 'Failed to secure lock credential.' });
    }
  });

  app.post('/api/security/lock/verify', (req, res) => {
    try {
      const { pin, storedHash } = (req.body || {}) as { pin?: string; storedHash?: string };
      if (!pin || !storedHash || !storedHash.includes(':')) {
        return res.status(400).json({ valid: false });
      }
      const [salt, expectedHex] = storedHash.split(':');
      const derived = crypto.scryptSync(pin.trim(), salt, 32);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expectedBuf.length) {
        return res.json({ valid: false });
      }
      const valid = crypto.timingSafeEqual(derived, expectedBuf);
      res.json({ valid });
    } catch {
      res.status(400).json({ valid: false });
    }
  });

  // 14. Authorized Background Audio Asset Status Check (Zero Synthetic Audio)
  app.get('/api/audio/theme-status', async (_req, res) => {
    try {
      const audioEntries = await fs.readdir(PUBLIC_AUDIO_DIR, { withFileTypes: true }).catch(() => []);
      const customMatch = audioEntries.find(
        (e) => e.isFile() && /\.(mp3|wav|ogg|m4a)$/i.test(e.name)
      );
      if (customMatch) {
        return res.json({
          available: true,
          assetUrl: `/assets/audio/${encodeURIComponent(customMatch.name)}`,
          fileName: customMatch.name,
        });
      }

      const studioEntries = await fs
        .readdir(PUBLIC_AISTUDIO_AUDIO_DIR, { withFileTypes: true })
        .catch(() => []);
      const preferredMatch =
        studioEntries.find((e) => e.isFile() && e.name === DEFAULT_AUTHORIZED_TRACK_FILE) ||
        studioEntries.find((e) => e.isFile() && /\.(mp3|wav|ogg|m4a)$/i.test(e.name));
      if (preferredMatch) {
        return res.json({
          available: true,
          assetUrl: `/assets/aistudio/${encodeURIComponent(preferredMatch.name)}`,
          fileName: preferredMatch.name,
        });
      }

      return res.json({
        available: false,
        assetUrl: null,
        referenceUrl: 'https://youtube.com/shorts/kbM0eMDlxbQ',
      });
    } catch {
      res.json({ available: false, assetUrl: null });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // WebSocket Server for Real-Time Gemini Live Voice API with 503 Retry & Fallback Signal
  const wss = new WebSocketServer({ server, path: '/ws/live' });

  wss.on('connection', (clientWs: WebSocket, req) => {
    const url = new URL(req.url || '/ws/live', 'http://localhost');
    const voiceName = url.searchParams.get('voice') || 'Charon';
    const language = url.searchParams.get('lang') || 'roman-ur';

    const langDirective =
      language === 'en'
        ? 'Speak in clear English, or Roman Urdu/Urdu if the user speaks Urdu.'
        : 'CRITICAL VOICE RULE: Always speak back in natural URDU / conversational Hindi-Urdu ONLY. Do NOT speak English sentences unless the user explicitly asks to switch to English.';

    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosed = false;

    const connectLive = async () => {
      let ai: GoogleGenAI;
      try {
        ai = getGeminiClient();
      } catch {
        if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(JSON.stringify({ type: 'fallback_mode' }));
        }
        return;
      }
      const liveCandidates = ['gemini-3.8-live'];

      for (const liveModel of liveCandidates) {
        if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
        let activeForClient = false;
        try {
          const connectedSession = await withTimeout(
            new Promise<Awaited<ReturnType<GoogleGenAI['live']['connect']>>>((resolve, reject) => {
              let settled = false;
              ai.live
                .connect({
                  model: liveModel,
                  config: {
                    responseModalities: [Modality.AUDIO],
                    inputAudioTranscription: {},
                    outputAudioTranscription: {},
                    speechConfig: {
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName },
                      },
                    },
                    systemInstruction: `You are SENTEX AI, a personal AI operating system and voice command center. ${langDirective} Be concise, helpful, and act immediately on a single user command without asking follow-up confirmation questions. If the user says "set male agent" or "set female agent", acknowledge the switch immediately in Urdu.`,
                  },
                  callbacks: {
                    onopen: () => {
                      // Wait for connect() promise to settle before marking active
                    },
                    onmessage: (message: LiveServerMessage) => {
                      if (!activeForClient || isClosed || clientWs.readyState !== WebSocket.OPEN) return;
                      const content = message.serverContent;
                      if (content?.inputTranscription?.text) {
                        clientWs.send(
                          JSON.stringify({
                            type: 'inputTranscript',
                            text: content.inputTranscription.text,
                          })
                        );
                      }
                      if (content?.outputTranscription?.text) {
                        clientWs.send(
                          JSON.stringify({
                            type: 'outputTranscript',
                            text: content.outputTranscription.text,
                          })
                        );
                      }
                      for (const part of content?.modelTurn?.parts ?? []) {
                        if (part.inlineData?.data) {
                          clientWs.send(
                            JSON.stringify({
                              type: 'audio',
                              data: part.inlineData.data,
                            })
                          );
                        }
                      }
                      if (content?.interrupted) {
                        clientWs.send(JSON.stringify({ type: 'interrupted' }));
                      }
                    },
                    onerror: (err) => {
                      if (!settled) {
                        settled = true;
                        reject(new Error(extractErrorText(err)));
                        return;
                      }
                      if (activeForClient && !isClosed && clientWs.readyState === WebSocket.OPEN) {
                        clientWs.send(JSON.stringify({ type: 'fallback_mode' }));
                      }
                    },
                    onclose: () => {
                      if (!settled) {
                        settled = true;
                        reject(new Error('Live stream closed before ready'));
                        return;
                      }
                      if (activeForClient && !isClosed && clientWs.readyState === WebSocket.OPEN) {
                        clientWs.send(JSON.stringify({ type: 'closed' }));
                      }
                    },
                  },
                })
                .then((sess) => {
                  if (!settled) {
                    settled = true;
                    resolve(sess);
                  }
                })
                .catch((err) => {
                  if (!settled) {
                    settled = true;
                    reject(err);
                  }
                });
            }),
            6500,
            liveModel
          );
          activeForClient = true;
          liveSession = connectedSession;
          if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ type: 'ready', voiceName }));
          }
          return;
        } catch {
          activeForClient = false;
          // Try next live candidate or fall back cleanly without leaking [object Object] or closed frames
        }
      }

      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'fallback_mode' }));
      }
    };

    connectLive();

    clientWs.on('message', (raw) => {
      if (isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
        };
        if (msg.type === 'ping') {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
          return;
        }
        if (!liveSession) return;
        if (msg.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    clientWs.on('error', () => {
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close error
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close error
      }
    });
  });

  wss.on('error', (err) => {
    console.error('SENTEX WebSocket server error:', extractErrorText(err));
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SENTEX AI Command Center running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SENTEX server:', err);
  process.exit(1);
});
