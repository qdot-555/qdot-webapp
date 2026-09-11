"use client";

/**
 * The language the buyer chose, kept where they chose it.
 *
 * On the device rather than on the account: it is a display preference, it has to
 * be right on the very first paint, and nothing about it is worth a round trip.
 */

import { createValueStore } from "@/lib/marketplace/local-value-store";
import {
  DEFAULT_LOCALE,
  isLocale,
  translator,
  type Locale,
  type Translate,
} from "./shop-locale";

const store = createValueStore<Locale>(
  "taskpilot:marketplace:locale:v1",
  DEFAULT_LOCALE,
  (raw) => (isLocale(raw) ? raw : null),
  "Could not save your language"
);

export const useLocale = store.use;
export const readLocale = store.read;

export function setLocale(locale: Locale): boolean {
  return store.write(locale);
}

/** The storefront's phrases in the language in force. */
export function useTranslate(): Translate {
  return translator(store.use());
}
