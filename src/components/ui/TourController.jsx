import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { TOUR_STEPS, TOUR_VERSION } from '../../data/tourSteps';
import TourOverlay from './TourOverlay';

/** รหัสบุคคลสำหรับเก็บผลทัวร์ — ใช้ร่วมกับหน้า "สถานะทัวร์แนะนำ" */
export function tourKeyFor(role, user) {
  if (!role || !user) return null;
  if (role === 'admin') return `admin:${user.name ?? 'admin'}`;
  if (role === 'teacher') return `teacher:${user.teacherId ?? user.id ?? user.name}`;
  if (role === 'parent') return `parent:${user.studentId ?? user.name}`;
  return null;
}

export default function TourController() {
  const { role, user, lang, tourRecords, setTourRecords, pullSyncStatus, isFirebaseConfigured } = useApp();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const key = tourKeyFor(role, user);
  const steps = TOUR_STEPS[role] ?? null;

  const recRef = useRef(tourRecords);
  recRef.current = tourRecords;
  const tried = useRef(null);

  const hasDone = useCallback(() => {
    const rec = (recRef.current ?? []).find((r) => r.id === key);
    return !!rec && Number(rec.version ?? 0) >= TOUR_VERSION;
  }, [key]);

  const start = useCallback(() => { setIndex(0); setOpen(true); }, []);

  // เริ่มเองครั้งแรก: รอให้ดึงข้อมูลจากฐานข้อมูลเสร็จก่อน เพื่อไม่ให้เด้งซ้ำกับคนที่ทำจบบนเครื่องอื่นแล้ว
  useEffect(() => {
    if (!key || !steps || tried.current === key) return undefined;
    if (isFirebaseConfigured && pullSyncStatus === 'pulling') return undefined;
    const t = setTimeout(() => {
      if (tried.current === key) return;
      tried.current = key;
      if (!hasDone()) start();
    }, isFirebaseConfigured ? 2200 : 1200);
    return () => clearTimeout(t);
  }, [key, steps, pullSyncStatus, isFirebaseConfigured, hasDone, start]);

  // ปุ่ม "ทัวร์" ที่แถบด้านบนส่งเหตุการณ์นี้มา
  useEffect(() => {
    const h = () => start();
    window.addEventListener('kt-tour-start', h);
    return () => window.removeEventListener('kt-tour-start', h);
  }, [start]);

  const save = useCallback((status) => {
    if (!key) return;
    const now = new Date().toISOString();
    setTourRecords((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const old = list.find((r) => r.id === key);
      // ถ้าเคยทำจบแล้ว แล้วเปิดดูซ้ำแล้วกดข้าม → ไม่ลดสถานะ
      if (old && old.status === 'done' && status === 'skipped' && Number(old.version ?? 0) >= TOUR_VERSION) return list;
      const rec = {
        id: key, role, name: user?.name ?? '',
        className: user?.className ?? '',
        status, version: TOUR_VERSION, lang, at: now,
      };
      return old ? list.map((r) => (r.id === key ? rec : r)) : [...list, rec];
    });
  }, [key, role, user, lang, setTourRecords]);

  if (!open || !steps) return null;
  return (
    <TourOverlay
      steps={steps} lang={lang} index={index} setIndex={setIndex}
      onFinish={() => { save('done'); setOpen(false); }}
      onSkip={() => { save('skipped'); setOpen(false); }}
    />
  );
}
