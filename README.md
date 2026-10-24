# dsh-seed-sandbox

> Run code in Seed10000's isolated Docker sandbox via MCP.

一个零依赖、单文件的 Node MCP server，让任何 AI agent（Cline / Claude Code / DSH / 任何支持 MCP 的客户端）通过工具调用在 **隔离 Docker 沙箱** 里执行代码。

## Tools（3 个）

| Tool | What it does |
|---|---|
| `run_code(language, code, stdin?, timeout?, files?)` | 执行代码并返回 stdout/stderr。支持 python / node / bash / go / rust / java。 |
| `sandbox_status()` | 查询沙箱服务状态。 |
| `list_languages()` | 列出所有可用语言及版本。 |

## 沙箱安全

- 每个任务：独立 Docker 容器
- 无网络权限（`--network=none`）
- 用完即毁（容器在任务结束后 5 秒内销毁）
- AI 写 `rm -rf /` 也不会影响宿主机

## 快速上手

```bash
# 1. npm 安装（发布后可用）
npm install -g dsh-seed-sandbox

# 或直接运行
git clone https://github.com/zhulianxing/dsh-seed-sandbox
cd dsh-seed-sandbox
chmod +x mcp-server.js

# 2. 设置 API key
export SEED_API_KEY="sk_seed_your_key"   # 从 seed10000.xyz/dashboard 获取
export SEED_BASE_URL="https://seed1000.xyz"  # 可选，默认这个

# 3. 本地测试
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}\n' | node mcp-server.js
```

## 客户端配置

```json
{
  "mcpServers": {
    "seed-sandbox": {
      "command": "npx",
      "args": ["dsh-seed-sandbox"],
      "env": {
        "SEED_API_KEY": "sk_seed_your_key"
      }
    }
  }
}
```

## 典型场景

- **AI 写代码 + 自动跑**：Agent 写了一个 Python 脚本 → 调用 `run_code("python", code)` → 拿到 stdout → 决定是否修复
- **多文件项目测试**：通过 `files` 参数传入 project.json + 源码文件 → 沙箱里跑 `npm test`
- **快速原型验证**：不碰本地环境，直接让 AI 在云端容器里试 idea

## 定价

> 接入 Seed10000 按量计费，无额外 MCP 服务费。注册送免费试用金。

---
**Requires**: Node 18+ (zero npm dependencies) | **Network**: Calls `seed1000.xyz/api/*`
