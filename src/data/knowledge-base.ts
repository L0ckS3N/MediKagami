export { GB2760_ADDITIVES_DB, type AdditiveRule } from './kb-additives';
export {
  DRUG_CONFLICT_DB,
  OTC_DRUG_CATALOG,
  POPULATION_DRUG_CONTRAINDICATION_DB,
  type DrugCatalogEntry,
  type DrugConflictRule,
  type PopulationDrugContraindicationRule,
} from './kb-drugs';
export {
  DEFAULT_FAMILY_PROFILES,
  EMERGENCY_KEYWORDS,
  FOOD_DRUG_INTERACTION_DB,
  HEALTH_GUIDELINES_DB,
  INGREDIENT_ALIAS_MAP,
  normalizeIngredientName,
  type FoodDrugRule,
  type HealthGuidelineEntry,
} from './kb-food-drug-and-profiles';

import { GB2760_ADDITIVES_DB } from './kb-additives';
import {
  DRUG_CONFLICT_DB,
  OTC_DRUG_CATALOG,
  POPULATION_DRUG_CONTRAINDICATION_DB,
} from './kb-drugs';
import {
  FOOD_DRUG_INTERACTION_DB,
  HEALTH_GUIDELINES_DB,
  INGREDIENT_ALIAS_MAP,
} from './kb-food-drug-and-profiles';

export const KNOWLEDGE_BASE_STATS = {
  additivesCount: GB2760_ADDITIVES_DB.length,
  otcCatalogCount: OTC_DRUG_CATALOG.length,
  drugConflictsCount: DRUG_CONFLICT_DB.length,
  populationDrugContraindicationsCount: POPULATION_DRUG_CONTRAINDICATION_DB.length,
  foodDrugCount: FOOD_DRUG_INTERACTION_DB.length,
  guidelinesCount: HEALTH_GUIDELINES_DB.length,
  aliasesCount: Object.keys(INGREDIENT_ALIAS_MAP).length,
  totalStructuredEntries:
    GB2760_ADDITIVES_DB.length +
    OTC_DRUG_CATALOG.length +
    DRUG_CONFLICT_DB.length +
    POPULATION_DRUG_CONTRAINDICATION_DB.length +
    FOOD_DRUG_INTERACTION_DB.length +
    HEALTH_GUIDELINES_DB.length,
} as const;
