#!/usr/bin/env python3
"""Build the static site: index.html from data.js, plus the dot-plot SVG."""
import json, html, re, datetime

RAW = open('/downloads/site/js/data.js').read()
DATA = json.loads(RAW[RAW.index('{'):RAW.rindex('}') + 1])
OUT = '/downloads/site/index.html'

DAYS = DATA['days']
CARDS = DATA['cards']
WEEK = DATA['week']
BY_ID = {c['id']: c for c in CARDS}
DL = {'2026-12-07': 'Mon 7 Dec', '2026-12-08': 'Tue 8 Dec', '2026-12-09': 'Wed 9 Dec',
      '2026-12-10': 'Thu 10 Dec', '2026-12-11': 'Fri 11 Dec'}

def e(s):
    return html.escape(str(s), quote=False)

def rs(v):
    return ('&minus;' if v < 0 else '') + 'Rs ' + f'{abs(round(v)):,}'

def pct(v):
    return ('&minus;' if v < 0 else '+') + f'{abs(v):.2f}%'

def r_unit(v):
    return 'R ' + ('&minus;' if v < 0 else '+') + f'{abs(v):.2f}'

def price(v):
    return f'{v:,.2f}'

def short_size(c):
    s = c['size'].split(',')[0]
    return s.replace('Margin about ', 'Margin ')

# ---------------------------------------------------------------- dot plot
GROUPS = [
    ('Index futures', [30, 266, 517, 1128, 1133], '+1.98', '+25,356'),
    ('Iron condor', [11], '+0.50', '+30,069'),
    ('Share cards', [3, 4, 5, 6, 28, 268, 269, 336, 405], '+0.64', '+2,294'),
    ('Share futures', [644, 645], '&minus;0.49', '&minus;5,411'),
]

def dot_plot():
    W, rowH, top = 342, 20, 14
    plotL, plotR = 104, W - 52
    lo, hi = -1.1, 1.8
    rows = []
    for name, ids, _, _ in GROUPS:
        for cid in ids:
            c = BY_ID[cid]
            rows.append((c['name'].replace(' Dec future', ' fut').replace('NIFTY ', ''), c['r'], c['pnl'], c['exitDay'] != c['day']))
    h = top + len(rows) * rowH + 18
    px = lambda r: plotL + (r - lo) / (hi - lo) * (plotR - plotL)
    out = [f'<svg viewBox="0 0 {W} {h}" class="dotplot" role="img" aria-label="Every card measured in R on one scale">']
    for t, lab in ((-1, '&minus;1R'), (0, '0'), (1, '+1R')):
        out.append(f'<line x1="{px(t):.1f}" x2="{px(t):.1f}" y1="4" y2="{h-16}" stroke="{"#c9c1bd" if t==0 else "#eae9ea"}" stroke-width="1"/>')
        out.append(f'<text x="{px(t):.1f}" y="{h-4}" font-size="9" fill="#8a8285" text-anchor="middle">{lab}</text>')
    for i, (name, r, pnl, carried) in enumerate(rows):
        y = top + i * rowH
        colour = '#4f9a8b' if r >= 0 else '#c95f5b'
        nm = name if len(name) <= 16 else name[:15] + '…'
        out.append(f'<text x="{plotL-8}" y="{y+3.5}" font-size="9.5" fill="#585254" text-anchor="end">{e(nm)}</text>')
        out.append(f'<line x1="{px(0):.1f}" x2="{px(r):.1f}" y1="{y}" y2="{y}" stroke="{colour}" stroke-width="1" opacity="0.35"/>')
        out.append(f'<circle cx="{px(r):.1f}" cy="{y}" r="{4 if carried else 3.2}" fill="{colour}" stroke="{"#251f21" if carried else "none"}" stroke-width="{1 if carried else 0}"/>')
        out.append(f'<text x="{plotR+6}" y="{y+3.5}" font-size="9.5" fill="#585254">{"&minus;" if pnl<0 else "+"}{abs(round(pnl)):,}</text>')
    out.append('</svg>')
    return '\n'.join(out)

