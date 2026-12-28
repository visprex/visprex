import React, { useMemo, useState, useEffect } from 'react';
import {
  MAX_CATEGORICAL_LEVELS,
  LinearRegressionResult,
  LogisticRegressionResult,
  buildDesignMatrix,
  encodeBinaryTarget,
  getCategoricalEligibility,
  getCategoricalLevels,
  getDefaultPositiveLevel,
  linearRegression,
  logisticRegression,
} from '@/core';
import { Value, Schema, DataType } from '@/schema';

interface ModellingProps {
  matrix: Value[][];
  schema: Schema[];
  keys: string[];
}

enum ResultColumn {
  Coefficient = 'Coefficient',
  OddsRatio = 'Odds Ratio',
  StdError = 'Standard Error',
  ConfidenceInterval = '95% Conf. Interval',
  ZScore = 'Z-Score',
  PValue = 'P-Value'
}

type RegressionModelResult =
  | { kind: 'ols'; data: LinearRegressionResult }
  | { kind: 'logistic'; data: LogisticRegressionResult };

const formatOddsRatio = (val: number) => {
  if (!Number.isFinite(val)) return '∞';
  if (val >= 10000 || (val > 0 && val < 0.005)) return val.toExponential(2);
  return val.toFixed(2);
};

const getColumnValue = (model: RegressionModelResult, column: ResultColumn, idx: number) => {
  const result = model.data;
  switch (column) {
    case ResultColumn.Coefficient: {
      const coef = result.coefficients[idx];
      const absZ = Math.abs(result.zScores[idx]);
      const stars =
        absZ > 2.58
          ? '***'
          : absZ > 1.96
          ? '**'
          : absZ > 1.645
          ? '*'
          : '';
      return `${coef.toFixed(2)} ${stars}`;
    }
    case ResultColumn.OddsRatio:
      if (model.kind !== 'logistic' || idx === 0) return '—';
      return formatOddsRatio(model.data.oddsRatios[idx]);
    case ResultColumn.StdError:
      return result.standardErrors[idx].toFixed(2);
    case ResultColumn.ConfidenceInterval:
      return `[${result.confidenceIntervals[idx][0].toFixed(2)}, ${result.confidenceIntervals[idx][1].toFixed(2)}]`;
    case ResultColumn.ZScore:
      return result.zScores[idx].toFixed(2);
    case ResultColumn.PValue:
      return result.pValues[idx].toFixed(2);
    default:
      return '';
  }
};

function findDefaultYIdx(schema: Schema[]): number {
  const firstNumeric = schema.find((item) => item.type === DataType.Number);
  if (firstNumeric) return firstNumeric.index;
  const firstBinaryCat = schema.find(
    (item) => item.type === DataType.Categorical && getCategoricalEligibility(item).isBinary
  );
  return firstBinaryCat ? firstBinaryCat.index : 0;
}

