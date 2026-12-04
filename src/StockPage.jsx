import { useEffect, useRef, useState } from 'react';
import { createChart, CandlestickSeries, BarSeries, LineSeries, AreaSeries } from 'lightweight-charts';
import TradePanel from './TradePanel';
import { NAMES, Logo } from './Market';
import StockChat from './StockChat';
import Anim from './Anim';
import gsap from 'gsap';
import { supabase } from './lib/supabase';

const TF_OPTIONS = [
  { value: '1Min', label: 'דקה' },
  { value: '5Min', label: '5 דקות' },
  { value: '15Min', label: '15 דקות' },
  { value: '1Hour', label: 'שעה' },
  { value: '1Day', label: 'יום' },
  { value: '1Week', label: 'שבוע' },
  { value: '1Month', label: 'חודש' },
];

const INTRADAY = ['1Min', '5Min', '15Min', '1Hour'];

// כמה ימים אחורה כל מסגרת יכולה להציג
const RANGES_BY_TF = {
  '1Min': [{ value: 1, label: 'יום' }],
  '5Min': [
    { value: 5, label: '5 ימים' },
    { value: 30, label: 'חודש' },
  ],
  '15Min': [
    { value: 30, label: 'חודש' },
    { value: 60, label: '2 חודשים' },
  ],
  '1Hour': [
    { value: 30, label: 'חודש' },
    { value: 182, label: '6 חודשים' },
    { value: 365, label: 'שנה' },
  ],
  '1Day': [
    { value: 182, label: '6 חודשים' },
    { value: 365, label: 'שנה' },
    { value: 1825, label: '5 שנים' },
  ],
  '1Week': [
    { value: 1825, label: '5 שנים' },
    { value: 3650, label: 'הכול' },
  ],
  '1Month': [
    { value: 1825, label: '5 שנים' },
    { value: 3650, label: 'הכול' },
  ],
};

// כל הטווחים, כולל פתיחת פוזיציה
const RANGE_OPTIONS = [
  { value: 'pos', label: 'פתיחת פוזיציה' },
  { value: 1, label: 'יום' },
  { value: 5, label: '5 ימים' },
  { value: 30, label: 'חודש' },
  { value: 60, label: '2 חודשים' },
  { value: 182, label: '6 חודשים' },
  { value: 365, label: 'שנה' },
  { value: 1825, label: '5 שנים' },
  { value: 3650, label: 'הכול' },
];

const TYPE_OPTIONS = [
  { value: 'candle', label: 'נר' },
  { value: 'bar', label: 'עמודות' },
  { value: 'line', label: 'קו' },
  { value: 'area', label: 'שטח' },
];

function maxRange(tf) {
  return Math.max(...RANGES_BY_TF[tf].map((r) => r.value));
}

// האם מסגרת מתאימה לטווח נבחר
function frameAllowed(frame, range, posDays) {
  if (range === 'pos') return posDays != null && posDays <= maxRange(frame);
  return RANGES_BY_TF[frame].some((r) => r.value === range);
}

// האם טווח מתאים למסגרת נבחרת
function rangeAllowed(value, tf, hasPos, posDays) {
  if (value === 'pos') return hasPos && posDays <= maxRange(tf);
  return RANGES_BY_TF[tf].some((r) => r.value === value);
}

function fmtTime(seconds, intraday) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(seconds * 1000));
  const get = (k) => parts.find((p) => p.type === k)?.value;
  const date = `${get('day')}.${get('month')}`;
  if (intraday) return `${date} ${get('hour')}:${get('minute')}`;
  return `${date}.${get('year')}`;
}

function toData(bars, type) {
  if (type === 'line' || type === 'area') {
    return bars.map((b) => ({ time: b.time, value: b.c }));
  }
  return bars.map((b) => ({ time: b.time, open: b.o, high: b.h, low: b.l, close: b.c }));
}

