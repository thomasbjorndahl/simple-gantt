// Regression tests for simpleGantt.js.
// The plugin runs in a jsdom window with real jQuery and moment. jsdom has no
// canvas, so getContext() returns a stub that records the drawing calls.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
// Load the browser builds by path: jQuery 4 doesn't export its dist files
const jqueryFile = path.join(root, 'node_modules/jquery/dist/jquery.js');
const momentFile = path.join(root, 'node_modules/moment/moment.js');
const scripts = [jqueryFile, momentFile, path.join(root, 'simpleGantt.js')].map(f => fs.readFileSync(f, 'utf8'));
const jqueryVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/jquery/package.json'), 'utf8')).version;

const PARENT_WIDTH = 1055; // canvas becomes 1050 wide (parent - 5)
const PARENT_HEIGHT = 200;

function createContext(calls) {
    const state = {};
    const saved = [];
    let pathPoints = [];
    let shapes = [];
    const style = t => ({ strokeStyle: t.strokeStyle, lineWidth: t.lineWidth, font: t.font, fillStyle: t.fillStyle });
    return new Proxy(state, {
        get(target, key) {
            if (key in target) return target[key];
            if (key === 'save') return () => saved.push(Object.assign({}, target));
            if (key === 'restore') {
                return () => {
                    const prev = saved.pop() || {};
                    Object.keys(target).forEach(k => { delete target[k]; });
                    Object.assign(target, prev);
                };
            }
            if (key === 'beginPath') return () => { pathPoints = []; shapes = []; };
            if (key === 'moveTo' || key === 'lineTo') return (x, y) => pathPoints.push([x, y]);
            if (key === 'rect') return (x, y, w, h) => shapes.push({ args: [x, y, w, h], radius: 0 });
            if (key === 'roundRect') return (x, y, w, h, r) => shapes.push({ args: [x, y, w, h], radius: r });
            if (key === 'stroke' || key === 'fill') {
                // Record what the current path holds, with the style it is drawn in
                return () => {
                    const kind = key === 'stroke' ? 'stroke' : 'fill';
                    if (pathPoints.length) calls.push(Object.assign({ fn: kind + 'Path', args: [].concat(...pathPoints), points: pathPoints }, style(target)));
                    shapes.forEach(sh => calls.push(Object.assign({ fn: kind + 'Shape', args: sh.args, radius: sh.radius, shadowColor: target.shadowColor, shadowBlur: target.shadowBlur }, style(target))));
                };
            }
            if (key === 'measureText') return s => ({ width: String(s).length * 6 });
            if (key === 'createLinearGradient') {
                return () => ({ addColorStop(offset, color) { calls.push({ fn: 'addColorStop', args: [offset, color] }); } });
            }
            return (...args) => calls.push(Object.assign({ fn: key, args }, style(target)));
        },
        set(target, key, value) { target[key] = value; return true; }
    });
}

// Render a chart and return the recorded drawing calls plus the canvas element.
function render(options, canvasAttrs) {
    const dom = new JSDOM(`<div><canvas id="c" ${canvasAttrs || ''}></canvas></div>`, { runScripts: 'outside-only' });
    const w = dom.window;
    const calls = [];
    w.HTMLCanvasElement.prototype.getContext = function () { return createContext(calls); };
    scripts.forEach(src => w.eval(src));
    // jsdom does no layout, so report a fixed parent size
    const css = w.jQuery.fn.css;
    w.jQuery.fn.css = function (key) {
        if (arguments.length === 1 && key === 'width') return PARENT_WIDTH + 'px';
        if (arguments.length === 1 && key === 'height') return PARENT_HEIGHT + 'px';
        return css.apply(this, arguments);
    };
    w.jQuery('#c').simpleGantt(options);
    return { calls, canvas: w.document.getElementById('c'), window: w };
}

function data(extra) {
    return Object.assign({
        Start: '2026-01-01',
        End: '2026-12-31',
        Tasks: [{ Name: 'Task A', Start: '2026-07-01', End: '2026-10-01', Description: 'desc' }]
    }, extra);
}

