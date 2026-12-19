# Advanced activity search

The web app's `/search` page is a small query builder for the activity history.
Every condition is combined with **AND**; an empty condition is simply ignored.
The **Performance** page (`/performance`) uses the same query builder component
(`ActivityFilterBuilder`) and URL parameter shape, so filter changes apply to
both pages.

## Filters

The builder is compact and dynamic: each condition is a single row with a
**filter field** select, an **operation** select, and a value control that
changes with the field. Only one row (Date range) is shown initially; use
**+ Add filter** to add another field. Available operations depend on the field:

- Numeric fields (Aerobic TE, Anaerobic TE, Distance) and Duration: `>=`,
  `==`, `<=`, or `between` (two values).
- Date range: `between` (start and end, either side optional), with the 7d /
  1m / 1y / all presets.
- Duration uses the browser's native time input with hour/minute precision
  (for example `01:30` or `00:45`) and converts the selected time to whole
  seconds for the query.
- Multi-select fields (Activity Type, Gear, benefits, Training status): `any of`
  with a searchable multi-select value picker.

| Filter field | Value control | JSON body field |
|---|---|---|
| Date range | start date, end date (either side optional), plus 7d / 1m / 1y / all presets | `from`, `to` (ISO datetimes) |
| Activity Type | multi-select activity types with emoji labels (RUN, RIDE, VIRTUAL_RIDE, WALK, HIKE, SWIM, WORKOUT, OTHER) | `types: ["RUN", "RIDE"]` |
| Gear | multi-select gear items, no gear, or any gear | `gearId: "<uuid>"`, `gearIds: ["<uuid>", …]` or `noGear: true` |
| Aerobic benefit | multi-select humanized Garmin benefit labels | `aerobicBenefit: ["IMPROVING_AEROBIC_BASE", "RECOVERY"]` |
| Anaerobic benefit | multi-select humanized Garmin benefit labels | `anaerobicBenefit: ["NO_ANAEROBIC_BENEFIT"]` |
| Training status | multi-select humanized Garmin Training Statuses | `trainingStatus: ["MAINTAINING", "PRODUCTIVE"]` |
| Aerobic TE | comparison operator (`>=`, `==`, `<=`, `between`) plus value(s) `0`–`5` | `aerobicTeGte`, `aerobicTeEq`, `aerobicTeLte` |
| Anaerobic TE | comparison operator (`>=`, `==`, `<=`, `between`) plus value(s) `0`–`5` | `anaerobicTeGte`, `anaerobicTeEq`, `anaerobicTeLte` |
| Duration | comparison operator (`>=`, `==`, `<=`, `between`) plus native hour/minute time input value(s) (`HH:MM`) | `durationMinS`, `durationMaxS` (seconds) |
| Distance | comparison operator (`>=`, `==`, `<=`, `between`) plus value(s) in the active unit (km or mi) | `distanceMinM`, `distanceMaxM` (meters) |

The multi-select dropdowns (Activity Type, Gear, Aerobic benefit, Anaerobic
benefit, Training status) show checked options, selected chips, colored
swatches for benefit/status categories, and a **Clear selection** action.
Values inside one filter are combined with **OR**; different filters are still
combined with **AND**.

The benefit/status filters use the code base without the trailing Garmin
variant ordinal, so `MAINTAINING` matches `MAINTAINING_2` / `MAINTAINING_3` and
`IMPROVING_AEROBIC_BASE` matches `IMPROVING_AEROBIC_BASE_8`. Longer bases that
share a prefix (for example `OVERREACHING_TEMPO` vs `OVERREACHING`) are matched
separately.

The **Aerobic TE** and **Anaerobic TE** filters compare Garmin Training Effect
numbers (`0`–`5`) using `>=` (`gte`), `==` (`eq`), `<=` (`lte`) or `between`
(`gte` + `lte`). Values outside `0`–`5` and inverted `between` ranges are
rejected client- and server-side. Equality uses a small tolerance because
Garmin float readings can arrive with binary precision artifacts (for example
`3.79999995`), so `== 3.8` still matches the displayed one-decimal value.

