import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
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

const dateOnly = (iso) =>
  new Date(iso).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });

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

// בונה פוזיציות: כל פוזיציה מתחילה בקנייה שפותחת אותה ונסגרת כשהכמות חוזרת לאפס.
// כל קנייה והוספה ומכירה שייכות לפוזיציה שלה, כך שהן תמיד מסודרות ביחד
function buildPositions(trades, reasons) {
  const asc = [...trades].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const open = {};
  const all = [];

  for (const t of asc) {
    const sym = t.symbol;
    const sh = Number(t.shares ?? t.qty ?? 0);
    const pr = Number(t.price ?? 0);
    const key = String(t.id ?? `${t.created_at}-${sym}-${all.length}`);

    if (t.side === 'buy') {
      let p = open[sym];
      if (!p) {
        p = { id: key, symbol: sym, openAt: t.created_at, closedAt: null, shares: 0, cost: 0, events: [] };
        open[sym] = p;
        all.push(p);
      }
      p.events.push({
        type: 'buy',
        key,
        symbol: sym,
        at: t.created_at,
        shares: sh,
        price: pr,
        total: sh * pr,
        opening: p.events.length === 0,
        raw: t,
      });
      p.shares += sh;
      p.cost += sh * pr;
    } else if (t.side === 'sell') {
      const p = open[sym];
      if (!p || p.shares <= 0) continue;
      const sellSh = Math.min(sh, p.shares);
      const avg = p.cost / p.shares;
      const remaining = p.shares - sellSh;
      p.events.push({
        type: 'close',
        key,
        symbol: sym,
        at: t.created_at,
        closeAt: t.created_at,
        openAt: p.openAt,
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
        p.closedAt = t.created_at;
        open[sym] = null;
      }
    }
  }

  return all
    .map((p) => ({ ...p, events: p.events.sort((a, b) => new Date(b.at) - new Date(a.at)) }))
    .sort((a, b) => new Date(b.openAt) - new Date(a.openAt));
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

const TABS = [
  ['all', 'הכל'],
  ['closed', 'סגירות'],
  ['buys', 'קניות'],
];

export default function History({ userId }) {
  const [trades, setTrades] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('all');
  const [selectedKey, setSelectedKey] = useState(null);
  const panelRef = useRef(null);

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

  const positions = useMemo(() => buildPositions(trades, readReasons()), [trades]);

  // מסננים את האירועים בתוך כל פוזיציה, והפוזיציה נשארת מלוכדת
  const groups = useMemo(() => {
    return positions
      .map((p) => ({
        ...p,
        visible: p.events.filter((e) => tab === 'all' || (tab === 'closed' ? e.type === 'close' : e.type === 'buy')),
      }))
      .filter((p) => p.visible.length > 0);
  }, [positions, tab]);

  const allCloses = positions.flatMap((p) => p.events.filter((e) => e.type === 'close'));
  const allBuys = positions.flatMap((p) => p.events.filter((e) => e.type === 'buy'));
  const closedPnl = allCloses.reduce((s, e) => s + e.pnl, 0);
  const totalBought = allBuys.reduce((s, e) => s + e.total, 0);

  const selected = useMemo(() => {
    for (const g of groups) {
      const hit = g.visible.find((e) => e.key === selectedKey);
      if (hit) return { ...hit, group: g };
    }
    return null;
  }, [groups, selectedKey]);

  // פאנל הפירוט גולש מהצד בכל פעם שפותחים שורה
  useEffect(() => {
    if (!selected || !panelRef.current) return;
    gsap.fromTo(
      panelRef.current,
      { x: -60, opacity: 0 },
      { x: 0, opacity: 1, duration: 0.45, ease: 'power3.out', clearProps: 'transform' },
    );
  }, [selected?.key]);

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
          {TABS.map(([val, label]) => (
            <button key={val} className={tab === val ? 'on' : ''} onClick={() => switchTab(val)}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="ph-sum">
        <div>
          <span>סגירות</span>
          <strong>{allCloses.length}</strong>
        </div>
        <div>
          <span>רווח / הפסד נטו מסגירות</span>
          <strong className={closedPnl >= 0 ? 'pos' : 'neg'}>
            {closedPnl >= 0 ? '+' : ''}
            {money(closedPnl)}
          </strong>
        </div>
        <div>
          <span>סך הכסף שהושקע בקניות</span>
          <strong>{money(totalBought)}</strong>
        </div>
      </div>

      <div className={'ph-wrap' + (selected ? ' has-panel' : '')}>
        <div className="ph-table">
          {groups.length === 0 ? (
            <p className="note ph-empty">אין עסקאות בקטגוריה הזו.</p>
          ) : (
            <>
              <div className="ph-head">
                <span>סוג</span>
                <span>רווח / הפסד נטו</span>
                <span>שווי</span>
                <span>שער פתיחה / שער סגירה</span>
                <span>זמן</span>
                <span>סיבה</span>
                <span />
              </div>

              {groups.map((g) => (
                <section key={g.id} className="ph-group">
                  <div className="ph-group-head">
                    <span>
                      <b>{g.symbol}</b>
                    </span>
                    <small className={g.closedAt ? '' : 'ph-open'}>
                      {g.closedAt ? 'פוזיציה סגורה' : `פוזיציה פתוחה · ${g.shares} מניות · נפתחה ${dateOnly(g.openAt)}`}
                    </small>
                  </div>

                  {g.visible.map((r) => {
                    const on = selected && selected.key === r.key;
                    const isBuy = r.type === 'buy';
                    return (
                      <button
                        key={r.key}
                        className={'ph-row' + (on ? ' on' : '')}
                        onClick={() => setSelectedKey(on ? null : r.key)}
                      >
                        <span className="ph-asset">
                          <Logo symbol={r.symbol} size={34} />
                          <span>
                            <b>{r.symbol}</b>
                            <small>
                              {isBuy ? 'קנייה' : 'סגירה'} · {r.shares} מניות
                            </small>
                          </span>
                        </span>
                        {isBuy ? (
                          <span className="ph-muted">—</span>
                        ) : (
                          <span className={r.pnl >= 0 ? 'pos' : 'neg'}>
                            {r.pnl >= 0 ? '+' : ''}
                            {money(r.pnl)}
                            <small>{pctText(r.pct)}</small>
                          </span>
                        )}
                        <span>{money(isBuy ? r.total : r.value)}</span>
                        {isBuy ? (
                          <span>{money(r.price)}</span>
                        ) : tab === 'all' ? (
                          <span>{money(r.close)}</span>
                        ) : (
                          <span className="ph-two">
                            <span>{money(r.avg)}</span>
                            <span>{money(r.close)}</span>
                          </span>
                        )}
                        <span>{dateTime(r.at)}</span>
                        <span className={'ph-reason ' + (isBuy ? 'buy' : r.reason)}>
                          {isBuy ? (r.opening ? 'פתיחת פוזיציה' : 'הוספה לפוזיציה') : REASON_LABEL[r.reason]}
                        </span>
                        <span className="ph-chev">
                          <Chevron />
                        </span>
                      </button>
                    );
                  })}
                </section>
              ))}
            </>
          )}
        </div>

        {selected && (
          <aside className="ph-panel" ref={panelRef}>
            <div className="ph-panel-top">
              <span>{selected.type === 'buy' ? 'פרטי קנייה' : 'פרטי פוזיציה סגורה'}</span>
              <button onClick={() => setSelectedKey(null)} aria-label="סגור">×</button>
            </div>

            <div className="ph-panel-head">
              <Logo symbol={selected.symbol} size={48} />
              <div>
                <h3>{selected.symbol}</h3>
                <small>
                  {NAMES[selected.symbol] || selected.symbol} · {selected.type === 'buy' ? 'קנייה' : 'סגירה'}
                </small>
              </div>
            </div>

            {selected.type === 'buy' ? (
              <>
                <div className="ph-kpis">
                  <div>
                    <span>סכום העסקה</span>
                    <strong>{money(selected.total)}</strong>
                  </div>
                  <div>
                    <span>מחיר ביצוע</span>
                    <strong>{money(selected.price)}</strong>
                  </div>
                </div>
                <section className="ph-card">
                  <h4>שערים וערכים</h4>
                  <Line label="כמות" value={`${selected.shares} מניות`} />
                  <Line label="מחיר ביצוע" value={money(selected.price)} />
                  <Line label="סכום העסקה" value={money(selected.total)} />
                </section>
                <section className="ph-card">
                  <h4>פרטים נוספים</h4>
                  <Line label="זמן ביצוע" value={dateTime(selected.at)} />
                  <Line label="סוג קנייה" value={selected.opening ? 'פתיחת פוזיציה' : 'הוספה לפוזיציה'} />
                  <Line label="מזהה עסקה" value={String(selected.raw.id ?? '—')} />
                </section>
              </>
            ) : (
              <>
                <div className="ph-kpis">
                  <div>
                    <span>רווח / הפסד נטו</span>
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
                  <Line label="זמן סגירה" value={dateTime(selected.closeAt)} />
                  <Line label="סיבת סגירה" value={REASON_LABEL[selected.reason]} />
                  <Line label="סוג סגירה" value={selected.full ? 'סגירה מלאה' : 'סגירה חלקית'} />
                  <Line label="מזהה עסקה" value={String(selected.raw.id ?? '—')} />
                </section>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