const named = (calls, fn) => calls.filter(c => c.fn === fn);
const texts = calls => named(calls, 'fillText');
const textX = (calls, s) => {
    const t = texts(calls).find(c => String(c.args[0]) === s);
    return t && t.args[1];
};
const MARGIN = 5;
// Task boxes start at the left margin; task bars start right of the heading
const boxes = calls => named(calls, 'strokeShape').filter(c => c.args[0] === MARGIN);
const bars = calls => named(calls, 'strokeShape').concat(named(calls, 'fillShape')).filter(c => c.args[0] > MARGIN);
const strokedIn = (calls, color) => named(calls, 'strokePath').filter(c => c.strokeStyle === color);
// x of each month line in the first task row
const monthLineXs = calls => {
    const lines = strokedIn(calls, '#c9c9c9');
    const firstRowY = Math.min(...lines.map(l => l.points[0][1]));
    return lines.filter(l => l.points[0][1] === firstRowY).map(l => l.points[0][0]);
};

function assertFiniteDrawing(calls) {
    for (const c of calls) {
        for (const a of c.args) {
            if (typeof a === 'number') assert.ok(Number.isFinite(a), `${c.fn} got ${a}`);
            assert.notStrictEqual(a, undefined, `${c.fn} got undefined`);
        }
    }
}

test('loads with require() and exports the plugin (#19)', () => {
    const plugin = require(path.join(root, 'simpleGantt.js'));
    assert.strictEqual(typeof plugin, 'function');
    assert.strictEqual(typeof plugin.version, 'string');
});

test('can be attached by hand to a jQuery instance (jQuery ' + jqueryVersion + ')', () => {
    const plugin = require(path.join(root, 'simpleGantt.js'));
    const dom = new JSDOM('<div><canvas id="c" width="900" height="300"></canvas></div>', { runScripts: 'outside-only' });
    const w = dom.window;
    const calls = [];
    w.HTMLCanvasElement.prototype.getContext = function () { return createContext(calls); };
    w.eval(fs.readFileSync(jqueryFile, 'utf8'));
    w.jQuery.fn.simpleGantt = plugin;
    // Partial nested option: needs the instance's $.extend to merge deeply
    w.jQuery('#c').simpleGantt({ data: data(), scale: false, taskTitle: { font: '18px Arial' } });
    const title = texts(calls).find(c => c.args[0] === 'Task A');
    assert.strictEqual(title.font, '18px Arial');
    assert.strictEqual(title.fillStyle, 'black');
});

test('registers $.fn.simpleGantt when loaded with browser globals (#19)', () => {
    const { window } = render({ data: data() });
    assert.strictEqual(typeof window.jQuery.fn.simpleGantt, 'function');
});

test('task without Description does not crash (#7)', () => {
    const d = data();
    delete d.Tasks[0].Description;
    assert.doesNotThrow(() => render({ data: d }));
});

test('task with TaskType but no colors option does not crash (#6)', () => {
    const d = data();
    d.Tasks[0].TaskType = 'project';
    assert.doesNotThrow(() => render({ data: d }));
});

test('colors option is used for the gradient (#6)', () => {
    const d = data();
    d.Tasks[0].TaskType = 'project';
    const { calls } = render({ data: d, colors: { project: '#ff0000' } });
    assert.ok(named(calls, 'addColorStop').some(c => c.args[1] === '#ff0000'));
});

test('lineWidth option is applied (#9)', () => {
    const { calls } = render({ data: data(), lineWidth: 4 });
    assert.ok(boxes(calls).length > 0);
    assert.ok(boxes(calls).every(c => c.lineWidth === 4));
});

test('partial nested options keep the other defaults (#13)', () => {
    const { calls } = render({ data: data(), taskTitle: { font: '18px Arial' }, heading: { font: '14px Arial' } });
    const title = texts(calls).find(c => c.args[0] === 'Task A');
    assert.strictEqual(title.font, '18px Arial');
    assert.strictEqual(title.fillStyle, 'black');
    assertFiniteDrawing(calls);
});

