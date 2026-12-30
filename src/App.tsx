import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import { DataType, Dataset, MAX_CATEGORICAL_LEVELS, getCategoricalEligibility } from '@/schema';
import { useContainerWidth } from '@/hooks';
import { Dataloader, DataCard } from './components/data';
import { NavBar } from './components/navigation';
import { EmptyState } from './components/ui';
import { classNames } from './utils';
import { ParsedCsvPayload } from './utils/csvLoader';
import {
  ChartBarIcon,
  VariableIcon,
  CircleStackIcon,
  CubeTransparentIcon,
  CalculatorIcon,
  DocumentTextIcon,
  ArrowTrendingUpIcon,
} from './components/icons';

const Histogram = lazy(() =>
  import('./components/graph/Histogram/Histogram').then((m) => ({ default: m.Histogram }))
);
const Scatterplot = lazy(() =>
  import('./components/graph/Scatterplot/Scatterplot').then((m) => ({ default: m.Scatterplot }))
);
const Lineplot = lazy(() =>
  import('./components/graph/Lineplot/Lineplot').then((m) => ({ default: m.Lineplot }))
);
const CorrelationMatrix = lazy(() =>
  import('./components/graph/CorrelationMatrix/CorrelationMatrix').then((m) => ({
    default: m.CorrelationMatrix,
  }))
);
const Modelling = lazy(() =>
  import('./components/graph/Modelling/Modelling').then((m) => ({ default: m.Modelling }))
);

const TABS = [
  { name: 'Datasets', href: '#datasets', icon: CircleStackIcon },
  { name: 'Histogram', href: '#histogram', icon: ChartBarIcon },
  { name: 'Scatter Plot', href: '#scatterplot', icon: CubeTransparentIcon },
  { name: 'Line Plot', href: '#lineplot', icon: ArrowTrendingUpIcon },
  { name: 'Correlation Matrix', href: '#correlationmatrix', icon: CalculatorIcon },
  { name: 'Modelling', href: '#modelling', icon: VariableIcon },
  { name: 'Documentation', href: 'https://docs.visprex.com', icon: DocumentTextIcon },
];

const NO_DATASET_EMPTY = (
  <EmptyState>
    No dataset is selected. Please load your CSV file or select an example dataset from the{' '}
    <b>Datasets</b> tab.
  </EmptyState>
);

