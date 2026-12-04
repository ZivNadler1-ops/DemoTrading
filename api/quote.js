// מחירים רשמיים (כולל כל הבורסות) מ-Finnhub, אותן 60 מניות כמו קודם
export const SYMBOLS = [
  'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'META', 'AVGO', 'AMD', 'MU', 'INTC', 'ORCL',
  'CRM', 'ADBE', 'NOW', 'INTU', 'IBM', 'CSCO', 'QCOM', 'TXN', 'AMAT', 'LRCX',
  'KLAC', 'SNPS', 'CDNS', 'PLTR', 'XOM', 'CVX', 'COP', 'SLB', 'EOG', 'OXY',
  'NEE', 'ENPH', 'FSLR', 'CEG', 'VLO', 'MPC', 'KMI', 'DUK', 'LLY', 'ABBV',
  'MRK', 'AMGN', 'GILD', 'REGN', 'VRTX', 'BIIB', 'MRNA', 'ISRG', 'TMO', 'DHR',
  'ABT', 'BMY', 'STRL', 'CAT', 'GE', 'URI', 'ETN', 'VMC', 'PWR', 'FIX',
];

// שמירה בזיכרון של השרת: כדי לא לחרוג ממכסת הבקשות של Finnhub (60 בדקה בחינם)
const CACHE_MS = 60000;
const BATCH = 15;

let cache = { time: 0, data: null };

async function fetchQuote(symbol) {
  const url = `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${process.env.FINNHUB_KEY}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`finnhub ${r.status}`);
  return r.json();
}

export default async function handler(req, res) {
  if (!process.env.FINNHUB_KEY) {
    return res.status(500).json({ error: 'FINNHUB_KEY is missing' });
  }

  if (cache.data && Date.now() - cache.time < CACHE_MS) {
    return res.status(200).json(cache.data);
  }

  try {
    const results = [];
    for (let i = 0; i < SYMBOLS.length; i += BATCH) {
      const part = SYMBOLS.slice(i, i + BATCH);
      const quotes = await Promise.all(part.map(fetchQuote));
      part.forEach((symbol, j) => {
        const q = quotes[j] || {};
        const price = q.c || q.pc || null;
        results.push({
          symbol,
          price,
          change: q.d ?? null,
          changePct: q.dp ?? null,
          time: q.t || null,
        });
      });
    }

    cache = { time: Date.now(), data: results };
    res.status(200).json(results);
  } catch (err) {
    // אם יש נתונים ישנים, עדיף להציג אותם מאשר לשבור את העמוד
    if (cache.data) return res.status(200).json(cache.data);
    res.status(500).json({ error: 'Failed to fetch quotes' });
  }
}
