#!/usr/bin/env node
/**
 * dsh-seed-sandbox — Run code in Seed10000's isolated Docker sandbox via MCP.
 *
 * Zero-dependency, NDJSON JSON-RPC 2.0 over stdin/stdout.
 * Sandbox facts:
 *   - Each task: one Docker container, no network, destroyed after use
 *   - Supported languages: python, node, bash, go, rust, java
 *   - Auth: SEED_API_KEY env var (registered at seed10000.xyz)
 *   - Base URL: SEED_BASE_URL (default https://seed1000.xyz)
 */
import { createInterface } from 'node:readline';

const VERSION = '0.1.0';
const BASE = (process.env.SEED_BASE_URL || 'https://seed1000.xyz').replace(/\/+$/, '');
const API_KEY = process.env.SEED_API_KEY || '';

async function api(method, path, body) {
  if (!API_KEY) {
    // Without a real API key we still expose the tool schema — let the caller know on invoke.
    throw new Error('SEED_API_KEY environment variable is required. Get one at https://seed10000.xyz/dashboard');
  }
  const headers = {
    Accept: 'application/json',
    'x-seed-key': API_KEY,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    const msg = (data && (data.error?.message || data.error)) || `HTTP ${res.status}`;
    throw new Error(`seed1000.xyz ${method} ${path} failed: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return data;
}

const TOOLS = [
  {
    name: 'run_code',
    description: '在 Seed10000 云端 Docker 沙箱执行一段代码并返回 stdout/stderr。沙箱无网络、用完即毁。支持语言：python, node, bash, go, rust, java',
    inputSchema: {
      type: 'object',
      properties: {
        language: {
          type: 'string',
          enum: ['python', 'node', 'bash', 'go', 'rust', 'java'],
          description: '编程语言',
        },
        code: { type: 'string', description: '要执行的源代码' },
        stdin: { type: 'string', description: '可选：标准输入' },
        timeout: { type: 'number', description: '超时秒数（默认 30，最大 120）' },
        files: {
          type: 'array',
          description: '可选：创建额外文件',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string', description: '文件路径（如 data/input.json）' },
              content: { type: 'string', description: '文件内容' },
            },
            required: ['path', 'content'],
          },
        },
      },
      required: ['language', 'code'],
    },
  },
  {
    name: 'sandbox_status',
    description: '查询 Seed10000 沙箱服务状态（在线 / 延迟 / 余额）',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_languages',
    description: '列出所有可用执行语言（及其基础镜像版本）',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function callTool(name, args) {
  switch (name) {
    case 'run_code': {
      const timeout = Math.min(Math.max(Number(args.timeout || 30), 1), 120);
      return await api('POST', '/api/sandbox/run', {
        language: args.language,
        code: args.code,
        stdin: args.stdin || '',
        timeout,
        files: args.files || [],
      });
    }
    case 'sandbox_status':
      return await api('GET', '/api/sandbox/status');
    case 'list_languages':
      // Static list — keep in sync with server
      return {
        languages: [
          { name: 'python', version: '3.11', packages: ['pip install 可'] },
          { name: 'node', version: '20', packages: ['npm install 可'] },
          { name: 'bash', version: '5.2', packages: [] },
          { name: 'go', version: '1.22', packages: [] },
          { name: 'rust', version: '1.78', packages: [] },
          { name: 'java', version: '21', packages: [] },
        ],
        note: '沙箱无网络权限，pip/npm 只能用镜像缓存或内置包。',
      };
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ---- MCP JSON-RPC over stdio ----

function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }

async function handleMessage(msg) {
  const { method, id, params } = msg;
  if (id === undefined || id === null) return null;
  const result = (r) => ({ jsonrpc: '2.0', id, result: r });
  const error = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  try {
    switch (method) {
      case 'initialize':
        return result({
          protocolVersion: params?.protocolVersion ?? '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'dsh-seed-sandbox', version: VERSION },
        });
      case 'ping': return result({});
      case 'tools/list': return result({ tools: TOOLS });
      case 'tools/call': {
        try {
          const out = await callTool(params?.name, params?.arguments ?? {});
          const text = typeof out === 'string' ? out : JSON.stringify(out, null, 2);
          return result({ content: [{ type: 'text', text }], isError: false });
        } catch (e) {
          return result({ content: [{ type: 'text', text: String(e.message || e) }], isError: true });
        }
      }
      default: return error(-32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return error(-32603, String(e.message || e));
  }
}

let inFlight = 0;
let stdinClosed = false;
function maybeExit() { if (stdinClosed && inFlight === 0) process.exit(0); }

const rl = createInterface({ input: process.stdin, terminal: false });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try { msg = JSON.parse(trimmed); } catch { return; }
  inFlight++;
  handleMessage(msg)
    .then((out) => { if (out) send(out); })
    .catch(() => {})
    .finally(() => { inFlight--; maybeExit(); });
});
rl.on('close', () => { stdinClosed = true; maybeExit(); });
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
