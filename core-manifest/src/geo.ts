export interface CountryOption {
  code: string;
  name: string;
}

export interface CountryStateOption {
  code: string;
  name: string;
  countryCode: string;
}

export const COUNTRIES: CountryOption[] = [
  { code: 'ID', name: 'Indonesia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'TH', name: 'Thailand' },
  { code: 'VN', name: 'Vietnam' },
  { code: 'PH', name: 'Philippines' },
  { code: 'BN', name: 'Brunei Darussalam' },
  { code: 'AU', name: 'Australia' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'CN', name: 'China' },
  { code: 'TW', name: 'Taiwan' },
  { code: 'HK', name: 'Hong Kong' },
  { code: 'IN', name: 'India' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'US', name: 'United States' },
  { code: 'CA', name: 'Canada' },
];

export const COUNTRY_STATES: CountryStateOption[] = [
  // Indonesia — 38 Provinces
  { code: 'ID-AC', name: 'Aceh', countryCode: 'ID' },
  { code: 'ID-SU', name: 'Sumatera Utara', countryCode: 'ID' },
  { code: 'ID-SB', name: 'Sumatera Barat', countryCode: 'ID' },
  { code: 'ID-RI', name: 'Riau', countryCode: 'ID' },
  { code: 'ID-KR', name: 'Kepulauan Riau', countryCode: 'ID' },
  { code: 'ID-JA', name: 'Jambi', countryCode: 'ID' },
  { code: 'ID-SS', name: 'Sumatera Selatan', countryCode: 'ID' },
  { code: 'ID-BB', name: 'Kepulauan Bangka Belitung', countryCode: 'ID' },
  { code: 'ID-BE', name: 'Bengkulu', countryCode: 'ID' },
  { code: 'ID-LA', name: 'Lampung', countryCode: 'ID' },
  { code: 'ID-JK', name: 'DKI Jakarta', countryCode: 'ID' },
  { code: 'ID-JB', name: 'Jawa Barat', countryCode: 'ID' },
  { code: 'ID-BT', name: 'Banten', countryCode: 'ID' },
  { code: 'ID-JT', name: 'Jawa Tengah', countryCode: 'ID' },
  { code: 'ID-YO', name: 'DI Yogyakarta', countryCode: 'ID' },
  { code: 'ID-JI', name: 'Jawa Timur', countryCode: 'ID' },
  { code: 'ID-BA', name: 'Bali', countryCode: 'ID' },
  { code: 'ID-NB', name: 'Nusa Tenggara Barat', countryCode: 'ID' },
  { code: 'ID-NT', name: 'Nusa Tenggara Timur', countryCode: 'ID' },
  { code: 'ID-KB', name: 'Kalimantan Barat', countryCode: 'ID' },
  { code: 'ID-KT', name: 'Kalimantan Tengah', countryCode: 'ID' },
  { code: 'ID-KS', name: 'Kalimantan Selatan', countryCode: 'ID' },
  { code: 'ID-KI', name: 'Kalimantan Timur', countryCode: 'ID' },
  { code: 'ID-KU', name: 'Kalimantan Utara', countryCode: 'ID' },
  { code: 'ID-SA', name: 'Sulawesi Utara', countryCode: 'ID' },
  { code: 'ID-GO', name: 'Gorontalo', countryCode: 'ID' },
  { code: 'ID-ST', name: 'Sulawesi Tengah', countryCode: 'ID' },
  { code: 'ID-SR', name: 'Sulawesi Barat', countryCode: 'ID' },
  { code: 'ID-SN', name: 'Sulawesi Selatan', countryCode: 'ID' },
  { code: 'ID-SG', name: 'Sulawesi Tenggara', countryCode: 'ID' },
  { code: 'ID-MA', name: 'Maluku', countryCode: 'ID' },
  { code: 'ID-MU', name: 'Maluku Utara', countryCode: 'ID' },
  { code: 'ID-PA', name: 'Papua', countryCode: 'ID' },
  { code: 'ID-PB', name: 'Papua Barat', countryCode: 'ID' },
  { code: 'ID-PD', name: 'Papua Barat Daya', countryCode: 'ID' },
  { code: 'ID-PT', name: 'Papua Tengah', countryCode: 'ID' },
  { code: 'ID-PE', name: 'Papua Pegunungan', countryCode: 'ID' },
  { code: 'ID-PS', name: 'Papua Selatan', countryCode: 'ID' },

  // Malaysia
  { code: 'MY-01', name: 'Johor', countryCode: 'MY' },
  { code: 'MY-07', name: 'Pulau Pinang', countryCode: 'MY' },
  { code: 'MY-10', name: 'Selangor', countryCode: 'MY' },
  { code: 'MY-14', name: 'Kuala Lumpur', countryCode: 'MY' },
  { code: 'MY-12', name: 'Sabah', countryCode: 'MY' },
  { code: 'MY-13', name: 'Sarawak', countryCode: 'MY' },

  // Singapore Regions
  { code: 'SG-01', name: 'Central Singapore', countryCode: 'SG' },
  { code: 'SG-02', name: 'North East Singapore', countryCode: 'SG' },
  { code: 'SG-03', name: 'North West Singapore', countryCode: 'SG' },
  { code: 'SG-04', name: 'South East Singapore', countryCode: 'SG' },
  { code: 'SG-05', name: 'South West Singapore', countryCode: 'SG' },

  // Australia
  { code: 'AU-NSW', name: 'New South Wales', countryCode: 'AU' },
  { code: 'AU-VIC', name: 'Victoria', countryCode: 'AU' },
  { code: 'AU-QLD', name: 'Queensland', countryCode: 'AU' },
  { code: 'AU-WA', name: 'Western Australia', countryCode: 'AU' },

  // United States
  { code: 'US-CA', name: 'California', countryCode: 'US' },
  { code: 'US-NY', name: 'New York', countryCode: 'US' },
  { code: 'US-TX', name: 'Texas', countryCode: 'US' },
  { code: 'US-FL', name: 'Florida', countryCode: 'US' },
];

export function getStatesForCountries(countryCodes: string[]): CountryStateOption[] {
  if (!countryCodes.length) return [];
  const set = new Set(countryCodes);
  return COUNTRY_STATES.filter((s) => set.has(s.countryCode));
}

/** Country groups for fiscal position detection (Odoo res.country.group, plus ASEAN). */
export const COUNTRY_GROUPS = [
  { code: 'ASEAN', name: 'ASEAN', countries: ['BN', 'KH', 'ID', 'LA', 'MY', 'MM', 'PH', 'SG', 'TH', 'VN'] },
  { code: 'EU', name: 'European Union', countries: ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'] },
  { code: 'GCC', name: 'Gulf Cooperation Council (GCC)', countries: ['AE', 'BH', 'KW', 'OM', 'QA', 'SA'] },
];
