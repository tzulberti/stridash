import type { ActivitySortKey, ActivitySortState } from '../lib/activity-sort';

export function SortableTh({
  label,
  column,
  sort,
  onSort,
}: {
  label: string;
  column: ActivitySortKey;
  sort: ActivitySortState;
  onSort: (key: ActivitySortKey) => void;
}) {
  const active = sort.key === column;
  return (
    <th
      className="sortable"
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" onClick={() => onSort(column)}>
        {label}
        <span className="sort-indicator" aria-hidden="true">
          {active ? (sort.direction === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  );
}