export default function App() {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const width = useContainerWidth(elementRef);

  const [currentTab, setCurrentTab] = useState('Datasets');
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const nextIdRef = useRef(1);

  const handleDataParsed = useCallback(({ keys, matrix, schema }: ParsedCsvPayload) => {
    if (keys.length === 0 || matrix.length === 0 || schema.length === 0) return;
    setDataset({
      id: nextIdRef.current++,
      keys,
      matrix,
      schema,
      rowCount: matrix[0].length,
    });
  }, []);

  const { numericalCount, dateTimeCount, canModel } = useMemo(() => {
    if (!dataset) return { numericalCount: 0, dateTimeCount: 0, canModel: false };
    let numCount = 0;
    let dtCount = 0;
    let targetCount = 0;
    let modelableCount = 0;
    for (let i = 0; i < dataset.schema.length; i++) {
      const col = dataset.schema[i];
      if (col.type === DataType.Number) {
        numCount++;
        targetCount++;
        modelableCount++;
      } else if (col.type === DataType.DateTime) {
        dtCount++;
      } else if (col.type === DataType.Categorical) {
        const elig = getCategoricalEligibility(col, MAX_CATEGORICAL_LEVELS);
        if (elig.eligible) modelableCount++;
        if (elig.isBinary) targetCount++;
      }
    }
    return {
      numericalCount: numCount,
      dateTimeCount: dtCount,
      canModel: targetCount >= 1 && modelableCount >= 2,
    };
  }, [dataset]);

  const handleTabClick = (tabName: string) => {
    if (tabName === 'Documentation') return;
    setCurrentTab(tabName);
  };

  return (
    <div className="w-full">
      <NavBar />
      <div ref={elementRef} className="container mx-auto p-4">
        <div className="border-b border-gray-200">
          <nav
            className="flex flex-col space-y-4 sm:flex-row sm:space-x-8 sm:space-y-0"
            aria-label="Tabs"
          >
            {TABS.map((tab) => (
              <a
                key={tab.name}
                href={tab.href}
                target={tab.name === 'Documentation' ? '_blank' : undefined}
                className={classNames(
                  tab.name === currentTab
                    ? 'border-indigo-500 text-indigo-600'
                    : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700',
                  'group inline-flex items-center border-b-2 px-1 py-2 text-sm font-medium'
                )}
                aria-current={tab.name === currentTab ? 'page' : undefined}
                onClick={() => handleTabClick(tab.name)}
                rel="noreferrer"
              >
                <tab.icon
                  className={classNames(
                    tab.name === currentTab
                      ? 'text-indigo-500'
                      : 'text-gray-400 group-hover:text-gray-500',
                    '-ml-0.5 mr-2 h-5 w-5'
                  )}
                  aria-hidden="true"
                />
                <span>{tab.name}</span>
              </a>
            ))}
          </nav>
        </div>
        <div>
          {currentTab === 'Datasets' && (
            <>
              <Dataloader onDataParsed={handleDataParsed} />
              {dataset && <DataCard schema={dataset.schema} />}
            </>
          )}
          <Suspense fallback={<div className="mt-4 text-sm text-gray-500">Loading...</div>}>
            {currentTab === 'Histogram' &&
              (dataset ? (
                <Histogram key={dataset.id} height={450} width={width} dataset={dataset} />
              ) : (
                NO_DATASET_EMPTY
              ))}
            {currentTab === 'Scatter Plot' &&
              (dataset ? (
                numericalCount > 1 ? (
                  <Scatterplot key={dataset.id} height={450} width={width} dataset={dataset} />
                ) : (
                  <EmptyState>
                    Not enough numerical columns found. Load a CSV file with <b>at least 2</b>{' '}
                    numerical columns in the <b>Datasets</b> tab.
                  </EmptyState>
                )
              ) : (
                NO_DATASET_EMPTY
              ))}
            {currentTab === 'Line Plot' &&
              (dataset ? (
                dateTimeCount > 0 ? (
                  numericalCount > 0 ? (
                    <Lineplot key={dataset.id} height={450} width={width} dataset={dataset} />
                  ) : (
                    <EmptyState>
                      No numerical columns detected. Load a CSV file with <b>at least 1</b>{' '}
                      numerical column in the <b>Datasets</b> tab.
                    </EmptyState>
                  )
                ) : (
                  <EmptyState>
                    No DateTime columns detected. Load a CSV file with <b>at least 1</b> DateTime
                    column in the <b>Datasets</b> tab.
                  </EmptyState>
                )
              ) : (
                NO_DATASET_EMPTY
              ))}
            {currentTab === 'Correlation Matrix' &&
              (dataset ? (
                <CorrelationMatrix key={dataset.id} height={450} width={width} dataset={dataset} />
              ) : (
                NO_DATASET_EMPTY
              ))}
            {currentTab === 'Modelling' &&
              (dataset ? (
                canModel ? (
                  <Modelling key={dataset.id} dataset={dataset} />
                ) : (
                  <EmptyState>
                    Not enough eligible columns found for modelling. Load a CSV file with{' '}
                    <b>at least 1</b> numerical or binary categorical target and <b>at least 2</b>{' '}
                    numerical or categorical columns (2–{MAX_CATEGORICAL_LEVELS} unique levels) in
                    the <b>Datasets</b> tab.
                  </EmptyState>
                )
              ) : (
                NO_DATASET_EMPTY
              ))}
          </Suspense>
        </div>
      </div>
    </div>
  );
}

