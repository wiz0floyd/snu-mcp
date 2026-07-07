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

export class SnuApiError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = 'SnuApiError';
  }
}
