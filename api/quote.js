// מחירים רשמיים (כולל כל הבורסות) מ-Finnhub, אותן 60 מניות כמו קודם
export const SYMBOLS = [
  'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'META', 'AVGO', 'AMD', 'MU', 'INTC', 'ORCL',
  'CRM', 'ADBE', 'NOW', 'INTU', 'IBM', 'CSCO', 'QCOM', 'TXN', 'AMAT', 'LRCX',
  'KLAC', 'SNPS', 'CDNS', 'PLTR', 'XOM', 'CVX', 'COP', 'SLB', 'EOG', 'OXY',
  'NEE', 'ENPH', 'FSLR', 'CEG', 'VLO', 'MPC', 'KMI', 'DUK', 'LLY', 'ABBV',
  'MRK', 'AMGN', 'GILD', 'REGN', 'VRTX', 'BIIB', 'MRNA', 'ISRG', 'TMO', 'DHR',
  'ABT', 'BMY', 'STRL', 'CAT', 'GE', 'URI', 'ETN', 'VMC', 'PWR', 'FIX',
];

// שמירה בזיכרון השרת: 90 שניות, כדי לא לחרוג ממכסת Finnhub בחשבון החינמי
const CACHE_MS = 90000;
const BATCH = 10;
const PAUSE_MS = 1100;
const RETRY_PAUSE_MS = 1500;

// המחירים האחרונים שהצלחנו להביא, לכל מניה
let latest = {};
let lastRun = 0;
// רענון אחד בכל רגע. בקשות נוספות מחכות לאותו רענון במקום להפעיל עוד רענונים
let inflight = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchQuote(symbol) {
  const url = `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${process.env.FINNHUB_KEY}`;
  const r = await fetch(url);
  if (r.status === 429) throw new Error('rate');
  if (!r.ok) throw new Error(`finnhub ${r.status}`);
  const q = await r.json();
  const price = q.c || q.pc || null;
  if (!price) throw new Error('no price');
  return {
    symbol,
    price,
    change: q.d ?? null,
    changePct: q.dp ?? null,
    time: q.t || null,
  };
}

async function refresh() {
  const failed = [];
  for (let i = 0; i < SYMBOLS.length; i += BATCH) {
    const part = SYMBOLS.slice(i, i + BATCH);
    const settled = await Promise.allSettled(part.map(fetchQuote));
    settled.forEach((r, idx) => {
      if (r.status === 'fulfilled') latest[r.value.symbol] = r.value;
      else failed.push(part[idx]);
    });
    if (i + BATCH < SYMBOLS.length) await sleep(PAUSE_MS);
  }

  // ניסיון חוזר אחד למניות שנכשלו (בעיקר בגלל מכסת בקשות)
  if (failed.length > 0) {
    await sleep(RETRY_PAUSE_MS);
    for (let i = 0; i < failed.length; i += BATCH) {
      const part = failed.slice(i, i + BATCH);
      const settled = await Promise.allSettled(part.map(fetchQuote));
      settled.forEach((r) => {
        if (r.status === 'fulfilled') latest[r.value.symbol] = r.value;
      });
      if (i + BATCH < failed.length) await sleep(PAUSE_MS);
    }
  }
}

function toList() {
  return SYMBOLS.map((s) => latest[s]).filter(Boolean);
}

export default async function handler(req, res) {
  if (!process.env.FINNHUB_KEY) {
    return res.status(500).json({ error: 'FINNHUB_KEY is missing' });
  }

  const hasData = Object.keys(latest).length > 0;

  // מחירים טריים: מחזירים מהזיכרון בלי לפנות ל-Finnhub
  if (hasData && Date.now() - lastRun < CACHE_MS) {
    return res.status(200).json(toList());
  }

  // מחירים ישנים ויש רענון שרץ: מחכים לאותו רענון
  if (!inflight) {
    lastRun = Date.now();
    inflight = refresh().finally(() => {
      inflight = null;
    });
  }

  try {
    await inflight;
  } catch {
    // אם הרענון נכשל, נשארים עם המחירים האחרונים שיש
  }

  if (Object.keys(latest).length === 0) {
    return res.status(500).json({ error: 'Failed to fetch quotes' });
  }
  res.status(200).json(toList());
}
