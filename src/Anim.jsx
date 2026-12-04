import { useLayoutEffect, useRef, useState, useEffect } from 'react';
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
  children,
}) {
  const ref = useRef(null);
  const [mounted, setMounted] = useState(show);

  // יציאה
  useEffect(() => {
    if (show) {
      setMounted(true);
      return;
    }
    const el = ref.current;
    if (!el) {
      setMounted(false);
      return;
    }
    const tw = gsap.to(el, {
      ...out,
      duration,
      ease: 'power2.in',
      onComplete: () => setMounted(false),
    });
    return () => tw.kill();
  }, [show]);

  // כניסה (לפני הציור, כדי שלא יהבהב)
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
