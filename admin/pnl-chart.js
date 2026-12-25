// Monthly Profit & Loss Visual Chart for Admin Portal using Recharts + React 18 (native ESM, no bundler needed).
import React, { useEffect, useMemo, useState } from 'https://esm.sh/react@18.3.1';
import { createRoot } from 'https://esm.sh/react-dom@18.3.1/client';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'https://esm.sh/recharts@2.15.0?deps=react@18.3.1,react-dom@18.3.1';

const h = React.createElement;

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_HI = ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नवं', 'दिस'];

const inr = (v) => {
  const n = Math.round(Number(v) || 0);
  const abs = Math.abs(n).toLocaleString('en-IN');
  return n < 0 ? `-₹${abs}` : `₹${abs}`;
};

const shortInr = (v) => {
  const n = Number(v) || 0;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${Math.round(abs / 1000)}k`;
  return `${sign}₹${Math.round(abs)}`;
};

function buildMonthKeys(count) {
  const now = new Date();
  const list = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    list.push({ ym, year: d.getFullYear(), monthIdx: d.getMonth() });
  }
  return list;
}

function aggregateMonthlyPnl({ cashbookRows, wageRows, orderRows, monthsCount, includeWages }) {
  const keys = buildMonthKeys(monthsCount);
  const map = new Map();
  keys.forEach(({ ym, year, monthIdx }) => {
    map.set(ym, {
      ym,
      year,
      monthIdx,
      labelEn: `${MONTHS_EN[monthIdx]} '${String(year).slice(2)}`,
      labelHi: `${MONTHS_HI[monthIdx]} '${String(year).slice(2)}`,
      income: 0,
      cashOut: 0,
      wagesOut: 0,
      expense: 0,
      netProfit: 0,
      bookedSales: 0,
      orderCount: 0,
      marginPct: 0,
    });
  });

  (cashbookRows || []).forEach((row) => {
    const ym = String(row.entry_date || '').slice(0, 7);
    const bucket = map.get(ym);
    if (!bucket) return;
    const amt = Math.max(0, Number(row.amount) || 0);
    if (row.direction === 'in') bucket.income += amt;
    else if (row.direction === 'out') bucket.cashOut += amt;
  });

  if (includeWages) {
    (wageRows || []).forEach((row) => {
      const ym = String(row.paid_on || '').slice(0, 7);
      const bucket = map.get(ym);
      if (!bucket) return;
      bucket.wagesOut += Math.max(0, Number(row.amount) || 0);
    });
  }

  (orderRows || []).forEach((row) => {
    if (String(row.status || '').toLowerCase() === 'cancelled') return;
    const ym = String(row.created_at || '').slice(0, 7);
    const bucket = map.get(ym);
    if (!bucket) return;
    bucket.bookedSales += Math.max(0, Number(row.total) || 0);
    bucket.orderCount += 1;
  });

  return keys.map(({ ym }) => {
    const b = map.get(ym);
    b.income = Math.round(b.income);
    b.cashOut = Math.round(b.cashOut);
    b.wagesOut = Math.round(b.wagesOut);
    b.expense = Math.round(b.cashOut + b.wagesOut);
    b.netProfit = Math.round(b.income - b.expense);
    b.bookedSales = Math.round(b.bookedSales);
    b.marginPct = b.income > 0 ? Math.round((b.netProfit / b.income) * 1000) / 10 : 0;
    return b;
  });
}

