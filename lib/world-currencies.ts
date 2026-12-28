/**
 * World display currencies for the Settings drum.
 * The catalog matches the codes returned by open.er-api.com/v6/latest/USD.
 */

export const COMMON_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY", "CHF", "MXN", "COP"] as const;

/** Every currency code the daily USD book can quote, A–Z. */
export const WORLD_CURRENCIES = [
  "AED", "AFN", "ALL", "AMD", "ANG", "AOA", "ARS", "AUD", "AWG", "AZN",
  "BAM", "BBD", "BDT", "BGN", "BHD", "BIF", "BMD", "BND", "BOB", "BRL",
  "BSD", "BTN", "BWP", "BYN", "BZD", "CAD", "CDF", "CHF", "CLF", "CLP",
  "CNH", "CNY", "COP", "CRC", "CUP", "CVE", "CZK", "DJF", "DKK", "DOP",
  "DZD", "EGP", "ERN", "ETB", "EUR", "FJD", "FKP", "FOK", "GBP", "GEL",
  "GGP", "GHS", "GIP", "GMD", "GNF", "GTQ", "GYD", "HKD", "HNL", "HRK",
  "HTG", "HUF", "IDR", "ILS", "IMP", "INR", "IQD", "IRR", "ISK", "JEP",
  "JMD", "JOD", "JPY", "KES", "KGS", "KHR", "KID", "KMF", "KRW", "KWD",
  "KYD", "KZT", "LAK", "LBP", "LKR", "LRD", "LSL", "LYD", "MAD", "MDL",
  "MGA", "MKD", "MMK", "MNT", "MOP", "MRU", "MUR", "MVR", "MWK", "MXN",
  "MYR", "MZN", "NAD", "NGN", "NIO", "NOK", "NPR", "NZD", "OMR", "PAB",
  "PEN", "PGK", "PHP", "PKR", "PLN", "PYG", "QAR", "RON", "RSD", "RUB",
  "RWF", "SAR", "SBD", "SCR", "SDG", "SEK", "SGD", "SHP", "SLE", "SLL",
  "SOS", "SRD", "SSP", "STN", "SYP", "SZL", "THB", "TJS", "TMT", "TND",
  "TOP", "TRY", "TTD", "TVD", "TWD", "TZS", "UAH", "UGX", "USD", "UYU",
  "UZS", "VES", "VND", "VUV", "WST", "XAF", "XCD", "XCG", "XDR", "XOF",
  "XPF", "YER", "ZAR", "ZMW", "ZWG", "ZWL",
] as const;

export type DisplayCurrency = (typeof WORLD_CURRENCIES)[number];

const WORLD_SET: ReadonlySet<string> = new Set(WORLD_CURRENCIES);