function makeSeries(chart, type) {
  const up = '#22c55e';
  const down = '#ef4444';
  if (type === 'candle') {
    return chart.addSeries(CandlestickSeries, {
      upColor: up, downColor: down, borderVisible: false, wickUpColor: up, wickDownColor: down,
    });
  }
  if (type === 'bar') {
    return chart.addSeries(BarSeries, { upColor: up, downColor: down });
  }
  if (type === 'line') {
    return chart.addSeries(LineSeries, { color: up, lineWidth: 2 });
  }
  return chart.addSeries(AreaSeries, {
    lineColor: up, topColor: 'rgba(34,197,94,0.25)', bottomColor: 'rgba(34,197,94,0)',
  });
}

const ICON_SHRINK = (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="4 14 10 14 10 20" />
    <polyline points="20 10 14 10 14 4" />
    <line x1="14" y1="10" x2="21" y2="3" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </svg>
);

const ICON_EXPAND = (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </svg>
);

function Dropdown({ label, current, options, onChange, openKey, setOpenKey }) {
  const open = openKey === label;
  const currentLabel = options.find((o) => o.value === current)?.label ?? '';

  return (
    <div className="dd">
      <button className="dd-btn" onClick={() => setOpenKey(open ? null : label)}>
        {currentLabel} ▾
      </button>
      <Anim
        show={open}
        className="dd-menu"
        from={{ opacity: 0, y: -8, scale: 0.97 }}
        to={{ opacity: 1, y: 0, scale: 1 }}
        out={{ opacity: 0, y: -8, scale: 0.97 }}
      >
          <div className="dd-title">{label}</div>
          {options.map((o) => (
            <button
              key={o.value}
              disabled={o.disabled}
              className={o.value === current ? 'on' : ''}
              style={o.disabled ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
              onClick={() => {
                if (o.disabled) return;
                onChange(o.value);
                setOpenKey(null);
              }}
            >
              {o.label}
            </button>
          ))}
      </Anim>
    </div>
  );
}

export default function StockPage({ symbol, quote, userId, onBack, onTraded }) {
  const chartRef = useRef(null);
  const chartObj = useRef(null);
  const seriesRef = useRef(null);
  const lastBarRef = useRef(null);
  const liveRef = useRef(null);

  const [tf, setTf] = useState('1Day');
  const [range, setRange] = useState(365);
  const [type, setType] = useState('candle');
  const [tradeOpen, setTradeOpen] = useState(false);
  // תצוגה קטנה: הכפתור מסחר והבוט עוברים לצד הגרף
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem('chartCompact') === '1';
    } catch {
      return false;
    }
  });

  const [openDd, setOpenDd] = useState(null);
  const gridRef = useRef(null);
  const compactFirst = useRef(true);

  // הגרף והבוט מתכווצים או מתרחבים בהדהוי, גם בהגדלה וגם בהקטנה
  useEffect(() => {
    if (compactFirst.current) {
      compactFirst.current = false;
      return;
    }
    const grid = gridRef.current;
    if (!grid) return;
    const chart = grid.querySelector('.chart-card');
    const side = grid.querySelector('.stock-side');
    if (chart) {
      gsap.fromTo(
        chart,
        { opacity: 0.45, scale: 0.97 },
        { opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out', clearProps: 'transform' },
      );
    }
    if (side) {
      gsap.fromTo(
        side,
        { opacity: 0.45, x: -28 },
        { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out', clearProps: 'transform' },
      );
    }
  }, [compact]);

  function toggleCompact() {
    setCompact((v) => {
      const next = !v;
      try {
        localStorage.setItem('chartCompact', next ? '1' : '0');
      } catch {
        // אם אין שמירה בדפדפן, פשוט לא נזכור את הבחירה
      }
      return next;
    });
  }
  const [loading, setLoading] = useState(false);
  // undefined = עדיין נטען, null = אין פוזיציה, Date = מתי נפתחה
  const [entry, setEntry] = useState(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: h } = await supabase
        .from('holdings')
        .select('shares')
        .eq('user_id', userId)
        .eq('symbol', symbol)
        .gt('shares', 0)
        .maybeSingle();
      if (!h) {
        if (!cancelled) setEntry(null);
        return;
      }
      const { data: t } = await supabase
        .from('trades')
        .select('created_at')
        .eq('user_id', userId)
        .eq('symbol', symbol)
        .eq('side', 'buy')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!cancelled) setEntry(t ? new Date(t.created_at) : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [symbol, userId]);

  const hasPos = !!entry;
  const posDays = entry ? Math.max(1, Math.ceil((Date.now() - entry.getTime()) / 86400000) + 1) : null;
  const effDays = range === 'pos' ? (posDays ?? 365) : range;

  // אם הפוזיציה נסגרה, חוזרים לטווח שנה
  useEffect(() => {
    if (range === 'pos' && entry === null) setRange(365);
  }, [range, entry]);

  const frameOptions = TF_OPTIONS.map((o) => ({
    ...o,
    disabled: !frameAllowed(o.value, range, posDays),
  }));
  const rangeOptions = RANGE_OPTIONS.map((o) => ({
    ...o,
    disabled: !rangeAllowed(o.value, tf, hasPos, posDays),
  }));

  // בנייה מחדש של הגרף בכל שינוי מניה, מסגרת, טווח או סוג
  useEffect(() => {
    let cancelled = false;
    let bars = [];
    let oldestReached = false;
    let loadingMore = false;
    const intraday = INTRADAY.includes(tf);
    liveRef.current = null;
    lastBarRef.current = null;

    const chart = createChart(chartRef.current, {
      width: chartRef.current.clientWidth,
      height: 440,
      handleScroll: false,
      handleScale: false,
      layout: { background: { color: '#ffffff' }, textColor: '#64748b' },
      grid: { vertLines: { color: '#eef2f7' }, horzLines: { color: '#eef2f7' } },
      rightPriceScale: { borderColor: '#dbe3ee' },
      localization: { timeFormatter: (t) => fmtTime(t, intraday) },
      timeScale: {
        borderColor: '#dbe3ee',
        timeVisible: intraday,
        secondsVisible: false,
        rightOffset: 2,
        fixRightEdge: true,
        tickMarkFormatter: (t) => fmtTime(t, intraday),
      },
    });
    const series = makeSeries(chart, type);
    chartObj.current = chart;
    seriesRef.current = series;

    const resize = () => chart.applyOptions({ width: chartRef.current.clientWidth });
    window.addEventListener('resize', resize);
    const ro = new ResizeObserver(() => chart.applyOptions({ width: chartRef.current.clientWidth }));
    ro.observe(chartRef.current);

    setLoading(true);
    fetch(`/api/candles?symbol=${symbol}&tf=${tf}&days=${effDays}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return;
        bars = data;
        series.setData(toData(bars, type));
        chart.timeScale().fitContent();
        lastBarRef.current = bars[bars.length - 1] || null;
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    chart.timeScale().subscribeVisibleLogicalRangeChange(async (r) => {
      if (cancelled || !r || bars.length === 0 || loadingMore || oldestReached) return;
      if (r.from > 15) return;
      loadingMore = true;
      try {
        const resp = await fetch(
          `/api/candles?symbol=${symbol}&tf=${tf}&days=${effDays}&before=${bars[0].time}`
        );
        const older = await resp.json();
        if (cancelled || !Array.isArray(older)) return;
        const seen = new Set(bars.map((b) => b.time));
        const fresh = older.filter((b) => !seen.has(b.time));
        if (fresh.length === 0) {
          oldestReached = true;
          return;
        }
        const added = fresh.length;
        bars = [...fresh, ...bars];
        series.setData(toData(bars, type));
        chart.timeScale().setVisibleLogicalRange({
          from: r.from + added,
          to: r.to + added,
        });
      } catch {
        // שגיאה שקטה: אפשר לגלול שוב כדי לנסות
      } finally {
        loadingMore = false;
      }
    });

    return () => {
      cancelled = true;
      window.removeEventListener('resize', resize);
      ro.disconnect();
      chart.remove();
      chartObj.current = null;
      seriesRef.current = null;
    };
  }, [symbol, tf, effDays, type]);

  // עדכון הנר האחרון לפי המחיר החי
  useEffect(() => {
    const s = seriesRef.current;
    const last = lastBarRef.current;
    if (!s || !quote || !last) return;
    const price = quote.price;
    const isLine = type === 'line' || type === 'area';

    if (tf === '1Min') {
      const minute = Math.floor(Date.now() / 60000) * 60;
      const prev = liveRef.current;
      let cur;
      if (prev && prev.time === minute) {
        cur = {
          ...prev,
          high: Math.max(prev.high, price),
          low: Math.min(prev.low, price),
          close: price,
        };
      } else {
        const open = prev ? prev.close : last.c;
        cur = {
          time: minute,
          open,
          high: Math.max(open, price),
          low: Math.min(open, price),
          close: price,
        };
      }
      liveRef.current = cur;
      if (isLine) {
        s.update({ time: cur.time, value: cur.close });
      } else {
        s.update(cur);
      }
      return;
    }

    if (isLine) {
      s.update({ time: last.time, value: price });
    } else {
      s.update({
        time: last.time,
        open: last.o,
        high: Math.max(last.h, price),
        low: Math.min(last.l, price),
        close: price,
      });
    }
  }, [quote, tf, type, symbol, effDays]);

  return (
    <div className={'stock-page' + (compact ? ' is-compact' : '')}>
      <button className="back" onClick={onBack}>חזרה לשוק</button>

      <div className="stock-head">
        <div className="stock-title">
          <Logo symbol={symbol} size={36} />
          <div>
            <h2>{NAMES[symbol] || symbol}</h2>
            <small>{symbol}</small>
          </div>
        </div>
        {quote && (
          <span className="price">
            ${quote.price.toFixed(2)}{' '}
            <span className={quote.change >= 0 ? 'pos' : 'neg'}>
              {quote.change >= 0 ? '+' : ''}
              {quote.change.toFixed(2)} ({quote.changePct.toFixed(2)}%)
            </span>
          </span>
        )}
        <button className="trade-btn head-trade" onClick={() => setTradeOpen(true)}>מסחר</button>
      </div>

      <div className="stock-grid" ref={gridRef}>
        <div className="stock-main">
          <div className="chart-card">
            <div className="chart-bar">
              <Dropdown
                label="מסגרת"
                current={tf}
                options={frameOptions}
                onChange={(v) => setTf(v)}
                openKey={openDd}
                setOpenKey={setOpenDd}
              />
              <Dropdown
                label="טווח"
                current={range}
                options={rangeOptions}
                onChange={(v) => setRange(v)}
                openKey={openDd}
                setOpenKey={setOpenDd}
              />
              <Dropdown
                label="סוג גרף"
                current={type}
                options={TYPE_OPTIONS}
                onChange={setType}
                openKey={openDd}
                setOpenKey={setOpenDd}
              />
              <button className="ico-btn chart-ico" onClick={toggleCompact} aria-label="הקטן או הגדל">
                {compact ? ICON_EXPAND : ICON_SHRINK}
              </button>
            </div>

            <div className="chart-wrap">
              {loading && <p className="note">טוען נתונים...</p>}
              <div ref={chartRef} dir="ltr" className="chart" />
            </div>
          </div>

          <p className="note">
            הנתונים מ-Alpaca מתעכבים ב-15 דקות (בתוכנית החינמית). המחיר האחרון מתעדכן כל 15 שניות בשעות המסחר.
          </p>
        </div>

        <aside className="stock-side">
          <div className="chat-card">
            <StockChat key={symbol} symbol={symbol} quote={quote} />
          </div>
        </aside>
      </div>

      <Anim show={tradeOpen} from={{ opacity: 0, y: 24 }} to={{ opacity: 1, y: 0 }} out={{ opacity: 0, y: 24 }}>
        <TradePanel
          symbol={symbol}
          name={NAMES[symbol] || symbol}
          quote={quote}
          userId={userId}
          onClose={() => setTradeOpen(false)}
          onTraded={onTraded}
        />
      </Anim>
    </div>
  );
}
