// מחירים לכל המניות בקריאה אחת ל-Alpaca (snapshots), במקום קריאה נפרדת לכל מניה
export const SYMBOLS = [
  'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'META', 'AVGO', 'AMD', 'MU', 'INTC', 'ORCL',
  'CRM', 'ADBE', 'NOW', 'INTU', 'IBM', 'CSCO', 'QCOM', 'TXN', 'AMAT', 'LRCX',
  'KLAC', 'SNPS', 'CDNS', 'PLTR', 'XOM', 'CVX', 'COP', 'SLB', 'EOG', 'OXY',
  'NEE', 'ENPH', 'FSLR', 'CEG', 'VLO', 'MPC', 'KMI', 'DUK', 'LLY', 'ABBV',
  'MRK', 'AMGN', 'GILD', 'REGN', 'VRTX', 'BIIB', 'MRNA', 'ISRG', 'TMO', 'DHR',
  'ABT', 'BMY', 'STRL', 'CAT', 'GE', 'URI', 'ETN', 'VMC', 'PWR', 'FIX',
];

const CACHE_MS = 15000;
const CHUNK = 100;

let cache = { time: 0, data: null };

async function fetchChunk(symbols) {
  const url =
    `https://data.alpaca.markets/v2/stocks/snapshots?symbols=${symbols.join(',')}&feed=iex`;
  const r = await fetch(url, {
    headers: {
      'APCA-API-KEY-ID': process.env.ALPACA_KEY_ID,
      'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET,
    },
  });
  if (!r.ok) throw new Error(`alpaca ${r.status}`);
  return r.json();
}

export default async function handler(req, res) {
  if (!process.env.ALPACA_KEY_ID || !process.env.ALPACA_SECRET) {
    return res.status(500).json({ error: 'ALPACA keys are missing' });
  }

  if (cache.data && Date.now() - cache.time < CACHE_MS) {
    return res.status(200).json(cache.data);
  }

  try {
    const snapshot = {};
    for (let i = 0; i < SYMBOLS.length; i += CHUNK) {
      const part = await fetchChunk(SYMBOLS.slice(i, i + CHUNK));
      Object.assign(snapshot, part);
    }

    const results = SYMBOLS.map((symbol) => {
      const s = snapshot[symbol] || {};
      const prev = s.prevDailyBar?.c;
      const price = s.latestTrade?.p ?? s.dailyBar?.c ?? null;
      const change = price != null && prev ? price - prev : null;
      const changePct = change != null ? (change / prev) * 100 : null;
      return {
        symbol,
        price,
        change,
        changePct,
        time: s.latestTrade?.t ? Math.floor(new Date(s.latestTrade.t).getTime() / 1000) : null,
      };
    });

    cache = { time: Date.now(), data: results };
    res.status(200).json(results);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch quotes' });
  }
}
