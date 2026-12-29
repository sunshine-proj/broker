/** What the platform's asset types and providers are called and how they are cited. */

import type { AssetType, Observation } from "../api/queries";

export const ASSET_TYPES: { id: AssetType; label: string }[] = [
  { id: "stock", label: "Stocks" },
  { id: "etf", label: "ETFs" },
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
  { id: "commodity", label: "Commodities" },
  { id: "index", label: "Indices" },
  { id: "government_bond_yield", label: "Bond yields" },
  { id: "interest_rate", label: "Interest rates" },
];

export const assetLabel = (type: AssetType): string =>
  ASSET_TYPES.find((asset) => asset.id === type)?.label ?? type;

export const PROVIDERS: Record<string, string> = {
  twelve_data: "Twelve Data",
  coingecko: "CoinGecko",
  binance: "Binance",
  ecb: "ECB",
  fred: "FRED",
  nyfed: "New York Fed",
  us_treasury: "US Treasury",
};

export const providerName = (id: string): string => PROVIDERS[id] ?? id;

/** How a value may be read: PRD section 7 keeps these apart, and so does the interface. */
export function freshnessLabel(value: Pick<Observation, "freshness" | "quote_kind">): string {
  if (value.quote_kind === "reference") return "Reference";
  if (value.freshness === "end_of_day") return "End of day";
  const timing = value.freshness === "delayed" ? "Delayed" : "Real time";
  return value.quote_kind === "indicative" ? `${timing}, indicative` : timing;
}

export interface Notice {
  text: string;
  link: string;
  url: string;
  /** Shown in full weight where the licence asks for prominence. */
  prominent?: boolean;
}

/**
 * The attribution each provider's licence requires wherever its data is shown
 * (PRD FR-008; the same wording as in scripts/build_dashboards.py).
 */
export const NOTICES: Record<string, Notice> = {
  twelve_data: {
    text: "Stock, ETF, intraday currency and gold data:",
    link: "Twelve Data",
    url: "https://twelvedata.com",
  },
  coingecko: {
    text: "Powered by",
    link: "CoinGecko",
    url: "https://www.coingecko.com",
    prominent: true,
  },
  binance: {
    text: "Exchange prices:",
    link: "Binance spot market",
    url: "https://www.binance.com",
  },
  ecb: {
    text: "ECB reference rates are published for information purposes only. Source:",
    link: "European Central Bank",
    url: "https://data.ecb.europa.eu",
  },
  fred: {
    text: "This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis. Underlying data: US Treasury, Federal Reserve Board, BLS, BEA, via",
    link: "FRED",
    url: "https://fred.stlouisfed.org",
    prominent: true,
  },
  nyfed: {
    text: "SOFR, EFFR and OBFR are subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of these rates by this platform, does not sanction or endorse any particular republication, and has no liability for your use. SOFR is calculated using data provided under a license granted to the New York Fed by DTCC Solutions LLC.",
    link: "Terms of Use",
    url: "https://www.newyorkfed.org/privacy/termsofuse.html",
  },
  us_treasury: {
    text: "Daily Treasury Par Yield Curve Rates. Source:",
    link: "U.S. Department of the Treasury",
    url: "https://home.treasury.gov",
  },
};
