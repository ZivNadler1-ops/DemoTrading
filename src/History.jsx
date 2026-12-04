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

// בונה סגירות מתוך העסקאות: כל מכירה נסגרת מול מחיר הכניסה הממוצע של אותה פוזיציה
function buildClosed(trades) {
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
  const [selectedKey, setSelectedKey] = useState(null);
  const [filter, setFilter] = useState('all');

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

  const closed = useMemo(() => buildClosed(trades), [trades]);
  const rows = closed.filter((r) => {
    if (filter === 'profit') return r.pnl >= 0;
    if (filter === 'loss') return r.pnl < 0;
    return true;
  });
  const selected = rows.find((r) => r.key === selectedKey) || null;
  const totalPnl = rows.reduce((s, r) => s + r.pnl, 0);

  if (!loaded) return <p className="note">טוען היסטוריה...</p>;
  if (err) return <p className="error">{err}</p>;

  return (
    <div className="ph">
      <header className="ph-top">
        <h1>היסטוריה</h1>
        <div className="ph-filters">
          {[
            ['all', 'הכל'],
            ['profit', 'רווחים'],
            ['loss', 'הפסדים'],
          ].map(([val, label]) => (
            <button key={val} className={'ph-chip' + (filter === val ? ' on' : '')} onClick={() => setFilter(val)}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="ph-sum">
        <div>
          <span>סגירות</span>
          <strong>{rows.length}</strong>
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
          {rows.length === 0 ? (
            <p className="note ph-empty">אין סגירות עדיין. כשתמכור מניה, הסגירה תופיע כאן.</p>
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

              {rows.map((r) => {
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
                    <span>{r.full ? 'סגירה מלאה' : 'סגירה חלקית'}</span>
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
              <Line label="סיבת סגירה" value={selected.full ? 'סגירה מלאה' : 'סגירה חלקית'} />
              <Line label="מזהה עסקה" value={String(selected.raw.id ?? '—')} />
            </section>
          </aside>
        )}
      </div>
    </div>
  );
}
