import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';

// עוטף אלמנט שנכנס ויוצא בצורה חלקה. ביציאה האלמנט נשאר עד שהאנימציה נגמרת
export default function Anim({
  show,
  from,
  to,
  out,
  duration = 0.25,
  as: Tag = 'div',
  className,
  style,
  onMountChange,
  children,
}) {
  const ref = useRef(null);
  const [mounted, setMounted] = useState(show);

  useEffect(() => {
    if (onMountChange) onMountChange(mounted);
  }, [mounted]);

  // שינוי מצב: פתיחה מציגה את האלמנט, סגירה מריצה את היציאה ואז מסירה אותו
  useLayoutEffect(() => {
    if (show) {
      setMounted(true);
      return undefined;
    }
    const el = ref.current;
    if (!el) {
      setMounted(false);
      return undefined;
    }
    const tw = gsap.to(el, {
      ...out,
      duration,
      ease: 'power2.in',
      overwrite: true,
      onComplete: () => setMounted(false),
    });
    return () => tw.kill();
  }, [show]);

  // כניסה: אחרי שהאלמנט נוצר בדף, מריצים את הכניסה
  useLayoutEffect(() => {
    if (show && mounted && ref.current) {
      gsap.fromTo(ref.current, from, { ...to, duration, ease: 'power3.out', overwrite: true });
    }
  }, [show, mounted]);

  if (!mounted) return null;
  return (
    <Tag ref={ref} className={className} style={style}>
      {children}
    </Tag>
  );
}
