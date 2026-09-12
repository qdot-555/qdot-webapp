import { customerSearchProvider } from "./providers/customers";
import { memberSearchProvider } from "./providers/members";
import { taskSearchProvider } from "./providers/tasks";
import { boardSearchProvider } from "./providers/boards";
import { MIN_SEARCH_QUERY_LENGTH } from "../constants";
import type { SearchContext, SearchEntityType, SearchProvider, SearchResult } from "../types";

const ALL_PROVIDERS: SearchProvider[] = [
  taskSearchProvider,
  boardSearchProvider,
  customerSearchProvider,
  memberSearchProvider,
];

const providerMap = new Map<SearchEntityType, SearchProvider>(
  ALL_PROVIDERS.map((p) => [p.meta.type, p])
);

export function getSearchProviders(types: SearchEntityType[]): SearchProvider[] {
  return types
    .map((type) => providerMap.get(type))
    .filter((p): p is SearchProvider => p != null);
}

export function getSearchProviderMeta() {
  return ALL_PROVIDERS.map((p) => p.meta);
}

export async function runGlobalSearch(
  ctx: SearchContext,
  query: string,
  types: SearchEntityType[],
  limitPerType: number
): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < MIN_SEARCH_QUERY_LENGTH) return [];

  const providers = getSearchProviders(types);
  if (providers.length === 0) return [];

  const batches = await Promise.all(
    providers.map((provider) => provider.search(ctx, trimmed, limitPerType))
  );

  return batches.flat();
}
