import React, { memo, useMemo, useState, useEffect } from 'react';
import { Schema, CategoricalSchema, DataType, Value } from "@/schema";
import { Filter, Operator, CategoricalFilter, NumberFilter, DateTimeFilter } from "@/utils/filters";
import { PlusCircleIcon } from '@heroicons/react/24/outline';

const MAX_SELECT_OPTIONS = 200;

interface FilterSelectorProps {
  schema: Schema[];
  onFilterChange: (filter: Filter) => void;
}

export const FilterSelector: React.FC<FilterSelectorProps> = memo(({ schema, onFilterChange }) => {
  const [selectedSchemaKey, setSelectedSchemaKey] = useState<string>(schema[0]?.key || '');
  const [selectedOperator, setSelectedOperator] = useState<Operator>(Operator.GreaterThanOrEqual);
  const [inputValue, setInputValue] = useState<Value>('');

  const selectedSchema = useMemo(
    () => schema.find((s) => s.key === selectedSchemaKey),
    [schema, selectedSchemaKey]
  );

  const categoricalKeys = useMemo(() => {
    if (selectedSchema?.type !== DataType.Categorical) return [];
    return Object.keys((selectedSchema as CategoricalSchema).frequencies);
  }, [selectedSchema]);

  const highCardinalityCategorical = categoricalKeys.length > MAX_SELECT_OPTIONS;

  useEffect(() => {
    if (!selectedSchema) return;

    if (selectedSchema.type === DataType.Number) {
      let defaultValue: number;
      switch (selectedOperator) {
        case Operator.Equal:
        case Operator.GreaterThan:
        case Operator.GreaterThanOrEqual:
          defaultValue = selectedSchema.range.min;
          break;
        case Operator.LessThan:
        case Operator.LessThanOrEqual:
          defaultValue = selectedSchema.range.max;
          break;
        default:
          defaultValue = selectedSchema.range.min;
      }
      setInputValue(defaultValue);
      return;
    }

    if (selectedSchema.type === DataType.DateTime) {
      const defaultValue =
        selectedOperator === Operator.LessThanOrEqual
          ? selectedSchema.range.maxDateTime
          : selectedSchema.range.minDateTime;
      setInputValue(defaultValue);
      return;
    }

    if (selectedSchema.type === DataType.Categorical) {
      setInputValue((prev) => {
        if (!prev || !Object.prototype.hasOwnProperty.call(selectedSchema.frequencies, String(prev))) {
          return categoricalKeys[0] ?? '';
        }
        return prev;
      });
    }
  }, [selectedOperator, selectedSchema, categoricalKeys]);

  const handleSchemaChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const key = e.target.value;
    setSelectedSchemaKey(key);
    setSelectedOperator(Operator.Equal);

    const newSchema = schema.find((s) => s.key === key);
    if (newSchema?.type === DataType.Categorical) {
      const categoricalSchema = newSchema as CategoricalSchema;
      setInputValue(Object.keys(categoricalSchema.frequencies)[0] ?? '');
    } else {
      setInputValue('');
    }
  };

  const handleOperatorChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedOperator(e.target.value as Operator);
  };

  const handleValueChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = selectedSchema?.type === DataType.Number ? parseFloat(e.target.value) : e.target.value;
    setInputValue(value);
  };

  const handleApplyFilter = () => {
    if (!selectedSchema) return;
    let filter: Filter;

    switch (selectedSchema.type) {
      case DataType.Categorical:
        filter = {
            type: DataType.Categorical,
            schemaKey: selectedSchemaKey,
            operator: selectedOperator,
            value: inputValue as string,
        } as CategoricalFilter
        break;
      case DataType.Number:
        filter = {
          type: DataType.Number,
          schemaKey: selectedSchemaKey,
          operator: selectedOperator,
          value: inputValue as number,
        } as NumberFilter;
        break;
      case DataType.DateTime:
        filter = {
          type: DataType.DateTime,
          schemaKey: selectedSchemaKey,
          operator: selectedOperator,
          value: inputValue as string,
        } as DateTimeFilter;
        break;
      default:
        return;
    }
    onFilterChange(filter);
  };

  return (
    <div className='flex flex-wrap align-middle'>
      <select className='border border-gray-300 rounded-md p-1 w-1/3 lg:w-auto' value={selectedSchemaKey} onChange={handleSchemaChange}>
        {schema.map((s) => (
          <option key={s.key} value={s.key}>
            {s.key}
          </option>
        ))}
      </select>
      <select value={selectedOperator} onChange={handleOperatorChange}>
        {
          selectedSchema?.type === DataType.Categorical ?
          (
            <>
              <option value={Operator.Equal}>{Operator.Equal}</option>
              <option value={Operator.NotEqual}>{Operator.NotEqual}</option>
            </>
          ) : selectedSchema?.type === DataType.DateTime ?
          (
            <>
              <option value={Operator.GreaterThanOrEqual}>{Operator.GreaterThanOrEqual}</option>
              <option value={Operator.LessThanOrEqual}>{Operator.LessThanOrEqual}</option>
            </>
          ) : 
          (
            <>
              <option value={Operator.Equal}>{Operator.Equal}</option>
              <option value={Operator.NotEqual}>{Operator.NotEqual}</option>
              <option value={Operator.GreaterThan}>{Operator.GreaterThan}</option>
              <option value={Operator.GreaterThanOrEqual}>{Operator.GreaterThanOrEqual}</option>
              <option value={Operator.LessThan}>{Operator.LessThan}</option>
              <option value={Operator.LessThanOrEqual}>{Operator.LessThanOrEqual}</option>
            </>
          )
        }
      </select>
      {
        selectedSchema?.type === DataType.Categorical ?
        (
          highCardinalityCategorical ? (
            <input
              className='border border-gray-300 rounded-md p-1 w-1/3 lg:w-auto'
              type="text"
              value={inputValue as string}
              placeholder={`Enter value (${categoricalKeys.length} unique)`}
              onChange={handleValueChange}
            />
          ) : (
            <select className='border border-gray-300 rounded-md p-1 w-1/3 lg:w-auto' value={inputValue as string} onChange={handleValueChange}>
              {categoricalKeys.map((freqKey) => (
                <option key={freqKey} value={freqKey}>
                  {freqKey}
                </option>
              ))}
            </select>
          )
        ) : selectedSchema?.type === DataType.DateTime ?
        (
          <input
            className='border border-gray-300 rounded-md p-1 w-1/3 lg:w-auto'
            type="datetime-local"
            value={inputValue}
            onChange={handleValueChange}
          />
        ) :
        (
          <input
            className='border border-gray-300 rounded-md p-1 w-1/3 lg:w-auto'
            type="number"
            value={inputValue as number}
            onChange={handleValueChange}
          />
        )
      }
      <button onClick={handleApplyFilter}><PlusCircleIcon className="text-indigo-500 ml-2 h-6 w-6"/></button>
    </div>
  );
});
FilterSelector.displayName = "FilterSelector";
