export type CurrencySymbolPosition = 'before' | 'after';

export interface CurrencyRateDto {
  /** YYYY-MM-DD */
  date: string;
  /** Units of this currency per 1 unit of the company currency */
  rate: number;
}

export interface CurrencyDto {
  id: string;
  code: string;
  name: string;
  symbol: string;
  unitLabel: string | null;
  subunitLabel: string | null;
  position: CurrencySymbolPosition;
  isActive: boolean;
  isCompanyCurrency: boolean;
  companyCurrency: string;
  /** The latest rate on or before today; 1 for the company currency, null when none is recorded */
  rate: number | null;
  lastUpdate: string | null;
  /** Only on a single currency: the rates of the active company, newest first */
  rates?: CurrencyRateDto[];
}

export interface CurrencyInput {
  code?: string;
  name: string;
  symbol: string;
  unitLabel?: string | null;
  subunitLabel?: string | null;
  position?: CurrencySymbolPosition;
  isActive?: boolean;
  /** Replaces the rates of the active company */
  rates?: CurrencyRateDto[];
}
