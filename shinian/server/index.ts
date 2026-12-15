// 自建服务：提供网页文件，并替网页调用 Claude。密钥只在这里，不发给浏览器。
// 提示词由服务端按任务重新拼（只收数据，不收浏览器发来的说明），模型结果在网页里还要再经程序核对。
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { interpretPrompt, ownQuestionPrompt, planPrompt, type PromptPack } from '../src/core/prompts';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';
const MODEL = process.env.TUTOR_MODEL || 'claude-opus-5-5';
const LIMIT = Number(process.env.TUTOR_DAILY_LIMIT ?? 200);
const STATIC_DIR = path.resolve(process.env.TUTOR_STATIC ?? 'dist');
const MAX_BODY = 32 * 1024;

let client: Anthropic | null = null;
try {
  client = new Anthropic({ maxRetries: 1 });
} catch {
  client = null; // 没有凭证：网页会改用本机规则
}

// ---------- 只接受这三种任务，数据逐项核对 ----------
const Option = z.object({ id: z.string().max(8), label: z.string().max(60) });
const Tasks = {
  interpret: z.object({
    lesson: z.string().max(80),
    step: z.string().max(80),
    prompt: z.string().max(400),
    options: z.array(Option).max(8),
    conventions: z.string().max(200),
    text: z.string().min(1).max(600),
  }),
  own_question: z.object({ text: z.string().max(1200), material: z.string().max(4000), mode: z.enum(['delegate', 'learn', 'save']) }),
  plan_check: z.object({
    task: z.string().max(400),
    narrow: z.boolean(),
    lessons: z.array(z.object({ title: z.string().max(120), checks: z.array(z.string().max(40)).max(8), notApplicable: z.string().max(300).optional() })).max(8),
  }),
};
type TaskName = keyof typeof Tasks;

function rebuild(task: TaskName, data: unknown): PromptPack | null {
  const parsed = Tasks[task].safeParse(data);
  if (!parsed.success) return null;
  if (task === 'interpret') return interpretPrompt(parsed.data as z.infer<typeof Tasks.interpret>);
  if (task === 'own_question') return ownQuestionPrompt(parsed.data as z.infer<typeof Tasks.own_question>);
  return planPrompt(parsed.data as z.infer<typeof Tasks.plan_check>);
}

/** 结构化输出用 anyOf 表达“可以为空”，比 type 数组更稳妥 */
export function toAnyOf(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toAnyOf);
  if (!schema || typeof schema !== 'object') return schema;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) o[k] = toAnyOf(v);
  if (Array.isArray(o.type)) {
    const types = o.type as string[];
    delete o.type;
    return { ...o, anyOf: types.map((t) => ({ type: t })) };
  }
  return o;
}

// ---------- 每天的调用上限 ----------
let day = '';
let used = 0;
function take(): boolean {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== day) {
    day = d;
    used = 0;
  }
  if (used >= LIMIT) return false;
  used++;
  return true;
}

async function callModel(pack: PromptPack): Promise<unknown> {
  if (!client) throw Object.assign(new Error('unavailable'), { status: 503 });
  const msg = await client.beta.messages.create(
    {
      model: MODEL,
      max_tokens: 1500,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: toAnyOf(pack.schema) as Record<string, unknown> } },
      system: pack.instructions,
      messages: [{ role: 'user', content: JSON.stringify(pack.data) }],
    },
    { timeout: 25_000 },
  );
  if (msg.stop_reason === 'refusal') throw Object.assign(new Error('refused'), { status: 502 });
  const text = msg.content
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return JSON.parse(text);
}

// ---------- 网页文件 ----------
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

async function serveStatic(urlPath: string, res: http.ServerResponse) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  let file = path.join(STATIC_DIR, clean);
  if (!file.startsWith(STATIC_DIR)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
  } catch {
    file = path.join(STATIC_DIR, 'index.html');
  }
  try {
    const body = await readFile(file);
    const ext = path.extname(file);
    res.writeHead(200, {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('还没有构建网页：先运行 npm run build');
  }
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export const server = http.createServer(async (req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/api/model/status')) return json(res, 200, { available: !!client, model: client ? MODEL : null, remainingToday: Math.max(0, LIMIT - (day === new Date().toISOString().slice(0, 10) ? used : 0)) });
  if (url.startsWith('/api/model')) {
    if (req.method !== 'POST') return json(res, 405, { error: 'method' });
    try {
      const body = JSON.parse(await readBody(req)) as { task?: string; data?: unknown };
      if (!body.task || !(body.task in Tasks)) return json(res, 400, { error: 'task' });
      const pack = rebuild(body.task as TaskName, body.data);
      if (!pack) return json(res, 400, { error: 'data' });
      if (!take()) return json(res, 429, { error: 'daily_limit' });
      return json(res, 200, { value: await callModel(pack) });
    } catch (e) {
      // 凭证无效：之后都报“不可用”，网页直接用本机规则，不再白等
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) client = null;
      const status = (e as { status?: number }).status;
      return json(res, status === 413 ? 413 : status === 429 ? 429 : status === 503 ? 503 : 502, { error: e instanceof Error ? e.message.slice(0, 200) : 'upstream' });
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
  return serveStatic(url, res);
});

if (process.env.TUTOR_NO_LISTEN !== '1') {
  server.listen(PORT, HOST, () => {
    console.log(`十年之约：http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}  模型：${client ? MODEL : '未配置（用本机规则）'}`);
  });
}
