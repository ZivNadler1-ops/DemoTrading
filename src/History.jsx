import { useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';
import { Logo, NAMES } from './Market';

const money = (n) =>
  `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const pctText = (p) => (p >= 0 ? '+' : '') + p.toFixed(2) + '%';

const dateTime = (iso) =>
  new Date(iso).toLocaleString('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const REASON_LABEL = { manual: 'סגירה ידנית', take: 'טייק פרופיט', stop: 'סטופ לוס' };

// סיבת הסגירה נשמרת בדפדפן ברגע שהמערכת סוגרת לבד (סטופ לוס או טייק פרופיט)
export function recordCloseReason(symbol, reason) {
  try {
    const arr = JSON.parse(localStorage.getItem('closeReasons') || '[]');
    arr.push({ symbol, reason, at: Date.now() });
    localStorage.setItem('closeReasons', JSON.stringify(arr.slice(-300)));
  } catch {
    // בלי localStorage פשוט לא נשמרת סיבה, והמכירה נחשבת ידנית
  }
}

function readReasons() {
  try {
    return JSON.parse(localStorage.getItem('closeReasons') || '[]');
  } catch {
    return [];
  }
}

function findReason(reasons, symbol, iso) {
  const t = Date.parse(iso);
  const hit = reasons
    .filter((r) => r.symbol === symbol && Math.abs(r.at - t) < 5 * 60 * 1000)
    .sort((a, b) => Math.abs(a.at - t) - Math.abs(b.at - t))[0];
  return hit ? hit.reason : 'manual';
}

// סגירות: כל מכירה נסגרת מול מחיר הכניסה הממוצע של הפוזיציה
function buildClosed(trades, reasons) {
  const asc = [...trades].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const pos = {};
  const out = [];

  for (const t of asc) {
    const sym = t.symbol;
    const sh = Number(t.shares ?? t.qty ?? 0);
    const pr = Number(t.price ?? 0);
    if (!pos[sym]) pos[sym] = { shares: 0, cost: 0, openAt: null };
    const p = pos[sym];

    if (t.side === 'buy') {
      if (p.shares <= 0) {
        p.shares = 0;
        p.cost = 0;
        p.openAt = t.created_at;
      }
      p.shares += sh;
      p.cost += sh * pr;
    } else if (t.side === 'sell' && p.shares > 0) {
      const sellSh = Math.min(sh, p.shares);
      const avg = p.cost / p.shares;
      const remaining = p.shares - sellSh;
      out.push({
        key: String(t.id ?? `${t.created_at}-${sym}-${out.length}`),
        symbol: sym,
        openAt: p.openAt,
        closeAt: t.created_at,
        shares: sellSh,
        avg,
        close: pr,
        openValue: sellSh * avg,
        value: sellSh * pr,
        pnl: (pr - avg) * sellSh,
        pct: avg > 0 ? ((pr - avg) / avg) * 100 : 0,
        full: remaining <= 0,
        reason: findReason(reasons, sym, t.created_at),
        raw: t,
      });
      p.cost -= avg * sellSh;
      p.shares = remaining;
      if (remaining <= 0) {
        p.shares = 0;
        p.cost = 0;
      }
    }
  }

  return out.sort((a, b) => new Date(b.closeAt) - new Date(a.closeAt));
}

// קניות: כל קנייה, עם סימון אם היא פתחה פוזיציה חדשה או הוסיפה לפוזיציה קיימת
function buildBuys(trades) {
  const asc = [...trades].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const shares = {};
  const out = [];

  for (const t of asc) {
    const sym = t.symbol;
    const sh = Number(t.shares ?? t.qty ?? 0);
    const pr = Number(t.price ?? 0);
    if (shares[sym] === undefined) shares[sym] = 0;

    if (t.side === 'buy') {
      out.push({
        key: String(t.id ?? `${t.created_at}-${sym}-${out.length}`),
        symbol: sym,
        at: t.created_at,
        shares: sh,
        price: pr,
        total: sh * pr,
        opening: shares[sym] <= 0,
        raw: t,
      });
      shares[sym] += sh;
    } else if (t.side === 'sell') {
      shares[sym] = Math.max(0, shares[sym] - sh);
    }
  }

  return out.sort((a, b) => new Date(b.at) - new Date(a.at));
}

function Chevron() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function Line({ label, value, cls }) {
  return (
    <div className="ph-line">
      <span>{label}</span>
      <i />
      <strong className={cls}>{value}</strong>
    </div>
  );
}

export default function History({ userId }) {
  const [trades, setTrades] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('closed');
  const [selectedKey, setSelectedKey] = useState(null);
  const [reasonFilter, setReasonFilter] = useState('all');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data, error } = await supabase
        .from('trades')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .limit(1000);
      if (cancelled) return;
      if (error) setErr('לא הצלחנו לטעון את ההיסטוריה');
      setTrades(data || []);
      setLoaded(true);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const closedAll = useMemo(() => buildClosed(trades, readReasons()), [trades]);
  const buys = useMemo(() => buildBuys(trades), [trades]);
  const closed = closedAll.filter((r) => reasonFilter === 'all' || r.reason === reasonFilter);
  const selected = tab === 'closed' ? closed.find((r) => r.key === selectedKey) || null : null;
  const totalPnl = closed.reduce((s, r) => s + r.pnl, 0);
  const totalBought = buys.reduce((s, r) => s + r.total, 0);

  function switchTab(next) {
    setTab(next);
    setSelectedKey(null);
  }

  if (!loaded) return <p className="note">טוען היסטוריה...</p>;
  if (err) return <p className="error">{err}</p>;

  return (
    <div className="ph">
      <header className="ph-top">
        <h1>היסטוריה</h1>
        <div className="ph-seg">
          <button className={tab === 'closed' ? 'on' : ''} onClick={() => switchTab('closed')}>
            סגירות
          </button>
          <button className={tab === 'buys' ? 'on' : ''} onClick={() => switchTab('buys')}>
            קניות
          </button>
        </div>
      </header>

      {tab === 'closed' ? (
        <>
          <div className="ph-filters">
            {[
              ['all', 'הכל'],
              ['manual', 'ידנית'],
              ['take', 'טייק פרופיט'],
              ['stop', 'סטופ לוס'],
            ].map(([val, label]) => (
              <button
                key={val}
                className={'ph-chip' + (reasonFilter === val ? ' on' : '')}
                onClick={() => setReasonFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ph-sum">
            <div>
              <span>סגירות</span>
              <strong>{closed.length}</strong>
            </div>
            <div>
              <span>רווח הפסד נטו מסגירות</span>
              <strong className={totalPnl >= 0 ? 'pos' : 'neg'}>
                {totalPnl >= 0 ? '+' : ''}
                {money(totalPnl)}
              </strong>
            </div>
          </div>

          <div className={'ph-wrap' + (selected ? ' has-panel' : '')}>
            <div className="ph-table">
              {closed.length === 0 ? (
                <p className="note ph-empty">אין סגירות בקטגוריה הזו.</p>
              ) : (
                <>
                  <div className="ph-head">
                    <span>סוג</span>
                    <span>רווח הפסד נטו</span>
                    <span>שווי בסגירה</span>
                    <span>שער פתיחה / שער סגירה</span>
                    <span>זמן סגירה</span>
                    <span>סיבת סגירה</span>
                    <span />
                  </div>
                  {closed.map((r) => {
                    const on = selected && selected.key === r.key;
                    return (
                      <button
                        key={r.key}
                        className={'ph-row' + (on ? ' on' : '')}
                        onClick={() => setSelectedKey(on ? null : r.key)}
                      >
                        <span className="ph-asset">
                          <Logo symbol={r.symbol} size={34} />
                          <span>
                            <b>{NAMES[r.symbol] || r.symbol}</b>
                            <small>
                              {r.symbol} · {r.shares} מניות
                            </small>
                          </span>
                        </span>
                        <span className={r.pnl >= 0 ? 'pos' : 'neg'}>
                          {r.pnl >= 0 ? '+' : ''}
                          {money(r.pnl)}
                          <small>{pctText(r.pct)}</small>
                        </span>
                        <span>{money(r.value)}</span>
                        <span className="ph-two">
                          <span>{money(r.avg)}</span>
                          <span>{money(r.close)}</span>
                        </span>
                        <span>{dateTime(r.closeAt)}</span>
                        <span className={'ph-reason ' + r.reason}>{REASON_LABEL[r.reason]}</span>
                        <span className="ph-chev">
                          <Chevron />
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            {selected && (
              <aside className="ph-panel">
                <div className="ph-panel-top">
                  <span>פרטי פוזיציה סגורה</span>
                  <button onClick={() => setSelectedKey(null)} aria-label="סגור">×</button>
                </div>

                <div className="ph-panel-head">
                  <Logo symbol={selected.symbol} size={48} />
                  <div>
                    <h3>{selected.symbol}</h3>
                    <small>{NAMES[selected.symbol] || selected.symbol} · סוג: קנייה</small>
                  </div>
                </div>

                <div className="ph-kpis">
                  <div>
                    <span>רווח הפסד נטו</span>
                    <strong className={selected.pnl >= 0 ? 'pos' : 'neg'}>
                      {selected.pnl >= 0 ? '+' : ''}
                      {money(selected.pnl)}
                    </strong>
                  </div>
                  <div>
                    <span>אחוז שינוי</span>
                    <strong className={selected.pct >= 0 ? 'pos' : 'neg'}>{pctText(selected.pct)}</strong>
                  </div>
                </div>

                <section className="ph-card">
                  <h4>שערים וערכים</h4>
                  <Line label="כמות" value={`${selected.shares} מניות`} />
                  <Line label="שער פתיחה" value={money(selected.avg)} />
                  <Line label="שער סגירה" value={money(selected.close)} />
                  <Line label="שווי בפתיחה" value={money(selected.openValue)} />
                  <Line label="שווי בסגירה" value={money(selected.value)} />
                </section>

                <section className="ph-card">
                  <h4>פרטים נוספים</h4>
                  <Line label="זמן פתיחה" value={selected.openAt ? dateTime(selected.openAt) : '—'} />
                  <Line label="זמן סגירה" value={dateTime(selected.closeAt)} />
                  <Line label="סיבת סגירה" value={REASON_LABEL[selected.reason]} />
                  <Line label="סוג סגירה" value={selected.full ? 'סגירה מלאה' : 'סגירה חלקית'} />
                  <Line label="מזהה עסקה" value={String(selected.raw.id ?? '—')} />
                </section>
              </aside>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="ph-sum">
            <div>
              <span>קניות</span>
              <strong>{buys.length}</strong>
            </div>
            <div>
              <span>סך הכסף שהושקע בקניות</span>
              <strong>{money(totalBought)}</strong>
            </div>
          </div>

          <div className="ph-table ph-buy">
            {buys.length === 0 ? (
              <p className="note ph-empty">אין קניות עדיין.</p>
            ) : (
              <>
                <div className="ph-head">
                  <span>תאריך</span>
                  <span>מניה</span>
                  <span>סוג קנייה</span>
                  <span>כמות</span>
                  <span>מחיר</span>
                  <span>סכום</span>
                </div>
                {buys.map((b) => (
                  <div key={b.key} className="ph-row ph-row-static">
                    <span>{dateTime(b.at)}</span>
                    <span className="ph-asset">
                      <Logo symbol={b.symbol} size={28} />
                      <span>
                        <b>{NAMES[b.symbol] || b.symbol}</b>
                        <small>{b.symbol}</small>
                      </span>
                    </span>
                    <span className={'ph-reason ' + (b.opening ? 'take' : 'manual')}>
                      {b.opening ? 'פתיחת פוזיציה' : 'הוספה לפוזיציה'}
                    </span>
                    <span>{b.shares}</span>
                    <span>{money(b.price)}</span>
                    <span>{money(b.total)}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