function CustomPnlTooltip({ active, payload, isHi, includeWages, baseCapital }) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  const isProfit = d.netProfit >= 0;
  return h('div', { className: 'pnl-tt' }, [
    h('div', { key: 't', className: 'pnl-tt-title' }, isHi ? d.labelHi : d.labelEn),
    h('div', { key: 'r1', className: 'pnl-tt-row' }, [
      h('span', { key: 'k', className: 'pnl-tt-lbl' }, [
        h('i', { key: 'd', style: { background: '#0F7B6C' } }),
        isHi ? 'आय (आया पैसा)' : 'Income (Received)',
      ]),
      h('strong', { key: 'v', style: { color: '#0F7B6C' } }, inr(d.income)),
    ]),
    h('div', { key: 'r2', className: 'pnl-tt-row' }, [
      h('span', { key: 'k', className: 'pnl-tt-lbl' }, [
        h('i', { key: 'd', style: { background: '#D2553F' } }),
        isHi ? 'ख़र्च (हिसाब)' : 'Shop Expenses',
      ]),
      h('strong', { key: 'v', style: { color: '#D2553F' } }, inr(d.cashOut)),
    ]),
    includeWages
      ? h('div', { key: 'r3', className: 'pnl-tt-row' }, [
          h('span', { key: 'k', className: 'pnl-tt-lbl' }, [
            h('i', { key: 'd', style: { background: '#C98A16' } }),
            isHi ? 'कारीगर मज़दूरी' : 'Worker Wages',
          ]),
          h('strong', { key: 'v', style: { color: '#B45309' } }, inr(d.wagesOut)),
        ])
      : null,
    h('div', { key: 'r4', className: 'pnl-tt-row pnl-tt-net' }, [
      h('span', { key: 'k', className: 'pnl-tt-lbl' }, [
        h('i', { key: 'd', style: { background: isProfit ? '#15803D' : '#B91C1C' } }),
        isProfit ? (isHi ? 'शुद्ध लाभ (Profit)' : 'Net Profit') : (isHi ? 'शुद्ध हानि (Loss)' : 'Net Loss'),
      ]),
      h(
        'strong',
        { key: 'v', style: { color: isProfit ? '#15803D' : '#B91C1C' } },
        `${d.netProfit > 0 ? '+' : ''}${inr(d.netProfit)}`
      ),
    ]),
    d.income > 0 || d.bookedSales > 0 || baseCapital > 0
      ? h('div', { key: 'r5', className: 'pnl-tt-foot' }, [
          baseCapital > 0 && d.capitalAfter != null ? `${isHi ? 'पूँजी अब' : 'Capital'}: ${inr(d.capitalAfter)} · ` : '',
          d.income > 0 ? `${isHi ? 'मार्जिन' : 'Margin'}: ${d.marginPct}%` : '',
          d.income > 0 && d.bookedSales > 0 ? ' · ' : '',
          d.bookedSales > 0 ? `${isHi ? 'ऑर्डर बुकिंग' : 'Booked'}: ${inr(d.bookedSales)} (${d.orderCount})` : '',
        ].join(''))
      : null,
  ]);
}

function ProfitLossDot(props) {
  const { cx, cy, payload } = props;
  if (typeof cx !== 'number' || typeof cy !== 'number') return null;
  const fill = (payload?.netProfit ?? 0) >= 0 ? '#15803D' : '#DC2626';
  return h('circle', {
    cx,
    cy,
    r: 4.5,
    fill,
    stroke: '#FFFFFF',
    strokeWidth: 2,
  });
}

