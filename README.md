# snu-mcp

MCP server for searching [ServiceNow University](https://learning.servicenow.com) (courses, learning paths, credentials, and other learning content) from any MCP-compatible client (e.g. Claude Code, Claude Desktop).

Talks directly to SNU's own (undocumented, but genuinely unauthenticated) search APIs — no ServiceNow instance, credentials, or API key required.

## Tools

- **`search_snu`** — fast typeahead/suggestions lookup. Good for a quick "what's the URL for X" query.
- **`search_snu_detailed`** — full faceted search: richer result cards (snippet, relevance score, raw field data), content-type and facet filters with live counts, and pagination. Call it once with just a `query` to see what filters are available, then re-call with `typeFilters`/`facetFilters` copied from that response to narrow results.

## Install

```bash
npm install
npm run build
```

## Use with an MCP client

Point your MCP client at the built server:

```json
{
  "mcpServers": {
    "snu": {
      "command": "node",
      "args": ["/absolute/path/to/snu-mcp/dist/mcp-server.js"]
    }
  }
}
```

Not published to npm — for a global `snu-mcp` command instead of a full path, run `npm link` in this repo after building.

## Development

```bash
npm run dev:mcp   # run against src/ directly, no build step (via tsx)
npm run lint      # typecheck only
npm test          # run the vitest suite
```

Manual verification with the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector --cli node dist/mcp-server.js \
  --method tools/call --tool-name search_snu --tool-arg query="<term>"
```

See `CLAUDE.md` for architecture notes and the reverse-engineered API details behind both tools.

## License

MIT — see [LICENSE](LICENSE).
