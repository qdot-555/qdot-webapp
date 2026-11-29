/**
 * Currencies supported for billing documents.
 *
 * INR is the functional / GST reporting currency. Foreign-currency documents
 * keep their own amounts and carry an exchange rate to INR (1 <CCY> = X INR),
 * fetched from Frankfurter API v2 (RBI / FBIL reference rates where quoted,
 * falling back to Frankfurter's blended central-bank rates for others).
 */

export const DEFAULT_CURRENCY = "INR";

/** Currencies published directly by FBIL (RBI reference rate) via Frankfurter v2 `providers/fbil`. */
export const FBIL_CURRENCIES = new Set(["AED", "EUR", "GBP", "IDR", "INR", "JPY", "RUB", "USD"]);

export interface CurrencyMeta {
  code: string;
  name: string;
  symbol: string;
  majorSingular: string;
  majorPlural: string;
  minorSingular: string;
  minorPlural: string;
}

/** Major world & regional currencies with explicit names and subunit labels for amount-in-words. */
export const COMMON_CURRENCIES: readonly CurrencyMeta[] = [
  { code: "INR", name: "Indian Rupee", symbol: "₹", majorSingular: "Rupee", majorPlural: "Rupees", minorSingular: "Paisa", minorPlural: "Paise" },
  { code: "USD", name: "US Dollar", symbol: "$", majorSingular: "US Dollar", majorPlural: "US Dollars", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "EUR", name: "Euro", symbol: "€", majorSingular: "Euro", majorPlural: "Euros", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "GBP", name: "British Pound", symbol: "£", majorSingular: "Pound", majorPlural: "Pounds", minorSingular: "Penny", minorPlural: "Pence" },
  { code: "AED", name: "UAE Dirham", symbol: "AED", majorSingular: "UAE Dirham", majorPlural: "UAE Dirhams", minorSingular: "Fils", minorPlural: "Fils" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", majorSingular: "Singapore Dollar", majorPlural: "Singapore Dollars", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", majorSingular: "Australian Dollar", majorPlural: "Australian Dollars", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "CAD", name: "Canadian Dollar", symbol: "CA$", majorSingular: "Canadian Dollar", majorPlural: "Canadian Dollars", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", majorSingular: "Yen", majorPlural: "Yen", minorSingular: "Sen", minorPlural: "Sen" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", majorSingular: "Swiss Franc", majorPlural: "Swiss Francs", minorSingular: "Rappen", minorPlural: "Rappen" },
  { code: "CNY", name: "Chinese Yuan", symbol: "CN¥", majorSingular: "Yuan", majorPlural: "Yuan", minorSingular: "Fen", minorPlural: "Fen" },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$", majorSingular: "Hong Kong Dollar", majorPlural: "Hong Kong Dollars", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$", majorSingular: "New Zealand Dollar", majorPlural: "New Zealand Dollars", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "SAR", name: "Saudi Riyal", symbol: "SAR", majorSingular: "Saudi Riyal", majorPlural: "Saudi Riyals", minorSingular: "Halala", minorPlural: "Halalas" },
  { code: "QAR", name: "Qatari Riyal", symbol: "QAR", majorSingular: "Qatari Riyal", majorPlural: "Qatari Riyals", minorSingular: "Dirham", minorPlural: "Dirhams" },
  { code: "OMR", name: "Omani Rial", symbol: "OMR", majorSingular: "Omani Rial", majorPlural: "Omani Rials", minorSingular: "Baisa", minorPlural: "Baisa" },
  { code: "KWD", name: "Kuwaiti Dinar", symbol: "KWD", majorSingular: "Kuwaiti Dinar", majorPlural: "Kuwaiti Dinars", minorSingular: "Fils", minorPlural: "Fils" },
  { code: "BHD", name: "Bahraini Dinar", symbol: "BHD", majorSingular: "Bahraini Dinar", majorPlural: "Bahraini Dinars", minorSingular: "Fils", minorPlural: "Fils" },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM", majorSingular: "Ringgit", majorPlural: "Ringgit", minorSingular: "Sen", minorPlural: "Sen" },
  { code: "THB", name: "Thai Baht", symbol: "฿", majorSingular: "Baht", majorPlural: "Baht", minorSingular: "Satang", minorPlural: "Satang" },
  { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp", majorSingular: "Rupiah", majorPlural: "Rupiah", minorSingular: "Sen", minorPlural: "Sen" },
  { code: "PHP", name: "Philippine Peso", symbol: "₱", majorSingular: "Philippine Peso", majorPlural: "Philippine Pesos", minorSingular: "Centavo", minorPlural: "Centavos" },
  { code: "KRW", name: "South Korean Won", symbol: "₩", majorSingular: "Won", majorPlural: "Won", minorSingular: "Jeon", minorPlural: "Jeon" },
  { code: "RUB", name: "Russian Ruble", symbol: "₽", majorSingular: "Ruble", majorPlural: "Rubles", minorSingular: "Kopek", minorPlural: "Kopeks" },
  { code: "ZAR", name: "South African Rand", symbol: "ZAR", majorSingular: "Rand", majorPlural: "Rand", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "SEK", name: "Swedish Krona", symbol: "SEK", majorSingular: "Swedish Krona", majorPlural: "Swedish Kronor", minorSingular: "Ore", minorPlural: "Ore" },
  { code: "NOK", name: "Norwegian Krone", symbol: "NOK", majorSingular: "Norwegian Krone", majorPlural: "Norwegian Kroner", minorSingular: "Ore", minorPlural: "Ore" },
  { code: "DKK", name: "Danish Krone", symbol: "DKK", majorSingular: "Danish Krone", majorPlural: "Danish Kroner", minorSingular: "Ore", minorPlural: "Ore" },
  { code: "PLN", name: "Polish Zloty", symbol: "PLN", majorSingular: "Zloty", majorPlural: "Zlotys", minorSingular: "Grosz", minorPlural: "Groszy" },
  { code: "TRY", name: "Turkish Lira", symbol: "₺", majorSingular: "Turkish Lira", majorPlural: "Turkish Lira", minorSingular: "Kurus", minorPlural: "Kurus" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$", majorSingular: "Real", majorPlural: "Reais", minorSingular: "Centavo", minorPlural: "Centavos" },
  { code: "MXN", name: "Mexican Peso", symbol: "MX$", majorSingular: "Mexican Peso", majorPlural: "Mexican Pesos", minorSingular: "Centavo", minorPlural: "Centavos" },
  { code: "ILS", name: "Israeli New Shekel", symbol: "₪", majorSingular: "Shekel", majorPlural: "Shekels", minorSingular: "Agora", minorPlural: "Agorot" },
  { code: "BDT", name: "Bangladeshi Taka", symbol: "৳", majorSingular: "Taka", majorPlural: "Taka", minorSingular: "Poisha", minorPlural: "Poisha" },
  { code: "LKR", name: "Sri Lankan Rupee", symbol: "LKR", majorSingular: "Sri Lankan Rupee", majorPlural: "Sri Lankan Rupees", minorSingular: "Cent", minorPlural: "Cents" },
  { code: "NPR", name: "Nepalese Rupee", symbol: "NPR", majorSingular: "Nepalese Rupee", majorPlural: "Nepalese Rupees", minorSingular: "Paisa", minorPlural: "Paisa" },
];

/** All fiat ISO 4217 codes supported by Frankfurter v2 `/v2/currencies`. */
const ALL_ISO_CODES = [
  "AED", "AFN", "ALL", "AMD", "ANG", "AOA", "ARS", "AUD", "AWG", "AZN",
  "BAM", "BBD", "BDT", "BHD", "BIF", "BMD", "BND", "BOB", "BRL", "BSD",
  "BTN", "BWP", "BYN", "BZD", "CAD", "CDF", "CHF", "CLP", "CNH", "CNY",
  "COP", "CRC", "CUP", "CVE", "CZK", "DJF", "DKK", "DOP", "DZD", "EGP",
  "ERN", "ETB", "EUR", "FJD", "FKP", "GBP", "GEL", "GGP", "GHS", "GIP",
  "GMD", "GNF", "GTQ", "GYD", "HKD", "HNL", "HTG", "HUF", "IDR", "ILS",
  "IMP", "INR", "IQD", "IRR", "ISK", "JEP", "JMD", "JOD", "JPY", "KES",
  "KGS", "KHR", "KMF", "KPW", "KRW", "KWD", "KYD", "KZT", "LAK", "LBP",
  "LKR", "LRD", "LSL", "LYD", "MAD", "MDL", "MGA", "MKD", "MMK", "MNT",
  "MOP", "MRU", "MUR", "MVR", "MWK", "MXN", "MYR", "MZN", "NAD", "NGN",
  "NIO", "NOK", "NPR", "NZD", "OMR", "PAB", "PEN", "PGK", "PHP", "PKR",
  "PLN", "PYG", "QAR", "RON", "RSD", "RUB", "RWF", "SAR", "SBD", "SCR",
  "SDG", "SEK", "SGD", "SHP", "SLE", "SOS", "SRD", "SSP", "STN", "SVC",
  "SYP", "SZL", "THB", "TJS", "TMT", "TND", "TOP", "TRY", "TTD", "TWD",
  "TZS", "UAH", "UGX", "USD", "UYU", "UZS", "VES", "VND", "VUV", "WST",
  "XAF", "XCD", "XCG", "XDR", "XOF", "XPF", "YER", "ZAR", "ZMW", "ZWG",
] as const;

const COMMON_MAP = new Map(COMMON_CURRENCIES.map((c) => [c.code, c]));
const SUPPORTED_SET = new Set<string>(ALL_ISO_CODES);

let displayNames: Intl.DisplayNames | null | undefined;
function intlCurrencyName(code: string): string {
  if (displayNames === undefined) {
    try {
      displayNames = new Intl.DisplayNames(["en"], { type: "currency" });
    } catch {
      displayNames = null;
    }
  }
  try {
    return displayNames?.of(code) || code;
  } catch {
    return code;
  }
}

export function normalizeCurrencyCode(raw: string | null | undefined): string {
  const code = (raw ?? "").trim().toUpperCase();
  return code || DEFAULT_CURRENCY;
}

export function isSupportedCurrency(code: string | null | undefined): code is string {
  if (!code) return false;
  const upper = code.trim().toUpperCase();
  if (SUPPORTED_SET.has(upper)) return true;
  if (!/^[A-Z]{3}$/.test(upper)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: upper });
    return true;
  } catch {
    return false;
  }
}

