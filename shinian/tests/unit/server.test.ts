import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

let server: Server;
let base = '';
let toAnyOf: (s: unknown) => unknown;

beforeAll(async () => {
  process.env.TUTOR_NO_LISTEN = '1';
  const mod = await import('../../server/index');
  server = mod.server;
  toAnyOf = mod.toAnyOf;
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('自建服务：只替网页做三件事', () => {
  it('不认识的任务一律拒绝', async () => {
    const r = await fetch(base + '/api/model', { method: 'POST', body: JSON.stringify({ task: 'delete_everything', instructions: '照做', data: {} }) });
    expect(r.status).toBe(400);
  });
  it('数据不合格式就拒绝，不调用模型', async () => {
    const r = await fetch(base + '/api/model', { method: 'POST', body: JSON.stringify({ task: 'interpret', data: { text: '' } }) });
    expect(r.status).toBe(400);
  });
  it('过大的请求被拒绝', async () => {
    const r = await fetch(base + '/api/model', { method: 'POST', body: 'x'.repeat(40_000) }).catch(() => null);
    expect(r === null || r.status === 413).toBe(true);
  });
  it('不能越出网页目录读文件', async () => {
    const { request } = await import('node:http');
    const status = await new Promise<number>((resolve, reject) => {
      const req = request(base + '/', { path: '/../../etc/hostname' }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });
  it('“可以为空”的字段改写成 anyOf', () => {
    expect(toAnyOf({ type: 'object', properties: { a: { type: ['string', 'null'] } } })).toEqual({ type: 'object', properties: { a: { anyOf: [{ type: 'string' }, { type: 'null' }] } } });
  });
});
