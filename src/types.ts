export interface GraphQLColumn {
  label: string;
  fieldName: string;
  value: string | null;
  displayValue: string | null;
}

export interface GraphQLRecord {
  type: string;
  columns: GraphQLColumn[];
}

export interface GraphQLSuggestionGroup {
  name: string | null;
  records: GraphQLRecord[];
}

export interface SnuGraphQLResponse {
  data?: {
    GlideSearch_Query: {
      suggestions: {
        term: string;
        data: GraphQLSuggestionGroup[];
      };
    };
  };
  errors?: Array<{ message: string }>;
}

export interface SearchOptions {
  query: string;
  maxResults?: number;
}

export interface SearchResultItem {
  title: string;
  sysId: string | null;
  number: string | null;
  table: string | null;
  url: string | null;
}

export interface ContentTypeFilter {
  sysId: string | null;
  label: string;
  count: number;
}

export interface FacetOption {
  label: string;
  value: string;
  count: number;
}

export interface SearchFacet {
  type: string;
  name: string;
  order: number;
  facetConfigSysId: string;
  count: number;
  options: FacetOption[];
}

export interface RawSearchResult {
  sysId: string;
  table: string;
  recordClassName: string;
  url: string;
  title: string;
  text: string;
  score: number;
  columns: GraphQLColumn[];
}

export interface RawSearchFacet {
  type: string;
  name: string;
  order: number;
  facetConfigSysId: string;
  data: { count: number; options: FacetOption[] };
}

export interface RawDetailedSearch {
  totalHits: number;
  count: number;
  currentPage: number;
  nextPaginationToken: string | null;
  previousPaginationToken: string | null;
  filters: ContentTypeFilter[];
  searchResults: RawSearchResult[];
  searchFacets: RawSearchFacet[];
}

export interface SnuDataBrokerResponse {
  result?: Array<{
    executionResult?: {
      output?: {
        data?: {
          GlideSearch_Query?: {
            search: RawDetailedSearch;
          };
        };
        errors?: Array<{ message: string }>;
      };
    };
  }>;
}

export interface DetailedSearchOptions {
  query: string;
  typeFilters?: string[];
  facetFilters?: string[];
  paginationToken?: string;
}

export interface DetailedSearchResultItem {
  title: string;
  text: string | null;
  sysId: string;
  table: string;
  url: string | null;
  score: number;
  columns: GraphQLColumn[];
}

export interface DetailedSearchResponse {
  results: DetailedSearchResultItem[];
  totalHits: number;
  count: number;
  currentPage: number;
  nextPaginationToken: string | null;
  typeFilters: ContentTypeFilter[];
  facets: SearchFacet[];
}

export class SnuApiError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = 'SnuApiError';
  }
}
