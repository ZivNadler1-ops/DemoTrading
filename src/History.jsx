import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

const money = (n) =>
  `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const dateTime = (iso) =>
  new Date(iso).toLocaleString('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const fullTime = (iso) =>
  new Date(iso).toLocaleString('he-IL', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

function Chevron({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={'hist-chev' + (open ? ' open' : '')}
      aria-hidden="true"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

export default function History({ userId }) {
  const [trades, setTrades] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');
  const [openKey, setOpenKey] = useState(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data, error } = await supabase
        .from('trades')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(300);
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

  if (!loaded) return <p className="note">טוען היסטוריה...</p>;
  if (err) return <p className="error">{err}</p>;

  const rows = trades
    .map((t, i) => {
      const shares = Number(t.shares ?? t.qty ?? 0);
      const price = Number(t.price ?? 0);
      const total = Number(t.total ?? t.amount ?? shares * price);
      return { key: t.id ?? `${t.created_at}-${i}`, raw: t, side: t.side, symbol: t.symbol, at: t.created_at, shares, price, total };
    })
    .filter((r) => filter === 'all' || r.side === filter);

  const buys = rows.filter((r) => r.side === 'buy').length;
  const sells = rows.filter((r) => r.side === 'sell').length;

  return (
    <div className="hist">
      <header className="hist-top">
        <h1>היסטוריה</h1>
        <div className="hist-filters">
          {[
            ['all', 'הכל'],
            ['buy', 'קניות'],
            ['sell', 'מכירות'],
          ].map(([val, label]) => (
            <button
              key={val}
              className={'hist-chip' + (filter === val ? ' on' : '')}
              onClick={() => setFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="hist-sum">
        <div>
          <span>עסקאות</span>
          <strong>{rows.length}</strong>
        </div>
        <div>
          <span>קניות</span>
          <strong>{buys}</strong>
        </div>
        <div>
          <span>מכירות</span>
          <strong>{sells}</strong>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="note">אין עסקאות עדיין. כל קנייה ומכירה תופיע כאן.</p>
      ) : (
        <div className="hist-table">
          <div className="hist-head">
            <span>תאריך</span>
            <span>מניה</span>
            <span>סוג</span>
            <span>כמות</span>
            <span>מחיר</span>
            <span>סכום</span>
            <span />
          </div>

          {rows.map((r) => {
            const open = openKey === r.key;
            return (
              <div key={r.key} className={'hist-item' + (open ? ' open' : '')}>
                <button className="hist-row" onClick={() => setOpenKey(open ? null : r.key)}>
                  <span>{dateTime(r.at)}</span>
                  <span className="hist-sym">{r.symbol}</span>
                  <span>
                    <em className={'pm-badge ' + (r.side === 'buy' ? 'buy' : 'sell')}>
                      {r.side === 'buy' ? 'קנייה' : 'מכירה'}
                    </em>
                  </span>
                  <span>{r.shares}</span>
                  <span>{money(r.price)}</span>
                  <span className="hist-total">{money(r.total)}</span>
                  <span className="hist-arrow">
                    <Chevron open={open} />
                  </span>
                </button>

                {open && (
                  <div className="hist-details">
                    <div>
                      <span>זמן מלא</span>
                      <strong>{fullTime(r.at)}</strong>
                    </div>
                    <div>
                      <span>סוג פעולה</span>
                      <strong>{r.side === 'buy' ? 'קנייה לפוזיציה' : 'מכירה מהפוזיציה'}</strong>
                    </div>
                    <div>
                      <span>מספר מניות</span>
                      <strong>{r.shares}</strong>
                    </div>
                    <div>
                      <span>מחיר ביצוע</span>
                      <strong>{money(r.price)}</strong>
                    </div>
                    <div>
                      <span>סכום העסקה</span>
                      <strong>{money(r.total)}</strong>
                    </div>
                    <div>
                      <span>מזהה עסקה</span>
                      <strong className="hist-id">{String(r.raw.id ?? '—')}</strong>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
