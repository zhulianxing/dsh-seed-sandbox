# DSH MCP server — stdio transport
# Glama requires: server must start and answer MCP introspection.
FROM node:22-alpine

WORKDIR /app

# Zero npm dependencies: only the single-file server + manifest.
COPY package.json ./
COPY mcp-server.js ./

RUN chmod +x mcp-server.js

ENV NODE_ENV=production

# stdio MCP server: reads JSON-RPC from stdin, writes to stdout.
ENTRYPOINT ["node", "mcp-server.js"]
