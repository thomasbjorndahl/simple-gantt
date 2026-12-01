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
const scripts = [
    require.resolve('jquery/dist/jquery.js'),
    require.resolve('moment/moment.js'),
    path.join(root, 'simpleGantt.js')
].map(f => fs.readFileSync(f, 'utf8'));

const PARENT_WIDTH = 1055; // canvas becomes 1050 wide (parent - 5)
const PARENT_HEIGHT = 200;

function createContext(calls) {
    const state = {};
    let pathPoints = [];
    return new Proxy(state, {
        get(target, key) {
            if (key in target) return target[key];
            if (key === 'beginPath') return () => { pathPoints = []; };
            if (key === 'moveTo' || key === 'lineTo') return (x, y) => pathPoints.push([x, y]);
            if (key === 'stroke') {
                // Record the finished path with the style it is stroked in
                return () => {
                    if (pathPoints.length) calls.push({ fn: 'strokePath', args: [].concat(...pathPoints), points: pathPoints, strokeStyle: target.strokeStyle, lineWidth: target.lineWidth });
                    pathPoints = [];
                };
            }
            if (key === 'measureText') return s => ({ width: String(s).length * 6 });
            if (key === 'createLinearGradient') {
                return () => ({ addColorStop(offset, color) { calls.push({ fn: 'addColorStop', args: [offset, color] }); } });
            }
            return (...args) => calls.push({ fn: key, args, strokeStyle: target.strokeStyle, lineWidth: target.lineWidth, font: target.font, fillStyle: target.fillStyle });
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
// Task bars are drawn with rect() when no colors are set
const bars = calls => named(calls, 'rect');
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
    assert.ok(named(calls, 'strokeRect').every(c => c.lineWidth === 4));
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
    assert.strictEqual(named(calls, 'strokeRect')[0].args[2], 900 - 2 * 5 - 3);
});

test('canvas is tall enough for the last task (#14)', () => {
    const d = data();
    d.Tasks = [1, 2, 3, 4, 5].map(i => ({ Name: 'T' + i, Start: '2026-03-01', End: '2026-06-01' }));
    const { calls, canvas } = render({ data: d, minHeight: 400 });
    const bottom = Math.max(...named(calls, 'strokeRect').map(c => c.args[1] + c.args[3]));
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
