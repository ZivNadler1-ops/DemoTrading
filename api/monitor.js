// בדיקת סטופ-לוס וטייק-פרופיט ברקע. נקרא כל דקה על ידי pg_cron ב-Supabase.
// לא תלוי בזה שהאתר פתוח בדפדפן.

async function fetchPrice(symbol) {
  try {
    const r = await fetch(
      `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${process.env.FINNHUB_KEY}`
    );
    if (!r.ok) return null;
    const q = await r.json();
    return q.c && q.c > 0 ? q.c : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.headers['x-monitor-key'] !== process.env.MONITOR_KEY) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const base = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  const r = await fetch(
    `${base}/rest/v1/holdings?select=user_id,symbol,stop_loss,take_profit,shares&shares=gt.0`,
    { headers }
  );
  const all = await r.json();
  if (!Array.isArray(all)) {
    return res.status(500).json({ error: 'failed to load holdings' });
  }

  const rows = all.filter((h) => h.stop_loss != null || h.take_profit != null);
  const symbols = [...new Set(rows.map((h) => h.symbol))];

  const prices = {};
  await Promise.all(
    symbols.map(async (s) => {
      prices[s] = await fetchPrice(s);
    })
  );

  const closed = [];
  for (const h of rows) {
    const price = prices[h.symbol];
    if (!price) continue;
    const rr = await fetch(`${base}/rest/v1/rpc/auto_close_position`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_user: h.user_id, p_symbol: h.symbol, p_price: price }),
    });
    const ok = rr.ok ? await rr.json() : false;
    if (ok === true) closed.push({ symbol: h.symbol, price });
  }

  return res.status(200).json({ checked: rows.length, closed });
}