test('range within one month draws without NaN or undefined (#11)', () => {
    const d = data({ Start: '2026-03-02', End: '2026-03-28' });
    d.Tasks[0].Start = '2026-03-05';
    d.Tasks[0].End = '2026-03-10';
    const { calls } = render({ data: d, showNowLine: false });
    assertFiniteDrawing(calls);
    assert.ok(textX(calls, 'March') !== undefined);
});

test('month lines sit on month starts and line up with task bars (#10)', () => {
    const d = data({ Start: '2026-01-15', End: '2026-05-20' });
    d.Tasks[0].Start = '2026-03-01';
    d.Tasks[0].End = '2026-04-01';
    const r = render({ data: d, showNowLine: false, drawYearLines: false, legends: false });
    assertFiniteDrawing(r.calls);
    const barX = bars(r.calls)[0].args[0];
    // Bars are drawn 1px right of the day position
    assert.ok(monthLineXs(r.calls).some(x => Math.abs(x - (barX - 1)) < 0.01), 'a month line should match the Mar 1 bar');
    assert.strictEqual(monthLineXs(r.calls).length, 4); // Feb, Mar, Apr, May
});

test('scale: false uses the canvas size (#8)', () => {
    const { calls, canvas } = render({ data: data(), scale: false, showNowLine: false }, 'width="900" height="300"');
    assertFiniteDrawing(calls);
    assert.strictEqual(canvas.width, 900);
    assert.strictEqual(boxes(calls)[0].args[2], 900 - 2 * MARGIN - 3);
});

test('canvas is tall enough for the last task (#14)', () => {
    const d = data();
    d.Tasks = [1, 2, 3, 4, 5].map(i => ({ Name: 'T' + i, Start: '2026-03-01', End: '2026-06-01' }));
    const { calls, canvas } = render({ data: d, minHeight: 400 });
    const bottom = Math.max(...boxes(calls).map(c => c.args[1] + c.args[3]));
    assert.ok(bottom <= canvas.height, `last task ends at ${bottom}, canvas is ${canvas.height}`);
});

test('now line is only drawn when today is inside the range (#12)', () => {
    const moment = require('moment');
    const fmt = d => d.format('YYYY-MM-DD');
    const nowLines = calls => strokedIn(calls, 'red');

    const future = data({ Start: fmt(moment().add(30, 'days')), End: fmt(moment().add(400, 'days')) });
    assert.strictEqual(nowLines(render({ data: future }).calls).length, 0);

    const past = data({ Start: fmt(moment().subtract(400, 'days')), End: fmt(moment().subtract(30, 'days')) });
    assert.strictEqual(nowLines(render({ data: past }).calls).length, 0);

    const current = data({ Start: fmt(moment().subtract(100, 'days')), End: fmt(moment().add(100, 'days')) });
    const { calls } = render({ data: current });
    assert.strictEqual(nowLines(calls).length, 1);
    const x = nowLines(calls)[0].points[0][0];
    // Today is 100 days into a 200-day range: halfway across the 800px chart area
    assert.ok(Math.abs(x - (250 + 400)) < 5, `now line at ${x}`);
});

test('TotalDays is optional and ignored (#15)', () => {
    const without = render({ data: data(), showNowLine: false });
    const wrong = render({ data: data({ TotalDays: 200 }), showNowLine: false });
    assert.deepStrictEqual(bars(wrong.calls)[0].args, bars(without.calls)[0].args);
    assert.ok(textX(without.calls, 'Oct') < 1050);
});

test('task bars are drawn when no colors option is set', () => {
    const d = data();
    d.Tasks.push({ Name: 'Task B', Start: '2026-02-01', End: '2026-04-01' });
    const { calls } = render({ data: d });
    const stroked = named(calls, 'strokeShape').filter(c => c.args[0] > MARGIN);
    assert.strictEqual(stroked.length, 2, 'one outlined bar per task');
});

test('task boxes and bars have rounded corners by default', () => {
    const d = data();
    d.Tasks[0].TaskType = 'project';
    const { calls } = render({ data: d, colors: { project: '#ff0000' } });
    assert.ok(boxes(calls).every(c => c.radius === 6));
    const bar = named(calls, 'fillShape').find(c => c.fillStyle === '#ff0000');
    assert.strictEqual(bar.radius, 6);
});

