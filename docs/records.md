# Running records

The `/records` page (menu: **Records**) shows the fastest **RUN** time for
standard distance marks within a selected time range.

## Time filter

- Default range on a fresh load is **1y** (current calendar year to date).
- Presets: **7d**, **1m**, **1y**, and **all**.
- Custom start/end dates use the same date pickers as the dashboard/filter
  builder; changing them updates the page and URL.
- The URL persists `from` / `to`, or `range=all` for an explicit all-time
  range.

## Distance marks

Each record uses the same inclusive margins as the Performance distance
breakdown, but only the five record marks are shown:

| Record | Distance range |
|---|---|
| 5 km | 5–5.1 km |
| 10 km | 10–10.1 km |
| 15 km | 15–15.2 km |
| Half marathon | 21.1–21.3 km |
| Full marathon | 42–43 km |

Only activities of type `RUN` are considered. For each mark the page compares
two sets of columns:

- **Selected range** — fastest time (plus activity and date) within the
  selected time filter.
- **All time** — fastest time (plus activity and date) over the complete
  history.

For each set the page selects the lowest `durationS`; equal durations keep
the earlier activity. Missing records display `—`. Each record links to its
activity detail page.

## API usage

The page sends two first-page `QUERY /api/activities/query` requests with
`limit: 1` and `types: ["RUN"]`: one with the selected `from` / `to` bounds
for the filtered columns, and one without date bounds for all-time columns.
The full-result `distancePoints` rows include `id`, `headline`, `type`,
`startTime`, `distanceM`, and `durationS`, which are used to compute the
records client-side.