**Duration** is a time filter using the browser's native `input[type=time]`
control with one-minute precision (`HH:MM`, limited to `00:00`–`23:59`). It
uses the same four comparison operations. `>=` sends `durationMinS`, `<=`
sends `durationMaxS`, `==` sends equal minimum/maximum bounds, and `between`
sends both bounds. Values are stored as seconds in the query and URL. Inverted
ranges and invalid server values are rejected.

**Distance** uses the same four comparison operations. `>=` sends
`distanceMinM`, `<=` sends `distanceMaxM`, `==` sends equal minimum/maximum
bounds, and `between` sends both bounds. Values are stored in meters; the input
displays the active unit.

The result table is paginated 100 rows at a time; **Load more** passes the
previous `nextCursor` back to the same query. Any data column header can be
clicked to sort the loaded rows, and clicking it again reverses the order.

The per-activity-type **Summary by type** card (activity count, total
distance, total duration, average distance and average duration for the
**entire filtered result set**, not just the loaded page) and the two
**Distance charts** live on the **Performance** page (`/performance`)
alongside the **Training benefits** and **Training status** count widgets.
Clicking a type row in the summary toggles a second **Distance breakdown**
table for that type, counted from the full-set `distancePoints`: 5 km mark
(`5`–`5.1 km`), 10 km (`10`–`10.1 km`), 15 km (`15`–`15.2 km`), half marathon
(`21.1`–`21.3 km`), more than half marathon (`21.3`–`42 km`), marathon
(`42`–`43 km`), and **Other** for every other or unknown distance. Clicking any
known bucket except **Other** navigates to Advanced Search with the same date
range, the selected activity type (for example `RUN` from the running
breakdown), the matching distance bounds in meters, and only the date/type/
distance filter rows shown.
The server computes the summary with a grouped aggregate alongside the first
page; the averages are derived from those totals in the UI. That page uses the
shared filter builder and queries the same API with `limit: 1`, using the
full-result groups returned for the filtered result set. It also shows two
date-stacked bar charts: **Benefits by date** (separate aerobic and anaerobic
charts, each segment colored by benefit) and **Training status by date**
(segments colored by status). Each bar is one UTC date, with a legend and
hover breakdown. Legend items and count-list rows are clickable like Datadog
series toggles: clicking one isolates it, further clicks add/remove categories,
and clicking the last isolated item restores all series.

Below the summary are two distance charts, also covering the full filtered set:

- **Distance per day / week / month** — total distance for each grouping
  bucket. Days are UTC dates, weeks start on Monday UTC, and months are UTC
  calendar months. Monthly axis labels sit directly under their bar columns
  (thinned when there are too many months to label without overlap). Bars are
  narrowed automatically when buckets fall close together so they do not
  overlap.
- **Cumulative distance** — running total over the same grouped series.

Both charts have an activity-type filter and a **Group by** selector (default
**Day**, with **Week** and **Month** options). Their X axes use the applied
search date range, so the charts extend through the end of the filtered period
even when the last activity happened earlier. The `/activities/query` response
returns the chronological `distancePoints` used by these charts.

## Query-builder behaviour

These controls are the shared `ActivityFilterBuilder` used by both Advanced Search
and Performance.

- Only the Date range row is shown by default. On a fresh page load with no
  explicit date bounds in the URL, the Date range defaults to the **1y**
  preset (current calendar year to date). Use `all` to remove date bounds;
  explicit all-range links include `range=all` in the URL. Use **+ Add filter**
  to append a row, change its **filter field** select to choose another field,
  and use the row's `×` button to remove it. Switching a field clears the old
  field's value; changing the operation clears the hidden second value for
  single-value operations.
- Each field is available once at a time; field pickers only offer unused
  fields. Removing a row clears its value.
- The date row has the same quick presets as the dashboard: last 7 days,
  the current calendar month to date (1m), the current calendar year to date
  (1y), and all. A preset fills the two date fields; press **Search** to apply
  it.
- **Search** applies the current form. **Clear filters** resets all values,
  returns the builder to the default Date range row, and runs an unfiltered
  search.
- Numeric ranges are validated client-side (the minimum cannot exceed the
  maximum) and again server-side. Training Effect values must be between `0`
  and `5`. Duration ranges cannot be inverted.
