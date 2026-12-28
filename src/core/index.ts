import { calculateCorrelations, Correlation } from "./correlations";
import {
  MAX_CATEGORICAL_LEVELS,
  LinearRegressionResult,
  LogisticRegressionResult,
  CategoricalLevelCount,
  CategoricalEligibility,
  EncodedTerm,
  CategoricalReferenceInfo,
  DesignMatrixResult,
  getCategoricalLevels,
  getCategoricalEligibility,
  getDefaultPositiveLevel,
  encodeBinaryTarget,
  buildDesignMatrix,
  linearRegression,
  logisticRegression,
} from "./regression";

export type {
  Correlation,
  LinearRegressionResult,
  LogisticRegressionResult,
  CategoricalLevelCount,
  CategoricalEligibility,
  EncodedTerm,
  CategoricalReferenceInfo,
  DesignMatrixResult,
};
export {
  MAX_CATEGORICAL_LEVELS,
  calculateCorrelations,
  getCategoricalLevels,
  getCategoricalEligibility,
  getDefaultPositiveLevel,
  encodeBinaryTarget,
  buildDesignMatrix,
  linearRegression,
  logisticRegression,
};
