import {
  DataType,
  Schema,
  NumberSchema,
  CategoricalSchema,
  DateTimeSchema,
  Value,
  MAX_CATEGORICAL_LEVELS,
  CategoricalEligibility,
  getCategoricalEligibility,
} from './schema';
import { inferSchema } from './parser';

export type { Schema, NumberSchema, CategoricalSchema, DateTimeSchema, Value, CategoricalEligibility };
export { DataType, MAX_CATEGORICAL_LEVELS, getCategoricalEligibility, inferSchema };
