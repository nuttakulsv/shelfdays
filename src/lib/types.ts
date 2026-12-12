export const places = ['pantry', 'fridge', 'freezer'] as const;
export const conditions = ['unopened', 'purchase', 'opened', 'thawed', 'cooked'] as const;
export type Place = typeof places[number];
export type Condition = typeof conditions[number];
export interface StorageWindow {
  min: number | null;
  max: number | null;
  unit: string | null;
  min_days: number | null;
  max_days: number | null;
  note: string | null;
  tips: string | null;
  basis: string;
}
export interface Category {
  id: number;
  name: string;
  subcategory: string | null;
}
export interface CookingTip {
  text: string | null;
  min_temperature_f: number | null;
  rest_time: number | null;
  rest_time_unit: string | null;
}
export interface CookingMethod {
  id: number;
  method: string | null;
  measure_from: number | string | null;
  measure_to: number | string | null;
  size_unit: string | null;
  cooking_temperature_f: number | string | null;
  timing_from: number | string | null;
  timing_to: number | string | null;
  timing_unit: string | null;
  timing_per: string | null;
}
export interface Food {
  id: number;
  name: string;
  subtitle: string | null;
  keywords: string[];
  category: Category;
  storage: Partial<Record<Place, Partial<Record<Condition, StorageWindow>>>>;
  cooking: { tips: CookingTip[]; methods: CookingMethod[] };
}
export interface Dataset {
  dataset: {
    source: string;
    url: string | null;
    license: string;
    retrieved: string;
    sha256: string;
    version: string | null;
  };
  categories: Category[];
  foods: Food[];
}
