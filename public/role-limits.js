export const FORECAST_LIMIT=3;
export const DOG_LIMIT=2;

export function forecastsLeft(sheet){
  return Math.max(0,FORECAST_LIMIT-(sheet.used?.predict||0));
}
