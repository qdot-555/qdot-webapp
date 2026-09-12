export type SearchEntityType = "customer" | "member" | "task" | "board";

export type SearchContext = {
  workspaceId: string;
  workspaceType: "personal" | "organization";
  orgId: string | null;
};

export type SearchResult = {
  id: string;
  type: SearchEntityType;
  title: string;
  subtitle: string;
  matchedField: string;
  href: string;
};

export type SearchProviderMeta = {
  type: SearchEntityType;
  label: string;
};

export interface SearchProvider {
  readonly meta: SearchProviderMeta;
  search(ctx: SearchContext, query: string, limit: number): Promise<SearchResult[]>;
}

export type GlobalSearchResponse = {
  ok: true;
  results: SearchResult[];
};