test('cornerRadius: 0 gives square corners', () => {
    const { calls } = render({ data: data(), cornerRadius: 0 });
    assert.ok(boxes(calls).every(c => c.radius === 0));
});

test('filled task shapes get a shadow that does not leak into text', () => {
    const d = data();
    d.Tasks[0].TaskType = 'project';
    const { calls } = render({ data: d, colors: { project: '#ff0000' } });
    const firstTaskY = Math.min(...boxes(calls).map(c => c.args[1]));
    const filled = named(calls, 'fillShape').filter(c => c.args[1] >= firstTaskY);
    assert.strictEqual(filled.length, 2, 'gradient box and bar');
    // Legend swatches (above the tasks) have no shadow
    assert.ok(named(calls, 'fillShape').filter(c => c.args[1] < firstTaskY).every(c => !c.shadowColor));
    assert.ok(filled.every(c => c.shadowColor === 'rgba(0, 0, 0, 0.25)' && c.shadowBlur === 6));
    // Outlines are stroked without a shadow
    assert.ok(named(calls, 'strokeShape').every(c => !c.shadowColor));
});

test('shadow: false turns the shadow off', () => {
    const d = data();
    d.Tasks[0].TaskType = 'project';
    const { calls } = render({ data: d, colors: { project: '#ff0000' }, shadow: false });
    assert.ok(named(calls, 'fillShape').every(c => !c.shadowColor));
});

test('very short tasks do not get a radius larger than the bar', () => {
    const d = data();
    d.Tasks[0].TaskType = 'project';
    d.Tasks[0].Start = '2026-07-01';
    d.Tasks[0].End = '2026-07-03';
    const { calls } = render({ data: d, colors: { project: '#ff0000' }, cornerRadius: 20 });
    const bar = named(calls, 'fillShape').find(c => c.fillStyle === '#ff0000');
    assert.ok(bar.radius >= 0 && bar.radius <= Math.abs(bar.args[2]) / 2, `radius ${bar.radius} for width ${bar.args[2]}`);
});

function legendData(types) {
    const d = data();
    d.Tasks = types.map((t, i) => ({ Name: 'T' + i, Start: '2026-03-01', End: '2026-06-01', TaskType: t }));
    const colors = {};
    types.forEach((t, i) => { colors[t] = '#00000' + (i % 10); });
    return { data: d, colors };
}
// Legend labels are the only texts ending in a "(count)"
const legendTexts = calls => texts(calls).filter(c => /\(\d+\)$/.test(String(c.args[0])));

test('legend uses its own font and color, not the last task font', () => {
    const { calls } = render(Object.assign(legendData(['plan', 'phase', 'review', 'delivery']), { taskTitle: { font: '20px Arial' } }));
    const items = legendTexts(calls);
    assert.deepStrictEqual(items.map(c => c.args[0]), ['Plan (1)', 'Phase (1)', 'Review (1)', 'Delivery (1)']);
    assert.ok(items.every(c => c.font === '11px Arial' && c.fillStyle === '#333333'));
});

test('legend rows do not overlap and stay above the first task', () => {
    const { calls } = render(legendData(['plan', 'phase', 'review', 'delivery']));
    const ys = legendTexts(calls).map(c => c.args[2]);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 11, `rows ${ys[i - 1]} and ${ys[i]} overlap`);
    const firstTaskY = Math.min(...boxes(calls).map(c => c.args[1]));
    assert.ok(Math.max(...ys) + 11 / 2 <= firstTaskY, 'legend runs into the first task');
});

test('legend continues in a new column when there are many types', () => {
    const { calls } = render(legendData(['a', 'b', 'c', 'd', 'e', 'f', 'g']));
    const items = legendTexts(calls);
    assert.strictEqual(items.length, 7);
    const xs = [...new Set(items.map(c => c.args[1]))];
    assert.ok(xs.length >= 2, 'expected more than one column');
    // No two items share the same spot
    const spots = new Set(items.map(c => c.args[1] + ',' + c.args[2]));
    assert.strictEqual(spots.size, 7);
});