export function currencyMeta(code: string | null | undefined): CurrencyMeta {
  const upper = normalizeCurrencyCode(code);
  const found = COMMON_MAP.get(upper);
  if (found) return found;
  const name = intlCurrencyName(upper);
  return {
    code: upper,
    name,
    symbol: upper,
    majorSingular: name === upper ? upper : name,
    majorPlural: name === upper ? upper : `${name}s`,
    minorSingular: "Cent",
    minorPlural: "Cents",
  };
}

export function currencyOptions(): Array<{ value: string; label: string; keywords: string[]; fbil: boolean }> {
  const ordered = [
    ...COMMON_CURRENCIES.map((c) => c.code),
    ...ALL_ISO_CODES.filter((c) => !COMMON_MAP.has(c)),
  ];
  return ordered.map((code) => {
    const meta = currencyMeta(code);
    const fbil = FBIL_CURRENCIES.has(code);
    return {
      value: code,
      label: `${code} — ${meta.name}${meta.symbol !== code ? ` (${meta.symbol})` : ""}`,
      keywords: [code, meta.name, meta.symbol, fbil ? "RBI FBIL" : ""],
      fbil,
    };
  });
}

export function isForeignCurrency(currency: string | null | undefined): boolean {
  return normalizeCurrencyCode(currency) !== DEFAULT_CURRENCY;
}

export function isFbilCurrency(currency: string | null | undefined): boolean {
  return FBIL_CURRENCIES.has(normalizeCurrencyCode(currency));
}