export const Modelling: React.FC<ModellingProps> = ({ matrix, schema, keys }) => {
  const [xIdxs, setXIdxs] = useState<number[]>([]);
  const [yIdx, setYIdx] = useState<number>(() => findDefaultYIdx(schema));
  const [referenceOverrides, setReferenceOverrides] = useState<Record<number, string>>({});
  const [positiveClassOverrides, setPositiveClassOverrides] = useState<Record<number, string>>({});

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );
  const [selectedColumn, setSelectedColumn] = useState<ResultColumn>(ResultColumn.Coefficient);

  // Reset selections cleanly if a new dataset schema is loaded
  useEffect(() => {
    setYIdx(findDefaultYIdx(schema));
    setXIdxs([]);
    setReferenceOverrides({});
    setPositiveClassOverrides({});
  }, [schema]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const handleChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const columnMeta = useMemo(
    () =>
      schema.map((col) => {
        if (col.type === DataType.Number) {
          return {
            canBeY: true,
            canBeX: true,
            isBinaryCat: false,
            isHighCardinality: false,
            yTitle: 'Numerical (Linear Regression)',
            xTitle: 'Numerical predictor',
          };
        }
        if (col.type === DataType.Categorical) {
          const elig = getCategoricalEligibility(col, MAX_CATEGORICAL_LEVELS);
          return {
            canBeY: elig.isBinary,
            canBeX: elig.eligible,
            isBinaryCat: elig.isBinary,
            isHighCardinality: elig.levelCount > MAX_CATEGORICAL_LEVELS,
            yTitle: elig.isBinary
              ? 'Binary categorical (Logistic Regression)'
              : `Disabled: Y must be numerical or binary categorical (${elig.levelCount} levels)`,
            xTitle: elig.eligible
              ? `Categorical predictor (${elig.levelCount} levels)`
              : `Disabled: ${elig.reason ?? 'ineligible categorical column'}`,
          };
        }
        return {
          canBeY: false,
          canBeX: false,
          isBinaryCat: false,
          isHighCardinality: false,
          yTitle: 'DateTime columns are not supported in modelling',
          xTitle: 'DateTime columns are not supported in modelling',
        };
      }),
    [schema]
  );

  const hasHighCardinalityColumns = useMemo(
    () => columnMeta.some((m) => m.isHighCardinality),
    [columnMeta]
  );

  const ySchema = schema[yIdx];
  const isLogistic = ySchema?.type === DataType.Categorical;

  const targetLevels = useMemo(() => {
    if (!isLogistic || !matrix[yIdx]) return [];
    return getCategoricalLevels(matrix[yIdx]);
  }, [isLogistic, matrix, yIdx]);

  const positiveLevel = useMemo(() => {
    if (!isLogistic || targetLevels.length === 0) return '';
    const override = positiveClassOverrides[yIdx];
    if (override !== undefined && targetLevels.some((l) => l.level === override)) {
      return override;
    }
    return getDefaultPositiveLevel(targetLevels);
  }, [isLogistic, targetLevels, positiveClassOverrides, yIdx]);

  const negativeLevel = useMemo(() => {
    if (!isLogistic || targetLevels.length < 2) return '';
    return targetLevels.find((l) => l.level !== positiveLevel)?.level ?? '';
  }, [isLogistic, targetLevels, positiveLevel]);

  const columnOptions = useMemo(
    () =>
      isLogistic
        ? Object.values(ResultColumn)
        : Object.values(ResultColumn).filter((c) => c !== ResultColumn.OddsRatio),
    [isLogistic]
  );

  useEffect(() => {
    if (!isLogistic && selectedColumn === ResultColumn.OddsRatio) {
      setSelectedColumn(ResultColumn.Coefficient);
    }
  }, [isLogistic, selectedColumn]);

  const { design, designError } = useMemo(() => {
    if (xIdxs.length === 0) {
      return { design: null, designError: null };
    }
    try {
      return {
        design: buildDesignMatrix(matrix, schema, xIdxs, referenceOverrides, MAX_CATEGORICAL_LEVELS),
        designError: null,
      };
    } catch (err) {
      return {
        design: null,
        designError: err instanceof Error ? err.message : 'Unable to encode selected predictors.',
      };
    }
  }, [matrix, schema, xIdxs, referenceOverrides]);

  const targetVector = useMemo(() => {
    const rawCol = matrix[yIdx];
    if (!rawCol || !ySchema) return [];
    if (ySchema.type === DataType.Categorical) {
      return encodeBinaryTarget(rawCol, positiveLevel);
    }
    return rawCol as number[];
  }, [matrix, yIdx, ySchema, positiveLevel]);

  const { model, regressionError } = useMemo<{
    model: RegressionModelResult | null;
    regressionError: string | null;
  }>(() => {
    if (designError) {
      return { model: null, regressionError: designError };
    }
    if (!design || design.X.length === 0 || targetVector.length === 0) {
      return { model: null, regressionError: null };
    }
    try {
      if (isLogistic) {
        return {
          model: { kind: 'logistic', data: logisticRegression(design.X, targetVector) },
          regressionError: null,
        };
      }
      return {
        model: { kind: 'ols', data: linearRegression(design.X, targetVector) },
        regressionError: null,
      };
    } catch (err) {
      return {
        model: null,
        regressionError:
          err instanceof Error
            ? err.message
            : `Unable to fit ${isLogistic ? 'logistic' : 'linear'} regression model.`,
      };
    }
  }, [design, designError, targetVector, isLogistic]);

  const sampleSize = design?.X[0]?.length ?? 0;
  const rows = useMemo(() => {
    if (!design) return [];
    return [
      { key: 'Intercept', idx: 0 },
      ...design.terms.map((term, i) => ({ key: term.label, idx: i + 1 })),
    ];
  }, [design]);

  const references = design?.references ?? [];

  return (
    <div>
      <div className="flex flex-col items-center justify-center mt-4">
        <h1 className="text-gray-600 font-semibold">Model Specification</h1>
      </div>
      <h4 className="text-gray-500 my-2">Y: Dependent Variable</h4>
      <div key="y" className="flex overflow-x-auto">
        {keys.map((key, idx) => {
          const meta = columnMeta[idx];
          const disabled = !meta?.canBeY;
          const active = idx === yIdx;
          return (
            <button
              key={key}
              disabled={disabled}
              title={meta?.yTitle}
              className={`
                border ${active ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                m-1 rounded-md px-2 py-1 text-sm
                ${active ? 'bg-indigo-500' : 'text-indigo-500'}
                ${active ? 'opacity-100' : 'opacity-70'}
                ${disabled ? 'cursor-not-allowed border-gray-400 bg-gray-200 opacity-50' : ''}
                h-8 whitespace-nowrap text-ellipsis
              `}
              onClick={() => {
                setYIdx(idx);
                if (xIdxs.includes(idx)) {
                  setXIdxs((prev) => prev.filter((v) => v !== idx));
                }
              }}
            >
              {key}
            </button>
          );
        })}
      </div>
      {isLogistic && targetLevels.length === 2 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-600">
          <span className="font-medium text-gray-500">Positive class (Y = 1):</span>
          <select
            aria-label={`Positive class for ${ySchema.key}`}
            className="border border-gray-300 rounded px-2 py-0.5 text-xs bg-white text-gray-700 focus:border-indigo-500 focus:outline-none"
            value={positiveLevel}
            onChange={(e) =>
              setPositiveClassOverrides((prev) => ({ ...prev, [yIdx]: e.target.value }))
            }
          >
            {targetLevels.map(({ level, count }) => (
              <option key={level} value={level}>
                {level} ({count})
              </option>
            ))}
          </select>
          <span className="text-gray-500">
            vs <span className="font-medium text-gray-700">{negativeLevel}</span> (0)
          </span>
        </div>
      )}

      <h4 className="text-gray-500 my-2">X: Independent Variables</h4>
      <div key="x" className="flex overflow-x-auto">
        {keys.map((key, idx) => {
          const meta = columnMeta[idx];
          const isTarget = idx === yIdx;
          const disabled = !meta?.canBeX || isTarget;
          const active = xIdxs.includes(idx);
          const title = isTarget ? 'Currently selected as Y' : meta?.xTitle;
          return (
            <button
              key={key}
              disabled={disabled}
              title={title}
              className={`
                border ${active ? 'bg-indigo-500 text-white' : 'border-indigo-500'}
                m-1 rounded-md px-2 py-1 text-sm
                ${active ? 'bg-indigo-500' : 'text-indigo-500'}
                ${active ? 'opacity-100' : 'opacity-70'}
                ${disabled ? 'cursor-not-allowed border-gray-400 bg-gray-200 opacity-50' : ''}
                h-8 whitespace-nowrap text-ellipsis
              `}
              onClick={() =>
                setXIdxs((prev) => (prev.includes(idx) ? prev.filter((v) => v !== idx) : [...prev, idx]))
              }
            >
              {key}
            </button>
          );
        })}
      </div>
      {hasHighCardinalityColumns && (
        <p className="mt-1 text-xs text-gray-500">
          Categorical columns with more than {MAX_CATEGORICAL_LEVELS} unique levels are disabled.
        </p>
      )}
      {references.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-600">
          <span className="font-medium text-gray-500">Reference (baseline):</span>
          {references.map((ref) => (
            <label key={ref.columnIdx} className="inline-flex items-center gap-1.5">
              <span className="font-medium text-indigo-900">{ref.key}</span>
              <select
                aria-label={`Reference category for ${ref.key}`}
                className="border border-gray-300 rounded px-2 py-0.5 text-xs bg-white text-gray-700 focus:border-indigo-500 focus:outline-none"
                value={ref.referenceLevel}
                onChange={(e) =>
                  setReferenceOverrides((prev) => ({ ...prev, [ref.columnIdx]: e.target.value }))
                }
              >
                {ref.levels.map(({ level, count }) => (
                  <option key={level} value={level}>
                    {level} ({count})
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}

      <hr className="border-gray-400 my-4" />
      <div className="flex flex-col items-center justify-center w-full">
        <div className="flex items-center gap-2">
          <h1 className="text-gray-600 font-semibold">Model Summary</h1>
          <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            {isLogistic ? 'Logistic Regression' : 'Linear Regression (OLS)'}
          </span>
        </div>
        {model && design && model.data.coefficients.length === design.terms.length + 1 ? (
          <>
            <div className="text-center mx-2 my-2 break-words">
              <span className="block sm:inline">
                {model.kind === 'logistic' ? (
                  <>
                    logit(P(
                    <i className="font-semibold text-indigo-900">{ySchema.key}</i>
                    {' = '}
                    <span className="font-semibold text-indigo-900">{positiveLevel}</span>))
                  </>
                ) : (
                  <i className="font-semibold text-indigo-900">{ySchema.key}</i>
                )}
                {' = '}
                {model.data.coefficients[0] >= 0
                  ? model.data.coefficients[0].toFixed(2)
                  : `- ${Math.abs(model.data.coefficients[0]).toFixed(2)}`}
              </span>
              {design.terms.map((term, idx) => {
                const coef = model.data.coefficients[idx + 1];
                const piece = (
                  <>
                    {' '}
                    {coef >= 0 ? '+' : '-'} {Math.abs(coef).toFixed(2)} ×{' '}
                    <i className="font-semibold text-indigo-900">{term.label}</i>
                  </>
                );
                return isMobile ? (
                  <div key={term.label}>{piece}</div>
                ) : (
                  <React.Fragment key={term.label}>{piece}</React.Fragment>
                );
              })}
              {model.kind === 'ols' && (
                <>
                  {' + '}
                  <i className="text-gray-700">error</i>
                </>
              )}
            </div>
            {isMobile ? (
              <div className="flex flex-col items-center text-sm w-full">
                {model.kind === 'ols' ? (
                  <p>
                    <span className="font-semibold text-indigo-900">R²:</span>{' '}
                    {model.data.rSquared.toFixed(4)}
                  </p>
                ) : (
                  <>
                    <p>
                      <span className="font-semibold text-indigo-900">Pseudo-R² (McFadden):</span>{' '}
                      {model.data.pseudoRSquared.toFixed(4)}
                    </p>
                    <p className="mt-1">
                      <span className="font-semibold text-indigo-900">Accuracy:</span>{' '}
                      {(model.data.accuracy * 100).toFixed(1)}%
                    </p>
                  </>
                )}
                <p className="mt-1 mb-2">
                  <span className="font-semibold text-indigo-900">Sample Size:</span> {sampleSize}
                </p>

                <select
                  className="border border-indigo-400 rounded-md px-3 py-1 text-sm mb-4 w-3/4"
                  value={selectedColumn}
                  onChange={(e) => setSelectedColumn(e.target.value as ResultColumn)}
                >
                  {columnOptions.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
                <div className="w-full overflow-x-auto">
                  <table className="w-full table-auto border-collapse border border-gray-300">
                    <thead>
                      <tr>
                        <th className="border px-4 py-2">Variable</th>
                        <th className="border px-4 py-2">{selectedColumn}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ key, idx }) => (
                        <tr key={key}>
                          <td className="border px-4 py-2">
                            <i className="font-semibold text-indigo-900">{key}</i>
                          </td>
                          <td className="border px-4 py-2">
                            {getColumnValue(model, selectedColumn, idx)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-gray-500 text-right mt-2">
                  <span className="mr-4">* p &lt; 0.10</span>
                  <span className="mr-4">** p &lt; 0.05</span>
                  <span>*** p &lt; 0.01</span>
                </p>
                {references.length > 0 && (
                  <p className="text-xs text-gray-500 text-center mt-1">
                    Reference categories:{' '}
                    {references.map((r) => `${r.key} = ${r.referenceLevel}`).join(', ')}
                  </p>
                )}
                {model.kind === 'logistic' && (
                  <p className="text-xs text-gray-500 text-center mt-1">
                    Target coding: {ySchema.key} = {positiveLevel} (1) vs {negativeLevel} (0)
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center mt-4 text-sm text-gray-700 w-full overflow-x-auto">
                {model.kind === 'ols' ? (
                  <p>
                    <span className="font-semibold text-indigo-900">R²:</span>{' '}
                    {model.data.rSquared.toFixed(4)}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-6">
                    <p>
                      <span className="font-semibold text-indigo-900">Pseudo-R² (McFadden):</span>{' '}
                      {model.data.pseudoRSquared.toFixed(4)}
                    </p>
                    <p>
                      <span className="font-semibold text-indigo-900">Accuracy:</span>{' '}
                      {(model.data.accuracy * 100).toFixed(1)}%
                    </p>
                  </div>
                )}
                <p className="mt-1">
                  <span className="font-semibold text-indigo-900">Sample Size:</span> {sampleSize}
                </p>
                <table className="table-auto border-collapse border border-gray-400 mt-4 min-w-full">
                  <thead>
                    <tr>
                      <th className="border px-4 py-2">Variable</th>
                      <th className="border px-4 py-2">
                        {model.kind === 'logistic' ? 'Coefficient (Log-Odds)' : 'Coefficient'}
                      </th>
                      {model.kind === 'logistic' && (
                        <th className="border px-4 py-2">Odds Ratio</th>
                      )}
                      <th className="border px-4 py-2">Standard Error</th>
                      <th className="border px-4 py-2">95% Conf. Interval</th>
                      <th className="border px-4 py-2">Z-Score</th>
                      <th className="border px-4 py-2">P-Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ key, idx }) => (
                      <tr key={key}>
                        <td className="border px-4 py-2">
                          <i className="font-semibold text-indigo-900">{key}</i>
                        </td>
                        <td className="border px-4 py-2">
                          {getColumnValue(model, ResultColumn.Coefficient, idx)}
                        </td>
                        {model.kind === 'logistic' && (
                          <td className="border px-4 py-2">
                            {getColumnValue(model, ResultColumn.OddsRatio, idx)}
                          </td>
                        )}
                        <td className="border px-4 py-2">
                          {getColumnValue(model, ResultColumn.StdError, idx)}
                        </td>
                        <td className="border px-4 py-2">
                          {getColumnValue(model, ResultColumn.ConfidenceInterval, idx)}
                        </td>
                        <td className="border px-4 py-2">
                          {getColumnValue(model, ResultColumn.ZScore, idx)}
                        </td>
                        <td className="border px-4 py-2">
                          {getColumnValue(model, ResultColumn.PValue, idx)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-gray-500 text-right mt-2">
                  <span className="mr-4">* p &lt; 0.10</span>
                  <span className="mr-4">** p &lt; 0.05</span>
                  <span>*** p &lt; 0.01</span>
                </p>
                {references.length > 0 && (
                  <p className="text-xs text-gray-500 mt-1">
                    Reference categories:{' '}
                    {references.map((r) => `${r.key} = ${r.referenceLevel}`).join(', ')}
                  </p>
                )}
                {model.kind === 'logistic' && (
                  <p className="text-xs text-gray-500 mt-1">
                    Target coding: {ySchema.key} = {positiveLevel} (1) vs {negativeLevel} (0)
                  </p>
                )}
              </div>
            )}
          </>
        ) : regressionError ? (
          <div className="my-4 text-red-500 text-center">{regressionError}</div>
        ) : (
          <div className="my-4 text-gray-900 text-center">
            Select a dependent variable and at least one independent variable to see the model summary.
          </div>
        )}
      </div>
    </div>
  );
};

export default Modelling;