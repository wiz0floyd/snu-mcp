import type { SearchOptions, SearchResultItem, SnuGraphQLResponse, GraphQLRecord } from './types.js';
import { SnuApiError } from './types.js';

const ORIGIN = 'https://learning.servicenow.com';
const GRAPHQL_URL = `${ORIGIN}/api/now/graphql`;
const TIMEOUT_MS = 10_000;

// Identifies the "Search ServiceNow University" instant-search widget config on the
// SNU homepage. Embedded in the site's own frontend bundle and required by the
// suggestions query below; confirmed stable across anonymous/no-cookie requests.
const SEARCH_CONTEXT_CONFIG_ID = '9b9b62121b43811056d66288bd4bcb0a';

const SEARCH_QUERY = `query snCxSearchInputDesktop($searchContextConfigId:String!$term:String!){GlideSearch_Query{suggestions(searchContextConfigId:$searchContextConfigId searchTerm:$term){term data{name records{type columns{label fieldName value displayValue}}}}}}`;

async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  let lastRes: Response | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise<void>(r => setTimeout(r, 500));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (res.ok || res.status < 500) return res;
      lastRes = res;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SnuApiError(408, `Request timed out after ${TIMEOUT_MS / 1000}s`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  return lastRes!;
}

function columnValue(record: GraphQLRecord, fieldName: string): string | null {
  return record.columns.find(c => c.fieldName === fieldName)?.value ?? null;
}

export async function search(options: SearchOptions): Promise<SearchResultItem[]> {
  const res = await fetchWithRetry(GRAPHQL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      operationName: 'snCxSearchInputDesktop',
      query: SEARCH_QUERY,
      variables: { searchContextConfigId: SEARCH_CONTEXT_CONFIG_ID, term: options.query },
      cacheable: false,
      extensions: {},
      queryContext: null,
    }),
  });
  if (!res.ok) throw new SnuApiError(res.status, `API error ${res.status}: ${res.statusText}`);

  const body = (await res.json()) as SnuGraphQLResponse;
  if (body.errors?.length) throw new SnuApiError(502, body.errors.map(e => e.message).join('; '));

  const groups = body.data?.GlideSearch_Query.suggestions.data ?? [];
  const maxResults = options.maxResults ?? 10;
  const items: SearchResultItem[] = [];

  for (const group of groups) {
    for (const record of group.records) {
      if (record.type !== 'QUERY_CONTENT') continue;
      const rawTitle = columnValue(record, 'name') ?? '';
      const relativeUrl = columnValue(record, 'url');
      items.push({
        title: rawTitle.replace(/<\/?highlight>/g, ''),
        sysId: columnValue(record, 'sys_id'),
        number: columnValue(record, 'number'),
        table: columnValue(record, 'table'),
        url: relativeUrl ? new URL(relativeUrl, ORIGIN).toString() : null,
      });
      if (items.length >= maxResults) return items;
    }
  }
  return items;
}
