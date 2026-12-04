import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

// חלוקה לתחומים. הרשימה למטה היא כל המניות באתר
export const SECTORS = {
  'טכנולוגיה': [
    'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'META', 'AVGO', 'AMD', 'MU', 'INTC', 'ORCL',
    'CRM', 'ADBE', 'NOW', 'INTU', 'IBM', 'CSCO', 'QCOM', 'TXN', 'AMAT', 'LRCX',
    'KLAC', 'SNPS', 'CDNS', 'PLTR',
  ],
  'אנרגיה': [
    'XOM', 'CVX', 'COP', 'SLB', 'EOG', 'OXY', 'NEE', 'ENPH', 'FSLR', 'CEG',
    'VLO', 'MPC', 'KMI', 'DUK',
  ],
  'פיתוח וביוטק': [
    'LLY', 'ABBV', 'MRK', 'AMGN', 'GILD', 'REGN', 'VRTX', 'BIIB', 'MRNA', 'ISRG',
    'TMO', 'DHR', 'ABT', 'BMY',
  ],
  'תשתיות ותעשייה': [
    'STRL', 'CAT', 'GE', 'URI', 'ETN', 'VMC', 'PWR', 'FIX',
  ],
};

export const SYMBOLS = Object.values(SECTORS).flat();

export const NAMES = {
  AAPL: 'Apple', MSFT: 'Microsoft', NVDA: 'NVIDIA', GOOGL: 'Alphabet', META: 'Meta',
  AVGO: 'Broadcom', AMD: 'Advanced Micro Devices', MU: 'Micron', INTC: 'Intel', ORCL: 'Oracle',
  CRM: 'Salesforce', ADBE: 'Adobe', NOW: 'ServiceNow', INTU: 'Intuit', IBM: 'IBM',
  CSCO: 'Cisco', QCOM: 'Qualcomm', TXN: 'Texas Instruments', AMAT: 'Applied Materials',
  LRCX: 'Lam Research', KLAC: 'KLA', SNPS: 'Synopsys', CDNS: 'Cadence', PLTR: 'Palantir',
  XOM: 'Exxon Mobil', CVX: 'Chevron', COP: 'ConocoPhillips', SLB: 'SLB', EOG: 'EOG Resources',
  OXY: 'Occidental', NEE: 'NextEra Energy', ENPH: 'Enphase', FSLR: 'First Solar',
  CEG: 'Constellation Energy', VLO: 'Valero', MPC: 'Marathon Petroleum', KMI: 'Kinder Morgan',
  DUK: 'Duke Energy', LLY: 'Eli Lilly', ABBV: 'AbbVie', MRK: 'Merck', AMGN: 'Amgen',
  GILD: 'Gilead', REGN: 'Regeneron', VRTX: 'Vertex', BIIB: 'Biogen', MRNA: 'Moderna',
  ISRG: 'Intuitive Surgical', TMO: 'Thermo Fisher', DHR: 'Danaher', ABT: 'Abbott',
  BMY: 'Bristol-Myers Squibb', STRL: 'Sterling Infrastructure', CAT: 'Caterpillar',
  GE: 'GE Aerospace', URI: 'United Rentals', ETN: 'Eaton', VMC: 'Vulcan Materials',
  PWR: 'Quanta Services', FIX: 'Comfort Systems USA',
};

const ALL_SECTORS = 'הכל';
const MOVERS_COUNT = 5;

export function isMarketOpen() {
  const ny = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = ny.getDay();
  const mins = ny.getHours() * 60 + ny.getMinutes();
  return day >= 1 && day <= 5 && mins >= 570 && mins < 960;
}

const pctText = (p) => (p >= 0 ? '+' : '') + p.toFixed(2) + '%';

// לוגו של מניה. אם אין תמונה, מוצגות שתי אותיות של הסמל
export function Logo({ symbol, size = 36 }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (failed) {
    return (
      <i className="logo-fallback" style={style}>
        {symbol.slice(0, 2)}
      </i>
    );
  }
  return (
    <img
      className="logo-img"
      src={`https://financialmodelingprep.com/image-stock/${symbol}.png`}
      alt={symbol}
      style={style}
      onError={() => setFailed(true)}
    />
  );
}

export default function Market({ quotes, onOpen }) {
  const headerRef = useRef(null);
  const open = isMarketOpen();
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState(ALL_SECTORS);

  useEffect(() => {
    gsap.from(headerRef.current, { opacity: 0, y: -8, duration: 0.4, ease: 'power2.out' });
  }, []);

  const q = query.trim().toLowerCase();
  const matches = (s) =>
    !q || s.toLowerCase().includes(q) || (NAMES[s] || '').toLowerCase().includes(q);

  // המניות עם התזוזה היומית הגדולה ביותר, בלי קשר לכיוון
  const movers = SYMBOLS.filter((s) => quotes[s]?.changePct != null)
    .sort((a, b) => Math.abs(quotes[b].changePct) - Math.abs(quotes[a].changePct))
    .slice(0, MOVERS_COUNT);

  const rows = (sector === ALL_SECTORS ? SYMBOLS : SECTORS[sector]).filter(matches);
  const countOf = (name) => (name === ALL_SECTORS ? SYMBOLS.length : SECTORS[name].length);

  return (
    <div className="mkt">
      <header className="mkt-top" ref={headerRef}>
        <h1>שוק</h1>
        <span className={open ? 'status open' : 'status closed'}>
          {open ? 'השוק פתוח' : 'השוק סגור'}
        </span>
      </header>

      {!q && movers.length > 0 && (
        <section className="mkt-movers">
          <h3>הכי דרמטיות היום</h3>
          <div className="mkt-movers-row">
            {movers.map((s) => {
              const x = quotes[s];
              return (
                <button key={'m-' + s} className="mover" onClick={() => onOpen(s)}>
                  <b>{s}</b>
                  <span>{NAMES[s] || s}</span>
                  <em className={x.changePct >= 0 ? 'pos' : 'neg'}>{pctText(x.changePct)}</em>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="mkt-body">
        <aside className="mkt-cats">
          {[ALL_SECTORS, ...Object.keys(SECTORS)].map((name) => (
            <button
              key={name}
              className={'mkt-cat' + (sector === name ? ' on' : '')}
              onClick={() => setSector(name)}
            >
              {name}
              <small>{countOf(name)}</small>
            </button>
          ))}
        </aside>

        <section className="mkt-list">
          <input
            className="mkt-search"
            placeholder="חיפוש לפי סמל או שם חברה"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="mkt-thead">
            <span>מכשיר</span>
            <span>מכירה</span>
            <span>קנייה</span>
            <span>שינוי</span>
          </div>

          {rows.length === 0 && <p className="note mkt-empty">לא נמצאו מניות</p>}

          {rows.map((s) => {
            const x = quotes[s];
            return (
              <div key={s} className="mkt-row" role="button" tabIndex={0} onClick={() => onOpen(s)}>
                <span className="mkt-name">
                  <Logo symbol={s} size={38} />
                  <span className="mkt-text">
                    <b>{NAMES[s] || s}</b>
                    <small>{s}</small>
                  </span>
                </span>
                <span className="mkt-box">
                  <small>מכור</small>
                  <strong>{x ? '$' + x.price.toFixed(2) : '—'}</strong>
                </span>
                <span className="mkt-box">
                  <small>קנה</small>
                  <strong>{x ? '$' + x.price.toFixed(2) : '—'}</strong>
                </span>
                <span className={'mkt-chg ' + (x && x.changePct >= 0 ? 'pos' : 'neg')}>
                  {x ? pctText(x.changePct) : '—'}
                </span>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
