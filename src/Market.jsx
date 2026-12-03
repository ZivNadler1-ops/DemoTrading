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
  AVGO: 'Broadcom', AMD: 'AMD', MU: 'Micron', INTC: 'Intel', ORCL: 'Oracle',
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

function Tile({ s, quotes, onOpen }) {
  const x = quotes[s];
  return (
    <button className="tab" onClick={() => onOpen(s)}>
      <span className="tab-name">
        {NAMES[s] || s} <small>{s}</small>
      </span>
      {x && <strong>${x.price.toFixed(2)}</strong>}
      {x && <em className={x.change >= 0 ? 'pos' : 'neg'}>{x.changePct.toFixed(2)}%</em>}
    </button>
  );
}

const chipStyle = (on) => ({
  padding: '6px 12px',
  borderRadius: 999,
  border: '1px solid #dbe3ee',
  background: on ? '#1e3a8a' : '#ffffff',
  color: on ? '#ffffff' : '#0f172a',
  cursor: 'pointer',
  fontSize: 13,
  marginLeft: 6,
  marginBottom: 6,
});

const titleStyle = {
  margin: '18px 0 8px',
  fontSize: 15,
  color: '#8a94a6',
  fontWeight: 600,
};

export default function Market({ quotes, onOpen }) {
  const headerRef = useRef(null);
  const open = isMarketOpen();
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState(ALL_SECTORS);

  useEffect(() => {
    gsap.from(headerRef.current, { opacity: 0, y: -12, duration: 0.5, ease: 'power2.out' });
  }, []);

  const q = query.trim().toLowerCase();
  const matches = (s) =>
    !q || s.toLowerCase().includes(q) || (NAMES[s] || '').toLowerCase().includes(q);

  // המניות עם התזוזה היומית הגדולה ביותר, בלי קשר לכיוון
  const movers = SYMBOLS.filter((s) => quotes[s]?.changePct != null)
    .sort((a, b) => Math.abs(quotes[b].changePct) - Math.abs(quotes[a].changePct))
    .slice(0, MOVERS_COUNT);

  const groups = Object.entries(SECTORS)
    .filter(([name]) => sector === ALL_SECTORS || sector === name)
    .map(([name, syms]) => [name, syms.filter(matches)])
    .filter(([, syms]) => syms.length > 0);

  return (
    <>
      <header className="top" ref={headerRef}>
        <h1>שוק</h1>
        <span className={open ? 'status open' : 'status closed'}>
          {open ? 'השוק פתוח' : 'השוק סגור'}
        </span>
      </header>

      {!q && movers.length > 0 && (
        <>
          <h3 style={titleStyle}>הכי דרמטיות היום</h3>
          <div className="tabs">
            {movers.map((s) => (
              <Tile key={'m-' + s} s={s} quotes={quotes} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}

      <input
        className="market-search"
        placeholder="חיפוש לפי סמל או שם חברה"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{
          width: '100%',
          padding: '10px 14px',
          marginTop: 14,
          marginBottom: 8,
          borderRadius: 10,
          border: '1px solid #dbe3ee',
          background: '#ffffff',
          color: '#0f172a',
          boxSizing: 'border-box',
        }}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', marginBottom: 4 }}>
        {[ALL_SECTORS, ...Object.keys(SECTORS)].map((name) => (
          <button key={name} style={chipStyle(sector === name)} onClick={() => setSector(name)}>
            {name}
          </button>
        ))}
      </div>

      {groups.map(([name, syms]) => (
        <div key={name}>
          <h3 style={titleStyle}>
            {name} <small>({syms.length})</small>
          </h3>
          <div className="tabs">
            {syms.map((s) => (
              <Tile key={s} s={s} quotes={quotes} onOpen={onOpen} />
            ))}
          </div>
        </div>
      ))}

      {groups.length === 0 && <p className="note">לא נמצאו מניות</p>}
    </>
  );
}
