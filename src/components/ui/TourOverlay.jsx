import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TOUR_UI } from '../../data/tourSteps';

// หน้าจอทัวร์: ไฮไลต์องค์ประกอบที่มี data-tour="..." + การ์ดคำอธิบาย (inline styles ล้วน)
const PAD = 8;

function findTarget(name) {
  if (!name) return null;
  const el = document.querySelector(`[data-tour="${name}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? el : null;
}

// เมนูซ้ายอยู่ในกลุ่มที่พับอยู่ → กดหัวกลุ่มให้เปิดก่อน
function openGroupFor(name) {
  if (!name || !name.startsWith('tab-')) return;
  const id = name.slice(4);
  const heads = document.querySelectorAll('[data-tour-group]');
  for (const h of heads) {
    const ids = (h.getAttribute('data-tour-tabs') || '').split(',');
    if (ids.includes(id)) { h.click(); return; }
  }
}

export default function TourOverlay({ steps, lang, index, setIndex, onFinish, onSkip }) {
  const T = TOUR_UI[lang] ?? TOUR_UI.th;
  const step = steps[index];
  const text = step[lang] ?? step.th;
  const [rect, setRect] = useState(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const cardRef = useRef(null);
  const [cardH, setCardH] = useState(260);

  // หา/เปิดเมนูของขั้นนี้
  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    let el = findTarget(step.target);
    if (!el && step.target) openGroupFor(step.target);
    const measure = () => {
      if (cancelled) return;
      el = findTarget(step.target);
      if (el) {
        const r = el.getBoundingClientRect();
        const out = r.top < 70 || r.bottom > window.innerHeight - 20;
        if (out) el.scrollIntoView({ block: 'center', behavior: 'auto' });
        const r2 = el.getBoundingClientRect();
        setRect({ top: r2.top, left: r2.left, width: r2.width, height: r2.height });
      } else {
        setRect(null);
      }
    };
    const t0 = setTimeout(measure, 120);
    const iv = setInterval(() => { tries += 1; measure(); if (tries > 600) clearInterval(iv); }, 250);
    const onResize = () => { setVp({ w: window.innerWidth, h: window.innerHeight }); measure(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelled = true; clearTimeout(t0); clearInterval(iv);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step.target, index]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
  }, [index, lang, rect, vp.w]);

  // คีย์ลัด
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onSkip();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') index < steps.length - 1 ? setIndex(index + 1) : onFinish();
      else if (e.key === 'ArrowLeft' && index > 0) setIndex(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, steps.length, setIndex, onFinish, onSkip]);

  const cardW = Math.min(380, vp.w - 24);
  let top; let left;
  if (rect) {
    const spaceBelow = vp.h - (rect.top + rect.height + PAD);
    const spaceAbove = rect.top - PAD;
    const placeRight = rect.left + rect.width + PAD + cardW + 12 <= vp.w && vp.w > 700;
    if (placeRight) {
      left = rect.left + rect.width + PAD + 12;
      top = Math.min(Math.max(12, rect.top), vp.h - cardH - 12);
    } else if (spaceBelow >= cardH + 12) {
      top = rect.top + rect.height + PAD + 8;
      left = Math.min(Math.max(12, rect.left), vp.w - cardW - 12);
    } else if (spaceAbove >= cardH + 12) {
      top = rect.top - PAD - cardH - 8;
      left = Math.min(Math.max(12, rect.left), vp.w - cardW - 12);
    } else {
      top = Math.max(12, vp.h - cardH - 12);
      left = Math.max(12, (vp.w - cardW) / 2);
    }
  } else {
    top = Math.max(12, (vp.h - cardH) / 2);
    left = Math.max(12, (vp.w - cardW) / 2);
  }

  const isLast = index === steps.length - 1;
  const whereText = !rect && step.target && step.where ? (step.where[lang] ?? step.where.th) : null;

  return (
    <div role="dialog" aria-modal="true" aria-label={text.title}
      style={{ position: 'fixed', inset: 0, zIndex: 100000, fontFamily: 'inherit' }}>
      {/* พื้นหลังมืด + ช่องไฮไลต์ */}
      {rect ? (
        <div style={{
          position: 'fixed',
          top: rect.top - PAD, left: rect.left - PAD,
          width: rect.width + PAD * 2, height: rect.height + PAD * 2,
          borderRadius: '12px',
          boxShadow: '0 0 0 9999px rgba(17,24,39,.62), 0 0 0 3px #fbbf24 inset',
          pointerEvents: 'none', transition: 'all .2s',
        }} />
      ) : (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(17,24,39,.62)' }} />
      )}
      {/* ป้องกันการคลิกทะลุไปหน้าหลังระหว่างทัวร์ */}
      <div style={{ position: 'fixed', inset: 0 }} onClick={(e) => e.stopPropagation()} />

      <div ref={cardRef} style={{
        position: 'fixed', top, left, width: cardW, maxHeight: vp.h - 24, overflowY: 'auto',
        background: '#fff', borderRadius: '16px', padding: '1rem 1.1rem',
        boxShadow: '0 20px 50px rgba(0,0,0,.35)', border: '1px solid #e5e7eb',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', marginBottom: '.4rem' }}>
          <span style={{ fontSize: '.7rem', fontWeight: 800, color: '#4f46e5', background: '#eef2ff', borderRadius: '999px', padding: '.1rem .6rem' }}>
            {T.step} {index + 1} {T.of} {steps.length}
          </span>
          <button type="button" onClick={onSkip} aria-label={T.close}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '1.1rem', color: '#6b7280', fontFamily: 'inherit' }}>✕</button>
        </div>
        <div style={{ fontSize: '1rem', fontWeight: 800, color: '#111827', marginBottom: '.4rem' }}>{text.title}</div>
        {whereText && (
          <div style={{ fontSize: '.75rem', fontWeight: 700, color: '#92400e', background: '#fef3c7', border: '1px solid #fde68a', borderRadius: '8px', padding: '.3rem .55rem', marginBottom: '.5rem' }}>
            📍 {T.where}: {whereText}
          </div>
        )}
        <div style={{ fontSize: '.84rem', color: '#374151', lineHeight: 1.65, whiteSpace: 'pre-line' }}>{text.body}</div>

        {/* จุดความคืบหน้า */}
        <div style={{ display: 'flex', gap: '4px', margin: '.75rem 0 .6rem', flexWrap: 'wrap' }}>
          {steps.map((s, i) => (
            <span key={s.id} style={{ width: i === index ? 18 : 7, height: 7, borderRadius: '999px', background: i === index ? '#4f46e5' : i < index ? '#a5b4fc' : '#e5e7eb', transition: 'all .2s' }} />
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
          <button type="button" onClick={onSkip}
            style={{ border: 'none', background: 'transparent', color: '#6b7280', fontWeight: 700, fontSize: '.8rem', cursor: 'pointer', fontFamily: 'inherit', padding: '.4rem .3rem' }}>
            {T.skip}
          </button>
          <span style={{ flex: 1 }} />
          {index > 0 && (
            <button type="button" onClick={() => setIndex(index - 1)}
              style={{ border: '1.5px solid #d1d5db', background: '#fff', color: '#374151', fontWeight: 700, fontSize: '.8rem', borderRadius: '8px', padding: '.4rem .8rem', cursor: 'pointer', fontFamily: 'inherit' }}>
              {T.back}
            </button>
          )}
          <button type="button" onClick={() => (isLast ? onFinish() : setIndex(index + 1))}
            style={{ border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 800, fontSize: '.8rem', borderRadius: '8px', padding: '.45rem 1rem', cursor: 'pointer', fontFamily: 'inherit' }}>
            {isLast ? T.done : T.next}
          </button>
        </div>
      </div>
    </div>
  );
}
