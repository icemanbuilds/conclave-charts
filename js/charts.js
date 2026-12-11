/* Conclave charts, hand-drawn SVG.
   No charting library. Every panel is one inline <svg> with a fixed viewBox and
   its own scales, so it renders identically at any container width and nothing
   is measured at runtime. */
(function () {
    var NS = 'http://www.w3.org/2000/svg';

    /* main panel geometry, in viewBox units */
    var MW = 340, MH = 216, MGUT = 54, MTOP = 12, MBOT = 20;
    /* daily context strip */
    var SW = 340, SH = 56, STOP_ = 6, SBOT = 14;
    /* carried-position panel */
    var EW = 340, EH = 120, EGUT = 48, ETOP = 10, EBOT = 16;

    var CANDLE_UP = '#4f9a8b', CANDLE_DOWN = '#c95f5b';
    var UP = '#5fa79a', DOWN = '#d4706a';
    var AXIS = '#767a84', LABEL = '#cfd2d9', HAIR = 'rgba(255,255,255,0.10)';
    var RISK_FILL = 'rgba(201,95,91,0.10)', RISK_EDGE = 'rgba(201,95,91,0.45)';
    var REWARD_FILL = 'rgba(79,154,139,0.10)', REWARD_EDGE = 'rgba(79,154,139,0.45)';

    var state = {};
    var pending = {};

    function el(n, a) {
        var e = document.createElementNS(NS, n);
        for (var k in a) if (a[k] !== undefined && a[k] !== null) e.setAttribute(k, a[k]);
        return e;
    }
    function text(g, x, y, str, o) {
        o = o || {};
        var t = el('text', {
            x: x, y: y, 'font-size': o.size || 7.6, fill: o.fill || LABEL,
            'font-weight': o.weight || 400, 'text-anchor': o.anchor || 'start',
            'font-variant-numeric': 'tabular-nums', 'letter-spacing': o.ls || 0
        });
        t.textContent = str;
        g.appendChild(t);
        return t;
    }
    function fmt(v, d) {
        var s = Math.abs(v).toFixed(d), p = s.split('.');
        return (v < 0 ? '-' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (p[1] ? '.' + p[1] : '');
    }
    function rupees(v) { return Math.round(Math.abs(v)).toLocaleString('en-IN'); }
    function scale(d0, d1, r0, r1) {
        var span = d1 - d0;
        if (!isFinite(span) || span === 0) span = 1;
        return function (v) { return r0 + (v - d0) / span * (r1 - r0); };
    }
    function panel(host, w, h) {
        if (!host) return null;
        var svg = host.querySelector('svg.overlay');
        if (!svg) return null;
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
        svg.setAttribute('preserveAspectRatio', 'none');
        return svg;
    }

    /* ---------- 5-minute bars for the panel; the 1-minute record stays in the data ---------- */
    function agg(bars) {
        var out = [];
        for (var i = 0; i < bars.length; i += 5) {
            var o = bars[i], h = -Infinity, l = Infinity, c = o[4];
            for (var k = i; k < Math.min(i + 5, bars.length); k++) {
                h = Math.max(h, bars[k][2]); l = Math.min(l, bars[k][3]); c = bars[k][4];
            }
            out.push([o[0], o[1], h, l, c]);
        }
        return out;
    }

    /* ---------- the trade window: 45 minutes of run-up, then the trade ---------- */
    function windowFor(card, revealed) {
        var a = card._agg || (card._agg = agg(card.bars));
        var aEntry = Math.floor(card.entryIdx / 5);
        var lastA = a.length - 1;
        var aExit = (typeof card.exitIdx === 'number') ? Math.floor(card.exitIdx / 5) : lastA;
        var startA = Math.max(0, aEntry - 9);
        var endA = revealed ? Math.min(lastA, Math.max(aEntry + 3, aExit + 1)) : Math.min(lastA, aEntry + 8);
        if (endA - startA > 96) startA = Math.max(0, endA - 96);
        return { bars: a, startA: startA, endA: endA, aEntry: aEntry, lastA: lastA };
    }

    /* ---------- the fill badge: two-line pill on a stem, kept inside the plot ---------- */
    function badge(g, cx, anchorY, dir, action, priceStr, timeStr, levelName, plotW, plotH) {
        var l1 = action + '  ' + priceStr;
        var l2 = (levelName ? levelName + '  ·  ' : '') + timeStr;
        var w = Math.max(l1.length * 4.9, l2.length * 4.1) + 12;
        var h = 18;
        var x = Math.min(Math.max(2, cx - w / 2), Math.max(2, plotW - w - 2));
        var y = dir === 'below' ? anchorY + 6 : anchorY - 6 - h;
        y = Math.max(2, Math.min(y, plotH - h - 2));
        var colour = action === 'BUY' ? UP : DOWN;
        g.appendChild(el('line', {
            x1: cx, x2: cx, y1: Math.min(anchorY, y), y2: Math.max(anchorY, y),
            stroke: colour, 'stroke-width': 0.9, opacity: 0.5
        }));
        g.appendChild(el('rect', {
            x: x, y: y, width: w, height: h, rx: 2.5,
            fill: 'rgba(19,23,34,0.96)', stroke: colour, 'stroke-width': 0.8
        }));
        var t1 = el('text', { x: x + 5, y: y + 8.2, 'font-size': 7.2, 'font-weight': 700, fill: colour, 'letter-spacing': 0.04 });
        t1.textContent = action;
        g.appendChild(t1);
        var t2 = el('text', { x: x + 5 + action.length * 5 + 4, y: y + 8.2, 'font-size': 7.2, fill: LABEL, 'font-variant-numeric': 'tabular-nums' });
        t2.textContent = priceStr;
        g.appendChild(t2);
        var t3 = el('text', { x: x + 5, y: y + 15, 'font-size': 6.4, fill: AXIS, 'font-variant-numeric': 'tabular-nums' });
        t3.textContent = l2;
        g.appendChild(t3);
    }

    /* ---------- an off-scale level, drawn honestly at the edge it left by ---------- */
    function chevron(g, PW, atTop, label, colour) {
        var y = atTop ? MTOP + 1 : MH - MBOT - 1;
        var dy = atTop ? -3.4 : 3.4;
        g.appendChild(el('path', {
            d: 'M ' + (PW - 6) + ' ' + y + ' l 6 ' + dy + ' l -6 ' + dy + ' z',
            fill: colour, opacity: 0.9
        }));
        text(g, PW - 10, y + (atTop ? 2.2 : -0.6), label, { size: 6.4, fill: colour, anchor: 'end', weight: 600 });
    }

    /* ---------- the main panel ---------- */
    function drawMain(card, revealed) {
        var svg = panel(document.getElementById('main-' + card.id), MW, MH);
        if (!svg) return;
        var w = windowFor(card, revealed);
        var bars = w.bars, startA = w.startA, endA = w.endA, aEntry = w.aEntry;
        var PW = MW - MGUT;
        var n = Math.max(1, endA - startA + 1);
        var slot = PW / n;
        var x = function (i) { return (i - startA + 0.5) * slot; };

        var basis = card.basis || 0;
        var isCondor = !!card.condor;
        var entryP = card.entry - basis, stopP = card.stop - basis, targetP = card.target - basis;

        /* the panel scales to the price and the stop; a target far away is marked, not squeezed in */
        var lo = Infinity, hi = -Infinity;
        for (var i = startA; i <= endA; i++) {
            if (bars[i][3] < lo) lo = bars[i][3];
            if (bars[i][2] > hi) hi = bars[i][2];
        }
        if (!isCondor) {
            lo = Math.min(lo, entryP, stopP);
            hi = Math.max(hi, entryP, stopP);
        }
        var span = hi - lo || 1;
        var targetIn = !isCondor && targetP >= lo - span * 0.30 && targetP <= hi + span * 0.30;
        var stopIn = !isCondor && stopP >= lo - span * 0.22 && stopP <= hi + span * 0.22;
        if (targetIn) { hi = Math.max(hi, targetP); lo = Math.min(lo, targetP); }
        if (stopIn) lo = Math.min(lo, stopP);
        (card.levels5 || []).forEach(function (l) {
            if (l.v > lo - span * 0.12 && l.v < hi + span * 0.12) { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v); }
        });
        var pad = (hi - lo) * 0.08 || 1;
        lo -= pad; hi += pad;
        var y = scale(lo, hi, MH - MBOT, MTOP);
        var d = (hi - lo) < 8 ? 2 : 0;

        var g = el('g');
        var yE0 = isCondor ? 0 : y(entryP);

        /* reward and risk bands sit behind the candles */
        if (!isCondor && typeof card.entry === 'number') {
            var sameDay = card.daily.exitI === card.daily.entryI;
            var xE = x(aEntry);
            var xR = (revealed && sameDay && typeof card.exitIdx === 'number') ? x(Math.min(endA, Math.floor(card.exitIdx / 5))) : PW;
            var yE = y(entryP), yS = y(stopP), yT = y(targetP);
            g.appendChild(el('rect', {
                x: xE, y: Math.min(yE, yT), width: Math.max(2, xR - xE), height: Math.max(1, Math.abs(yT - yE)),
                fill: REWARD_FILL, stroke: REWARD_EDGE, 'stroke-width': 0.6
            }));
            g.appendChild(el('rect', {
                x: xE, y: Math.min(yE, yS), width: Math.max(2, xR - xE), height: Math.max(1, Math.abs(yS - yE)),
                fill: RISK_FILL, stroke: RISK_EDGE, 'stroke-width': 0.6
            }));
        }

        /* the day's levels, from the previous day's OHLC */
        var labels = [];
        (card.levels5 || []).forEach(function (l) {
            var yy = y(l.v);
            if (yy < MTOP - 2 || yy > MH - MBOT + 2) return;
            var isTrig = card.trigger === l.n;
            g.appendChild(el('line', {
                x1: 0, x2: PW, y1: yy, y2: yy,
                stroke: isTrig ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.08)',
                'stroke-width': 0.7, 'stroke-dasharray': isTrig ? '3 2.5' : '1 3'
            }));
            labels.push({
                y: yy, v: l.v, pri: isTrig ? 0 : 1, text: (l.n === 'Pivot' ? 'PIVOT' : l.n) + ' ' + fmt(l.v, 0),
                fill: isTrig ? LABEL : AXIS, weight: isTrig ? 600 : 400
            });
        });
        if (!isCondor) {
            if (stopIn) labels.push({ y: yS, v: stopP, pri: -2, text: 'STP ' + fmt(stopP, d), fill: DOWN, weight: 600 });
            if (targetIn) labels.push({ y: yT, v: targetP, pri: -1, text: 'TGT ' + fmt(targetP, d), fill: UP, weight: 600 });
        }

        /* candles */
        for (var j = startA; j <= endA; j++) {
            var b = bars[j];
            var cx = x(j), bw = Math.max(1.6, slot * 0.62);
            var up = b[4] >= b[1];
            var col = up ? CANDLE_UP : CANDLE_DOWN;
            g.appendChild(el('line', { x1: cx, x2: cx, y1: y(b[2]), y2: y(b[3]), stroke: col, 'stroke-width': Math.min(1.1, Math.max(0.7, slot * 0.16)) }));
            var yo = y(b[1]), yc = y(b[4]);
            g.appendChild(el('rect', {
                x: cx - bw / 2, y: Math.min(yo, yc), width: bw, height: Math.max(1, Math.abs(yc - yo)),
                fill: col, stroke: 'none'
            }));
        }

        /* the entry, stop and target rules */
        if (!isCondor && typeof card.entry === 'number') {
            var ex = x(aEntry), ey = y(entryP);
            g.appendChild(el('line', { x1: ex, x2: ex, y1: MTOP - 4, y2: MH - MBOT, stroke: 'rgba(255,255,255,0.26)', 'stroke-width': 0.8, 'stroke-dasharray': '2 2.5' }));
            if (stopIn) g.appendChild(el('line', { x1: ex, x2: PW, y1: yS, y2: yS, stroke: RISK_EDGE, 'stroke-width': 0.6 }));
            if (targetIn) g.appendChild(el('line', { x1: ex, x2: PW, y1: yT, y2: yT, stroke: REWARD_EDGE, 'stroke-width': 0.6 }));

            var rr = (card.rewardRs / card.riskRs).toFixed(2) + 'R';
            var riskTop = yS > ey ? yS - 4 : ey + 12;
            if (Math.abs(yS - ey) >= 26) text(g, PW - 4, riskTop, 'Risk  Rs ' + rupees(card.riskRs), { fill: DOWN, weight: 600, anchor: 'end', size: 7 });
            if (targetIn) {
                if (Math.abs(yT - ey) >= 26) text(g, PW - 4, yT + 9, 'Reward  Rs ' + rupees(card.rewardRs), { fill: UP, weight: 600, anchor: 'end', size: 7 });
            } else chevron(g, PW, targetP > entryP, 'TGT ' + fmt(targetP, d) + '  ·  ' + rr, UP);
            if (!stopIn) chevron(g, PW, stopP > entryP, 'STP ' + fmt(stopP, d), DOWN);
            /* the R multiple sits on the far side of the entry from its pill */
            var rrY = card.side === 'SELL'
                ? Math.max(Math.min(yS - 8, ey + 16), MTOP + 10)
                : Math.max(Math.min(yT + 9, ey - 8), MTOP + 10);
            text(g, ex + 5, rrY, rr, { size: 8.4, weight: 700, fill: LABEL });

            badge(g, ex, y(bars[aEntry][3]), 'below', card.side === 'BUY' ? 'BUY' : 'SELL',
                fmt(card.entry, d), card.entryTime, card.trigger, PW, MH - MBOT);

            if (revealed && typeof card.exit === 'number' && card.daily.exitI === card.daily.entryI) {
                var eA = Math.min(endA, Math.floor(card.exitIdx / 5));
                badge(g, x(eA), y(bars[eA][2]), 'above', card.side === 'BUY' ? 'SELL' : 'BUY',
                    fmt(card.exit, d), card.exitTime, null, PW, MH - MBOT);
                g.appendChild(el('circle', { cx: x(eA), cy: y(card.exit - basis), r: 2.2, fill: '#e8eaed', stroke: '#131722', 'stroke-width': 1 }));
            }
        } else if (isCondor) {
            var sx = x(aEntry);
            g.appendChild(el('line', { x1: sx, x2: sx, y1: MTOP - 4, y2: MH - MBOT, stroke: 'rgba(255,255,255,0.26)', 'stroke-width': 0.8, 'stroke-dasharray': '2 2.5' }));
            text(g, sx + 4, MTOP + 6, 'Sold  ' + card.entryTime, { size: 7.4, weight: 600 });
            if (revealed) {
                var bx = x(Math.min(endA, Math.floor((typeof card.exitIdx === 'number' ? card.exitIdx : card.entryIdx) / 5)));
                g.appendChild(el('line', { x1: bx, x2: bx, y1: MTOP - 4, y2: MH - MBOT, stroke: 'rgba(255,255,255,0.26)', 'stroke-width': 0.8, 'stroke-dasharray': '2 2.5' }));
                text(g, bx - 4, MTOP + 16, 'Bought back  ' + card.exitTime, { size: 7.4, weight: 600, anchor: 'end' });
            }
        }

        /* what the panel is */
        text(g, 1, MH - 3, '5-minute candles  ·  ' + card.entryTime + ' entry', { size: 6.2, fill: AXIS });

        /* the right-hand axis: one hairline, a few ticks, and the level labels in the gutter */
        g.appendChild(el('line', { x1: PW + 0.5, x2: PW + 0.5, y1: 0, y2: MH, stroke: HAIR, 'stroke-width': 0.8 }));
        var step = (hi - lo) / 4;
        var named = {};
        labels.forEach(function (l) { var p2 = l.text.split(' '); named[p2[p2.length - 1]] = 1; });
        for (var t = lo + step; t < hi - step * 0.4; t += step) {
            var ty = y(t);
            if (named[fmt(t, d)]) continue;          /* a tick that prints the same number as a named level adds nothing */
            labels.push({ y: ty, pri: 3, text: fmt(t, d), fill: AXIS, weight: 400, tick: true });
        }
        labels.sort(function (a, b) { return a.pri - b.pri || a.y - b.y; });
        var placed = [];
        labels.forEach(function (l) {
            if (l.y < 3 || l.y > MH - 3) return;
            for (var q = 0; q < placed.length; q++) if (Math.abs(placed[q] - l.y) < 15) return;
            placed.push(l.y);
            if (l.tick) g.appendChild(el('line', { x1: PW + 1, x2: PW + 3, y1: l.y, y2: l.y, stroke: HAIR, 'stroke-width': 0.8 }));
            text(g, PW + 5, l.y + 2.4, l.text, { size: 6.5, fill: l.fill, weight: l.weight, ls: 0.02 });
        });

        svg.appendChild(g);
    }

    /* ---------- the context strip: the whole entry session, or the days a carried card lived ---------- */
    function drawStrip(card, revealed) {
        var svg = panel(document.getElementById('strip-' + card.id), SW, SH);
        if (!svg) return;
        var g = el('g');
        var carried = card.daily.exitI !== card.daily.entryI;

        if (carried) {
            var db = card.daily.bars, dn = db.length, dslot = SW / dn;
            var dlo = Infinity, dhi = -Infinity;
            db.forEach(function (b) { dlo = Math.min(dlo, b[3]); dhi = Math.max(dhi, b[2]); });
            var dpad = (dhi - dlo) * 0.14 || 1;
            var dy = scale(dlo - dpad, dhi + dpad, SH - SBOT, STOP_);
            var dx = function (i) { return (i + 0.5) * dslot; };
            db.forEach(function (b, i) {
                var cx = dx(i), bw = Math.max(1.6, dslot * 0.5);
                var col = (i > (revealed ? card.daily.exitI : card.daily.entryI)) ? 'rgba(255,255,255,0.16)' : (b[4] >= b[1] ? CANDLE_UP : CANDLE_DOWN);
                g.appendChild(el('line', { x1: cx, x2: cx, y1: dy(b[2]), y2: dy(b[3]), stroke: col, 'stroke-width': 0.8 }));
                var yo = dy(b[1]), yc = dy(b[4]);
                g.appendChild(el('rect', { x: cx - bw / 2, y: Math.min(yo, yc), width: bw, height: Math.max(1, Math.abs(yc - yo)), fill: col }));
            });
            var xe = dx(card.daily.entryI);
            g.appendChild(el('line', { x1: xe, x2: xe, y1: 1, y2: SH - SBOT, stroke: 'rgba(255,255,255,0.4)', 'stroke-width': 0.8 }));
            text(g, Math.min(Math.max(xe + 3, 3), SW - 34), 6.5, 'entry', { size: 6.4, fill: LABEL });
            if (revealed && card.daily.exitI !== card.daily.entryI) {
                var xx = dx(card.daily.exitI);
                g.appendChild(el('line', { x1: xx, x2: xx, y1: 1, y2: SH - SBOT, stroke: 'rgba(255,255,255,0.4)', 'stroke-width': 0.8, 'stroke-dasharray': '1.5 1.5' }));
                text(g, Math.min(Math.max(xx - 12, 3), SW - 34), 6.5, 'exit', { size: 6.4, fill: LABEL });
            }
            text(g, 2, SH - 3, db[0][0].slice(5), { size: 6.2, fill: AXIS });
            text(g, SW - 2, SH - 3, db[revealed ? card.daily.exitI : card.daily.entryI][0].slice(5), { size: 6.2, fill: AXIS, anchor: 'end' });
            var lived = revealed ? (card.daily.exitI - card.daily.entryI + 1) : 1;
            text(g, SW / 2, SH - 3, lived + (lived === 1 ? ' session' : ' sessions'), { size: 6.2, fill: AXIS, anchor: 'middle' });
        } else {
            var ab = card._agg || (card._agg = agg(card.bars));
            var an = ab.length, aslot = SW / an;
            var alo = Infinity, ahi = -Infinity;
            ab.forEach(function (b) { alo = Math.min(alo, b[3]); ahi = Math.max(ahi, b[2]); });
            var apad = (ahi - alo) * 0.12 || 1;
            var ay = scale(alo - apad, ahi + apad, SH - SBOT, STOP_);
            var ax = function (i) { return (i + 0.5) * aslot; };
            ab.forEach(function (b, i) {
                var cx = ax(i), bw = Math.max(1, aslot * 0.6);
                var col = b[4] >= b[1] ? CANDLE_UP : CANDLE_DOWN;
                g.appendChild(el('line', { x1: cx, x2: cx, y1: ay(b[2]), y2: ay(b[3]), stroke: col, 'stroke-width': 0.7 }));
                var yo = ay(b[1]), yc = ay(b[4]);
                g.appendChild(el('rect', { x: cx - bw / 2, y: Math.min(yo, yc), width: bw, height: Math.max(0.9, Math.abs(yc - yo)), fill: col }));
            });
            var ae = ax(Math.floor(card.entryIdx / 5));
            g.appendChild(el('line', { x1: ae, x2: ae, y1: 1, y2: SH - SBOT, stroke: 'rgba(255,255,255,0.42)', 'stroke-width': 0.9 }));
            text(g, Math.min(Math.max(ae + 3, 3), SW - 40), 6.5, 'entry', { size: 6.4, fill: LABEL });
            text(g, 2, SH - 3, 'session open', { size: 6.2, fill: AXIS });
            text(g, SW - 2, SH - 3, 'whole session', { size: 6.2, fill: AXIS, anchor: 'end' });
        }
        svg.appendChild(g);
    }

    /* ---------- the panel for a position carried into the next session ---------- */
    function drawExit(card, revealed) {
        var host = document.getElementById('exit-' + card.id);
        if (!host) return;
        if (!revealed) { var empty = panel(host, EW, EH); return; }
        var svg = panel(host, EW, EH);
        if (!svg) return;
        var bars = card.exitBars;
        if (!bars || !bars.length) return;
        var i0 = Math.max(0, card.exitWindow[0] - 20 - bars[0][0]);
        var i1 = bars.length - 1;
        var n = Math.max(1, i1 - i0 + 1);
        var slot = (EW - EGUT) / n;
        var lo = Infinity, hi = -Infinity;
        for (var i = i0; i <= i1; i++) { lo = Math.min(lo, bars[i][3]); hi = Math.max(hi, bars[i][2]); }
        lo = Math.min(lo, card.exit); hi = Math.max(hi, card.exit);
        var pad = (hi - lo) * 0.12 || 1;
        var y = scale(lo - pad, hi + pad, EH - EBOT, ETOP);
        var x = function (i) { return (i - i0 + 0.5) * slot; };
        var g = el('g');
        for (var j = i0; j <= i1; j++) {
            var b = bars[j], cx = x(j), bw = Math.max(1, slot * 0.55);
            var col = b[4] >= b[1] ? CANDLE_UP : CANDLE_DOWN;
            g.appendChild(el('line', { x1: cx, x2: cx, y1: y(b[2]), y2: y(b[3]), stroke: col, 'stroke-width': 0.8 }));
            var yo = y(b[1]), yc = y(b[4]);
            g.appendChild(el('rect', { x: cx - bw / 2, y: Math.min(yo, yc), width: bw, height: Math.max(0.9, Math.abs(yc - yo)), fill: col }));
        }
        var exitIdx = Math.min(i1, Math.max(i0, card.exitWindow[1] - 20 - bars[0][0]));
        var ex = x(exitIdx);
        g.appendChild(el('line', { x1: 0, x2: EW - EGUT, y1: y(card.exit), y2: y(card.exit), stroke: 'rgba(255,255,255,0.22)', 'stroke-width': 0.7, 'stroke-dasharray': '2 2' }));
        g.appendChild(el('line', { x1: ex, x2: ex, y1: ETOP - 2, y2: EH - EBOT, stroke: 'rgba(255,255,255,0.3)', 'stroke-width': 0.8, 'stroke-dasharray': '2 2.5' }));
        g.appendChild(el('circle', { cx: ex, cy: y(card.exit), r: 2, fill: '#e8eaed', stroke: '#131722', 'stroke-width': 1 }));
        badge(g, ex, y(card.exit), card.side === 'BUY' ? 'above' : 'below',
            card.side === 'BUY' ? 'SELL' : 'BUY', fmt(card.exit, 0), card.exitTime, null, EW - EGUT, EH - EBOT);
        g.appendChild(el('line', { x1: EW - EGUT + 0.5, x2: EW - EGUT + 0.5, y1: 0, y2: EH, stroke: HAIR, 'stroke-width': 0.8 }));
        text(g, EW - EGUT + 4, y(card.exit) + 2.4, fmt(card.exit, 0), { size: 6.5, fill: AXIS });
        text(g, 1, EH - 3, card.exitSeriesLabel || 'exit session', { size: 6.2, fill: AXIS });
        svg.appendChild(g);
    }

    function draw(id) {
        var st = state[id];
        if (!st) return;
        drawMain(st.card, st.revealed);
        drawStrip(st.card, st.revealed);
        drawExit(st.card, st.revealed);
    }

    function mount(card) {
        if (state[card.id]) return;
        state[card.id] = { card: card, revealed: !!pending[card.id] };
        draw(card.id);
    }
    function mountAll() {
        (window.CONCLAVE.cards || []).forEach(mount);
        if (window.requestAnimationFrame) requestAnimationFrame(function () {
            Object.keys(state).forEach(draw);
        });
    }
    function setRevealed(id, on) {
        var st = state[id];
        if (!st) { pending[id] = on; return; }
        st.revealed = !!on;
        draw(id);
    }
    function settle() { Object.keys(state).forEach(draw); }

    window.ConclaveCharts = { mount: mount, mountAll: mountAll, setRevealed: setRevealed, settle: settle };
})();
