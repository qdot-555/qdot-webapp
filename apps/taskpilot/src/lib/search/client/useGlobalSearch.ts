"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import {
  MIN_SEARCH_QUERY_LENGTH,
  SEARCH_DEBOUNCE_MS,
  SEARCH_DEFAULT_LIMIT,
} from "@/lib/search/constants";
import type { GlobalSearchResponse, SearchEntityType } from "@/lib/search/types";

export function useGlobalSearch(
  query: string,
  types: SearchEntityType[] = ["task", "board", "customer", "member"]
) {
  const [debouncedQuery, setDebouncedQuery] = useState("");

  // Too short to search: clear straight away rather than waiting on the debounce.
  if (query.trim().length < MIN_SEARCH_QUERY_LENGTH && debouncedQuery !== "") {
    setDebouncedQuery("");
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_SEARCH_QUERY_LENGTH) {
      return;
    }

    const timer = setTimeout(() => setDebouncedQuery(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const typesKey = types.join(",");

  return useQuery({
    queryKey: ["global-search", debouncedQuery, typesKey],
    queryFn: ({ signal }) =>
      apiClient.get<GlobalSearchResponse>(
        API.SEARCH({
          q: debouncedQuery,
          types: typesKey,
          limit: SEARCH_DEFAULT_LIMIT,
        }),
        "Search failed",
        { signal }
      ),
    enabled: debouncedQuery.length >= MIN_SEARCH_QUERY_LENGTH,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}
