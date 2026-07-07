# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

Scaffolded: TypeScript + `@modelcontextprotocol/sdk`, stdio transport. One tool, `search_snu`, exposes ServiceNow University search.

## Commands

- Install: `npm install`
- Build: `npm run build` (compiles `src/` to `dist/` via `tsc`)
- Run against a live MCP client (built): `node dist/mcp-server.js`
- Dev (no build step, via `tsx`): `npm run dev:mcp`
- Lint (typecheck only): `npm run lint`
- Test: `npm test`
- Manual verification with MCP Inspector: `npx @modelcontextprotocol/inspector --cli node dist/mcp-server.js --method tools/call --tool-name search_snu --tool-arg query="<term>"`

## Architecture

- `src/snu-client.ts` — typed client wrapping the discovered SNU search API, with `fetchWithRetry`.
- `src/types.ts` — GraphQL response shapes, `SearchOptions`/`SearchResultItem`, `SnuApiError`.
- `src/mcp-server.ts` — MCP server entry point (`StdioServerTransport`), registers `search_snu`.
- `bin/snu-mcp.js` — executable entry point, imports `dist/mcp-server.js`.

Pattern mirrors the sibling project `C:\dev\Docs CLI` (MCP server for docs.servicenow.com), which uses the same scaffold conventions.

## The SNU search API (reverse-engineered)

learning.servicenow.com is a live ServiceNow instance (Now Experience / LXP app), not a static site. Its "Search ServiceNow University" combobox calls:

```
POST https://learning.servicenow.com/api/now/graphql
Content-Type: application/json

{
  "operationName": "snCxSearchInputDesktop",
  "query": "query snCxSearchInputDesktop($searchContextConfigId:String!$term:String!){GlideSearch_Query{suggestions(searchContextConfigId:$searchContextConfigId searchTerm:$term){term data{name records{type columns{label fieldName value displayValue}}}}}}",
  "variables": { "searchContextConfigId": "9b9b62121b43811056d66288bd4bcb0a", "term": "<query>" }
}
```

Confirmed via a cold `curl` call (no cookies, no prior page load) that this returns `200` with real results — genuinely unauthenticated. The response groups suggestions by type; course/content results have `type: "QUERY_CONTENT"` and carry `name` (title, may contain `<highlight>` tags), `sys_id`, `number` (e.g. `COUR0051544`), `table` (`sn_lxp_content_base`), and a relative `url` to the course page. `snu-client.ts` filters to `QUERY_CONTENT` records and resolves the URL against the site origin.

`searchContextConfigId` is a fixed value embedded in SNU's own frontend bundle for the desktop search widget — not a secret, not user-specific.

## Reverse-engineering method (for future re-discovery if the API changes)

Discovered with a disposable Playwright script (not part of this repo) that intercepted `xhr`/`fetch` traffic while driving the real search UI: the top-nav "Search" menuitem opens a dialog with a `combobox "Search ServiceNow University"`; typing into it fires the GraphQL call above. If this endpoint ever breaks, repeat that capture rather than guessing — see the parent Team-Brain note on token-disciplined Playwright captures (filter to xhr/fetch, truncate bodies, write to a file, grep the file, never dump raw capture output into the conversation).
