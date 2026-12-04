import { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import Auth from './Auth';
import Dashboard from './Dashboard';
import Market, { isMarketOpen } from './Market';
import StockPage from './StockPage';
import ChatPage from './ChatPage';
import History, { recordCloseReason } from './History';
import { supabase } from './lib/supabase';
import './index.css';

const POLL_MS = 15000;
// נקבע פעם אחת בטעינת הדף (גם בפיתוח, כש-React מריץ אפקטים פעמיים)
let freshLoad = null;

const ICONS = {
  dash: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  market: (
    <>
      <polyline points="3 17 9 11 13 15 21 7" />
      <polyline points="15 7 21 7 21 13" />
    </>
  ),
  hist: (
    <>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </>
  ),
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
  out: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </>
  ),
};

function NavIcon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [tab, setTab] = useState(() => localStorage.getItem('tab') || 'dashboard');
  const [selected, setSelected] = useState(() => localStorage.getItem('selected') || null);
  const [quotes, setQuotes] = useState({});
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [navHidden, setNavHidden] = useState(false);
  const loadedOnce = useRef(false);
  const sellingRef = useRef(false);

  useEffect(() => {
    localStorage.setItem('tab', tab);
  }, [tab]);

  useEffect(() => {
    if (selected) localStorage.setItem('selected', selected);
  }, [selected]);

  // פתיחה ראשונה של האתר = מסך כניסה. רענון באותה לשונית שומר על הכניסה
  useEffect(() => {
    if (freshLoad === null) {
      try {
        freshLoad = !sessionStorage.getItem('visited');
        sessionStorage.setItem('visited', '1');
      } catch {
        freshLoad = true;
      }
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'INITIAL_SESSION') return;
      setSession(s);
    });
    if (freshLoad) {
      supabase.auth.signOut({ scope: 'local' }).finally(() => {
        setSession(null);
        setChecking(false);
      });
    } else {
      supabase.auth.getSession().then(({ data }) => {
        setSession(data.session);
        setChecking(false);
      });
    }
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const lenis = new Lenis();
    let frame;
    const raf = (t) => {
      lenis.raf(t);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, []);

  // הסתרה והצגה של התפריט העליון
  useEffect(() => {
    let lastY = window.scrollY;
    function onWindowScroll() {
      const y = window.scrollY;
      if (y < 40) setNavHidden(false);
      else if (y > lastY + 6) setNavHidden(true);
      else if (y < lastY - 6) setNavHidden(false);
      lastY = y;
    }

    const isLog = (t) => !!(t && t.classList && t.classList.contains('chat-page-log'));
    let touchY = null;

    function onTouchStart(e) {
      touchY = e.touches[0].clientY;
    }

    function onTouchMove(e) {
      if (!isLog(e.target) || touchY === null) return;
      const y = e.touches[0].clientY;
      const dy = y - touchY;
      touchY = y;
      if (dy < -6) setNavHidden(true);
      else if (dy > 6 && e.target.scrollTop <= 0) setNavHidden(false);
    }

    function onWheel(e) {
      if (!isLog(e.target)) return;
      if (e.deltaY > 6) setNavHidden(true);
      else if (e.deltaY < -6 && e.target.scrollTop <= 0) setNavHidden(false);
    }

    window.addEventListener('scroll', onWindowScroll, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('scroll', onWindowScroll);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('wheel', onWheel);
    };
  }, []);

  // מושך מחירים: תמיד פעם אחת בטעינה, ובשעות המסחר כל 15 שניות
  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isMarketOpen() && loadedOnce.current) return;
      try {
        const r = await fetch('/api/quote');
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'שגיאה');
        if (cancelled) return;
        loadedOnce.current = true;
        const map = {};
        data.forEach((q) => {
          map[q.symbol] = q;
        });
        setQuotes(map);
        setError('');
      } catch {
        if (!cancelled) setError('לא הצלחנו לטעון מחירים כרגע');
      }
    }

    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  // סטופ-לוס וטייק-פרופיט: בודק מול המחיר האחרון, ומוכר אם הגיעו ליעד
  useEffect(() => {
    if (!session || sellingRef.current) return;

    async function check() {
      sellingRef.current = true;
      try {
        const { data: hold } = await supabase
          .from('holdings')
          .select('symbol, shares, stop_loss, take_profit')
          .eq('user_id', session.user.id)
          .gt('shares', 0);

        let sold = false;
        for (const h of hold || []) {
          const price = quotes[h.symbol]?.price;
          if (!price) continue;
          const hitStop = h.stop_loss != null && price <= Number(h.stop_loss);
          const hitTake = h.take_profit != null && price >= Number(h.take_profit);
          if (!hitStop && !hitTake) continue;

          const { error: err } = await supabase.rpc('place_trade', {
            p_symbol: h.symbol,
            p_side: 'sell',
            p_shares: Number(h.shares),
            p_price: price,
            p_stop: null,
            p_take: null,
          });
          if (!err) {
            sold = true;
            recordCloseReason(h.symbol, hitStop ? 'stop' : 'take');
          }
        }
        if (sold) setRefreshKey((k) => k + 1);
      } finally {
        sellingRef.current = false;
      }
    }

    check();
  }, [quotes, session]);

  if (checking) return null;
  if (!session) return <Auth />;

  function openStock(symbol) {
    setSelected(symbol);
    setTab('stock');
  }

  const marketActive = tab === 'market' || tab === 'stock';

  return (
    <div dir="rtl" className="page">
      <nav className={'nav' + (navHidden ? ' nav-hidden' : '')}>
        <div className="nav-brand"><img src="/arrow.png" alt="Next Invest" /></div>
        <button className={tab === 'dashboard' ? 'navbtn active' : 'navbtn'} onClick={() => setTab('dashboard')}>
          <NavIcon name="dash" />
          לוח בקרה
        </button>
        <button className={tab === 'history' ? 'navbtn active' : 'navbtn'} onClick={() => setTab('history')}>
          <NavIcon name="hist" />
          היסטוריה
        </button>
        <button className={marketActive ? 'navbtn active' : 'navbtn'} onClick={() => setTab('market')}>
          <NavIcon name="market" />
          שוק
        </button>
        <button className={tab === 'chat' ? 'navbtn active' : 'navbtn'} onClick={() => setTab('chat')}>
          <NavIcon name="chat" />
          צ'אט
        </button>
        <button className="navbtn" onClick={() => supabase.auth.signOut()}>
          <NavIcon name="out" />
          יציאה
        </button>
      </nav>

      {error && <p className="error">{error}</p>}

      {tab === 'dashboard' && (
        <Dashboard key={refreshKey} quotes={quotes} userId={session.user.id} />
      )}

      {tab === 'history' && <History userId={session.user.id} />}

      {tab === 'market' && <Market quotes={quotes} onOpen={openStock} />}

      {tab === 'stock' && selected && (
        <StockPage
          symbol={selected}
          quote={quotes[selected]}
          userId={session.user.id}
          onBack={() => setTab('market')}
          onTraded={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {tab === 'chat' && <ChatPage quotes={quotes} />}
    </div>
  );
}