# ---------------------------------------------------------------- sections
SEQUENCE = [
    ('Mon 09:17', 'Seven cards in the first twenty minutes, on news and analyst lists, plus one condor sold for the premium.'),
    ('Tue 09:24', 'Two shares and an index future on the gap-hold. The index target filled by 10:25.'),
    ('Tue 13:02', 'A second index future, after the morning move had already paid. The first repeat: buying a move that has happened.'),
    ('Wed 09:18', 'Two share futures on the two highest news scores of the morning. Both closed slightly red by hand.'),
    ('Thu', 'No new cards. The day was spent holding three shares bought on Tuesday and closing the condor at its target.'),
    ('Fri 11:48', 'Short the failed gap fill, wrong read, cut nine points early, then flipped long at 12:46 and took the target.'),
]

REPEATS = [
    ('Buying a move that already happened.',
     'ADANIPORTS at 09:17 on news already in the pre-open lists, the second index future at 13:02 after the morning target, and both '
     'Wednesday share futures on names that had already gapped. Four cards, &minus;Rs 18,791.'),
    ('Letting a score stand in for a catalyst.',
     'Wednesday&rsquo;s two highest news scores produced Wednesday&rsquo;s two losses, and the research lists hit 45.4% across the week, '
     'tracking the index rather than the names.'),
    ('Exiting by hand instead of at the level.',
     'NTPC closed at 15:19 for +0.54R with the target 1.5R away, the first index future closed 110 points short of its target, and both '
     'Wednesday futures were closed near the cutoff with neither stop nor target touched.'),
    ('Sizing the best read smallest.',
     'The final day&rsquo;s winning long risked 0.18% of capital against a 0.4% to 0.6% band. Two lots would have doubled it and still '
     'stayed inside the band.'),
]

