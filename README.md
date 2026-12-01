# simple-gantt
Simple javascript library for a plain moment.js based gantt


## Usage

simple-gantt is a jQuery plugin and needs `jquery` (3.5+) and `moment` (2.29.4+).

```html
<script src="jquery.js"></script>
<script src="moment.js"></script>
<script src="simpleGantt.js"></script>
<canvas id="gantt"></canvas>
<script>
  $('#gantt').simpleGantt({
    colors: { project: '#283746' },
    data: {
      Start: '2026-01-01',
      End: '2026-12-31',
      Tasks: [
        { Name: 'Build', Start: '2026-03-01', End: '2026-06-01', TaskType: 'project', Description: 'Optional' }
      ]
    }
  });
</script>
```

The script also loads through CommonJS (`require('simple-gantt')`) and AMD. `data.TotalDays` is no longer needed; the day range comes from `Start` and `End`.

## Development

```sh
npm install
npm test          # regression tests (Node 22+, jsdom)
```

Open `tests/demo.html` in a browser to see the demo.
