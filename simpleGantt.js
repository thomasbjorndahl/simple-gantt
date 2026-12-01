(function (root, init) {
    // UMD: AMD, CommonJS (bundlers / Node) or browser globals
    if (typeof define === 'function' && define.amd) {
        define(['jquery'], init);
    }
    else if (typeof module === 'object' && module.exports) {
        var jq;
        try {
            jq = require('jquery');
            // jQuery 3 in Node without a window exports a factory instead of
            // jQuery itself; use the global window if there is one.
            if (!jq.fn && typeof window !== 'undefined') {
                jq = jq(window);
            }
        }
        catch (e) {
            // jQuery 4 throws when loaded without a window. The plugin is still
            // exported and can be attached by hand: $.fn.simpleGantt = require(...)
            jq = undefined;
        }
        module.exports = init(jq);
    }
    else {
        init(root.jQuery);
    }
}(typeof self !== 'undefined' ? self : this, function ($) {

    // --- Date helpers (built-in Date; no date library needed) ---

    var DAY_MS = 864e5;

    // Accepts a Date, a timestamp, a date string, or a date-library object
    // (moment, Day.js: toDate(); Luxon: toJSDate()). Date-only strings such as
    // "2026-01-01" are read as local midnight, not UTC.
    function toDate(v) {
        if (v instanceof Date) {
            return new Date(v.getTime());
        }
        if (v && typeof v.toDate === 'function') {
            return v.toDate();
        }
        if (v && typeof v.toJSDate === 'function') {
            return v.toJSDate();
        }
        if (typeof v === 'string') {
            var d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
            if (d) {
                return new Date(+d[1], +d[2] - 1, +d[3]);
            }
        }
        return new Date(v);
    }

    // Whole days from b to a, truncated toward zero. Corrects for daylight
    // saving changes, so a calendar day always counts as one day.
    function diffDays(a, b) {
        var zoneDelta = (a.getTimezoneOffset() - b.getTimezoneOffset()) * 6e4;
        return Math.trunc((a.getTime() - b.getTime() - zoneDelta) / DAY_MS);
    }

    function daysInMonth(year, month) {
        return new Date(year, month + 1, 0).getDate();
    }

    // Add whole months, keeping the time of day. The day is capped at the end
    // of the target month (Jan 31 + 1 month = Feb 28/29).
    function addMonths(d, n) {
        var y = d.getFullYear();
        var mo = d.getMonth() + n;
        var target = new Date(y, mo, 1, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
        target.setDate(Math.min(d.getDate(), daysInMonth(target.getFullYear(), target.getMonth())));
        return target;
    }

    // Whole months from b to a (a >= b), counting only completed months
    function diffMonths(a, b) {
        var months = (a.getFullYear() - b.getFullYear()) * 12 + (a.getMonth() - b.getMonth());
        if (months > 0 && a < addMonths(b, months)) {
            months--;
        }
        return months;
    }

    function startOfMonth(d) {
        return new Date(d.getFullYear(), d.getMonth(), 1);
    }

    function endOfDay(d) {
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
    }

    // Month name in the given locale; style is 'short' (Jan) or 'long' (January)
    function monthName(d, locale, style) {
        return new Intl.DateTimeFormat(locale, { month: style }).format(d);
    }

    var factory = function (options) {

        if (this && this[0]) {
            var opts = {
                lineColor: 'black',
                lineWidth: 1,
                margin: 5,
                scale: true,
                taskHeight: 60,
                taskSpacing: 10,
                taskContentHeight: 20,
                drawTaskBoxes: true,
                drawYearLines: true,
                drawMonthLines: true,
                monthLineColor: '#c9c9c9',
                showMonthNames: true,
                showDescriptions: true,
                legends: true,
                taskColorGradients: true,
                showNowLine: true,
                showCounters: true,
                legendVerticalSpacing: 3,
                // Legend in the top-left corner. Items that don't fit in one
                // column continue in the next.
                legend: {
                    font: "11px Arial",
                    color: '#333333',
                    lineHeight: 11,
                    swatchSize: 9,
                    columnSpacing: 12
                },
                nowLineColor: 'red',
                nowLineWidth: 2,
                maxMonths: 30,
                // Language for month names (any Intl locale, e.g. 'nb-NO')
                locale: 'en-US',
                taskTitle: {
                    font: "15px Arial",
                    color: 'black'
                },
                taskDescription: {
                    font: "11px Arial",
                    color: 'black'
                },
                heading: {
                    height: 60,
                    start: 250,
                    font: "12px Arial"
                },
                defaultColor: '#e0e0e0',
                // Corner radius for task boxes and bars; 0 gives square corners
                cornerRadius: 6,
                // Drop shadow under task boxes and bars; set to false to turn off
                shadow: {
                    color: 'rgba(0, 0, 0, 0.25)',
                    blur: 6,
                    offsetX: 0,
                    offsetY: 2
                }
            };
            if (options) {
                // Use the jQuery this plugin is called on; it may not be the one
                // found at load time (e.g. attached by hand in Node).
                var jq = (this.constructor && this.constructor.extend) ? this.constructor : $;
                jq.extend(true, opts, options);
            }
            resize(this, opts);
            var context = this[0].getContext('2d');
            draw(context, opts);
            return this;
        }



        function resize(el, opts) {

            if (opts.scale) {
                opts.actWidth = parseInt(el.parent().css('width')) - 5;
                
                el.attr('width', opts.actWidth);
                if (opts.minHeight) {
                    opts.actHeight = opts.minHeight;
                }
                else {
                    opts.actHeight = parseInt(el.parent().css('height'));
                }
                if (opts.data && opts.data.Tasks) {
                    var needed = contentHeight(opts);
                    if (opts.actHeight < needed) {
                        opts.actHeight = needed + 100;
                    }
                }
                el.attr('height', opts.actHeight);

            }
            else {
                // Keep the canvas size as given; use its drawing width
                opts.actWidth = el[0].width;
                opts.actHeight = el[0].height;
            }
        }

        // Height that draw() uses: top margin, heading, then one row per task
        function contentHeight(opts) {
            return opts.margin + opts.heading.height + (opts.taskHeight + opts.taskSpacing) * opts.data.Tasks.length;
        }

        function draw(c, opts) {
            if (opts.data) {

                var y = opts.margin;
                c.strokeStyle = opts.lineColor;
                c.lineWidth = opts.lineWidth;
                drawHeading(c, opts, y);
                y = y + opts.heading.height;
                for (var i = 0; i < opts.data.Tasks.length; i++) {
                    var t = opts.data.Tasks[i];
                    t.y = y;
                    drawTask(c, t, opts);
                    y = y + opts.taskHeight + opts.taskSpacing;
                }
                if (opts.legends) {
                    drawLegends(c, opts);
                }
                if (opts.showNowLine) {
                    drawNowLine(c, opts);
                }
            }
        }

        function drawHeading(c, opts, y) {
            c.font = opts.heading.font;

            var maxSpace = opts.actWidth - opts.heading.start;
            
            var start = toDate(opts.data.Start);
            var end = toDate(opts.data.End);

            // Day width comes from the Start/End range. data.TotalDays is no longer
            // needed and is ignored if given, so it can't disagree with the dates.
            var totalDays = diffDays(end, start);
            if (totalDays > 0) {
                opts.daySpace = maxSpace / totalDays;
            }
            else {
                opts.daySpace = 0.1;
            }
            var months = diffMonths(end, start);
            // Average width of a month, only used to pick the label format
            var monthSpace = maxSpace / Math.max(1, months);

            var style = 'short';
            if (months > opts.maxMonths) {
                opts.showMonthNames = false;
            }
            if (monthSpace < 10) {
                style = 'narrow';
            }
            else if (monthSpace > 100) {
                style = 'long';
            }

            function monthLabel(dt) {
                return monthName(dt, opts.locale, style);
            }

            //Years
            c.fillText(start.getFullYear(), opts.heading.start, y + 30);
            opts.yearPositions = [opts.heading.start];

            // Month boundaries (first day of each month) after Start and before End,
            // placed by day so they line up with the task bars.
            opts.monthPositions = [];
            var dt = startOfMonth(start);
            if (dt < start) {
                dt = addMonths(dt, 1);
            }
            var id = 0;
            while (dt < end) {
                var xm = opts.heading.start + diffDays(dt, start) * opts.daySpace;

                if (dt.getMonth() === 0 && xm > opts.heading.start) {
                    opts.yearPositions.push(xm);
                    c.fillText(dt.getFullYear(), xm, y + 30);
                }

                if (opts.showMonthNames && (monthSpace >= 10 || id % 3 === 0)) {
                    c.fillText(monthLabel(dt), xm, y + 58);
                }

                opts.monthPositions.push(xm);
                dt = addMonths(dt, 1);
                id++;
            }

            // Label the month Start falls in, unless Start is the first of a month
            // (already labelled above) or there is no room before the next boundary.
            if (opts.showMonthNames && start.getDate() !== 1) {
                var label = monthLabel(start);
                var room = opts.monthPositions.length > 0 ? opts.monthPositions[0] - opts.heading.start : maxSpace;
                if (c.measureText(label).width + 4 <= room) {
                    c.fillText(label, opts.heading.start, y + 58);
                }
            }


            c.stroke();


        }

        function drawTask(c, task, opts) {
            var x = opts.actWidth - opts.margin;
            
            if (opts.drawTaskBoxes) {


                if (opts.taskColorGradients) {

                    //var grd = c.createLinearGradient(0, 0, opts.actWidth - (opts.margin * 2) - 3, opts.taskHeight);
                    var grd = c.createLinearGradient(opts.margin, task.y, opts.margin + (opts.actWidth - (opts.margin * 2) - 3), task.y + opts.taskHeight);
                    var gs = opts.defaultColor;

                    if (task.TaskType && opts.colors) {

                        if (opts.colors[task.TaskType]) {
                            gs = opts.colors[task.TaskType];
                        }
                    }
                    grd.addColorStop(0, gs);
                    grd.addColorStop(0.3, "white");
                    fillShape(c, opts, grd, opts.margin, task.y, boxWidth(opts), opts.taskHeight);
                }

                //Draw outer rectangle
                strokeShape(c, opts, opts.lineColor, opts.lineWidth, opts.margin, task.y, boxWidth(opts), opts.taskHeight);
            }

            //Write title
            c.font = opts.taskTitle.font;
            c.fillStyle = opts.taskTitle.color;
            c.fillText(task.Name, opts.margin + 5, task.y + 15);

            if (opts.drawYearLines) {

                //Adding year lines
                for (var i = 0; i < opts.yearPositions.length; i++) {
                    c.beginPath();
                    c.moveTo(opts.yearPositions[i], task.y);
                    c.lineTo(opts.yearPositions[i], task.y + opts.taskHeight);
                    c.lineWidth = 2;
                    c.strokeStyle = '#101010';
                    c.stroke();
                }
            }
            c.lineWidth = 1;
            if (opts.drawMonthLines) {
                //Drawing month lines
                for (var j = 0; j < opts.monthPositions.length; j++) {
                    c.beginPath();
                    c.moveTo(opts.monthPositions[j], task.y);
                    c.lineTo(opts.monthPositions[j], task.y + opts.taskHeight);
                    c.strokeStyle = opts.monthLineColor;
                    c.stroke();
                }
            }

            //Drawing the actual data
            var days = diffDays(toDate(task.End), toDate(task.Start));
            var dataX = 1 + opts.heading.start + diffDays(toDate(task.Start), toDate(opts.data.Start)) * opts.daySpace;
            var dataY = task.y + (opts.taskContentHeight / 2);
            var dataL = days * opts.daySpace - opts.margin;
            var dataH = opts.taskHeight - ((opts.taskContentHeight / 2) * 2);
            
            if ((dataL + dataX + opts.margin) >= opts.actWidth) {
                dataL -= 5;
            }

            if (opts.colors) {
                var cl = opts.defaultColor;

                if (task.TaskType) {

                    if (opts.colors[task.TaskType]) {
                        cl = opts.colors[task.TaskType];
                        if (opts.legends) {
                            if (!opts.legendsList) {
                                opts.legendsList = [];
                            }
                            var addCurrent = true;
                            for (var k = 0; k < opts.legendsList.length; k++) {
                                if (opts.legendsList[k].text === task.TaskType) {
                                    addCurrent = false;
                                    break;
                                }
                            }
                            if (addCurrent) {
                                opts.legendsList.push({ cl: cl, text: task.TaskType });
                            }
                        }
                    }
                }

                fillShape(c, opts, cl, dataX, dataY, dataL, dataH);

            } else {
                strokeShape(c, opts, opts.lineColor, opts.lineWidth, dataX, dataY, dataL, dataH);
            }
            if (opts.showDescriptions && task.Description) {
                c.font = opts.taskDescription.font;
                c.fillStyle = opts.taskDescription.color;
                wrapText(c, task.Description, opts.margin + 5, task.y + 35, opts.heading.start - 3, 11);
            }
        }

        function boxWidth(opts) {
            return opts.actWidth - (opts.margin * 2) - 3;
        }

        // Start a new path with a (rounded) rectangle. Uses the canvas roundRect()
        // where the browser has it, and square corners otherwise.
        function shapePath(c, opts, x, y, w, h) {
            var r = Math.max(0, Math.min(opts.cornerRadius || 0, Math.abs(w) / 2, Math.abs(h) / 2));
            c.beginPath();
            if (r > 0 && typeof c.roundRect === 'function') {
                c.roundRect(x, y, w, h, r);
            }
            else {
                c.rect(x, y, w, h);
            }
        }

        // Fill a (rounded) rectangle, with the drop shadow if enabled
        function fillShape(c, opts, style, x, y, w, h) {
            c.save();
            if (opts.shadow) {
                c.shadowColor = opts.shadow.color;
                c.shadowBlur = opts.shadow.blur;
                c.shadowOffsetX = opts.shadow.offsetX;
                c.shadowOffsetY = opts.shadow.offsetY;
            }
            shapePath(c, opts, x, y, w, h);
            c.fillStyle = style;
            c.fill();
            c.restore();
        }

        // Outline a (rounded) rectangle, without a shadow
        function strokeShape(c, opts, style, width, x, y, w, h) {
            shapePath(c, opts, x, y, w, h);
            c.strokeStyle = style;
            c.lineWidth = width;
            c.stroke();
        }

        function drawNowLine(c, opts) {

            var now = new Date();
            var start = toDate(opts.data.Start);
            // Only draw when today is inside the chart's date range
            if (now < start || now > endOfDay(toDate(opts.data.End))) {
                return;
            }
            var x = opts.heading.start + diffDays(now, start) * opts.daySpace;
            // Bottom of the last task row (contentHeight includes a trailing taskSpacing)
            var bottom = contentHeight(opts) - opts.taskSpacing;
            c.beginPath();
            c.moveTo(x, opts.heading.height - 10);
            c.lineTo(x, bottom);
            c.lineWidth = opts.nowLineWidth;
            c.strokeStyle = opts.nowLineColor;
            c.stroke();
        }

        function wrapText(c, text, x, y, maxWidth, lineHeight) {
            var words = text.split(' ');
            var line = '';

            for (var n = 0; n < words.length; n++) {
                var testLine = line + words[n] + ' ';
                var metrics = c.measureText(testLine);
                var testWidth = metrics.width;
                if (testWidth > maxWidth && n > 0) {
                    c.fillText(line, x, y);
                    line = words[n] + ' ';
                    y += lineHeight;
                }
                else {
                    line = testLine;
                }
            }
            c.fillText(line, x, y);
        }

        function drawLegends(c, opts) {
            if (!opts.legendsList) {
                return;
            }
            var lg = opts.legend;
            var swatch = lg.swatchSize;
            var rowHeight = Math.max(swatch, lg.lineHeight) + opts.legendVerticalSpacing;
            // The legend lives in the free space above the task titles:
            // left of the timeline and above the first task row.
            var left = opts.margin;
            var top = opts.margin;
            var right = opts.heading.start - opts.margin;
            var bottom = opts.margin + opts.heading.height - opts.legendVerticalSpacing;

            c.save();
            c.beginPath();
            c.rect(left, top, right - left, bottom - top);
            c.clip();
            c.font = lg.font;
            c.textBaseline = 'middle';

            var x = left;
            var y = top;
            var columnWidth = 0;
            for (var i = 0; i < opts.legendsList.length; i++) {
                var item = opts.legendsList[i];
                var label = capitalize(item.text);
                if (opts.showCounters) {
                    var count = opts.data.Tasks.filter(function (t) {
                        return t.TaskType === item.text;
                    }).length;
                    label += ' (' + count + ')';
                }

                // Start a new column when this row would run below the legend area
                if (y + rowHeight > bottom && y > top) {
                    x += columnWidth + lg.columnSpacing;
                    y = top;
                    columnWidth = 0;
                }

                var middle = y + rowHeight / 2;
                shapePath(c, { cornerRadius: 2 }, x, middle - swatch / 2, swatch, swatch);
                c.fillStyle = item.cl;
                c.fill();

                c.fillStyle = lg.color;
                c.fillText(label, x + swatch + 5, middle);

                columnWidth = Math.max(columnWidth, swatch + 5 + c.measureText(label).width);
                y += rowHeight;
            }
            c.restore();
        }

        function capitalize(text) {
            if (text.length > 0) {
                return text[0].toUpperCase() + text.substring(1);
            }
        }
    };
    factory.version = "1.2.0";
    // Register as a jQuery plugin when a usable jQuery is available
    if ($ && $.fn) {
        $.fn.simpleGantt = factory;
    }
    return factory;

}));