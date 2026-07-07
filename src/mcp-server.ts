import { createRequire } from 'module';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { search } from './snu-client.js';
import { SnuApiError } from './types.js';

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

const server = new Server(
  { name: 'snu-mcp', version },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'search_snu',
      description: 'Search ServiceNow University (learning.servicenow.com) for courses and learning content. Returns titles and direct URLs.',
      inputSchema: {
        type: 'object' as const,
        properties: {
          query: { type: 'string', description: 'Search terms' },
          limit: { type: 'number', description: 'Max results to return (default 10)' },
        },
        required: ['query'],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  try {
    switch (name) {
      case 'search_snu': {
        const { query, limit } = args as { query: string; limit?: number };
        const items = await search({ query, maxResults: limit ?? 10 });
        if (items.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No results found. Try different search terms.' }] };
        }
        return { content: [{ type: 'text' as const, text: JSON.stringify(items, null, 2) }] };
      }

      default:
        return { content: [{ type: 'text' as const, text: `Unknown tool: ${name}` }], isError: true };
    }
  } catch (err) {
    const msg =
      err instanceof SnuApiError
        ? `API Error ${err.statusCode}: ${err.message}`
        : err instanceof Error
          ? err.message
          : String(err);
    return { content: [{ type: 'text' as const, text: msg }], isError: true };
  }
});

const transport = new StdioServerTransport();
server.connect(transport).catch((err: unknown) => {
  process.stderr.write(`Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
