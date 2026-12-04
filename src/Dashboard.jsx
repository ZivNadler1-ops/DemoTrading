import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

const START = 300000;

const money = (n) =>
  `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function PositionChart({ bars, avgPrice }) {
  if (!bars || bars.length < 2) return <p className="note">אין מספיק נתונים לגרף</p>;

  const W = 600;
  const H = 220;
  const P = 10;
  const closes = bars.map((b) => Number(b.c));
  const all = [...closes, avgPrice];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const x = (i) => P + (i / (closes.length - 1)) * (W - 2 * P);
  const y = (v) => P + (1 - (v - min) / span) * (H - 2 * P);
  const points = closes.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = closes[closes.length - 1];
  const pct = ((last - avgPrice) / avgPrice) * 100;
  const color = last >= avgPrice ? '#16a34a' : '#e0433a';
  const avgY = y(avgPrice).toFixed(1);

  return (
    <div className="pos-chart">
      <div className="pos-chart-head">
        <span>מאז הכניסה</span>
        <strong className={pct >= 0 ? 'pos' : 'neg'}>
          {pct >= 0 ? '+' : ''}
          {pct.toFixed(2)}%
        </strong>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none">
        <line x1={P} x2={W - P} y1={avgY} y2={avgY} stroke="#8a94a6" strokeDasharray="6 6" strokeWidth="1.5" />
        <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
      </svg>
      <div className="pos-chart-foot">
        <span>מחיר כניסה: {money(avgPrice)}</span>
        <span>מחיר נוכחי: {money(last)}</span>
      </div>
    </div>
  );
}

const dateTime = (iso) =>
  new Date(iso).toLocaleString('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

function PositionModal({ row, onClose, onChanged }) {
  const [stop, setStop] = useState(row.stop_loss ?? '');
  const [take, setTake] = useState(row.take_profit ?? '');
  const [bars, setBars] = useState([]);
  const [chartReady, setChartReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [side, setSide] = useState('buy');
  const [mode, setMode] = useState('shares');
  const [qty, setQty] = useState(1);
  const [amount, setAmount] = useState('');
  const [tradeErr, setTradeErr] = useState('');
  const [tradeBusy, setTradeBusy] = useState(false);
  const [trades, setTrades] = useState([]);

  const price = Number(row.price);
  const shares = Number(row.shares);
  const invested = shares * Number(row.avg_price);
  const currentValue = shares * price;
  const netPnl = currentValue - invested;
  const netPct = invested > 0 ? (netPnl / invested) * 100 : 0;

  // כמות המניות לעסקה, לפי מניות או לפי סכום בדולרים. במכירה אי אפשר יותר ממה שיש
  let rawShares;
  if (mode === 'shares') {
    rawShares = Math.max(1, Math.floor(Number(qty) || 0));
  } else {
    rawShares = price > 0 ? Math.floor((Number(amount) || 0) / price) : 0;
  }
  const tradeShares = side === 'sell' ? Math.min(rawShares, shares) : rawShares;
  const tradeValue = tradeShares * price;
  const canTrade = tradeShares >= 1 && !tradeBusy;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const { data: t } = await supabase
        .from('trades')
        .select('created_at')
        .eq('user_id', row.user_id)
        .eq('symbol', row.symbol)
        .eq('side', 'buy')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      const since = t ? new Date(t.created_at) : new Date(Date.now() - 30 * 86400000);
      const days = Math.min(1825, Math.max(2, Math.ceil((Date.now() - since.getTime()) / 86400000) + 2));
      const fromSec = Math.floor(since.getTime() / 1000) - 86400;

      try {
        const r = await fetch(`/api/candles?symbol=${row.symbol}&tf=1Day&days=${days}`);
        const data = await r.json();
        const filtered = Array.isArray(data) ? data.filter((b) => b.time >= fromSec) : [];
        if (!cancelled) setBars(filtered);
      } catch {
        if (!cancelled) setBars([]);
      } finally {
        if (!cancelled) setChartReady(true);
      }
    }

    async function loadTrades() {
      const { data } = await supabase
        .from('trades')
        .select('*')
        .eq('user_id', row.user_id)
        .eq('symbol', row.symbol)
        .order('created_at', { ascending: false });
      if (!cancelled) setTrades(data || []);
    }

    load();
    loadTrades();
    return () => {
      cancelled = true;
    };
  }, [row.symbol, row.user_id]);

  const history = trades.map((t) => {
    const sh = Number(t.shares ?? t.qty ?? 0);
    const pr = Number(t.price ?? 0);
    return {
      key: t.id ?? t.created_at,
      side: t.side,
      at: t.created_at,
      shares: sh,
      price: pr,
      total: Number(t.total ?? t.amount ?? sh * pr),
    };
  });
  const boughtCount = history.filter((h) => h.side === 'buy').reduce((s, h) => s + h.shares, 0);
  const soldCount = history.filter((h) => h.side === 'sell').reduce((s, h) => s + h.shares, 0);

  function pickSide(next) {
    setSide(next);
    setQty(1);
    setAmount('');
    setTradeErr('');
  }

  // קנייה מוסיפה לאותה פוזיציה ושומרת את הסטופ והטייק הקיימים. מכירה מוכרת את הכמות שנבחרה
  async function trade() {
    if (!canTrade) return;
    setTradeErr('');
    setTradeBusy(true);
    const { error: err } = await supabase.rpc('place_trade', {
      p_symbol: row.symbol,
      p_side: side,
      p_shares: tradeShares,
      p_price: price,
      p_stop: side === 'buy' && row.stop_loss != null ? Number(row.stop_loss) : null,
      p_take: side === 'buy' && row.take_profit != null ? Number(row.take_profit) : null,
    });
    setTradeBusy(false);
    if (err) {
      setTradeErr(err.message);
      return;
    }
    onChanged();
  }

  async function save() {
    setError('');
    const s = stop === '' ? null : Number(stop);
    const t = take === '' ? null : Number(take);
    if (s !== null && s >= price) {
      setError('סטופ-לוס חייב להיות מתחת למחיר הנוכחי');
      return;
    }
    if (t !== null && t <= price) {
      setError('טייק-פרופיט חייב להיות מעל המחיר הנוכחי');
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.rpc('set_holding_targets', {
      p_symbol: row.symbol,
      p_stop: s,
      p_take: t,
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    onChanged();
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="pm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pm-main">
          <div className="pm-head">
            <h3>{row.symbol}</h3>
            <button className="pm-close" onClick={onClose}>סגור</button>
          </div>

          <div className="pm-info">
            <div>
              <span>כמות</span>
              <strong>{shares}</strong>
            </div>
            <div>
              <span>מחיר ממוצע</span>
              <strong>{money(row.avg_price)}</strong>
            </div>
            <div>
              <span>מחיר נוכחי</span>
              <strong>{money(price)}</strong>
            </div>
          </div>

          {chartReady && <PositionChart bars={bars} avgPrice={Number(row.avg_price)} />}

          <div className="pm-tgts">
            <label className="pm-tgt">
              <span>
                סטופ לוס <small>(ריק = בלי)</small>
              </span>
              <input type="number" step="0.01" value={stop} onChange={(e) => setStop(e.target.value)} />
            </label>
            <label className="pm-tgt">
              <span>
                טייק פרופיט <small>(ריק = בלי)</small>
              </span>
              <input type="number" step="0.01" value={take} onChange={(e) => setTake(e.target.value)} />
            </label>
          </div>

          {error && <p className="error">{error}</p>}

          <button className="pm-btn" onClick={save} disabled={busy}>
            {busy ? 'שומר...' : 'שמור יעדים'}
          </button>
        </div>

        <aside className="pm-side">
          <div className="pm-stat">
            <span>השקעה התחלתית</span>
            <strong>{money(invested)}</strong>
          </div>
          <div className="pm-stat">
            <span>שווי נוכחי</span>
            <strong>{money(currentValue)}</strong>
          </div>
          <div className="pm-stat">
            <span>רווח נטו</span>
            <strong className={netPnl >= 0 ? 'pos' : 'neg'}>
              {netPnl >= 0 ? '+' : ''}
              {money(netPnl)}
            </strong>
            <small className={netPnl >= 0 ? 'pos' : 'neg'}>
              {netPct >= 0 ? '+' : ''}
              {netPct.toFixed(2)}%
            </small>
          </div>

          <div className="pm-ticket">
            <div className="pm-tabs">
              <button className={'pm-tab' + (side === 'buy' ? ' on' : '')} onClick={() => pickSide('buy')}>
                קנייה
              </button>
              <button className={'pm-tab' + (side === 'sell' ? ' on' : '')} onClick={() => pickSide('sell')}>
                מכירה
              </button>
            </div>

            <div className="pm-tabs pm-tabs-small">
              <button className={'pm-tab' + (mode === 'shares' ? ' on' : '')} onClick={() => setMode('shares')}>
                לפי מניות
              </button>
              <button className={'pm-tab' + (mode === 'amount' ? ' on' : '')} onClick={() => setMode('amount')}>
                לפי סכום ($)
              </button>
            </div>

            {mode === 'shares' ? (
              <div className="pm-qty">
                <button onClick={() => setQty(Math.max(1, tradeShares - 1))}>−</button>
                <input
                  type="number"
                  min="1"
                  max={side === 'sell' ? shares : undefined}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
                <button onClick={() => setQty(tradeShares + 1)}>+</button>
              </div>
            ) : (
              <label className="pm-amt">
                <span>סכום בדולרים</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            )}

            <div className="pm-line">
              <span>מספר מניות</span>
              <strong>{tradeShares}</strong>
            </div>
            <div className="pm-line">
              <span>שווי העסקה המשוער</span>
              <strong>{money(tradeValue)}</strong>
            </div>
            {mode === 'amount' && tradeShares < 1 && (
              <p className="note pm-hint">הסכום קטן ממחיר מניה אחת</p>
            )}

            {tradeErr && <p className="error">{tradeErr}</p>}

            <button className="pm-btn" onClick={trade} disabled={!canTrade}>
              {tradeBusy ? 'מבצע...' : side === 'buy' ? 'בצע קנייה' : 'בצע מכירה'}
            </button>
          </div>
        </aside>

        <aside className="pm-hist">
          <div className="pm-hist-head">
            <h4>היסטוריית עסקאות</h4>
            <span>{history.length} עסקאות</span>
          </div>

          <div className="pm-hist-sum">
            <div>
              <span>נקנו</span>
              <strong>{boughtCount}</strong>
            </div>
            <div>
              <span>נמכרו</span>
              <strong>{soldCount}</strong>
            </div>
          </div>

          {history.length === 0 ? (
            <p className="note">אין עסקאות עדיין</p>
          ) : (
            <ul className="pm-hist-list">
              {history.map((h) => (
                <li key={h.key} className="pm-hist-item">
                  <div className="pm-hist-top">
                    <em className={'pm-badge ' + (h.side === 'buy' ? 'buy' : 'sell')}>
                      {h.side === 'buy' ? 'קנייה' : 'מכירה'}
                    </em>
                    <small>{dateTime(h.at)}</small>
                  </div>
                  <div className="pm-hist-row">
                    <span>{h.shares} מניות × {money(h.price)}</span>
                    <strong>{money(h.total)}</strong>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function Dashboard({ quotes, userId }) {
  const [cash, setCash] = useState(null);
  const [holdings, setHoldings] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(null);
  const [trades, setTrades] = useState([]);

  const load = useCallback(async () => {
    const { data: acc, error: e1 } = await supabase
      .from('accounts')
      .select('cash')
      .eq('user_id', userId)
      .maybeSingle();
    const { data: hold, error: e2 } = await supabase
      .from('holdings')
      .select('*')
      .eq('user_id', userId)
      .gt('shares', 0);

    if (e1 || e2) setErr('לא הצלחנו לטעון את הנתונים');
    setCash(acc ? Number(acc.cash) : null);
    setHoldings(hold || []);
    const { data: tr } = await supabase
      .from('trades')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200);
    setTrades(tr || []);
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!loaded) return <p className="note">טוען נתונים...</p>;
  if (err) return <p className="error">{err}</p>;
  if (cash === null) return <p className="error">החשבון שלך עדיין לא נוצר. נסה להתנתק ולהתחבר שוב.</p>;

  const rows = holdings.map((h) => {
    const price = quotes[h.symbol]?.price ?? Number(h.avg_price);
    const value = Number(h.shares) * price;
    const cost = Number(h.shares) * Number(h.avg_price);
    return { ...h, price, value, cost, pnl: value - cost };
  });

  const holdingsValue = rows.reduce((s, r) => s + r.value, 0);
  const total = cash + holdingsValue;
  const totalPnl = total - START;
  const totalPct = (totalPnl / START) * 100;

  return (
    <>
      <div className="cards">
        <div className="card">
          <span>שווי תיק כולל</span>
          <strong>{money(total)}</strong>
        </div>
        <div className="card">
          <span>מזומן זמין</span>
          <strong>{money(cash)}</strong>
        </div>
        <div className="card">
          <span>רווח/הפסד כולל</span>
          <strong className={totalPnl >= 0 ? 'pos' : 'neg'}>
            {totalPnl >= 0 ? '+' : ''}
            {money(totalPnl)} ({totalPct.toFixed(2)}%)
          </strong>
        </div>
        <div className="card">
          <span>מושקע בנכסים</span>
          <strong>{money(holdingsValue)}</strong>
        </div>
      </div>

      <section className="panel">
        <h2>ההחזקות שלי</h2>
        {rows.length === 0 ? (
          <p className="note">אין החזקות עדיין. עבור לשוק כדי לבצע עסקה ראשונה.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>מניה</th>
                  <th>כמות</th>
                  <th>מחיר ממוצע</th>
                  <th>מחיר נוכחי</th>
                  <th>שווי</th>
                  <th>רווח/הפסד</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.symbol} className="clickable" onClick={() => setEditing(r)}>
                    <td>{r.symbol}</td>
                    <td>{Number(r.shares)}</td>
                    <td>{money(r.avg_price)}</td>
                    <td>{money(r.price)}</td>
                    <td>{money(r.value)}</td>
                    <td className={r.pnl >= 0 ? 'pos' : 'neg'}>
                      {r.pnl >= 0 ? '+' : ''}
                      {money(r.pnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="note">לחץ על החזקה כדי לראות את הגרף, לערוך סטופ-לוס וטייק-פרופיט, ולמכור.</p>
      </section>

      <section className="panel">
        <h2>היסטוריית עסקאות</h2>
        {trades.length === 0 ? (
          <p className="note">אין עסקאות עדיין. כל קנייה ומכירה תופיע כאן.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>תאריך</th>
                  <th>מניה</th>
                  <th>סוג</th>
                  <th>כמות</th>
                  <th>מחיר</th>
                  <th>סכום</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => {
                  const sh = Number(t.shares ?? t.qty ?? 0);
                  const pr = Number(t.price ?? 0);
                  const tot = Number(t.total ?? t.amount ?? sh * pr);
                  return (
                    <tr key={t.id ?? t.created_at}>
                      <td>{dateTime(t.created_at)}</td>
                      <td>{t.symbol}</td>
                      <td>
                        <em className={'pm-badge ' + (t.side === 'buy' ? 'buy' : 'sell')}>
                          {t.side === 'buy' ? 'קנייה' : 'מכירה'}
                        </em>
                      </td>
                      <td>{sh}</td>
                      <td>{money(pr)}</td>
                      <td>{money(tot)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <PositionModal
          row={editing}
          onClose={() => setEditing(null)}
          onChanged={() => {
            setEditing(null);
            load();
          }}
        />
      )}

    </>
  );
}
