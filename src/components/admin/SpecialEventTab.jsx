import { useState, useMemo, useCallback, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import Modal, { ModalCancelBtn, ModalConfirmBtn } from '../Modal';
import { ui } from '../../ui/ui';
import { INDICATORS_DATA_68 } from '../../data/indicatorsData_68';

import { compareStudents, compareClassNames, compareByClassThenCode } from '../../utils/helpers';
import { useTermRange, OUT_OF_TERM_MSG } from '../../hooks/useTermRange';
// ── Event type definitions ────────────────────────────────────────────────────
const EVENT_TYPES = {
  school:   { label: '🏫 กิจกรรมโรงเรียน',         color: '#1d4ed8', bg: '#dbeafe' },
  national: { label: '🇹🇭 วันสำคัญของชาติ/ศาสนา',   color: '#b45309', bg: '#fef3c7' },
  project:  { label: '🌟 โครงการ/กิจกรรมพิเศษ',    color: '#059669', bg: '#d1fae5' },
};

// ── Default activity IDs per event type (auto-fill ประเมินพัฒนาการ) ─────────────
const EVENT_TYPE_DEFAULT_ACTIVITIES = {
  // กิจกรรมโรงเรียน: กีฬาสี, open house, ทัศนศึกษา, ไหว้ครู → การมีส่วนร่วมกลุ่ม + กล้าแสดงออก (มาตรฐาน 68)
  school: [
    'emotional__std68-emotional__1.4ข__1.4ข.1__28',  // กิจกรรมกลุ่ม — ทักษะสังคม/รอคอย
    'emotional__std68-emotional__1.4ข__1.4ข.3__32',  // เกมทีม — แบ่งปัน/ช่วยเหลือเพื่อน
    'emotional__std68-emotional__1.3ข__1.3ข.1__22',  // ฉันทำได้ — กล้าแสดงออก
    'emotional__std68-emotional__1.3ข__1.3ข.3__26',  // เล่นอิสระ — ความสุขและสนุกสนาน
    'citizen__std68-citizen__1.7ข__1.7ข.1__34',      // ฉันทำตามกติกา — วินัย/ความรับผิดชอบ
    'citizen__std68-citizen__1.7ข__1.7ข.2__36',      // โลกสีเขียว — จิตสาธารณะ/ช่วยส่วนรวม
    'physical__std68-physical__1.2ข__1.2ข.1__7',     // GM — ยืนขาเดียว/เคลื่อนไหวร่างกาย
  ],
  // วันสำคัญของชาติ/ศาสนา: วันพ่อ, วันแม่, สงกรานต์, ลอยกระทง → ความภูมิใจในความเป็นไทย + คุณธรรม (มาตรฐาน 68)
  national: [
    'citizen__std68-citizen__1.7ข__1.7ข.2__36',      // โลกสีเขียว — รักและภูมิใจในความเป็นไทย
    'citizen__std68-citizen__1.7ข__1.7ข.1__34',      // ฉันทำตามกติกา — คุณธรรม/ซื่อสัตย์
    'emotional__std68-emotional__1.3ข__1.3ข.1__22',  // ฉันทำได้ — กล้าแสดงออกในกิจกรรม
    'emotional__std68-emotional__1.3ข__1.3ข.2__24',  // อารมณ์ฉัน — รับรู้และแสดงออกทางอารมณ์
    'emotional__std68-emotional__1.4ข__1.4ข.1__28',  // กิจกรรมกลุ่ม — ทักษะสังคม
    'emotional__std68-emotional__1.4ข__1.4ข.3__32',  // เกมทีม — น้ำใจ/แบ่งปัน
  ],
  // โครงการ/กิจกรรมพิเศษ: วิทยาศาสตร์, ทำอาหาร, ปลูกต้นไม้, ศิลปะ → สติปัญญา + ความคิดสร้างสรรค์ (มาตรฐาน 68)
  project: [
    'cognitive__std68-cognitive__1.5ข__1.5ข.4__44',  // ศิลปะสร้างสรรค์ — จินตนาการอิสระ
    'cognitive__std68-cognitive__1.5ข__1.5ข.3__42',  // เกมคิด — แก้ปัญหา/เรียงลำดับ
    'cognitive__std68-cognitive__1.5ข__1.5ข.1__38',  // เล่านิทาน — ภาษา/การสื่อสาร
    'emotional__std68-emotional__1.4ข__1.4ข.3__32',  // เกมทีม — ร่วมมือจนสำเร็จ
    'citizen__std68-citizen__1.7ข__1.7ข.1__34',      // ฉันทำตามกติกา — วินัยในโครงการ
    'citizen__std68-citizen__1.7ข__1.7ข.2__36',      // โลกสีเขียว — ดูแลสิ่งแวดล้อม
  ],
};

// รหัสกิจกรรมหลักสูตร 2568 จากเลขกิจกรรม (no) — ใช้กำหนดตัวบ่งชี้เฉพาะของแต่ละวันสำคัญใน PRESET_EVENTS
const ACT_ID_BY_NO = (() => {
  const m = {};
  INDICATORS_DATA_68.forEach(d => d.standards.forEach(st => st.indicators.forEach(ind => ind.items.forEach(it => it.activities.forEach(a => {
    m[Number(a.no)] = `${d.id}__${st.id}__${ind.id}__${it.id}__${a.no}`;
  })))));
  return m;
})();
const A = (...nos) => nos.map(n => ACT_ID_BY_NO[n]).filter(Boolean);

// ── Preset events สำหรับปีการศึกษา 2569 (ถึง 31 มี.ค. 2570 — สิ้นสุดภาคเรียนที่ 2) ──────────────────────────────────────
const PRESET_EVENTS = [
  // ── กิจกรรมโรงเรียน ──────────────────────────────────────────────────────
  {
    id: 'preset_waikhru_2569', name: 'วันไหว้ครู 2569', date: '2026-07-02',
    type: 'school', scope: 'all',
    description: 'กิจกรรมไหว้ครูประจำปี นักเรียนนำพานดอกไม้มาไหว้ครู',
    // ไหว้/กล่าวขอบคุณ(49) มารยาทไทย(37) กล้าแสดงออก(22) ทำพานร่วมกัน(28) ร้อยมาลัย-กล้ามเนื้อเล็ก(14) ปฏิบัติตามข้อตกลง(34)
    activityIds: A(49, 37, 22, 28, 14, 34), participants: {},
  },
  {
    id: 'preset_sports_2569', name: 'วันกีฬาสี 2569', date: '2026-11-27',
    type: 'school', scope: 'all',
    description: 'กิจกรรมกีฬาสีประจำปี ส่งเสริมความสามัคคีและสุขภาพที่ดี',
    // ออกกำลังกาย(4) กระโดด(8) วิ่งเปลี่ยนทิศ(9) รับ-โยนบอล(10) เกมทีม(32) ตามกติกา(34)
    activityIds: A(4, 8, 9, 10, 32, 34), participants: {},
  },
  {
    id: 'preset_openhouse_2569', name: 'วันเปิดบ้าน (Open House) 2569', date: '2027-02-26',
    type: 'school', scope: 'all',
    description: 'เปิดโอกาสให้ผู้ปกครองเข้าเยี่ยมชมการเรียนการสอนและผลงานนักเรียน',
    // นำเสนอ(22) แสดงออกศิลปะดนตรี(23) ศิลปะสร้างสรรค์(44) สนทนากับผู้ปกครอง(39) เต้นตามจังหวะ(17) ทำงานกลุ่ม(28)
    activityIds: A(22, 23, 44, 39, 17, 28), participants: {},
  },

  // ── วันสำคัญของชาติ/ศาสนา ────────────────────────────────────────────────
  {
    id: 'preset_makha_2570', name: 'วันมาฆบูชา 2570', date: '2027-02-21',
    type: 'national', scope: 'all',
    description: 'กิจกรรมเวียนเทียน เรียนรู้หลักธรรมและคุณธรรมพื้นฐาน',
    // ร่วมกิจกรรมวันสำคัญ(49) วัฒนธรรมไทย(37) ปฏิบัติตามกติกา(34) เคารพผู้อื่น(29) จัดการอารมณ์/สงบ(24)
    activityIds: A(49, 37, 34, 29, 24), participants: {},
  },
  {
    id: 'preset_visakha_2569', name: 'วันวิสาขบูชา 2569', date: '2026-06-01',
    type: 'national', scope: 'all',
    description: 'กิจกรรมเรียนรู้ประวัติวันวิสาขบูชา และปฏิบัติตนเป็นพุทธศาสนิกชนที่ดี',
    // ร่วมกิจกรรมวันสำคัญ(49) วัฒนธรรมไทย(37) กติกา(34) เล่าเรื่องประวัติ(38) เคารพผู้อื่น(29)
    activityIds: A(49, 37, 34, 38, 29), participants: {},
  },
  {
    id: 'preset_khao_phansa_2569', name: 'วันเข้าพรรษา 2569', date: '2026-07-29',
    type: 'national', scope: 'all',
    description: 'กิจกรรมถวายเทียนพรรษาและปลูกฝังค่านิยมทางพุทธศาสนา',
    // ร่วมกิจกรรมวันสำคัญ(49) วัฒนธรรมไทย(37) กติกา(34) ตกแต่งเทียน-ศิลปะ(44) ใช้ซ้ำ/ประหยัด(46)
    activityIds: A(49, 37, 34, 44, 46), participants: {},
  },
  {
    id: 'preset_mothersday_2569', name: 'วันแม่แห่งชาติ 2569', date: '2026-08-12',
    type: 'national', scope: 'all',
    description: 'กิจกรรมวันแม่ ทำการ์ดอวยพร แสดงความกตัญญูต่อแม่',
    // ไหว้-ขอบคุณ(49) อารมณ์ความรัก(24) การ์ด-ศิลปะ(44) เขียนตามแบบ(12) เขียนชื่อ(41) กล่าวคำขอบคุณ(22)
    activityIds: A(49, 24, 44, 12, 41, 22), participants: {},
  },
  {
    id: 'preset_loykrathong_2569', name: 'วันลอยกระทง 2569', date: '2026-11-24',
    type: 'national', scope: 'all',
    description: 'กิจกรรมลอยกระทง ประดิษฐ์กระทงจากวัสดุธรรมชาติ เรียนรู้ประเพณีไทย',
    // ประเพณีไทย(37) ดูแลสิ่งแวดล้อม(36) วัสดุธรรมชาติ/ใช้ซ้ำ(46) ประดิษฐ์กระทง(44) ใช้กรรไกร(13) ปลอดภัย/กติกา(34)
    activityIds: A(37, 36, 46, 44, 13, 34), participants: {},
  },
  {
    id: 'preset_fathersday_2569', name: 'วันพ่อแห่งชาติ 2569', date: '2026-12-05',
    type: 'national', scope: 'all',
    description: 'กิจกรรมวันพ่อ ทำของขวัญและแสดงความกตัญญูต่อพ่อ',
    // ไหว้-ขอบคุณ(49) อารมณ์ความรัก(24) การ์ด-ศิลปะ(44) เขียนตามแบบ(12) เขียนชื่อ(41) กล่าวคำขอบคุณ(22)
    activityIds: A(49, 24, 44, 12, 41, 22), participants: {},
  },

  // ── ปี 2570 (ม.ค.–มี.ค.) ────────────────────────────────────────────────
  {
    id: 'preset_newyear_2570', name: 'วันขึ้นปีใหม่ 2570', date: '2027-01-01',
    type: 'national', scope: 'all',
    description: 'กิจกรรมต้อนรับปีใหม่ อวยพรครูและเพื่อน ทำความดีเริ่มต้นปี',
    // อวยพร-ขอบคุณ(49) เพื่อนรัก(29) ความสุข(24) การ์ดอวยพร(44) สนทนา(39) ทำงานกลุ่ม(28)
    activityIds: A(49, 29, 24, 44, 39, 28), participants: {},
  },
  {
    id: 'preset_childrensday_2570', name: 'วันเด็กแห่งชาติ 2570', date: '2027-01-09',
    type: 'school', scope: 'all',
    description: 'กิจกรรมวันเด็ก เกมและการแสดง ส่งเสริมความสนุกสนานและการเล่นร่วมกัน (เสาร์ที่ 2 ของเดือนมกราคม)',
    // เล่นอิสระ/ความสุข(26) เกมทีม(32) เต้น(17) วิ่ง(9) รับ-โยนบอล(10) เล่นสมมติ(45)
    activityIds: A(26, 32, 17, 9, 10, 45), participants: {},
  },
  {
    id: 'preset_teachersday_2570', name: 'วันครู 2570', date: '2027-01-16',
    type: 'national', scope: 'all',
    description: 'กิจกรรมวันครู แสดงความกตัญญูต่อครู มอบการ์ดและกล่าวคำขอบคุณ',
    // ขอบคุณ-ไหว้(49) มารยาทไทย(37) กล้าแสดงออก(22) การ์ด-ศิลปะ(44) เขียนชื่อ(41) สนทนากับครู(39)
    activityIds: A(49, 37, 22, 44, 41, 39), participants: {},
  },

  // ── โครงการ/กิจกรรมพิเศษ ─────────────────────────────────────────────────
  {
    id: 'preset_garden_2569', name: 'โครงการปลูกผักสวนครัว', date: '2026-08-14',
    type: 'project', scope: 'all',
    description: 'โครงการเกษตรพอเพียง เรียนรู้การปลูกและดูแลต้นไม้ ฝึกความรับผิดชอบ',
    // ดูแลต้นไม้(36) สังเกต-ทดลอง(43) อาสาช่วยงาน(33) ประหยัด/ใช้ซ้ำ(46) นับจำนวน(47) รับผิดชอบพื้นที่ส่วนรวม(31)
    activityIds: A(36, 43, 33, 46, 47, 31), participants: {},
  },
  {
    id: 'preset_science_2569', name: 'กิจกรรมวิทยาศาสตร์สนุก', date: '2026-09-04',
    type: 'project', scope: 'all',
    description: 'การทดลองวิทยาศาสตร์ง่ายๆ ส่งเสริมความคิดสร้างสรรค์และการตั้งคำถาม',
    // นักวิทยาศาสตร์น้อย(43) ทดลองสนุก(27) เกมคิด(42) สนทนา-สรุปผล(39) ทำงานกลุ่ม(28) นับ/วัด(47)
    activityIds: A(43, 27, 42, 39, 28, 47), participants: {},
  },
  {
    id: 'preset_reading_2569', name: 'โครงการรักการอ่าน', date: '2026-08-01',
    type: 'project', scope: 'all',
    description: 'กิจกรรมนิทานและห้องสมุด ส่งเสริมนิสัยรักการอ่านตั้งแต่ปฐมวัย',
    // ชวนอ่าน(40) เล่านิทาน(38) เขียนตามใจ(41) สนทนา(39) นิทานเกี่ยวกับอารมณ์(25)
    activityIds: A(40, 38, 41, 39, 25), participants: {},
  },
];

const PRESET_ACTIVITY_BY_ID = Object.fromEntries(PRESET_EVENTS.map(e => [e.id, e.activityIds]));

function todayISO() { return new Date().toISOString().split('T')[0]; }

const blankForm = (type = 'school') => ({
  name: '', date: todayISO(), type, scope: 'all',
  description: '', activityIds: EVENT_TYPE_DEFAULT_ACTIVITIES[type] ?? [],
});

// รหัสกิจกรรมหลักสูตร 2568 ทั้งหมด (49 ข้อ) → ชื่อกิจกรรม/ตัวบ่งชี้ — ใช้ตรวจรหัสที่เชื่อมโยงและแสดงชื่อแทนรหัสดิบ
const ACT68 = (() => {
  const m = {};
  INDICATORS_DATA_68.forEach(d => d.standards.forEach(st => st.indicators.forEach(ind => ind.items.forEach(it => it.activities.forEach(a => {
    m[`${d.id}__${st.id}__${ind.id}__${it.id}__${a.no}`] = { label: a.label, indCode: ind.id, domain: d.id };
  })))));
  return m;
})();

// ── Indicator selector sub-component ─────────────────────────────────────────
function IndicatorSelector({ assessmentTopics, indicators, activities, linked, onChange }) {
  const [topic,     setTopic]     = useState('');
  const [indicator, setIndicator] = useState('');

  const topicInds  = useMemo(() => indicators.filter(i => i.domainId === topic), [indicators, topic]);
  const indActs    = useMemo(() => activities.filter(a => a.indicatorId === indicator), [activities, indicator]);

  function addActivity(actId) {
    if (!linked.includes(actId)) onChange([...linked, actId]);
  }
  function removeActivity(actId) {
    onChange(linked.filter(id => id !== actId));
  }

  // Build label from actId for display
  function actLabel(actId) {
    const act = activities.find(a => a.id === actId);
    if (!act) {
      const a68 = ACT68[actId];
      return a68 ? `${a68.indCode} — ${a68.label}` : `⚠️ กิจกรรมเดิมที่ไม่มีในหลักสูตร 2568 (${actId.split('__').pop()})`;
    }
    const ind = indicators.find(i => i.id === act.indicatorId);
    const dom = assessmentTopics.find(t => t.id === ind?.domainId);
    return `[${dom?.label ?? '?'}] ${ind?.indicatorCode ?? '?'} — ${act.label}`;
  }

  return (
    <div style={{ marginTop: '.5rem' }}>
      {/* Linked tags */}
      {linked.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem', marginBottom: '.6rem' }}>
          {linked.map(id => (
            <span key={id} style={{
              display: 'inline-flex', alignItems: 'center', gap: '.3rem',
              background: '#ede9fe', color: '#6d28d9', border: '1px solid #c4b5fd',
              borderRadius: '8px', padding: '.2rem .55rem', fontSize: '.75rem', fontWeight: 600,
            }}>
              {actLabel(id)}
              <button type="button" onClick={() => removeActivity(id)} style={{
                background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                color: '#7c3aed', fontSize: '.8rem', lineHeight: 1,
              }}>×</button>
            </span>
          ))}
        </div>
      )}

      {/* Picker chain */}
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={topic} onChange={e => { setTopic(e.target.value); setIndicator(''); }}
          style={{ padding: '.3rem .5rem', borderRadius: '7px', border: '1.5px solid #d1d5db', fontSize: '.8rem', fontFamily: 'inherit' }}>
          <option value="">— เลือกด้าน —</option>
          {assessmentTopics.map(t => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>

        {topic && (
          <select value={indicator} onChange={e => setIndicator(e.target.value)}
            style={{ padding: '.3rem .5rem', borderRadius: '7px', border: '1.5px solid #d1d5db', fontSize: '.8rem', fontFamily: 'inherit', maxWidth: '200px' }}>
            <option value="">— เลือกตัวบ่งชี้ —</option>
            {topicInds.map(i => (
              <option key={i.id} value={i.id}>{i.indicatorCode} {i.label}</option>
            ))}
          </select>
        )}

        {indicator && (
          <select value="" onChange={e => { if (e.target.value) addActivity(e.target.value); }}
            style={{ padding: '.3rem .5rem', borderRadius: '7px', border: '1.5px solid #d1d5db', fontSize: '.8rem', fontFamily: 'inherit', maxWidth: '240px' }}>
            <option value="">+ เลือกกิจกรรม</option>
            {indActs.filter(a => !linked.includes(a.id)).map(a => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

// ── Participation grid sub-component ─────────────────────────────────────────
function ParticipationGrid({ scopeStudents, participants, onToggle, onToggleAll }) {
  const allIn = scopeStudents.length > 0 && scopeStudents.every(s => participants[String(s.id)] === true);
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.5rem' }}>
        <span style={{ fontSize: '.78rem', fontWeight: 700, color: '#374151' }}>นักเรียนที่เข้าร่วม</span>
        <button type="button" onClick={() => onToggleAll(!allIn)} style={{
          padding: '.18rem .6rem', borderRadius: '7px', fontSize: '.72rem', fontWeight: 700,
          background: allIn ? '#fee2e2' : '#d1fae5', color: allIn ? '#991b1b' : '#065f46',
          border: 'none', cursor: 'pointer', fontFamily: 'inherit',
        }}>
          {allIn ? '✗ ยกเลิกทั้งหมด' : '✓ เลือกทั้งหมด'}
        </button>
        <span style={{ fontSize: '.72rem', color: '#9ca3af' }}>
          {scopeStudents.filter(s => participants[String(s.id)] === true).length}/{scopeStudents.length} คน
        </span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
        {scopeStudents.map(s => {
          const joined = participants[String(s.id)] === true;
          return (
            <button key={s.id} type="button" onClick={() => onToggle(String(s.id))} style={{
              padding: '.25rem .6rem', borderRadius: '8px', cursor: 'pointer', fontFamily: 'inherit',
              border: `1.5px solid ${joined ? '#059669' : '#d1d5db'}`,
              background: joined ? '#d1fae5' : '#f9fafb',
              color: joined ? '#065f46' : '#9ca3af',
              fontWeight: joined ? 700 : 500, fontSize: '.8rem',
              transition: 'all .12s',
            }}>
              {joined ? '✓ ' : ''}{s.name}
            </button>
          );
        })}
        {scopeStudents.length === 0 && (
          <span style={{ fontSize: '.8rem', color: '#9ca3af' }}>— ไม่มีนักเรียนในขอบเขตนี้ —</span>
        )}
      </div>
    </div>
  );
}

// ── Event form modal ──────────────────────────────────────────────────────────
function EventModal({ event, allClassNames, students, assessmentTopics, indicators, activities, onSave, onClose }) {
  const { isInTerm } = useTermRange();
  const [form, setForm] = useState(() => event
    ? { name: event.name, date: event.date, type: event.type, scope: event.scope,
        description: event.description ?? '', activityIds: event.activityIds ?? [] }
    : blankForm('school')
  );
  const [participants, setParticipants] = useState(() => event?.participants ?? {});

  const scopeStudents = useMemo(() => {
    const base = students.filter(s => !s.name.startsWith('(ว่าง)'));
    if (form.scope === 'all') return base.sort((a, b) => compareClassNames(a.className, b.className) || (a.name ?? '').localeCompare(b.name ?? '', 'th'));
    return base.filter(s => s.className === form.scope).sort(compareStudents);
  }, [students, form.scope]);

  function handleSave() {
    if (!form.name.trim()) { alert('กรุณากรอกชื่อกิจกรรม'); return; }
    if (!form.date)         { alert('กรุณาเลือกวันที่');       return; }
    if (!isInTerm(form.date)) { alert(OUT_OF_TERM_MSG); return; } // นอกช่วงเปิด–ปิดเรียน
    onSave({ ...form, participants });
  }

  function toggleParticipant(sid) {
    setParticipants(prev => ({ ...prev, [sid]: !prev[sid] }));
  }
  function toggleAll(val) {
    const next = {};
    scopeStudents.forEach(s => { next[String(s.id)] = val; });
    setParticipants(next);
  }

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={event ? '✏️ แก้ไขกิจกรรม' : '➕ เพิ่มกิจกรรมวันสำคัญ'}
      size="lg"
      footer={
        <>
          <ModalCancelBtn onClick={onClose} />
          <ModalConfirmBtn onClick={handleSave} label="💾 บันทึก" color="#7c3aed" />
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Row 1: name + date */}
        <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 220px' }}>
            <label style={{ fontSize: '.78rem', fontWeight: 700, color: '#374151', display: 'block', marginBottom: '.3rem' }}>ชื่อกิจกรรม *</label>
            <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              placeholder="เช่น วันไหว้ครู 2569"
              style={{ width: '100%', padding: '.42rem .65rem', borderRadius: '8px', border: '1.5px solid #d1d5db', fontFamily: 'inherit', fontSize: '.88rem', boxSizing: 'border-box' }} />
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label style={{ fontSize: '.78rem', fontWeight: 700, color: '#374151', display: 'block', marginBottom: '.3rem' }}>วันที่จัดกิจกรรม *</label>
            <input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
              style={{ width: '100%', padding: '.42rem .65rem', borderRadius: '8px', border: '1.5px solid #d1d5db', fontFamily: 'inherit', fontSize: '.88rem', boxSizing: 'border-box' }} />
          </div>
        </div>

        {/* Row 2: type + scope */}
        <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label style={{ fontSize: '.78rem', fontWeight: 700, color: '#374151', display: 'block', marginBottom: '.3rem' }}>ประเภทกิจกรรม</label>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
              {Object.entries(EVENT_TYPES).map(([k, meta]) => (
                <button key={k} type="button" onClick={() => setForm(p => ({
                  ...p,
                  type: k,
                  // Auto-swap defaults when creating new event (not editing)
                  activityIds: event ? p.activityIds : (EVENT_TYPE_DEFAULT_ACTIVITIES[k] ?? []),
                }))} style={{
                  padding: '.25rem .7rem', borderRadius: '8px', cursor: 'pointer', fontFamily: 'inherit',
                  border: `2px solid ${form.type === k ? meta.color : '#e5e7eb'}`,
                  background: form.type === k ? meta.bg : 'white',
                  color: form.type === k ? meta.color : '#6b7280',
                  fontWeight: 700, fontSize: '.78rem',
                }}>{meta.label}</button>
              ))}
            </div>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label style={{ fontSize: '.78rem', fontWeight: 700, color: '#374151', display: 'block', marginBottom: '.3rem' }}>ห้องที่เข้าร่วม</label>
            <select value={form.scope} onChange={e => setForm(p => ({ ...p, scope: e.target.value }))}
              style={{ padding: '.4rem .6rem', borderRadius: '8px', border: '1.5px solid #d1d5db', fontFamily: 'inherit', fontSize: '.85rem', width: '100%' }}>
              <option value="all">ทุกห้องเรียน</option>
              {allClassNames.map(cn => <option key={cn} value={cn}>{cn}</option>)}
            </select>
          </div>
        </div>

        {/* Description */}
        <div>
          <label style={{ fontSize: '.78rem', fontWeight: 700, color: '#374151', display: 'block', marginBottom: '.3rem' }}>รายละเอียด (ไม่บังคับ)</label>
          <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
            rows={2} placeholder="อธิบายกิจกรรม วัตถุประสงค์ ฯลฯ"
            style={{ width: '100%', padding: '.4rem .65rem', borderRadius: '8px', border: '1.5px solid #d1d5db', fontFamily: 'inherit', fontSize: '.85rem', resize: 'vertical', boxSizing: 'border-box' }} />
        </div>

        {/* Indicator linking */}
        <div style={{ background: '#faf5ff', border: '1.5px solid #e9d5ff', borderRadius: '12px', padding: '.8rem 1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.5rem' }}>
            <span style={{ fontSize: '.78rem', fontWeight: 800, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '.04em' }}>
              🔗 เชื่อมโยงตัวบ่งชี้พัฒนาการ
            </span>
            {!event && (
              <span style={{
                fontSize: '.68rem', fontWeight: 700, color: '#6d28d9',
                background: '#ede9fe', border: '1px solid #c4b5fd',
                borderRadius: '6px', padding: '.1rem .45rem',
              }}>✨ เติมอัตโนมัติตามประเภท</span>
            )}
          </div>
          <IndicatorSelector
            assessmentTopics={assessmentTopics}
            indicators={indicators}
            activities={activities}
            linked={form.activityIds}
            onChange={ids => setForm(p => ({ ...p, activityIds: ids }))}
          />
          {form.activityIds.length === 0 && (
            <p style={{ fontSize: '.75rem', color: '#9ca3af', margin: '.4rem 0 0' }}>เลือกตัวบ่งชี้เพื่อให้ระบบเสนอคะแนนอัตโนมัติในหน้าประเมิน</p>
          )}
        </div>

        {/* Participation */}
        <div style={{ background: '#f0fdf4', border: '1.5px solid #bbf7d0', borderRadius: '12px', padding: '.8rem 1rem' }}>
          <div style={{ fontSize: '.78rem', fontWeight: 800, color: '#065f46', marginBottom: '.6rem', textTransform: 'uppercase', letterSpacing: '.04em' }}>
            👤 รายชื่อผู้เข้าร่วมกิจกรรม
          </div>
          <ParticipationGrid
            scopeStudents={scopeStudents}
            participants={participants}
            onToggle={toggleParticipant}
            onToggleAll={toggleAll}
          />
        </div>
      </div>
    </Modal>
  );
}

// ── ParticipantModal ──────────────────────────────────────────────────────────
function ParticipantModal({ event, students, isTeacher, teacherClassFilter, allClassNames, onSave, onClose }) {
  const { isInTerm } = useTermRange();
  // All students in this event's scope (across all classes)
  const scopeStudents = students.filter(s =>
    !s.name.startsWith('(ว่าง)') &&
    (event.scope === 'all' || s.className === event.scope)
  ).sort((a, b) => {
    return compareByClassThenCode(a, b);
  });

  // Which class tabs to show
  const scopeClasses = event.scope === 'all' ? allClassNames : [event.scope];
  // Teacher: lock to their own class only
  const visibleClasses = isTeacher && teacherClassFilter
    ? (scopeClasses.includes(teacherClassFilter) ? [teacherClassFilter] : [])
    : scopeClasses;

  // วันที่บันทึกผู้เข้าร่วม: ค่าเริ่มต้น = วันที่ที่บันทึกไว้ครั้งก่อน หรือวันที่ของกิจกรรม — เลือกเองได้
  const [recordDate, setRecordDate] = useState(event.participantsDate || event.date || '');

  // Show class tabs when admin AND multiple classes
  const multiClass = !isTeacher && visibleClasses.length > 1;
  const [activeClass, setActiveClass] = useState(visibleClasses[0] ?? '');

  // selected tracks ALL scope students so switching tabs doesn't lose data
  const [selected, setSelected] = useState(() => {
    const init = {};
    scopeStudents.forEach(s => { init[s.id] = event.participants?.[s.id] === true; });
    return init;
  });

  // Students shown in the list right now
  const visibleStudents = multiClass
    ? scopeStudents.filter(s => s.className === activeClass)
    : isTeacher
      ? scopeStudents.filter(s => s.className === teacherClassFilter)
      : scopeStudents;

  const totalCount   = scopeStudents.filter(s => selected[s.id]).length;
  const visibleCount = visibleStudents.filter(s => selected[s.id]).length;

  const toggle         = (id) => setSelected(prev => ({ ...prev, [id]: !prev[id] }));
  const selectVisible  = () => setSelected(prev => { const n = { ...prev }; visibleStudents.forEach(s => { n[s.id] = true;  }); return n; });
  const clearVisible   = () => setSelected(prev => { const n = { ...prev }; visibleStudents.forEach(s => { n[s.id] = false; }); return n; });
  // ทั้งโรงเรียน (ทุกห้องในขอบเขตกิจกรรม) — ข้ามนักเรียนสถานะ "นอกระบบ" เช่น เด็กทดสอบ
  const selectAllSchool = () => setSelected(prev => { const n = { ...prev }; scopeStudents.forEach(s => { if ((s.status ?? 'ปกติ') !== 'นอกระบบ') n[s.id] = true; }); return n; });
  const clearAllSchool  = () => setSelected(prev => { const n = { ...prev }; scopeStudents.forEach(s => { n[s.id] = false; }); return n; });

  const handleSave = () => {
    if (!recordDate) { alert('กรุณาเลือกวันที่บันทึก'); return; }
    if (!isInTerm(recordDate)) { alert(OUT_OF_TERM_MSG); return; } // นอกช่วงเปิด–ปิดเรียน
    const participants = {};
    scopeStudents.forEach(s => { participants[s.id] = selected[s.id] === true; });
    onSave(participants, recordDate);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="👥 บันทึกผู้เข้าร่วม"
      subtitle={event.name}
      size="md"
      footer={(
        <>
          <ModalCancelBtn onClick={onClose} />
          <ModalConfirmBtn onClick={handleSave} label={`💾 บันทึก (${totalCount} คน)`} color="#059669" />
        </>
      )}
    >
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.75rem', flexWrap: 'wrap' }}>
          <label htmlFor="participant-record-date" style={{ fontSize: '.78rem', fontWeight: 700, color: '#374151' }}>📅 วันที่บันทึก</label>
          <input id="participant-record-date" type="date" value={recordDate}
            onChange={e => setRecordDate(e.target.value)}
            style={{ padding: '.3rem .5rem', borderRadius: '8px', border: '1.5px solid #e5e7eb', fontFamily: 'inherit', fontSize: '.82rem', color: '#1e293b' }} />
          {event.date && recordDate !== event.date && (
            <button type="button" onClick={() => setRecordDate(event.date)} style={{
              padding: '.25rem .55rem', borderRadius: '8px', border: '1.5px solid #e5e7eb', background: 'white',
              color: '#6b7280', fontFamily: 'inherit', fontWeight: 700, fontSize: '.72rem', cursor: 'pointer',
            }}>↩ ใช้วันที่กิจกรรม</button>
          )}
        </div>

      {/* ── Admin: Class tab strip ─────────────────────── */}
      {multiClass && (
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: '.35rem', flexShrink: 0, marginBottom: '.75rem',
        }}>
          {visibleClasses.map(cls => {
            const clsStudents = scopeStudents.filter(s => s.className === cls);
            const clsCount    = clsStudents.filter(s => selected[s.id]).length;
            const isActive    = activeClass === cls;
            return (
              <button key={cls} type="button" onClick={() => setActiveClass(cls)} style={{
                flexShrink: 0, padding: '.3rem .75rem', borderRadius: '9px', fontFamily: 'inherit',
                fontWeight: 700, fontSize: '.78rem', cursor: 'pointer', whiteSpace: 'nowrap',
                border: `1.5px solid ${isActive ? '#059669' : '#e5e7eb'}`,
                background: isActive ? '#f0fdf4' : 'white',
                color: isActive ? '#059669' : '#6b7280',
              }}>
                {cls}
                <span style={{
                  marginLeft: '.35rem', fontSize: '.7rem', fontWeight: 800,
                  color: clsCount === clsStudents.length && clsCount > 0 ? '#059669' : '#9ca3af',
                }}>
                  {clsCount}/{clsStudents.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Bulk actions: ทั้งโรงเรียน (เฉพาะแอดมินที่เห็นหลายห้อง) ── */}
      {multiClass && (
        <div style={{ display: 'flex', gap: '.5rem', marginBottom: '.4rem' }}>
          <button type="button" onClick={selectAllSchool} style={{
            flex: 1, padding: '.4rem', borderRadius: '8px', border: '1.5px solid #059669',
            background: '#059669', color: 'white', fontFamily: 'inherit', fontWeight: 800, fontSize: '.78rem', cursor: 'pointer',
          }}>
            ✅ เลือกทั้งโรงเรียน
          </button>
          <button type="button" onClick={clearAllSchool} style={{
            flex: 1, padding: '.4rem', borderRadius: '8px', border: '1.5px solid #e5e7eb',
            background: 'white', color: '#6b7280', fontFamily: 'inherit', fontWeight: 700, fontSize: '.78rem', cursor: 'pointer',
          }}>
            ⬜ ล้างทั้งโรงเรียน
          </button>
        </div>
      )}

      {/* ── Bulk actions (scope = current visible) ─────── */}
      <div style={{ display: 'flex', gap: '.5rem', marginBottom: '.55rem' }}>
        <button type="button" onClick={selectVisible} style={{
          flex: 1, padding: '.32rem', borderRadius: '8px', border: '1.5px solid #bbf7d0',
          background: '#f0fdf4', color: '#059669', fontFamily: 'inherit', fontWeight: 700, fontSize: '.78rem', cursor: 'pointer',
        }}>
          ✅ เลือกทั้งหมด{multiClass ? ` (${activeClass})` : ''}
        </button>
        <button type="button" onClick={clearVisible} style={{
          flex: 1, padding: '.32rem', borderRadius: '8px', border: '1.5px solid #e5e7eb',
          background: '#f9fafb', color: '#6b7280', fontFamily: 'inherit', fontWeight: 700, fontSize: '.78rem', cursor: 'pointer',
        }}>
          ⬜ ล้างทั้งหมด{multiClass ? ` (${activeClass})` : ''}
        </button>
      </div>

      {/* ── Count badge ───────────────────────────────── */}
      <div style={{ display: 'flex', gap: '.75rem', alignItems: 'center', marginBottom: '.5rem' }}>
        <span style={{ fontSize: '.78rem', color: '#7c3aed', fontWeight: 700 }}>
          {multiClass
            ? `ห้องนี้: ${visibleCount}/${visibleStudents.length} คน`
            : `เลือกแล้ว: ${totalCount}/${scopeStudents.length} คน`}
        </span>
        {multiClass && (
          <span style={{ fontSize: '.75rem', color: '#9ca3af', fontWeight: 600 }}>
            รวมทุกห้อง: {totalCount}/{scopeStudents.length} คน
          </span>
        )}
      </div>

      {/* ── Student list ──────────────────────────────── */}
      <div style={{ maxHeight: '42vh', overflowY: 'auto', border: '1.5px solid #f3f4f6', borderRadius: '10px', padding: '.25rem' }}>
        {visibleStudents.map(s => (
          <label key={s.id} style={{
            display: 'flex', alignItems: 'center', gap: '.65rem',
            padding: '.42rem .6rem', borderRadius: '8px', cursor: 'pointer', userSelect: 'none',
            background: selected[s.id] ? '#f0fdf4' : 'transparent',
            transition: 'background .12s',
          }}>
            <input
              type="checkbox"
              checked={!!selected[s.id]}
              onChange={() => toggle(s.id)}
              style={{ accentColor: '#059669', width: '16px', height: '16px', cursor: 'pointer', flexShrink: 0 }}
            />
            <span style={{ fontSize: '.85rem', color: '#1e293b', flex: 1 }}>{s.name}</span>
          </label>
        ))}
        {visibleStudents.length === 0 && (
          <div style={{ padding: '1.5rem', textAlign: 'center', color: '#9ca3af', fontSize: '.85rem' }}>
            {isTeacher ? 'ไม่มีนักเรียนในห้องที่ดูแล' : 'ไม่พบนักเรียน'}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function SpecialEventTab({ teacherClassFilter }) {
  const { isInTerm } = useTermRange();
  const {
    specialEvents, setSpecialEvents,
    students, allClassNames,
    assessmentTopics, indicators, activities,
    role,
  } = useApp();

  const isTeacher = role === 'teacher';

  // ย้ายข้อมูลเดิม: กิจกรรมที่บันทึกไว้ด้วยรหัสชุดเก่า (qa-4, std-5 ฯลฯ ซึ่งไม่มีในหลักสูตร 2568) → ตัดรหัสที่ไม่มีอยู่จริงออก
  // ถ้าไม่เหลือรหัสที่ใช้ได้เลย ใช้ค่าเริ่มต้นชุด 2568 ตามประเภทกิจกรรม (ทำซ้ำได้ ไม่เปลี่ยนอะไรถ้าถูกต้องแล้ว)
  useEffect(() => {
    if (!specialEvents || (role !== 'admin' && role !== 'teacher')) return;
    let changed = false;
    const next = {};
    Object.entries(specialEvents).forEach(([k, ev]) => {
      const ids = ev?.activityIds ?? [];
      // วันสำคัญสำเร็จรูปที่ยังใช้ตัวบ่งชี้ "ค่าเริ่มต้นตามประเภท" (ครูไม่ได้แก้เอง) → ใช้ชุดตัวบ่งชี้เฉพาะของวันนั้น
      const presetIds = PRESET_ACTIVITY_BY_ID[ev?.id ?? k];
      const typeDef = EVENT_TYPE_DEFAULT_ACTIVITIES[ev?.type] ?? [];
      if (presetIds && ids.length === typeDef.length && typeDef.every(x => ids.includes(x))) {
        changed = true;
        next[k] = { ...ev, activityIds: presetIds };
        return;
      }
      const kept = ids.filter(id => ACT68[id]);
      if (kept.length === ids.length) { next[k] = ev; return; }
      changed = true;
      next[k] = { ...ev, activityIds: kept.length ? kept : (EVENT_TYPE_DEFAULT_ACTIVITIES[ev.type] ?? []) };
    });
    if (changed) setSpecialEvents(next);
  }, [specialEvents, role, setSpecialEvents]);

  // Filters
  const [search,     setSearch]     = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterClass, setFilterClass] = useState(teacherClassFilter ?? '');

  // Modals
  const [addModal,          setAddModal]          = useState(false);
  const [editId,            setEditId]            = useState(null);
  const [deleteId,          setDeleteId]          = useState(null);
  const [participantModalId, setParticipantModalId] = useState(null);

  // Sorted + filtered events
  const eventList = useMemo(() => {
    return Object.entries(specialEvents)
      .map(([key, ev]) => ev.id ? ev : { ...ev, id: key }) // รองรับข้อมูลเก่าที่ไม่มี id ใน object
      .filter(ev => {
        if (search && !ev.name.toLowerCase().includes(search.toLowerCase())) return false;
        if (filterType && ev.type !== filterType) return false;
        if (filterClass && ev.scope !== 'all' && ev.scope !== filterClass) return false;
        // teacher sees only events that include their class
        if (isTeacher && teacherClassFilter) {
          if (ev.scope !== 'all' && ev.scope !== teacherClassFilter) return false;
        }
        return true;
      })
      .sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')) || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'th'));
  }, [specialEvents, search, filterType, filterClass, isTeacher, teacherClassFilter]);

  const handleSave = useCallback((formData, existingId) => {
    if (!isInTerm(formData?.date)) { alert(OUT_OF_TERM_MSG); return; } // นอกช่วงเปิด–ปิดเรียน
    const id   = existingId ?? `ev_${Date.now()}`;
    setSpecialEvents(prev => ({
      ...prev,
      [id]: { ...formData, id },
    }));
    setAddModal(false);
    setEditId(null);
  }, [setSpecialEvents, isInTerm]);

  const handleDelete = useCallback((id) => {
    setSpecialEvents(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setDeleteId(null);
  }, [setSpecialEvents]);

  const editEvent = editId ? specialEvents[editId] : null;

  // Import preset events (skip any that already exist by id)
  const handleImportPresets = useCallback(() => {
    const existing = Object.keys(specialEvents);
    const toAdd = PRESET_EVENTS.filter(ev => !existing.includes(ev.id));
    if (toAdd.length === 0) {
      alert('นำเข้าแล้วทั้งหมด ไม่มีกิจกรรมตัวอย่างใหม่ที่ต้องเพิ่ม');
      return;
    }
    const batch = {};
    toAdd.forEach(ev => { batch[ev.id] = ev; });
    setSpecialEvents(prev => ({ ...prev, ...batch }));
  }, [specialEvents, setSpecialEvents]);

  // Stat helpers
  function participantCount(ev) {
    return Object.values(ev.participants ?? {}).filter(v => v === true).length;
  }
  function scopeStudentCount(ev) {
    if (ev.scope === 'all') return students.filter(s => !s.name.startsWith('(ว่าง)')).length;
    return students.filter(s => s.className === ev.scope && !s.name.startsWith('(ว่าง)')).length;
  }

  const availableClasses = isTeacher && teacherClassFilter ? [teacherClassFilter] : allClassNames;

  return (
    <div {...ui('animate-fade')}>
      {/* Page header */}
      <div {...ui('page-header')}>
        <h2>🎉 กิจกรรมวันสำคัญ</h2>
        <div style={{ display: 'flex', gap: '.5rem' }}>
          {!isTeacher && (
            <button type="button" {...ui('btn btn-secondary')} onClick={handleImportPresets}
              title="นำเข้ากิจกรรมตัวอย่างปีการศึกษา 2569 (13 กิจกรรม)">
              📋 นำเข้าตัวอย่าง 2569
            </button>
          )}
          <button type="button" {...ui('btn btn-primary')} onClick={() => setAddModal(true)}>
            ➕ เพิ่มกิจกรรม
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div {...ui('glass-card', { padding: '.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center' })}>
        <input
          placeholder="🔍 ค้นหาชื่อกิจกรรม"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ padding: '.38rem .75rem', borderRadius: '9px', border: '1.5px solid #e5e7eb', fontFamily: 'inherit', fontSize: '.85rem', minWidth: '180px' }}
        />

        {/* Type filter */}
        <div style={{ display: 'flex', gap: '.3rem' }}>
          <button type="button" onClick={() => setFilterType('')} style={{
            padding: '.28rem .7rem', borderRadius: '8px', border: `1.5px solid ${filterType === '' ? '#7c3aed' : '#e5e7eb'}`,
            background: filterType === '' ? '#ede9fe' : 'white', color: filterType === '' ? '#7c3aed' : '#6b7280',
            fontWeight: 700, fontSize: '.78rem', cursor: 'pointer', fontFamily: 'inherit',
          }}>ทั้งหมด</button>
          {Object.entries(EVENT_TYPES).map(([k, meta]) => (
            <button key={k} type="button" onClick={() => setFilterType(filterType === k ? '' : k)} style={{
              padding: '.28rem .7rem', borderRadius: '8px', border: `1.5px solid ${filterType === k ? meta.color : '#e5e7eb'}`,
              background: filterType === k ? meta.bg : 'white', color: filterType === k ? meta.color : '#6b7280',
              fontWeight: 700, fontSize: '.78rem', cursor: 'pointer', fontFamily: 'inherit',
            }}>{meta.label}</button>
          ))}
        </div>

        {/* Class filter (admin only) */}
        {!isTeacher && (
          <select value={filterClass} onChange={e => setFilterClass(e.target.value)}
            style={{ padding: '.35rem .6rem', borderRadius: '8px', border: '1.5px solid #e5e7eb', fontFamily: 'inherit', fontSize: '.82rem' }}>
            <option value="">ทุกห้อง</option>
            {allClassNames.map(cn => <option key={cn} value={cn}>{cn}</option>)}
          </select>
        )}

        <span style={{ marginLeft: 'auto', fontSize: '.78rem', color: '#9ca3af' }}>
          {eventList.length} กิจกรรม
        </span>
      </div>

      {/* Event cards / table */}
      {eventList.length === 0 ? (
        <div {...ui('glass-card', { textAlign: 'center', padding: '3rem', color: '#9ca3af' })}>
          <div style={{ fontSize: '2.5rem', marginBottom: '.75rem' }}>🎉</div>
          <div style={{ fontWeight: 700, marginBottom: '.4rem', color: '#374151' }}>ยังไม่มีกิจกรรมวันสำคัญ</div>
          <div style={{ fontSize: '.85rem', marginBottom: '1.2rem' }}>กด "เพิ่มกิจกรรม" เพื่อเริ่มต้นบันทึก</div>
          {!isTeacher && (
            <button type="button" onClick={handleImportPresets} style={{
              padding: '.45rem 1.2rem', borderRadius: '10px', border: '1.5px solid #7c3aed',
              background: '#ede9fe', color: '#6d28d9', fontFamily: 'inherit',
              fontWeight: 700, fontSize: '.85rem', cursor: 'pointer',
            }}>
              📋 นำเข้ากิจกรรมตัวอย่างปีการศึกษา 2569 (13 กิจกรรม)
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
          {eventList.map(ev => {
            const meta  = EVENT_TYPES[ev.type] ?? EVENT_TYPES.school;
            const pct   = scopeStudentCount(ev) > 0
              ? Math.round(participantCount(ev) / scopeStudentCount(ev) * 100)
              : 0;

            return (
              <div key={ev.id} {...ui('glass-card', { padding: '1rem 1.2rem', display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' })}>
                {/* Date column */}
                <div style={{ minWidth: '72px', textAlign: 'center' }}>
                  <div style={{ fontSize: '.72rem', color: '#9ca3af', fontWeight: 600 }}>
                    {ev.date?.split('-')[0] ? `ปี ${Number(ev.date.split('-')[0]) + 543}` : ''}
                  </div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1e293b' }}>
                    {ev.date?.split('-')[2] ?? ''}
                  </div>
                  <div style={{ fontSize: '.72rem', color: '#6b7280', fontWeight: 600 }}>
                    {ev.date ? ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][Number(ev.date.split('-')[1]) - 1] : ''}
                  </div>
                </div>

                {/* Main info */}
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.3rem' }}>
                    <span style={{ fontWeight: 800, fontSize: '.95rem', color: '#1e293b' }}>{ev.name}</span>
                    <span style={{ fontSize: '.72rem', fontWeight: 700, padding: '.15rem .55rem', borderRadius: '999px', background: meta.bg, color: meta.color }}>
                      {meta.label}
                    </span>
                    <span style={{ fontSize: '.72rem', color: '#9ca3af', background: '#f3f4f6', padding: '.15rem .55rem', borderRadius: '999px' }}>
                      {ev.scope === 'all' ? 'ทุกห้อง' : ev.scope}
                    </span>
                  </div>
                  {ev.description && (
                    <div style={{ fontSize: '.8rem', color: '#6b7280', marginBottom: '.4rem' }}>{ev.description}</div>
                  )}

                  {/* Stats row */}
                  <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    {/* Participation bar */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                      <span style={{ fontSize: '.75rem', color: '#6b7280' }}>เข้าร่วม</span>
                      <div style={{ width: '80px', height: '6px', background: '#f3f4f6', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: pct >= 80 ? '#059669' : pct >= 60 ? '#d97706' : '#dc2626', borderRadius: '999px' }} />
                      </div>
                      <span style={{ fontSize: '.75rem', fontWeight: 700, color: pct >= 80 ? '#059669' : pct >= 60 ? '#d97706' : '#dc2626' }}>
                        {participantCount(ev)}/{scopeStudentCount(ev)} ({pct}%)
                      </span>
                    </div>
                    {/* Indicator count */}
                    {(ev.activityIds?.length ?? 0) > 0 && (
                      <span style={{ fontSize: '.75rem', background: '#ede9fe', color: '#7c3aed', padding: '.15rem .55rem', borderRadius: '999px', fontWeight: 700 }}>
                        🔗 {ev.activityIds.length} ตัวบ่งชี้
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: '.4rem', flexShrink: 0, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => setParticipantModalId(ev.id)} style={{
                    padding: '.3rem .75rem', borderRadius: '8px', border: '1.5px solid #bbf7d0',
                    background: '#f0fdf4', color: '#059669', fontFamily: 'inherit', fontWeight: 700, fontSize: '.78rem', cursor: 'pointer',
                  }}>👥 บันทึกผู้เข้าร่วม</button>
                  <button type="button" onClick={() => setEditId(ev.id)} style={{
                    padding: '.3rem .75rem', borderRadius: '8px', border: '1.5px solid #d1d5db',
                    background: 'white', color: '#374151', fontFamily: 'inherit', fontWeight: 700, fontSize: '.78rem', cursor: 'pointer',
                  }}>✏️ แก้ไข</button>
                  {!isTeacher && (
                    <button type="button" onClick={() => setDeleteId(ev.id)} style={{
                      padding: '.3rem .75rem', borderRadius: '8px', border: '1.5px solid #fecaca',
                      background: '#fff5f5', color: '#dc2626', fontFamily: 'inherit', fontWeight: 700, fontSize: '.78rem', cursor: 'pointer',
                    }}>🗑️</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Summary stats */}
      {eventList.length > 0 && (
        <div {...ui('glass-card', { marginTop: '1rem', padding: '.85rem 1.2rem', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' })}>
          {Object.entries(EVENT_TYPES).map(([k, meta]) => {
            const count = eventList.filter(ev => ev.type === k).length;
            if (count === 0) return null;
            return (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                <span style={{ fontSize: '.75rem', fontWeight: 700, color: meta.color, background: meta.bg, padding: '.15rem .55rem', borderRadius: '999px' }}>{meta.label}</span>
                <span style={{ fontSize: '.82rem', fontWeight: 800, color: '#374151' }}>{count}</span>
              </div>
            );
          })}
          <span style={{ fontSize: '.75rem', color: '#9ca3af', marginLeft: 'auto' }}>รวม {eventList.length} กิจกรรม</span>
        </div>
      )}

      {/* Add/Edit Modal */}
      {(addModal || editId) && (
        <EventModal
          event={editId ? editEvent : null}
          allClassNames={availableClasses}
          students={students}
          assessmentTopics={assessmentTopics}
          indicators={indicators}
          activities={activities}
          onSave={(formData) => handleSave(formData, editId ?? null)}
          onClose={() => { setAddModal(false); setEditId(null); }}
        />
      )}

      {/* Participant modal */}
      {participantModalId && specialEvents[participantModalId] && (
        <ParticipantModal
          event={specialEvents[participantModalId]}
          students={students}
          isTeacher={isTeacher}
          teacherClassFilter={teacherClassFilter}
          allClassNames={availableClasses}
          onSave={(participants, participantsDate) => {
            setSpecialEvents(prev => ({
              ...prev,
              [participantModalId]: { ...prev[participantModalId], participants, participantsDate },
            }));
            setParticipantModalId(null);
          }}
          onClose={() => setParticipantModalId(null)}
        />
      )}

      {/* Delete confirm */}
      <Modal
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        title="🗑️ ลบกิจกรรม?"
        size="sm"
        footer={(
          <>
            <ModalCancelBtn onClick={() => setDeleteId(null)} />
            <ModalConfirmBtn onClick={() => handleDelete(deleteId)} label="ลบ" color="#dc2626" />
          </>
        )}
      >
        <div style={{ fontSize: '.88rem', color: '#374151', textAlign: 'center', lineHeight: 1.6 }}>
          "{specialEvents[deleteId]?.name}"<br />ข้อมูลนี้จะถูกลบถาวร ไม่สามารถกู้คืนได้
        </div>
      </Modal>
    </div>
  );
}