function MonthlyPnlChartApp({ cashbookRows, wageRows, orderRows, capital, error }) {
  const [monthsCount, setMonthsCount] = useState(6);
  const [viewMode, setViewMode] = useState('combined'); // 'combined' | 'net'
  const [includeWages, setIncludeWages] = useState(true);
  const [lang, setLang] = useState(() => document.documentElement.dataset.lang || 'en');

  useEffect(() => {
    const onLang = (e) => setLang(e?.detail === 'hi' ? 'hi' : 'en');
    document.addEventListener('langchange', onLang);
    return () => document.removeEventListener('langchange', onLang);
  }, []);

  const isHi = lang === 'hi';
  const baseCapital = Math.max(0, Number(capital?.current_capital) || 0);

  const series = useMemo(() => {
    const raw = aggregateMonthlyPnl({ cashbookRows, wageRows, orderRows, monthsCount, includeWages });
    let running = baseCapital;
    return raw.map((row) => {
      running = Math.round(running + row.netProfit);
      return { ...row, capitalAfter: running };
    });
  }, [cashbookRows, wageRows, orderRows, monthsCount, includeWages, baseCapital]);

  const summary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let bestMonth = null;
    let worstMonth = null;
    let anyData = false;

    series.forEach((m) => {
      totalIn += m.income;
      totalOut += m.expense;
      if (m.income > 0 || m.expense > 0) anyData = true;
      if (!bestMonth || m.netProfit > bestMonth.netProfit) bestMonth = m;
      if (!worstMonth || m.netProfit < worstMonth.netProfit) worstMonth = m;
    });

    const net = totalIn - totalOut;
    const margin = totalIn > 0 ? Math.round((net / totalIn) * 1000) / 10 : 0;
    const closingCapital = Math.round(baseCapital + net);
    const roiPct = baseCapital > 0 ? Math.round((net / baseCapital) * 1000) / 10 : 0;
    const profitMonths = series.filter((m) => m.netProfit > 0).length;
    const lossMonths = series.filter((m) => m.netProfit < 0).length;
    return { totalIn, totalOut, net, margin, closingCapital, roiPct, bestMonth, worstMonth, profitMonths, lossMonths, anyData };
  }, [series, baseCapital]);

  if (error) {
    return h('div', { className: 'pnl-empty' }, isHi ? `चार्ट लोड नहीं हो सका: ${error}` : `Could not load chart data: ${error}`);
  }

  const xKey = isHi ? 'labelHi' : 'labelEn';
  const netPositive = summary.net >= 0;

  return h('div', { className: 'pnl-wrap' }, [
    h('div', { key: 'head', className: 'pnl-head' }, [
      h('div', { key: 'titles' }, [
        h('div', { key: 'k', className: 'kicker' }, isHi ? 'मासिक लाभ-हानि विश्लेषण' : 'FINANCIAL PERFORMANCE'),
        h('h3', { key: 'h' }, isHi ? `मासिक लाभ और हानि ट्रेंड (पिछले ${monthsCount} महीने)` : `Monthly Profit & Loss Trends (${monthsCount}M)`),
      ]),
      h('div', { key: 'ctrls', className: 'pnl-ctrls' }, [
        h('div', { key: 'range', className: 'pnl-seg', role: 'group', 'aria-label': 'Months range' }, [
          h(
            'button',
            {
              key: '6m',
              type: 'button',
              className: monthsCount === 6 ? 'is-on' : '',
              onClick: () => setMonthsCount(6),
            },
            isHi ? '6 माह' : '6M'
          ),
          h(
            'button',
            {
              key: '12m',
              type: 'button',
              className: monthsCount === 12 ? 'is-on' : '',
              onClick: () => setMonthsCount(12),
            },
            isHi ? '12 माह' : '12M'
          ),
        ]),
        h('div', { key: 'mode', className: 'pnl-seg', role: 'group', 'aria-label': 'Chart mode' }, [
          h(
            'button',
            {
              key: 'comb',
              type: 'button',
              className: viewMode === 'combined' ? 'is-on' : '',
              onClick: () => setViewMode('combined'),
            },
            isHi ? 'आय व ख़र्च' : 'Income vs Expense'
          ),
          h(
            'button',
            {
              key: 'net',
              type: 'button',
              className: viewMode === 'net' ? 'is-on' : '',
              onClick: () => setViewMode('net'),
            },
            isHi ? 'शुद्ध लाभ/हानि' : 'Net Profit / Loss'
          ),
        ]),
        h('label', { key: 'wg', className: 'pnl-wage-chk' }, [
          h('input', {
            key: 'cb',
            type: 'checkbox',
            checked: includeWages,
            onChange: (e) => setIncludeWages(e.target.checked),
          }),
          h('span', { key: 'tx' }, isHi ? 'मज़दूरी शामिल करें' : 'Include wages'),
        ]),
      ]),
    ]),

    baseCapital > 0
      ? h('div', { key: 'cap-strip', className: `pnl-cap-strip ${netPositive ? 'is-pos' : 'is-neg'}` }, [
          h('span', { key: 'l' }, isHi ? '🏦 आधार पूँजी (Base): ' : '🏦 Base Capital: '),
          h('strong', { key: 'bv' }, inr(baseCapital)),
          h('span', { key: 'op' }, `  ${summary.net >= 0 ? '+' : '−'} ${inr(Math.abs(summary.net))}  =  `),
          h('strong', { key: 'cv', className: netPositive ? 'is-up' : 'is-dn' }, `${isHi ? 'अब पूँजी ' : 'Now '}${inr(summary.closingCapital)}`),
          h('span', { key: 'roi', className: `pnl-cap-roi ${netPositive ? 'is-up' : 'is-dn'}` }, `${summary.roiPct > 0 ? '+' : ''}${summary.roiPct}% ROI`),
        ])
      : null,

    h('div', { key: 'kpis', className: 'pnl-kpis' }, [
      h('div', { key: 'k1', className: 'pnl-kpi is-in' }, [
        h('span', { key: 'l' }, isHi ? 'कुल आय · Income' : 'Total Income'),
        h('strong', { key: 'v' }, inr(summary.totalIn)),
        h('small', { key: 's' }, isHi ? `${monthsCount} महीनों में आया पैसा` : `Cash received (${monthsCount} months)`),
      ]),
      h('div', { key: 'k2', className: 'pnl-kpi is-out' }, [
        h('span', { key: 'l' }, isHi ? 'कुल ख़र्च · Expenses' : 'Total Expenses'),
        h('strong', { key: 'v' }, inr(summary.totalOut)),
        h('small', { key: 's' }, includeWages ? (isHi ? 'हिसाब + कारीगर मज़दूरी' : 'Cashbook out + worker wages') : (isHi ? 'सिर्फ़ दुकान हिसाब ख़र्च' : 'Cashbook expenses only')),
      ]),
      h('div', { key: 'k3', className: `pnl-kpi ${netPositive ? 'is-profit' : 'is-loss'}` }, [
        h('span', { key: 'l' }, netPositive ? (isHi ? 'शुद्ध लाभ · Net Profit' : 'Net Profit') : (isHi ? 'शुद्ध हानि · Net Loss' : 'Net Loss')),
        h('strong', { key: 'v' }, `${summary.net > 0 ? '+' : ''}${inr(summary.net)}`),
        h(
          'small',
          { key: 's' },
          summary.totalIn > 0
            ? `${isHi ? 'मार्जिन' : 'Margin'}: ${summary.margin}% · ${summary.profitMonths} ${isHi ? 'लाभ माह' : 'profit'} / ${summary.lossMonths} ${isHi ? 'हानि माह' : 'loss'}`
            : isHi ? 'कोई आय दर्ज नहीं' : 'No income entries in range'
        ),
      ]),
      h('div', { key: 'k4', className: 'pnl-kpi' }, [
        h('span', { key: 'l' }, isHi ? 'सर्वश्रेष्ठ माह · Best Month' : 'Peak Profit Month'),
        h(
          'strong',
          { key: 'v' },
          summary.bestMonth ? (isHi ? summary.bestMonth.labelHi : summary.bestMonth.labelEn) : '—'
        ),
        h(
          'small',
          { key: 's' },
          summary.bestMonth
            ? `${summary.bestMonth.netProfit > 0 ? '+' : ''}${inr(summary.bestMonth.netProfit)}`
            : '—'
        ),
      ]),
    ]),

    h('div', { key: 'legend', className: 'pnl-legend' },
      viewMode === 'combined'
        ? [
            h('span', { key: 'l1' }, [h('i', { key: 'd', style: { background: '#0F7B6C' } }), isHi ? 'आय (Income)' : 'Income']),
            h('span', { key: 'l2' }, [h('i', { key: 'd', style: { background: '#D2553F' } }), isHi ? 'ख़र्च (Expenses)' : 'Expenses']),
            h('span', { key: 'l3' }, [h('i', { key: 'd', className: 'is-line', style: { background: '#0F1A2E' } }), isHi ? 'शुद्ध लाभ / हानि (Net P&L)' : 'Net Profit / Loss']),
          ]
        : [
            h('span', { key: 'l1' }, [h('i', { key: 'd', style: { background: '#15803D' } }), isHi ? 'लाभ वाले महीने (Profit)' : 'Profit Month']),
            h('span', { key: 'l2' }, [h('i', { key: 'd', style: { background: '#DC2626' } }), isHi ? 'हानि वाले महीने (Loss)' : 'Loss Month']),
          ]
    ),

    !summary.anyData
      ? h('div', { key: 'nodata', className: 'pnl-empty' }, isHi ? 'चुने गए महीनों में अभी कोई आय या ख़र्च दर्ज नहीं है।' : 'No cashbook or wage entries recorded in this period yet.')
      : h('div', { key: 'chart', className: 'pnl-chart-box' }, [
          h(
            ResponsiveContainer,
            { key: 'rc', width: '100%', height: 320 },
            viewMode === 'combined'
              ? h(
                  ComposedChart,
                  { data: series, margin: { top: 14, right: 12, left: 0, bottom: 4 } },
                  [
                    h(CartesianGrid, { key: 'grid', strokeDasharray: '3 3', vertical: false, stroke: '#ECE7DC' }),
                    h(XAxis, {
                      key: 'x',
                      dataKey: xKey,
                      tick: { fill: '#646B7D', fontSize: 12, fontWeight: 600 },
                      axisLine: { stroke: '#E7E2D8' },
                      tickLine: false,
                    }),
                    h(YAxis, {
                      key: 'y',
                      tickFormatter: shortInr,
                      tick: { fill: '#646B7D', fontSize: 12 },
                      axisLine: false,
                      tickLine: false,
                      width: 58,
                    }),
                    h(Tooltip, {
                      key: 'tt',
                      cursor: { fill: 'rgba(200,163,90,0.10)' },
                      content: h(CustomPnlTooltip, { isHi, includeWages }),
                    }),
                    h(ReferenceLine, { key: 'ref', y: 0, stroke: '#9CA3AF', strokeDasharray: '4 4' }),
                    h(Bar, {
                      key: 'b-in',
                      dataKey: 'income',
                      name: isHi ? 'आय' : 'Income',
                      fill: '#0F7B6C',
                      radius: [6, 6, 0, 0],
                      maxBarSize: 28,
                    }),
                    h(Bar, {
                      key: 'b-out',
                      dataKey: 'expense',
                      name: isHi ? 'ख़र्च' : 'Expenses',
                      fill: '#D2553F',
                      radius: [6, 6, 0, 0],
                      maxBarSize: 28,
                    }),
                    h(Line, {
                      key: 'l-net',
                      type: 'monotone',
                      dataKey: 'netProfit',
                      name: isHi ? 'शुद्ध लाभ/हानि' : 'Net Profit/Loss',
                      stroke: '#0F1A2E',
                      strokeWidth: 2.6,
                      dot: h(ProfitLossDot),
                      activeDot: { r: 6, fill: '#C8A35A', stroke: '#0F1A2E', strokeWidth: 2 },
                    }),
                  ]
                )
              : h(
                  BarChart,
                  { data: series, margin: { top: 14, right: 12, left: 0, bottom: 4 } },
                  [
                    h(CartesianGrid, { key: 'grid', strokeDasharray: '3 3', vertical: false, stroke: '#ECE7DC' }),
                    h(XAxis, {
                      key: 'x',
                      dataKey: xKey,
                      tick: { fill: '#646B7D', fontSize: 12, fontWeight: 600 },
                      axisLine: { stroke: '#E7E2D8' },
                      tickLine: false,
                    }),
                    h(YAxis, {
                      key: 'y',
                      tickFormatter: shortInr,
                      tick: { fill: '#646B7D', fontSize: 12 },
                      axisLine: false,
                      tickLine: false,
                      width: 58,
                    }),
                    h(Tooltip, {
                      key: 'tt',
                      cursor: { fill: 'rgba(200,163,90,0.10)' },
                      content: h(CustomPnlTooltip, { isHi, includeWages, baseCapital }),
                    }),
                    h(ReferenceLine, { key: 'ref', y: 0, stroke: '#64748B', strokeWidth: 1.5 }),
                    h(
                      Bar,
                      {
                        key: 'b-net',
                        dataKey: 'netProfit',
                        name: isHi ? 'शुद्ध लाभ/हानि' : 'Net Profit/Loss',
                        maxBarSize: 40,
                        radius: [6, 6, 6, 6],
                      },
                      series.map((entry) =>
                        h(Cell, {
                          key: entry.ym,
                          fill: entry.netProfit >= 0 ? '#15803D' : '#DC2626',
                        })
                      )
                    ),
                  ]
                )
          ),
        ]),
  ]);
}

export function renderMonthlyPnlChart(container, data) {
  if (!container) return;
  if (!container._pnlRoot) {
    container._pnlRoot = createRoot(container);
  }
  container._pnlRoot.render(
    h(MonthlyPnlChartApp, {
      cashbookRows: data?.cashbookRows || [],
      wageRows: data?.wageRows || [],
      orderRows: data?.orderRows || [],
      capital: data?.capital || null,
      error: data?.error || '',
    })
  );
}
