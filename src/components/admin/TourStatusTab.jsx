import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';

const ROLE_TH = { admin: 'ผู้ดูแลระบบ', teacher: 'ครู', parent: 'ผู้ปกครอง' };
const STATUS = {
  done:    { label: '✅ ทำจบแล้ว', bg: '#d1fae5', color: '#065f46' },
  skipped: { label: '⏭️ ข้าม',      bg: '#fef9c3', color: '#713f12' },
  none:    { label: '⏳ ยังไม่ทำ',  bg: '#f3f4f6', color: '#4b5563' },
};
const fmt = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
};

export default function TourStatusTab() {
  const { teachers, tourRecords, setTourRecords } = useApp();
  const [roleF, setRoleF] = useState('all');
  const [statF, setStatF] = useState('all');
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    const recs = new Map((tourRecords ?? []).map((r) => [r.id, r]));
    const out = [];
    // ครูทุกคนในระบบ — แสดง "ยังไม่ทำ" ได้ แม้ยังไม่เคยเข้าระบบ
    (teachers ?? []).forEach((t) => {
      const id = `teacher:${t.id}`;
      const r = recs.get(id);
      out.push({ id, role: 'teacher', name: t.name, className: t.className ?? '', rec: r });
      recs.delete(id);
    });
    // ที่เหลือ = ผู้ดูแล / ผู้ปกครอง / ครูที่ถูกลบไปแล้ว (มีผลทัวร์แต่ไม่อยู่ในรายชื่อ)
    recs.forEach((r) => out.push({ id: r.id, role: r.role, name: r.name, className: r.className ?? '', rec: r }));
    return out;
  }, [teachers, tourRecords]);

  const shown = rows.filter((r) => {
    const st = r.rec?.status ?? 'none';
    if (roleF !== 'all' && r.role !== roleF) return false;
    if (statF !== 'all' && st !== statF) return false;
    if (q.trim() && !`${r.name} ${r.className}`.includes(q.trim())) return false;
    return true;
  });

  const count = (role) => {
    const list = rows.filter((r) => r.role === role);
    return { total: list.length, done: list.filter((r) => r.rec?.status === 'done').length };
  };

  const reset = (row) => {
    if (!window.confirm(`ให้ "${row.name}" ทำทัวร์ใหม่?\nทัวร์จะเริ่มอีกครั้งเมื่อเข้าระบบครั้งถัดไป`)) return;
    setTourRecords((prev) => (prev ?? []).filter((r) => r.id !== row.id));
  };

  const sel = { padding: '.4rem .6rem', borderRadius: '8px', border: '1.5px solid #d1d5db', fontFamily: 'inherit', fontSize: '.8rem', background: '#fff' };
  const th = { textAlign: 'left', padding: '.5rem .6rem', fontSize: '.75rem', color: '#6b7280', borderBottom: '2px solid #e5e7eb', whiteSpace: 'nowrap' };
  const td = { padding: '.5rem .6rem', fontSize: '.8rem', borderBottom: '1px solid #f3f4f6', verticalAlign: 'middle' };

  return (
    <div style={{ background: '#fff', borderRadius: '16px', padding: '1.1rem', border: '1px solid #e5e7eb' }}>
      <h3 style={{ margin: '0 0 .25rem', fontSize: '1.05rem', color: '#111827' }}>🎓 สถานะทัวร์แนะนำการใช้งาน</h3>
      <p style={{ margin: '0 0 .9rem', fontSize: '.78rem', color: '#6b7280', lineHeight: 1.6 }}>
        ดูว่าใครทำทัวร์จบแล้ว ข้าม หรือยังไม่ได้ทำ — ทัวร์จะเริ่มเองเมื่อเข้าระบบครั้งแรก ผู้ใช้กดปุ่ม "ทัวร์" ที่แถบด้านบนเพื่อดูซ้ำได้
        (ผู้ปกครองที่เข้าระบบแบบอ่านอย่างเดียวอาจไม่แสดงในรายการนี้)
      </p>

      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', marginBottom: '.9rem' }}>
        {['teacher', 'admin', 'parent'].map((r) => {
          const c = count(r);
          return (
            <div key={r} style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '12px', padding: '.55rem .9rem', minWidth: '130px' }}>
              <div style={{ fontSize: '.7rem', color: '#6b7280', fontWeight: 700 }}>{ROLE_TH[r]}</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#111827' }}>
                {c.done}<span style={{ fontSize: '.8rem', fontWeight: 600, color: '#9ca3af' }} > / {c.total} ทำจบ</span>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.7rem' }}>
        <select style={sel} value={roleF} onChange={(e) => setRoleF(e.target.value)}>
          <option value="all">ทุกบทบาท</option>
          <option value="teacher">ครู</option>
          <option value="admin">ผู้ดูแลระบบ</option>
          <option value="parent">ผู้ปกครอง</option>
        </select>
        <select style={sel} value={statF} onChange={(e) => setStatF(e.target.value)}>
          <option value="all">ทุกสถานะ</option>
          <option value="done">ทำจบแล้ว</option>
          <option value="skipped">ข้าม</option>
          <option value="none">ยังไม่ทำ</option>
        </select>
        <input style={{ ...sel, minWidth: '180px' }} placeholder="ค้นหาชื่อ / ห้อง" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '640px' }}>
          <thead>
            <tr>
              <th style={th}>ชื่อ</th><th style={th}>บทบาท</th><th style={th}>ห้อง</th>
              <th style={th}>สถานะ</th><th style={th}>วัน-เวลา</th><th style={th}>ภาษา</th><th style={th} />
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td style={{ ...td, textAlign: 'center', color: '#9ca3af' }} colSpan={7}>ไม่พบรายการ</td></tr>
            )}
            {shown.map((r) => {
              const s = STATUS[r.rec?.status ?? 'none'] ?? STATUS.none;
              return (
                <tr key={r.id}>
                  <td style={{ ...td, fontWeight: 700 }}>{r.name || '—'}</td>
                  <td style={td}>{ROLE_TH[r.role] ?? r.role}</td>
                  <td style={td}>{r.className || '—'}</td>
                  <td style={td}>
                    <span style={{ background: s.bg, color: s.color, borderRadius: '999px', padding: '.15rem .6rem', fontWeight: 700, fontSize: '.74rem', whiteSpace: 'nowrap' }}>{s.label}</span>
                  </td>
                  <td style={td}>{fmt(r.rec?.at)}</td>
                  <td style={td}>{r.rec?.lang === 'en' ? 'English' : r.rec?.lang === 'th' ? 'ไทย' : '—'}</td>
                  <td style={td}>
                    {r.rec && (
                      <button type="button" onClick={() => reset(r)}
                        style={{ border: '1.5px solid #d1d5db', background: '#fff', borderRadius: '8px', padding: '.25rem .6rem', fontSize: '.72rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', color: '#374151' }}>
                        ให้ทำใหม่
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
