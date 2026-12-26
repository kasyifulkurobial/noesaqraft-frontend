import { parseQuery as parse, stringifyQuery as stringify, type LocationQuery, type LocationQueryRaw } from 'vue-router';

/**
 * Addresses are lowercase with dashes (`?type=vendor-credit-note&partner-id=…`) while the pages read `query.partnerId` and
 * compare `query.type` with `VENDOR_CREDIT_NOTE`. Links and pages keep the names of the code; only the address bar differs,
 * and an address in the old form still opens.
 */
const ENUM_KEYS = new Set(['type', 'status', 'side', 'direction', 'due', 'programType']);

const keyOut = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const keyIn = (k: string) => k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function valueOut(key: string, v: string): string {
  if (key === 'scheduleBucket') return v.replace(/_/g, '-');
  return ENUM_KEYS.has(key) && /^[A-Z0-9_]+$/.test(v) ? v.toLowerCase().replace(/_/g, '-') : v;
}
function valueIn(key: string, v: string): string {
  if (key === 'scheduleBucket') return v.replace(/-/g, '_');
  // "all" is the one choice that is no code
  return ENUM_KEYS.has(key) && v !== 'all' && /^[a-z0-9-]+$/.test(v) ? v.toUpperCase().replace(/-/g, '_') : v;
}

function mapQuery(query: LocationQueryRaw, key: (k: string) => string, value: (k: string, v: string) => string): LocationQueryRaw {
  return Object.fromEntries(
    Object.entries(query).map(([k, v]) => {
      const name = keyIn(k);
      const one = (x: unknown) => (typeof x === 'string' ? value(name, x) : (x as null | undefined));
      return [key(k), Array.isArray(v) ? v.map(one) : one(v)];
    }),
  );
}

export const parseQuery = (search: string): LocationQuery => mapQuery(parse(search), keyIn, valueIn) as LocationQuery;
export const stringifyQuery = (query: LocationQueryRaw = {}): string => stringify(mapQuery(query, keyOut, valueOut));

/** The one way a path is written: tabs and the router compare paths as text */
export function cleanUrl(path: string): string {
  const [, base = '', search = '', hash = ''] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/.exec(path) ?? [];
  const query = search && stringifyQuery(parseQuery(search));
  return `${base}${query ? `?${query}` : ''}${hash}`;
}
