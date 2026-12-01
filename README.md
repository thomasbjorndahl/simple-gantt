# simple-gantt
Simple jQuery plugin that draws a gantt chart on a `<canvas>`. No date library needed.

## Usage

simple-gantt is a jQuery plugin and needs `jquery` (3.5+ or 4.x). It has no other dependencies.

```html
<script src="jquery.js"></script>
<script src="simpleGantt.js"></script>
<canvas id="gantt"></canvas>
<script>
  $('#gantt').simpleGantt({
    colors: { project: '#283746', review: '#e0a100' },
    data: {
      Start: '2026-01-01',
      End: '2026-12-31',
      Tasks: [
        { Name: 'Build', Start: '2026-03-01', End: '2026-06-01', TaskType: 'project', Description: 'Optional' },
        { Name: 'Review', Start: '2026-06-01', End: '2026-06-15', TaskType: 'review' }
      ]
    }
  });
</script>
```

The script also loads through CommonJS (`require('simple-gantt')`) and AMD. If jQuery can't be loaded at that point (jQuery 4 needs a `window`), the plugin is still exported and you can attach it yourself:

```js
$.fn.simpleGantt = require('simple-gantt');
```

## Data

| Field | Required | Description |
|---|---|---|
| `data.Start`, `data.End` | yes | Date range of the chart. See [Dates](#dates). |
| `data.Tasks` | yes | Array of tasks, drawn top to bottom. |
| `task.Name` | yes | Title shown in the task's left column. |
| `task.Start`, `task.End` | yes | Date range of the task bar. See [Dates](#dates). |
| `task.Description` | no | Text under the title, wrapped to fit. |
| `task.TaskType` | no | Key into `colors`. Gives the task its color and a legend entry. |

`data.TotalDays` is no longer needed. The day range comes from `Start` and `End`, and `TotalDays` is ignored if given.

### Dates

Dates can be given as:
- **ISO strings.** A date-only string such as `'2026-03-01'` means local midnight. A string with a time and no zone, such as `'2026-03-01T08:00:00'`, is local time. A string ending in `Z` or with an offset is that exact moment.
- **`Date` objects or timestamps.**
- **Objects from a date library:** anything with `toDate()` (moment, Day.js) or `toJSDate()` (Luxon).

## Options

All options are optional. Nested options (`taskTitle`, `heading`, `legend`, `shadow` and so on) can be given in part, e.g. `taskTitle: { font: '18px Arial' }`, and the rest keep their defaults.

### Layout

| Option | Default | Description |
|---|---|---|
| `scale` | `true` | Size the canvas to its parent's width. With `false` the canvas keeps the size you gave it. |
| `minHeight` | – | Minimum canvas height when `scale` is on. Without it the parent's height is used. The canvas always grows to fit all tasks. |
| `margin` | `5` | Space around the chart. |
| `taskHeight` | `60` | Height of each task row. |
| `taskSpacing` | `10` | Space between task rows. |
| `taskContentHeight` | `20` | Vertical padding inside a row. The bar is `taskHeight - taskContentHeight` high. |
| `heading.height` | `60` | Height of the year/month heading. |
| `heading.start` | `250` | x position where the timeline starts. This is the width of the title column. |
| `heading.font` | `"12px Arial"` | Font for years and month names. |

### Tasks

| Option | Default | Description |
|---|---|---|
| `colors` | – | Map of `TaskType` to color, e.g. `{ project: '#283746' }`. Without it, bars are drawn as outlines. |
| `defaultColor` | `'#e0e0e0'` | Color for tasks whose type isn't in `colors`. |
| `drawTaskBoxes` | `true` | Draw a box around each task row. |
| `taskColorGradients` | `true` | Fill each task box with a gradient from the task's color. |
| `cornerRadius` | `6` | **New in 1.2.0.** Corner radius of task boxes and bars. `0` gives square corners. |
| `shadow` | `{ color: 'rgba(0, 0, 0, 0.25)', blur: 6, offsetX: 0, offsetY: 2 }` | **New in 1.2.0.** Drop shadow under filled task boxes and bars. `false` turns it off. |
| `lineColor` | `'black'` | Outline color for task boxes, and for bars when there are no `colors`. |
| `lineWidth` | `1` | Outline width. |
| `taskTitle` | `{ font: "15px Arial", color: 'black' }` | Task name font and color. |
| `showDescriptions` | `true` | Show `task.Description` under the title. |
| `taskDescription` | `{ font: "11px Arial", color: 'black' }` | Description font and color. |

### Timeline

| Option | Default | Description |
|---|---|---|
| `drawYearLines` | `true` | Vertical line at the start of each year. |
| `drawMonthLines` | `true` | Vertical line at the start of each month. |
| `monthLineColor` | `'#c9c9c9'` | Color of the month lines. |
| `showMonthNames` | `true` | Show month names in the heading. |
| `maxMonths` | `30` | Month names are hidden when the range is longer than this many months. |
| `locale` | `'en-US'` | **New in 2.0.0.** Language for month names: any locale `Intl` supports, e.g. `'nb-NO'` or `'de'`. |
| `showNowLine` | `true` | Vertical line at today's date. Only drawn when today is inside `Start`–`End`. |
| `nowLineColor` | `'red'` | Color of the now line. |
| `nowLineWidth` | `2` | Width of the now line. |

### Legend

Shown in the top-left corner for each `TaskType` that has a color in `colors`. Items that don't fit above the first task continue in a new column.

| Option | Default | Description |
|---|---|---|
| `legends` | `true` | Show the legend. |
| `showCounters` | `true` | Show the number of tasks of each type, e.g. `Phase (3)`. |
| `legendVerticalSpacing` | `3` | Extra space between legend rows. |
| `legend.font` | `"11px Arial"` | **New in 1.2.0.** Legend text font. |
| `legend.color` | `'#333333'` | **New in 1.2.0.** Legend text color. |
| `legend.lineHeight` | `11` | **New in 1.2.0.** Height of a legend row, not counting `legendVerticalSpacing`. |
| `legend.swatchSize` | `9` | **New in 1.2.0.** Size of the color square. |
| `legend.columnSpacing` | `12` | **New in 1.2.0.** Space between legend columns. |

## Changelog

### 2.0.0

Breaking:
- moment is no longer used or needed. Dates are handled with the built-in `Date` and `Intl`. Charts look the same, but month names now come from the new `locale` option (default `'en-US'`) instead of moment's global locale. If you called `moment.locale(...)` to get translated month names, pass `locale` instead.
- The AMD module now depends only on `jquery`.

New:
- `locale` option for month names.
- Dates can be `Date` objects, ISO strings, or moment / Day.js / Luxon objects.
- Supports jQuery 4 as well as jQuery 3.5+. CI tests both.
- The plugin can be attached by hand to any jQuery instance.
- Removed the unused `@types/jquery` dev dependency.

### 1.2.0

New:
- Rounded corners and a drop shadow on task boxes and bars (`cornerRadius`, `shadow`).
- Legend has its own font and color, and wraps into columns (`legend`).
- Loads through CommonJS and AMD as well as browser globals.
- `data.TotalDays` is optional; the range comes from `Start` and `End`.

Fixed:
- Crash when a task has no `Description`, or has a `TaskType` but no `colors` option.
- Partial nested options (e.g. `taskTitle: { font }`) dropped the other defaults.
- Month lines used weekdays instead of month starts, and drifted away from task bars.
- Division by zero when `Start` and `End` were in the same month.
- `scale: false` gave a broken layout.
- The last task could be clipped at the bottom of the canvas.
- The now line was mirrored when today was before `Start`, and drawn off the chart after `End`.
- `lineWidth` was ignored.
- Task bars weren't drawn when no `colors` option was set.
- Legend text overlapped.

Other:
- The `headingHeight` option is removed. It wasn't used for the layout.
- `jquery` and `moment` are now peer dependencies.

## Development

```sh
npm install
npm test          # regression tests (Node 22+, jsdom)
```

Open `tests/demo.html` in a browser to see the demo.
