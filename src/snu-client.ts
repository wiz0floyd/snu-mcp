import type {
  SearchOptions,
  SearchResultItem,
  SnuGraphQLResponse,
  GraphQLRecord,
  DetailedSearchOptions,
  DetailedSearchResponse,
  SnuDataBrokerResponse,
} from './types.js';
import { SnuApiError } from './types.js';

const ORIGIN = 'https://learning.servicenow.com';
const GRAPHQL_URL = `${ORIGIN}/api/now/graphql`;
const DATABROKER_URL = `${ORIGIN}/api/now/uxf/databroker/exec`;
const TIMEOUT_MS = 10_000;

// Identifies the "Search ServiceNow University" instant-search widget config on the
// SNU homepage. Embedded in the site's own frontend bundle and required by the
// suggestions query below; confirmed stable across anonymous/no-cookie requests.
const SEARCH_CONTEXT_CONFIG_ID = '9b9b62121b43811056d66288bd4bcb0a';

const SEARCH_QUERY = `query snCxSearchInputDesktop($searchContextConfigId:String!$term:String!){GlideSearch_Query{suggestions(searchContextConfigId:$searchContextConfigId searchTerm:$term){term data{name records{type columns{label fieldName value displayValue}}}}}}`;

// The lxp-search results page's data-resource definition, config IDs, and requested
// field set — captured from the real frontend request (see CLAUDE.md "full-search API").
const DETAILED_SEARCH_DEFINITION_SYS_ID = 'd9c4871687acf610c4ae7626cebb35fd';
const SEARCH_EVAM_CONFIG_ID = '80eb579d53671010968addeeff7b1215';
const REQUESTED_FIELDS = JSON.stringify({
  sn_lxp_content_base: ['number', 'name', 'type', 'level', 'image', 'duration', 'skill', 'subtype', 'x_snc_nl_lxp_hru_link', 'published', 'valid_to', 'catalog'],
  kb_knowledge: ['kb_knowledge_base', 'kb_category', 'number', 'sys_updated_on', 'sys_view_count', 'x_snc_nl_lxp_hru_link', 'published', 'valid_to'],
  sn_lxp_achievement: ['name', 'achievement_type', 'x_snc_nl_lxp_sub_type', 'x_snc_nl_lxp_hru_link', 'x_snc_nl_lxp_abbreviated_name', 'state', 'u_level', 'type'],
  x_snc_nl_lxp_search_card: ['description', 'search_card_link', 'title', 'category', 'image', 'action_text'],
});

function jsonLiteral(value: string | boolean): { type: 'JSON_LITERAL'; value: string | boolean } {
  return { type: 'JSON_LITERAL', value };
}

function stripHighlight(text: string): string {
  return text.replace(/<\/?highlight>/g, '');
}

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
        title: stripHighlight(rawTitle),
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

export async function searchDetailed(options: DetailedSearchOptions): Promise<DetailedSearchResponse> {
  const body = [
    {
      definitionSysId: DETAILED_SEARCH_DEFINITION_SYS_ID,
      type: 'GRAPHQL',
      inputValues: {
        searchContextConfigId: jsonLiteral(SEARCH_CONTEXT_CONFIG_ID),
        searchTerm: jsonLiteral(options.query),
        locale: jsonLiteral('en'),
        facetFilters: jsonLiteral(JSON.stringify(options.facetFilters ?? [])),
        searchFilters: jsonLiteral(JSON.stringify(options.typeFilters ?? [])),
        paginationToken: jsonLiteral(options.paginationToken ?? ''),
        requestedFields: jsonLiteral(REQUESTED_FIELDS),
        disableSpellCheck: jsonLiteral(false),
        sortOptions: jsonLiteral(''),
        searchEvamConfigId: jsonLiteral(SEARCH_EVAM_CONFIG_ID),
        searchPurview: jsonLiteral('REGULAR'),
        vaEvamDefinitionId: jsonLiteral(SEARCH_EVAM_CONFIG_ID),
      },
    },
  ];

  const res = await fetchWithRetry(DATABROKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new SnuApiError(res.status, `API error ${res.status}: ${res.statusText}`);

  const responseBody = (await res.json()) as SnuDataBrokerResponse;
  const output = responseBody.result?.[0]?.executionResult?.output;
  if (output?.errors?.length) throw new SnuApiError(502, output.errors.map(e => e.message).join('; '));

  const search = output?.data?.GlideSearch_Query?.search;
  if (!search) throw new SnuApiError(502, 'Unexpected response shape from full-search API');

  return {
    results: search.searchResults.map(r => ({
      title: stripHighlight(r.title),
      text: r.text ? stripHighlight(r.text) : null,
      sysId: r.sysId,
      table: r.table,
      url: r.url ? new URL(r.url, ORIGIN).toString() : null,
      score: r.score,
      columns: r.columns,
    })),
    totalHits: search.totalHits,
    count: search.count,
    currentPage: search.currentPage,
    nextPaginationToken: search.nextPaginationToken,
    typeFilters: search.filters,
    facets: search.searchFacets.map(f => ({
      type: f.type,
      name: f.name,
      order: f.order,
      facetConfigSysId: f.facetConfigSysId,
      count: f.data.count,
      options: f.data.options,
    })),
  };
}
