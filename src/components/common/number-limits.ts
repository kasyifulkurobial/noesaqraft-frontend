/** Largest values the API accepts: Decimal(15,4) quantities, Decimal(15,2) amounts and Int columns (kept equal to `common/numeric.ts` of the API) */
export const QUANTITY_MAX = 99_999_999_999.9999;
export const AMOUNT_MAX = 9_999_999_999_999.99;
export const QUANTITY_DECIMALS = 4;
export const INT_MAX = 2_147_483_647;