def card_html(c):
    cid = c['id']
    condor = bool(c.get('condor'))
    rr = 0.5 if condor else (c['rewardRs'] / c['riskRs'])
    carried = c['exitDay'] != c['day']
    stats = ([('Margin', 'Rs ' + f"{c['margin']:,}"), ('Lots', '12'), ('Credit', 'Rs ' + f"{c['credit']:,}"),
              ('Max loss', 'Rs ' + f"{c['maxLoss']:,}"), ('R at exit', '0.50'), ('Of capital', f"{c['capPct']}%")]
             if condor else
             [('Size', short_size(c)), ('Quantity', f"{c['qty']:,}"), ('R multiple', f'{rr:.2f}'),
              ('Risk', 'Rs ' + f"{c['riskRs']:,}"), ('Reward', 'Rs ' + f"{c['rewardRs']:,}"), ('Of capital', f"{c['capPct']}%")])
    trade = ([('Sold', f"{c['entryTime']} · 12 lots"), ('Short strikes', '25,300 / 26,400'),
              ('Wings', '25,050 / 26,650'), ('Credit', 'Rs 50,115'), ('Most it could lose', 'Rs 60,001'),
              ('Reward to risk', '0.5 to 1')]
             if condor else
             [('Entry', price(c['entry'])), ('Stop', price(c['stop'])), ('Target', price(c['target'])),
              ('Reward to risk', f'{rr:.2f} to 1'), ('Risk at the stop', 'Rs ' + f"{c['riskRs']:,}"),
              ('Reward at the target', 'Rs ' + f"{c['rewardRs']:,}")])
    caption = (f"{c['dayLabel']}: the previous session's last hour, then the session the card was opened in." if len(c['sessions']) > 1
               else f"{c['dayLabel']}: the session the card was opened in. The collector's one-minute history starts that morning, so the run-up is on the daily strip.")
    if carried:
        caption += ' The strip above is the daily run-up to the entry and the sessions it was carried through.'
    if abs(c['basis']) >= 1:
        caption += f" Futures fills traded about {round(abs(c['basis']))} points above this series at the entry minute, so the trade's levels are drawn shifted by that basis."

    deeper = ''.join(f'<h4>{e(d["h"])}</h4><p>{e(d["p"])}</p>' for d in c['deeper'])
    theory = ''.join(f'<li>{e(t)}</li>' for t in c['theory'])
    exit_chart = (f'<p class="caption caption-top">The exit, on {e(c["exitSeriesLabel"])}.</p>'
                  f'<div class="chart chart-exit" id="exit-{cid}"><div class="lwc"></div><svg class="overlay"></svg></div>') if c.get('exitBars') else ''

    return f'''
<article class="card" id="card-{cid}" data-card="{cid}">
  <p class="eyebrow"><span class="eid">Card {cid}</span><span>{DL[c["day"]]}, {c["entryTime"]} IST</span>{"<span class=tag>carried to " + DL[c["exitDay"]] + "</span>" if carried else ""}</p>
  <h3 class="ctitle">{e(c["name"])}</h3>
  <p class="cmeta">{e(c["kind"])} · {e("four legs" if condor else c["side"])} · {e(c["size"])}</p>
  <div class="chart" id="chart-{cid}">
    <div class="chart-strip" id="strip-{cid}"><div class="lwc"></div><svg class="overlay"></svg></div>
    <div class="chart-main" id="main-{cid}"><div class="lwc"></div><svg class="overlay"></svg></div>
    <dl class="stats">{"".join(f"<div><dt>{e(k)}</dt><dd>{e(v)}</dd></div>" for k, v in stats)}</dl>
  </div>
  <p class="caption">{e(caption)}</p>
  <dl class="trade">{"".join(f"<div><dt>{e(k)}</dt><dd>{e(v)}</dd></div>" for k, v in trade)}</dl>
  <div class="prose">
    <p class="lead">{e(c["thesis"])}</p>
    <h4>Why this stop</h4><p>{e(c["stopWhy"])}</p>
    <h4>Why this target</h4><p>{e(c["targetWhy"])}</p>
  </div>
  <button type="button" class="reveal" aria-expanded="false" aria-controls="result-{cid}" data-reveal="{cid}">
    <span class="rl">What happened</span><span class="mark" aria-hidden="true"></span>
  </button>
  <div class="panel" id="result-{cid}" hidden>
    <div class="verdict">
      <p class="vline"><strong class="{"up" if c["pnl"] >= 0 else "down"}">{rs(c["pnl"])}</strong><span>{pct(c["ret"])}</span><span>{r_unit(c["r"])}</span></p>
      <p class="vexit">{"Bought back " + DL[c["exitDay"]] + ", " + c["exitTime"] if condor else "Exited at " + price(c["exit"]) + " · " + DL[c["exitDay"]] + ", " + c["exitTime"]}</p>
    </div>
    <h4>What happened</h4><p>{e(c["what"])}</p>
    <h4>{e(c["whyTitle"])}</h4><p>{e(c["why"])}</p>
    {exit_chart}
    <button type="button" class="reveal second" aria-expanded="false" aria-controls="deep-{cid}" data-deep="{cid}">
      <span class="rl">Full reasoning</span><span class="mark" aria-hidden="true"></span>
    </button>
    <div class="panel deep" id="deep-{cid}" hidden>
      {deeper}
      <ul class="theory">{theory}</ul>
      <p class="caption">Theory references are sections of the reading guide that came with this week's record.</p>
    </div>
  </div>
</article>'''

