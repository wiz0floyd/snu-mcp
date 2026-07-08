import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { searchDetailed } from './snu-client.js';
import { SnuApiError } from './types.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function detailedApiBody(search: Record<string, unknown>) {
  return {
    result: [
      {
        executionResult: {
          output: { data: { GlideSearch_Query: { search } } },
          errors: [],
          status: 200,
          executionTime: 1,
          sysId: 'x',
        },
      },
    ],
  };
}

describe('searchDetailed', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses results, facets, and pagination from a successful response', async () => {
    const apiBody = detailedApiBody({
      totalHits: 1,
      count: 1,
      currentPage: 0,
      nextPaginationToken: 'next-token',
      previousPaginationToken: null,
      filters: [{ sysId: null, label: 'All', count: 1 }],
      searchResults: [
        {
          sysId: 'sys1',
          table: 'sn_lxp_content_base',
          recordClassName: 'sn_lxp_course',
          url: '/sn_lxp_course.do?sys_id=sys1',
          title: '<highlight>Stream Connect</highlight> Overview',
          text: 'Learn about <highlight>Stream Connect</highlight>.',
          score: 100,
          columns: [{ label: 'duration', fieldName: 'duration', value: '3600000', displayValue: '1 Hour' }],
        },
      ],
      searchFacets: [
        {
          type: 'single_select',
          name: 'Product',
          order: 400,
          optionLimit: 100,
          facetConfigSysId: 'facet-sys-id',
          data: { count: 1, options: [{ label: 'Automation Engine', value: 'FACET(Automation Engine)', count: 1 }] },
        },
      ],
    });
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(apiBody));

    const result = await searchDetailed({ query: 'Stream connect' });

    expect(result.totalHits).toBe(1);
    expect(result.nextPaginationToken).toBe('next-token');
    expect(result.typeFilters).toEqual([{ sysId: null, label: 'All', count: 1 }]);
    expect(result.facets).toEqual([
      { type: 'single_select', name: 'Product', order: 400, facetConfigSysId: 'facet-sys-id', count: 1, options: [{ label: 'Automation Engine', value: 'FACET(Automation Engine)', count: 1 }] },
    ]);
    expect(result.results).toEqual([
      {
        title: 'Stream Connect Overview',
        text: 'Learn about Stream Connect.',
        sysId: 'sys1',
        table: 'sn_lxp_content_base',
        url: 'https://learning.servicenow.com/sn_lxp_course.do?sys_id=sys1',
        score: 100,
        columns: [{ label: 'duration', fieldName: 'duration', value: '3600000', displayValue: '1 Hour' }],
      },
    ]);
  });

  it('sends typeFilters/facetFilters/paginationToken as JSON-encoded JSON_LITERAL values', async () => {
    const apiBody = detailedApiBody({
      totalHits: 0,
      count: 0,
      currentPage: 1,
      nextPaginationToken: null,
      previousPaginationToken: 'prev',
      filters: [],
      searchResults: [],
      searchFacets: [],
    });
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(apiBody));

    await searchDetailed({
      query: 'Stream connect',
      typeFilters: ['type-sys-id'],
      facetFilters: ['FACET(Automation Engine)'],
      paginationToken: 'prev-token',
    });

    const [, init] = vi.mocked(fetch).mock.calls[0];
    const sentBody = JSON.parse(init!.body as string);
    const inputValues = sentBody[0].inputValues;
    expect(inputValues.searchFilters.value).toBe(JSON.stringify(['type-sys-id']));
    expect(inputValues.facetFilters.value).toBe(JSON.stringify(['FACET(Automation Engine)']));
    expect(inputValues.paginationToken.value).toBe('prev-token');
  });

  it('throws SnuApiError on HTTP failure', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('', { status: 500, statusText: 'Internal Server Error' }));
    // fetchWithRetry retries once on 5xx before giving up.
    vi.mocked(fetch).mockResolvedValueOnce(new Response('', { status: 500, statusText: 'Internal Server Error' }));

    await expect(searchDetailed({ query: 'x' })).rejects.toThrow(SnuApiError);
  });

  it('throws SnuApiError on GraphQL-level errors', async () => {
    const apiBody = {
      result: [
        {
          executionResult: {
            output: { errors: [{ message: 'boom' }] },
            errors: [],
            status: 200,
            executionTime: 1,
            sysId: 'x',
          },
        },
      ],
    };
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(apiBody));

    await expect(searchDetailed({ query: 'x' })).rejects.toThrow(/boom/);
  });

  it('throws SnuApiError when the response shape is unexpected', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse({ result: [] }));

    await expect(searchDetailed({ query: 'x' })).rejects.toThrow(SnuApiError);
  });
});
