import { createRequire } from 'module';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { search, searchDetailed } from './snu-client.js';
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
    {
      name: 'search_snu_detailed',
      description:
        'Full faceted search of ServiceNow University (learning.servicenow.com), same engine as the site\'s search results page. Returns richer result cards (snippet, score, raw columns), the available content-type filters and facets with counts, and a pagination token. Call once with just "query" to see what content types and facets are available, then re-call with typeFilters/facetFilters set to values copied verbatim from that first response to narrow the results.',
      inputSchema: {
        type: 'object' as const,
        properties: {
          query: { type: 'string', description: 'Search terms' },
          typeFilters: {
            type: 'array',
            items: { type: 'string' },
            description: 'Content-type sysIds to filter to, copied from a previous response\'s typeFilters[].sysId — the matching typeFilters[].label (e.g. "On-demand Course") tells you what each sysId means. Omit to search all types.',
          },
          facetFilters: {
            type: 'array',
            items: { type: 'string' },
            description: 'Opaque facet values to filter to, copied verbatim from a previous response\'s facets[].options[].value (e.g. product, skill, role). Omit for no facet filtering.',
          },
          paginationToken: {
            type: 'string',
            description: 'Opaque token to fetch the next page, copied from a previous response\'s nextPaginationToken. Omit for the first page.',
          },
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

      case 'search_snu_detailed': {
        const { query, typeFilters, facetFilters, paginationToken } = args as {
          query: string;
          typeFilters?: string[];
          facetFilters?: string[];
          paginationToken?: string;
        };
        const result = await searchDetailed({ query, typeFilters, facetFilters, paginationToken });
        if (result.results.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No results found. Try different search terms or filters.' }] };
        }
        return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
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