def day_html(d):
    cards = [c for c in CARDS if c['day'] == d['date']]
    body = ''.join(card_html(c) for c in cards)
    n = 'No new cards' if not cards else f"{len(cards)} card{'s' if len(cards) > 1 else ''} opened"
    return f'''
<section class="day" id="day-{d["date"]}">
  <p class="klabel">{e(d["label"])}</p>
  <h2>{e(d["long"])}</h2>
  <p class="dayfacts"><span>NIFTY {e(d["nifty"])}</span><span>Portfolio {e(d["portfolio"])}</span><span>{n}</span></p>
  <p class="tape">{e(d["tape"])}</p>
  <p class="levels"><span>Levels going in</span> {e(d["levels"])}</p>
  {body}
  <button type="button" class="reveal day-close" aria-expanded="false" aria-controls="closed-{d["date"]}" data-day="{d["date"]}">
    <span class="rl">What closed on the day</span><span class="mark" aria-hidden="true"></span>
  </button>
  <div class="panel day-panel" id="closed-{d["date"]}" hidden>
    <p>{e(d["closed"])}</p>
    <p class="taught"><span>What the day taught</span> {e(d["taught"])}</p>
  </div>
</section>'''

page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Conclave, trade by trade</title>
<meta name="description" content="Every card from the MDI Trader Conclave, 7 to 11 December 2026, with the run-up into the entry, the risk and reward drawn on the chart, and what happened.">
<link rel="stylesheet" href="css/site.css">
</head>
<body>
<main class="page">

  <header class="head">
    <h1>The Conclave, trade by trade</h1>
    <p class="fact">7 to 11 December 2026 · 17 cards</p>
    <p class="intro">Every card from the week in the order it was opened: the run-up into the entry, the risk and the reward drawn as boxes, and the path the trade actually took. What happened stays behind a button, so the idea can be read on its own first.</p>
  </header>

  <section class="week" id="week">
    <p class="klabel">The week</p>
    <h2>Seventeen cards, five sessions</h2>
    <dl class="facts">
      <div><dt>Net</dt><dd class="up">{e(WEEK["net"])}</dd></div>
      <div><dt>Return</dt><dd>{e(WEEK["return"])}</dd></div>
      <div><dt>Rank</dt><dd>{e(WEEK["rank"])}</dd></div>
      <div><dt>Conclave Score</dt><dd>{e(WEEK["score"])}</dd></div>
      <div><dt>Accuracy</dt><dd>{e(WEEK["accuracy"])}</dd></div>
      <div><dt>Sharpe</dt><dd>{e(WEEK["sharpe"])}</dd></div>
    </dl>
    <p class="note">{e(WEEK["note"])}</p>
    <nav class="toc" aria-label="Contents">
      {"".join(f'<a href="#day-{d["date"]}">{e(d["long"])}</a>' for d in DAYS)}
      <a href="#compare">The week in R</a><a href="#sequence">The sequence</a><a href="#cost">What carrying cost</a><a href="#repeats">Repeats</a>
    </nav>
  </section>

  <section class="howto">
    <p class="klabel">How to read a card</p>
    <h2>Two panels, one trade</h2>
    <p>The strip on top is the daily candles the trade lived through, with the entry marked. Below it, one-minute candles start with the previous session's last hour so the run-up into the entry is visible. From the entry the red box runs down to the stop and the green box up to the target, each labelled with the money at stake, with the R multiple at the entry.</p>
    <p>Before the result is opened the price stops at the entry candle and the boxes run to the edge of the chart. Opening it lets the price run to the exit, stops the boxes there and marks the exit.</p>
    <ul class="legend">
      <li><span class="sw up"></span>Up minute</li>
      <li><span class="sw down"></span>Down minute</li>
      <li><span class="sw risk"></span>Risk to the stop</li>
      <li><span class="sw reward"></span>Reward to the target</li>
      <li><span class="sw level"></span>Pivot level</li>
    </ul>
    <p>R is profit or loss divided by what was at risk at the stop, so cards of very different sizes compare. <strong>R +1.64</strong> means the card made 1.64 times its risk; <strong>R &minus;1.00</strong> means the stop was paid in full.</p>
  </section>

  {"".join(day_html(d) for d in DAYS)}

  <section class="compare" id="compare">
    <p class="klabel">Comparison</p>
    <h2>The week in R</h2>
    <p>The same seventeen cards measured in R instead of rupees, which is the only view where a Rs 1.4 lakh share card and a Rs 16.8 lakh index future can be compared. The index futures were the most consistent family at +1.98R across five cards; the condor, the biggest single win in rupees, is worth only +0.50R because its loss limit was twice its profit target.</p>
    {dot_plot()}
    <p class="caption">Every card in R, on one scale, in the order the book ranks them. Ringed dots were carried past their entry day.</p>
    <dl class="facts">
      {"".join(f'<div><dt>{e(n)}</dt><dd>{r}R · {v}</dd></div>' for n, _, r, v in GROUPS)}
    </dl>
  </section>

  <section class="sequence" id="sequence">
    <p class="klabel">Sequence</p>
    <h2>The order the decisions were taken</h2>
    <p>The week in sequence, because the mistakes only show up in order.</p>
    <ul class="seq">
      {"".join(f'<li><span class="t">{e(t)}</span>{e(w)}</li>' for t, w in SEQUENCE)}
    </ul>
  </section>

  <section class="cost" id="cost">
    <p class="klabel">What carrying cost</p>
    <h2>Six carried cards, one carried condor</h2>
    <p>Six directional cards were carried past their entry day and lost Rs 12,143 between them, while the condor, which was also carried, made Rs 30,069. The difference is that the condor was defined-risk from the first minute and its thesis was time passing, so nothing overnight could turn it into a different trade. The three shares bought on 8 December and closed on 11 December alone took portal accuracy from 58.3% to 47.1%.</p>
    <dl class="facts">
      <div><dt>Carried shares, 8 to 11 Dec</dt><dd class="down">&minus;Rs 9,368</dd></div>
      <div><dt>Other carried cards</dt><dd class="down">&minus;Rs 2,775</dd></div>
      <div><dt>Carried condor</dt><dd class="up">+Rs 30,069</dd></div>
      <div><dt>Taken and closed the same day</dt><dd class="up">+Rs 44,382</dd></div>
    </dl>
  </section>

  <section class="repeats" id="repeats">
    <p class="klabel">Where the same mistake repeats</p>
    <h2>Four habits, one week</h2>
    <ul class="rep">
      {"".join(f'<li><strong>{h}</strong> {b}</li>' for h, b in REPEATS)}
    </ul>
  </section>

  <section class="sources">
    <p class="klabel">Sources and limits</p>
    <h2>What this is built from</h2>
    <p>Card numbers are from the week's card book. Index charts use the Oracle collector's one-minute bars, the same series the published day reviews were drawn from; the final 15:30 bar on 11 December carries the portal's contest-end print of 25,941.95 rather than the official close of 25,921.80. The eleven traded stocks are charted from Yahoo one-minute and daily bars, not the collector, because the collector holds index series only. Their entry-minute prices match the card fills to within a rupee.</p>
    <p>Nifty cards were traded in the December future, which traded 97 to 156 points above the index across the week. No free source carries that future's one-minute history, so the index is charted and the trade's levels are shifted by the basis measured at the entry minute, with the drift stated on the cards where it applies.</p>
    <p>Cards opened on 7 December have no previous session's intraday lead-in, because the collector's one-minute history starts that morning; the daily strip carries the run-up for those seven cards instead. Paper trading on the Univest portal shows no brokerage, so no costs are in any number here. Seventeen cards is a small sample: it shows what the process did that week, not what it will do.</p>
  </section>

  <footer class="closing">Built 11 December 2026 from the five session records and the card book. Nothing on this page trades or sends anything.</footer>
</main>

<script src="vendor/lightweight-charts.standalone.production.js"></script>
<script src="js/data.js"></script>
<script src="js/charts.js"></script>
<script src="js/app.js"></script>
</body>
</html>
'''

open(OUT, 'w').write(page)
print('wrote', OUT, len(page), 'bytes;', len(CARDS), 'cards')
