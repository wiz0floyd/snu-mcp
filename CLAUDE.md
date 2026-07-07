# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

TypeScript + `@modelcontextprotocol/sdk`, stdio transport. Two tools: `search_snu` (fast typeahead/suggestions) and `search_snu_detailed` (full faceted search with richer results, content-type/facet filters, and pagination), both exposing ServiceNow University search.

## Commands

- Install: `npm install`
- Build: `npm run build` (compiles `src/` to `dist/` via `tsc`)
- Run against a live MCP client (built): `node dist/mcp-server.js`
- Dev (no build step, via `tsx`): `npm run dev:mcp`
- Lint (typecheck only): `npm run lint`
- Test: `npm test`
- Manual verification with MCP Inspector: `npx @modelcontextprotocol/inspector --cli node dist/mcp-server.js --method tools/call --tool-name search_snu --tool-arg query="<term>"`

## Architecture

- `src/snu-client.ts` — typed client wrapping the discovered SNU search APIs (typeahead `search()` and full-search `searchDetailed()`), with shared `fetchWithRetry`.
- `src/types.ts` — GraphQL/databroker response shapes, `SearchOptions`/`SearchResultItem` (typeahead) and `DetailedSearchOptions`/`DetailedSearchResultItem`/facet types (full search), `SnuApiError`.
- `src/mcp-server.ts` — MCP server entry point (`StdioServerTransport`), registers `search_snu` and `search_snu_detailed`.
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

## The SNU full-search API (reverse-engineered)

The `/lxp/en/pages/lxp-search?id=search&q=<term>&spa=1` results page (facets, richer result cards, pagination) is a different endpoint from the typeahead widget above — it does **not** hit `/api/now/graphql` directly. It goes through the Now Experience UI Builder data broker:

```
POST https://learning.servicenow.com/api/now/uxf/databroker/exec
Content-Type: application/json

[{
  "definitionSysId": "d9c4871687acf610c4ae7626cebb35fd",
  "type": "GRAPHQL",
  "inputValues": {
    "searchContextConfigId": { "type": "JSON_LITERAL", "value": "9b9b62121b43811056d66288bd4bcb0a" },
    "searchTerm":            { "type": "JSON_LITERAL", "value": "<query>" },
    "locale":                { "type": "JSON_LITERAL", "value": "en" },
    "facetFilters":          { "type": "JSON_LITERAL", "value": "[]" },
    "searchFilters":         { "type": "JSON_LITERAL", "value": "[]" },
    "paginationToken":       { "type": "JSON_LITERAL", "value": "" },
    "requestedFields":       { "type": "JSON_LITERAL", "value": "{\"sn_lxp_content_base\":[\"number\",\"name\",\"type\",\"level\",\"image\",\"duration\",\"skill\",\"subtype\",\"x_snc_nl_lxp_hru_link\",\"published\",\"valid_to\",\"catalog\"],\"kb_knowledge\":[\"kb_knowledge_base\",\"kb_category\",\"number\",\"sys_updated_on\",\"sys_view_count\",\"x_snc_nl_lxp_hru_link\",\"published\",\"valid_to\"],\"sn_lxp_achievement\":[\"name\",\"achievement_type\",\"x_snc_nl_lxp_sub_type\",\"x_snc_nl_lxp_hru_link\",\"x_snc_nl_lxp_abbreviated_name\",\"state\",\"u_level\",\"type\"],\"x_snc_nl_lxp_search_card\":[\"description\",\"search_card_link\",\"title\",\"category\",\"image\",\"action_text\"]}" },
    "disableSpellCheck":     { "type": "JSON_LITERAL", "value": false },
    "sortOptions":           { "type": "JSON_LITERAL", "value": "" },
    "searchEvamConfigId":    { "type": "JSON_LITERAL", "value": "80eb579d53671010968addeeff7b1215" },
    "searchPurview":         { "type": "JSON_LITERAL", "value": "REGULAR" },
    "vaEvamDefinitionId":    { "type": "JSON_LITERAL", "value": "80eb579d53671010968addeeff7b1215" }
  }
}]
```

Every `inputValues` entry is wrapped `{ type: "JSON_LITERAL", value: <string> }` — array/object values (`facetFilters`, `searchFilters`, `requestedFields`) are themselves JSON-stringified into that `value` string. `searchContextConfigId` is the same fixed ID as the typeahead widget. `searchEvamConfigId`/`vaEvamDefinitionId` are fixed, non-secret config IDs for this search widget instance (captured from the real frontend request). The real UI also sends `asyncParams`/`additionalContext` fields for its streaming AI-answer feature — confirmed via cold `curl`-equivalent requests that these are **not required**; omitting them still returns full, correctly-scored results.

Confirmed genuinely unauthenticated with cold requests (no cookies, no prior page load) — same guest-session behavior as the typeahead endpoint.

Response shape (`body.result[0].executionResult.output.data.GlideSearch_Query.search`):

- `totalHits`, `count`, `currentPage` — pagination info; page size is server-controlled (15 in testing).
- `nextPaginationToken` / `previousPaginationToken` — opaque tokens; pass `nextPaginationToken` back as `paginationToken` to fetch the next page. Don't try to construct these manually.
- `filters: [{ sysId, label, count }]` — the **content-type** filter (course, learning path, credential, etc.), with `sysId: null` meaning "All". Pass selected `sysId`s as a JSON array in `searchFilters` to narrow by type.
- `searchFacets: [{ type, name, order, facetConfigSysId, data: { count, options: [{ label, value, count }] } }]` — other facets (Catalog, Skill, Role, Product, Duration Range, Payment, etc., varies per query). Each option's `value` is an opaque query-language string (e.g. `_sn_lxp_content_base.skill_s:FACET(Connect)`) — pass selected `value` strings as a JSON array in `facetFilters` verbatim; don't parse or reconstruct them.
- `searchResults: [{ sysId, table, recordClassName, url, title, text, score, columns: [{ fieldName, label, value, displayValue }] }]` — `title`/`text` may contain `<highlight>` tags (same stripping as the typeahead client). `columns` carries the fields requested per-table in `requestedFields`.
- Both `filters` (content-type) and `searchFacets` (other facets) are **query-dependent** — their available values/counts come back fresh on every response, so a client should read them from the response rather than hardcoding a facet/type enum. Note also that applying a `searchFilters`/`facetFilters` value materially changes `totalHits` — confirmed live that the results shift from term-scored matches toward "everything of that facet value", which is the same behavior the real UI exhibits, not an artifact of a malformed request.

## Reverse-engineering method (for future re-discovery if the API changes)

Discovered with a disposable Playwright script (not part of this repo) that intercepted `xhr`/`fetch` traffic while driving the real search UI: the top-nav "Search" menuitem opens a dialog with a `combobox "Search ServiceNow University"`; typing into it fires the GraphQL call above. If this endpoint ever breaks, repeat that capture rather than guessing — see the parent Team-Brain note on token-disciplined Playwright captures (filter to xhr/fetch, truncate bodies, write to a file, grep the file, never dump raw capture output into the conversation).
