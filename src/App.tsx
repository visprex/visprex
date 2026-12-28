import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DataType, MAX_CATEGORICAL_LEVELS, Schema, Value, getCategoricalEligibility, inferSchema } from '@/schema';
import { Dataloader, DataCard } from './components/data';
import { NavBar } from './components/navigation';
import { NoDatasetSelected, NoDateTimeDetected, NoNumericalColumnsForLineplot, NotEnoughNumericalColumns } from './components/errors';
import { classNames } from './utils';
import { ColumnarDataset } from './utils/csv';
import { ChartBarIcon, VariableIcon, CircleStackIcon, CubeTransparentIcon, CalculatorIcon, DocumentTextIcon, ArrowTrendingUpIcon } from './components/icons';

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
  import('./components/graph/CorrelationMatrix/CorrelationMatrix').then((m) => ({ default: m.CorrelationMatrix }))
);
const Modelling = lazy(() =>
  import('./components/graph/Modelling/Modelling').then((m) => ({ default: m.Modelling }))
);

const TABS = [
  {
    name: "Datasets",
    href: "#datasets",
    icon: CircleStackIcon,
  },
  {
    name: "Histogram",
    href: "#histogram",
    icon: ChartBarIcon,
  },
  {
    name: "Scatter Plot",
    href: "#scatterplot",
    icon: CubeTransparentIcon,
  },
  {
    name: "Line Plot",
    href: "#lineplot",
    icon: ArrowTrendingUpIcon,
  },
  {
    name: "Correlation Matrix",
    href: "#correlationmatrix",
    icon: CalculatorIcon,
  },
  {
    name: "Modelling",
    href: "#modelling",
    icon: VariableIcon,
  },
  {
    name: "Documentation",
    href: "https://docs.visprex.com",
    icon: DocumentTextIcon,
  }
];

export default function App() {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  const [currentTab, setCurrentTab] = useState("Datasets");
  const [matrix, setMatrix] = useState<Value[][]>([]);
  const [keys, setKeys] = useState<string[]>([]);
  const [schema, setSchema] = useState<Schema[]>([]);

  const handleDataParsed = useCallback(({ keys: nextKeys, matrix: nextMatrix }: ColumnarDataset) => {
    if (nextKeys.length === 0 || nextMatrix.length === 0) return;
    const nextSchema = inferSchema(nextKeys, nextMatrix);
    setKeys(nextKeys);
    setMatrix(nextMatrix);
    setSchema(nextSchema);
  }, []);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;
    const updateWidth = () => setWidth(el.offsetWidth);
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const { numericalCount, dateTimeCount, canModel } = useMemo(() => {
    let numCount = 0;
    let dtCount = 0;
    let targetCount = 0;
    let modelableCount = 0;
    for (let i = 0; i < schema.length; i++) {
      const col = schema[i];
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
  }, [schema]);

  const handleTabClick = (tabName: string) => {
    if (tabName === 'Documentation') return;
    setCurrentTab(tabName);
  };

  return (
    <div className='w-full'>        
      <NavBar/>
      <div ref={elementRef} className="container mx-auto p-4">
        <div className="border-b border-gray-200">
          <nav className="flex flex-col space-y-4 sm:flex-row sm:space-x-8 sm:space-y-0" aria-label="Tabs">
            {TABS.map((tab) => (
              <a
                key={tab.name}
                href={tab.href}
                target={tab.name == "Documentation" ? "_blank": undefined}
                className={classNames(
                  tab.name === currentTab
                    ? "border-indigo-500 text-indigo-600"
                    : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700",
                  "group inline-flex items-center border-b-2 px-1 py-2 text-sm font-medium"
                )}
                aria-current={tab.name === currentTab ? "page" : undefined}
                onClick={() => handleTabClick(tab.name)} rel="noreferrer"
              >
                <tab.icon
                  className={classNames(
                    tab.name === currentTab
                      ? "text-indigo-500"
                      : "text-gray-400 group-hover:text-gray-500",
                    "-ml-0.5 mr-2 h-5 w-5"
                  )}
                  aria-hidden="true"
                />
                <span>{tab.name}</span>
              </a>
            ))}
          </nav>
        </div>
        <div>
          {currentTab === 'Datasets' && 
            <>
              <Dataloader onDataParsed={handleDataParsed}/>
              {(schema.length > 0 && <DataCard schema={schema} />)}
            </>
          }
          <Suspense fallback={<div className="mt-4 text-sm text-gray-500">Loading...</div>}>
            {currentTab === 'Histogram' && (schema.length > 0 ? <Histogram height={450} width={width} matrix={matrix} keys={keys} schema={schema}/> : <NoDatasetSelected/>)}
            {currentTab === 'Scatter Plot' && 
              (schema.length > 0 ?
                numericalCount > 1 ?
                  <Scatterplot height={450} width={width} matrix={matrix} keys={keys} schema={schema}/>
                  : <NotEnoughNumericalColumns/>
              :
                <NoDatasetSelected/>
              )
            }
            {currentTab === 'Line Plot' && (schema.length > 0 ?
              dateTimeCount > 0 ?
                numericalCount > 0 ?
                  <Lineplot height={450} width={width} matrix={matrix} keys={keys} schema={schema}/>
                  : <NoNumericalColumnsForLineplot/>
                : <NoDateTimeDetected/>:
              <NoDatasetSelected/>)
            }
            {currentTab === 'Correlation Matrix' && (schema.length > 0 ? <CorrelationMatrix height={450} width={width} matrix={matrix} keys={keys} schema={schema}/> : <NoDatasetSelected/>)}
            {currentTab === 'Modelling' && (schema.length > 0 ?
              canModel ?
                <Modelling matrix={matrix} schema={schema} keys={keys}/>
                : (
                  <div className="mt-4 text-gray-600">
                    Not enough eligible columns found for modelling. Load a CSV file with <b>at least 1</b> numerical or binary categorical target and <b>at least 2</b> numerical or categorical columns (2–{MAX_CATEGORICAL_LEVELS} unique levels) in the <b>Datasets</b> tab.
                  </div>
                )
              : <NoDatasetSelected/>)}
          </Suspense>
        </div>
    </div>
  </div>
  );
}