/** ISO region to the currency that region spends. */
const REGION_CURRENCY: Readonly<Record<string, DisplayCurrency>> = {
  AD: "EUR", AE: "AED", AF: "AFN", AG: "XCD", AI: "XCD", AL: "ALL", AM: "AMD", AO: "AOA",
  AR: "ARS", AT: "EUR", AU: "AUD", AW: "AWG", AX: "EUR", AZ: "AZN", BA: "BAM", BB: "BBD",
  BD: "BDT", BE: "EUR", BF: "XOF", BG: "BGN", BH: "BHD", BI: "BIF", BJ: "XOF", BL: "EUR",
  BM: "BMD", BN: "BND", BO: "BOB", BQ: "USD", BR: "BRL", BS: "BSD", BT: "BTN", BW: "BWP",
  BY: "BYN", BZ: "BZD", CA: "CAD", CC: "AUD", CD: "CDF", CF: "XAF", CG: "XAF", CH: "CHF",
  CI: "XOF", CK: "NZD", CL: "CLP", CM: "XAF", CN: "CNY", CO: "COP", CR: "CRC", CU: "CUP",
  CV: "CVE", CW: "XCG", CX: "AUD", CY: "EUR", CZ: "CZK", DE: "EUR", DJ: "DJF", DK: "DKK",
  DM: "XCD", DO: "DOP", DZ: "DZD", EC: "USD", EE: "EUR", EG: "EGP", EH: "MAD", ER: "ERN",
  ES: "EUR", ET: "ETB", FI: "EUR", FJ: "FJD", FK: "FKP", FM: "USD", FO: "FOK", FR: "EUR",
  GA: "XAF", GB: "GBP", GD: "XCD", GE: "GEL", GF: "EUR", GG: "GGP", GH: "GHS", GI: "GIP",
  GL: "DKK", GM: "GMD", GN: "GNF", GP: "EUR", GQ: "XAF", GR: "EUR", GT: "GTQ", GU: "USD",
  GW: "XOF", GY: "GYD", HK: "HKD", HN: "HNL", HR: "EUR", HT: "HTG", HU: "HUF", ID: "IDR",
  IE: "EUR", IL: "ILS", IM: "IMP", IN: "INR", IQ: "IQD", IR: "IRR", IS: "ISK", IT: "EUR",
  JE: "JEP", JM: "JMD", JO: "JOD", JP: "JPY", KE: "KES", KG: "KGS", KH: "KHR", KI: "AUD",
  KM: "KMF", KN: "XCD", KR: "KRW", KW: "KWD", KY: "KYD",
  KZ: "KZT", LA: "LAK", LB: "LBP", LC: "XCD", LI: "CHF", LK: "LKR", LR: "LRD", LS: "LSL",
  LT: "EUR", LU: "EUR", LV: "EUR", LY: "LYD", MA: "MAD", MC: "EUR", MD: "MDL", ME: "EUR",
  MF: "EUR", MG: "MGA", MH: "USD", MK: "MKD", ML: "XOF", MM: "MMK", MN: "MNT", MO: "MOP",
  MP: "USD", MQ: "EUR", MR: "MRU", MS: "XCD", MT: "EUR", MU: "MUR", MV: "MVR", MW: "MWK",
  MX: "MXN", MY: "MYR", MZ: "MZN", NA: "NAD", NC: "XPF", NE: "XOF", NF: "AUD", NG: "NGN",
  NI: "NIO", NL: "EUR", NO: "NOK", NP: "NPR", NR: "AUD", NU: "NZD", NZ: "NZD", OM: "OMR",
  PA: "PAB", PE: "PEN", PF: "XPF", PG: "PGK", PH: "PHP", PK: "PKR", PL: "PLN", PM: "EUR",
  PN: "NZD", PR: "USD", PS: "ILS", PT: "EUR", PW: "USD", PY: "PYG", QA: "QAR", RE: "EUR",
  RO: "RON", RS: "RSD", RU: "RUB", RW: "RWF", SA: "SAR", SB: "SBD", SC: "SCR", SD: "SDG",
  SE: "SEK", SG: "SGD", SH: "SHP", SI: "EUR", SJ: "NOK", SK: "EUR", SL: "SLE", SM: "EUR",
  SN: "XOF", SO: "SOS", SR: "SRD", SS: "SSP", ST: "STN", SV: "USD", SX: "XCG", SY: "SYP",
  SZ: "SZL", TC: "USD", TD: "XAF", TF: "EUR", TG: "XOF", TH: "THB", TJ: "TJS", TK: "NZD",
  TL: "USD", TM: "TMT", TN: "TND", TO: "TOP", TR: "TRY", TT: "TTD", TV: "AUD", TW: "TWD",
  TZ: "TZS", UA: "UAH", UG: "UGX", US: "USD", UY: "UYU", UZ: "UZS", VA: "EUR", VC: "XCD",
  VE: "VES", VG: "USD", VI: "USD", VN: "VND", VU: "VUV", WF: "XPF", WS: "WST", XK: "EUR",
  YE: "YER", YT: "EUR", ZA: "ZAR", ZM: "ZMW", ZW: "ZWG",
};

export function isDisplayCurrency(value: unknown): value is DisplayCurrency {
  return typeof value === "string" && WORLD_SET.has(value);
}

/** Region currency for a BCP 47 locale, when that currency is on the drum. */
export function currencyForLocale(locale: string | undefined): DisplayCurrency | null {
  if (!locale) return null;
  try {
    const region = new Intl.Locale(locale).region;
    if (!region) return null;
    const code = REGION_CURRENCY[region];
    return code && isDisplayCurrency(code) ? code : null;
  } catch {
    return null;
  }
}

export function readLocalCurrency(): DisplayCurrency | null {
  if (typeof navigator === "undefined") return null;
  return currencyForLocale(navigator.language);
}

export type CurrencyDrumStop = {
  code: DisplayCurrency;
  section: 1 | 2 | 3;
};

/**
 * Three drum sections. The local currency sits alone at the top, the common
 * desk list follows A–Z, and the full world list repeats A–Z, including the
 * local and common codes in their normal alphabetical places.
 */
export function currencyDrumStops(local: DisplayCurrency | null = readLocalCurrency()): CurrencyDrumStop[] {
  const home = local && isDisplayCurrency(local) ? local : "USD";
  const stops: CurrencyDrumStop[] = [{ code: home, section: 1 }];
  for (const code of [...COMMON_CURRENCIES].sort()) {
    if (code === home) continue;
    stops.push({ code, section: 2 });
  }
  for (const code of [...WORLD_CURRENCIES].sort()) {
    stops.push({ code, section: 3 });
  }
  return stops;
}

/** Flat stop codes, including the repeated common and local currencies. */
export function currencyDrumOrder(local: DisplayCurrency | null = readLocalCurrency()): DisplayCurrency[] {
  return currencyDrumStops(local).map((stop) => stop.code);
}

/** Default catalog order used before a locale is known. */
export const DISPLAY_CURRENCIES: readonly DisplayCurrency[] = [...WORLD_CURRENCIES];
