import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

export const SYMBOLS = [
  'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'AVGO', 'TSLA', 'LLY', 'JPM',
  'V', 'XOM', 'UNH', 'MA', 'COST', 'HD', 'PG', 'JNJ', 'NFLX', 'ORCL',
  'ABBV', 'BAC', 'KO', 'CRM', 'CVX', 'MRK', 'WMT', 'AMD', 'PEP', 'TMO',
  'ADBE', 'LIN', 'CSCO', 'ACN', 'MCD', 'ABT', 'WFC', 'DIS', 'INTU', 'IBM',
  'QCOM', 'GE', 'TXN', 'CAT', 'NOW', 'VZ', 'AMGN', 'UBER', 'AMAT', 'MU',
  'INTC', 'PLTR', 'ISRG', 'BKNG', 'GS', 'T', 'COP', 'MS', 'BLK', 'SPGI',
];
export const NAMES = {
  AAPL: 'Apple', MSFT: 'Microsoft', NVDA: 'NVIDIA', GOOGL: 'Alphabet', AMZN: 'Amazon',
  META: 'Meta', AVGO: 'Broadcom', TSLA: 'Tesla', LLY: 'Eli Lilly', JPM: 'JPMorgan',
  V: 'Visa', XOM: 'Exxon Mobil', UNH: 'UnitedHealth', MA: 'Mastercard', COST: 'Costco',
  HD: 'Home Depot', PG: 'Procter & Gamble', JNJ: 'Johnson & Johnson', NFLX: 'Netflix',
  ORCL: 'Oracle', ABBV: 'AbbVie', BAC: 'Bank of America', KO: 'Coca-Cola', CRM: 'Salesforce',
  CVX: 'Chevron', MRK: 'Merck', WMT: 'Walmart', AMD: 'AMD', PEP: 'PepsiCo',
  TMO: 'Thermo Fisher', ADBE: 'Adobe', LIN: 'Linde', CSCO: 'Cisco', ACN: 'Accenture',
  MCD: "McDonald's", ABT: 'Abbott', WFC: 'Wells Fargo', DIS: 'Disney', INTU: 'Intuit',
  IBM: 'IBM', QCOM: 'Qualcomm', GE: 'GE Aerospace', TXN: 'Texas Instruments',
  CAT: 'Caterpillar', NOW: 'ServiceNow', VZ: 'Verizon', AMGN: 'Amgen', UBER: 'Uber',
  AMAT: 'Applied Materials', MU: 'Micron', INTC: 'Intel', PLTR: 'Palantir',
  ISRG: 'Intuitive Surgical', BKNG: 'Booking', GS: 'Goldman Sachs', T: 'AT&T',
  COP: 'ConocoPhillips', MS: 'Morgan Stanley', BLK: 'BlackRock', SPGI: 'S&P Global',
};

export function isMarketOpen() {
  const ny = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = ny.getDay();
  const mins = ny.getHours() * 60 + ny.getMinutes();
  return day >= 1 && day <= 5 && mins >= 570 && mins < 960;
}

export default function Market({ quotes, onOpen }) {
  const headerRef = useRef(null);
  const open = isMarketOpen();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const list = SYMBOLS.filter(
    (s) => !q || s.toLowerCase().includes(q) || (NAMES[s] || '').toLowerCase().includes(q)
  );

  useEffect(() => {
    gsap.from(headerRef.current, { opacity: 0, y: -12, duration: 0.5, ease: 'power2.out' });
  }, []);

  return (
    <>
      <header className="top" ref={headerRef}>
        <h1>שוק</h1>
        <span className={open ? 'status open' : 'status closed'}>
          {open ? 'השוק פתוח' : 'השוק סגור'}
        </span>
      </header>
      <input
        className="market-search"
        placeholder="חיפוש לפי סמל או שם חברה"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{
          width: '100%',
          padding: '10px 14px',
          marginBottom: 12,
          borderRadius: 10,
          border: '1px solid #1f2733',
          background: '#0b0f14',
          color: '#e5e7eb',
          boxSizing: 'border-box',
        }}
      />
      <div className="tabs">
        {list.map((s) => {
          const x = quotes[s];
          return (
            <button key={s} className="tab" onClick={() => onOpen(s)}>
              <span className="tab-name">
                {NAMES[s] || s} <small>{s}</small>
              </span>
              {x && <strong>${x.price.toFixed(2)}</strong>}
              {x && <em className={x.change >= 0 ? 'pos' : 'neg'}>{x.changePct.toFixed(2)}%</em>}
            </button>
          );
        })}
      </div>
    </>
  );
}