- The current form is written to the URL as `from`, `to`, `types`, `gearId` /
  `gearIds` or `noGear=1`, `aerobicBenefit`, `anaerobicBenefit`,
  `trainingStatus` (multi values comma-separated), `aerobicTeGte` /
  `aerobicTeEq` / `aerobicTeLte`, `anaerobicTeGte` / `anaerobicTeEq` /
  `anaerobicTeLte`, `durationMinS`, `durationMaxS`, `dminM`, `dmaxM`,
  `range=all` for an explicit all-date filter, plus `show` when some filter
  rows are hidden. Search links are therefore shareable and survive a reload.
- `gearId` and `noGear` are mutually exclusive; combining them returns `400`.
- Distance values are stored in meters in the URL/API; the inputs display the
  user's selected unit.

## API

The web page uses HTTP `QUERY` (RFC 10008) so filters can grow into nested or
large structures without URL-length limits:

```http
QUERY /api/activities/query
Authorization: Bearer <token>
Content-Type: application/json

{
  "from": "2026-11-01T00:00:00.000Z",
  "to": "2026-11-30T23:59:59.999Z",
  "types": ["RUN", "RIDE"],
  "noGear": true,
  "aerobicTeGte": 3.5,
  "anaerobicTeEq": 1.2,
  "durationMinS": 1800,
  "durationMaxS": 5400,
  "distanceMinM": 5000,
  "distanceMaxM": 25000,
  "limit": 100
}
```

The response is
`{ items, nextCursor, summary, distancePoints, benefitCounts, trainingStatusCounts, performancePoints }`;
pass `cursor` in the body to fetch the next page. The filter fields accept either
a single value or an array (arrays are OR-combined); `GET /api/activities` also
accepts comma-separated `gearIds`, `aerobicBenefit`, `anaerobicBenefit` and
`trainingStatus` values. `summary` contains one
`{ type, count, distanceM, durationS }` row per matching activity type and
always covers the full filtered set, not only the current page.
`distancePoints` is the chronological
`{ id, headline, type, startTime, distanceM, durationS }` list used by the
distance charts and the Records page. `benefitCounts` is
`{ aerobic: [{ code, count }], anaerobic: [{ code, count }] }`, with counts
taken across the full filtered result set and raw codes sorted by count.
`trainingStatusCounts` is `[{ status, count }]`, using raw Training Status
phrases across the same full result set. `performancePoints` is the
chronological
`[{ type, startTime, aerobicTeMessage, anaerobicTeMessage, trainingStatus }]`
list used by the Performance page's date-stacked charts. Invalid types/ids/ranges return `400`. Filters are always scoped to the
authenticated user, so a foreign `gearId` simply returns no activities.

The browser client sends `fetch(..., { method: 'QUERY' })` (uppercase; Fetch
does not normalize it). The web app is same-origin, so this does not trigger a
CORS preflight; a cross-origin client would need `OPTIONS` to allow `QUERY`.
Reverse proxies and WAFs must also pass the method through rather than
rejecting it as unknown.

`GET /api/activities` remains available with the original query-string
parameters (`limit`, `cursor`, `from`, `to`, `types`, `gearId`, `noGear`,
`aerobicTeGte`, `aerobicTeEq`, `aerobicTeLte`, `anaerobicTeGte`,
`anaerobicTeEq`, `anaerobicTeLte`, `durationMinS`, `durationMaxS`,
`distanceMinM`, `distanceMaxM`) for the dashboard, MCP server and clients that
cannot send `QUERY`. Both routes share the same filtering and cursor logic.

## Extending the builder

A new filter needs three small additions:

1. add its id to `SEARCH_FILTERS` in
   `apps/web/src/lib/activity-filters.ts`;
2. add the row control to `apps/web/src/components/ActivityFilterBuilder.tsx`
   and include the value in `activityQueryBody` /
   `syncActivityFiltersUrl` (shared by both pages);
3. extend `activityQuerySchema` and the shared `activityFeedPage` helper in
   `apps/server/src/routes/activity-query.ts` and
   `apps/server/src/routes/activities.ts`.

Keep filters AND-combined and URL-serialisable; that preserves the existing
share-link and cursor-pagination behaviour.
