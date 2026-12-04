/**
 * reportHelpers.js
 * Helper functions สำหรับสมุดรายงานประจำตัวเด็ก
 * extracted จาก StudentReportTab.jsx เพื่อลดขนาดไฟล์
 */
import { GROWTH_TABLE, DEV_ASSESS_DOMAINS } from '../data/reportConstants';
import { WHO_W_A, WHO_H_A, interpRef } from '../components/GrowthReferencePanel';
import { INDICATORS_DATA_68 } from '../data/indicatorsData_68';
import { COMPETENCY_ACTIVITY_MAP } from '../data/competencyActivityMap';

export function getGrowthLevel(value, low, high) {
  const v = parseFloat(value);
  if (!v || !low || !high) return 0;
  if (v >= low && v <= high) return 3;          // อยู่ในเกณฑ์ (−2SD ถึง +2SD)
  // ตารางให้เฉพาะ −2SD / +2SD → ช่วงกว้าง 4SD, 1SD = (high − low) / 4
  // ระดับ 2 = เกินเกณฑ์ไม่ถึง 1SD (ราว ±2SD ถึง ±3SD) · เกินกว่านั้น = ระดับ 1
  const sd = (high - low) / 4;
  if (v >= low - sd && v <= high + sd) return 2;
  return 1;
}

export function calcGrowthLevels(ageYear, ageMonth, weight, height, gender) {
  const key = `${ageYear}-${ageMonth}`;
  const row = GROWTH_TABLE[key];
  if (gender !== 'male' && gender !== 'female') return { weightLevel: 0, heightLevel: 0 };  // ไม่ทราบเพศ → ไม่ตัดสิน
  const isMale = gender === 'male';
  if (!row) {
    // อายุนอกช่วงที่ GROWTH_TABLE มี (เช่น 6 ปี 1 เดือนขึ้นไป) → ประมาณค่าเกณฑ์ ±2SD เดียวกับหน้าภาวะโภชนาการ
    const w = interpRef(WHO_W_A, ageYear, ageMonth);
    const h = interpRef(WHO_H_A, ageYear, ageMonth);
    if (!w || !h) return { weightLevel: 0, heightLevel: 0 };
    const gi = isMale ? 0 : 2;
    return {
      weightLevel: getGrowthLevel(weight, w[gi] - 2 * w[gi + 1], w[gi] + 2 * w[gi + 1]),
      heightLevel: getGrowthLevel(height, h[gi] - 2 * h[gi + 1], h[gi] + 2 * h[gi + 1]),
    };
  }
  const wl = isMale ? row.bwl : row.gwl;
  const wh = isMale ? row.bwh : row.gwh;
  const hh = isMale ? row.bhh : row.ghh;
  // correct height low for female
  const hLow  = isMale ? row.bhl : row.ghl;
  return {
    weightLevel: getGrowthLevel(weight, wl, wh),
    heightLevel: getGrowthLevel(height, hLow, hh),
  };
}

export function levelLabel(n) {
  if (n === 3) return 'ดี';
  if (n === 2) return 'พอใช้';
  if (n === 1) return 'ปรับปรุง';
  return '—';
}
export function levelColor(n) {
  if (n === 3) return { bg: '#d1fae5', color: '#065f46' };
  if (n === 2) return { bg: '#fef3c7', color: '#92400e' };
  if (n === 1) return { bg: '#fee2e2', color: '#991b1b' };
  return { bg: '#f3f4f6', color: '#9ca3af' };
}

// ── term score helpers ────────────────────────────────────────────────────────
// สรุปผลตัวบ่งชี้ในสมุดรายงาน: ภาคเรียนที่ 1 ใช้ผลที่ประเมินในเดือนกันยายน, ภาคเรียนที่ 2 ใช้ผลเดือนกุมภาพันธ์
// (ดูจากวันที่ประเมิน r{n}_date) — ถ้าเดือนนั้นยังไม่มีผลประเมิน จะใช้ครั้งที่ประเมินเดิม (r1+r2 / r3+r4) แทน
export const SUMMARY_MONTH = { 1: '09', 2: '02' };

/** คะแนนทุกครั้ง (r1–r4) ของกิจกรรมหนึ่ง ที่วันที่ประเมินตรงกับเดือนสรุปของภาคเรียนนั้น */
function monthScores(actData, term) {
  const mm = SUMMARY_MONTH[term];
  return [1, 2, 3, 4]
    .filter(r => String(actData?.[`r${r}_date`] ?? '').slice(5, 7) === mm)
    .map(r => actData?.[`r${r}`])
    .filter(v => v != null && v > 0);
}

/** คะแนนของกิจกรรมสำหรับภาคเรียน: เดือนสรุปก่อน ถ้าไม่มีใช้ครั้งที่ประเมินเดิม */
export function termScoresOf(actData, term) {
  if (!actData) return [];
  const m = monthScores(actData, term);
  if (m.length) return m;
  const rounds = term === 1 ? [1, 2] : [3, 4];
  const manual = rounds.map(r => actData[`r${r}`]).filter(v => v != null && v > 0);
  if (manual.length) return manual;
  // ครูยังไม่ให้คะแนนภาคนี้ → ใช้ระดับที่ระบบเติมจากการเช็คชื่อ (utils/autoDevelopment.js) ถ้ามี
  const auto = actData[`autoT${term}`];
  return auto > 0 ? [auto] : [];
}

// round → term (สำรอง): r1+r2 = term1, r3+r4 = term2
export function getActivityTermScore(actData, term) {
  const scores = termScoresOf(actData, term);
  if (!scores.length) return null;
  return parseFloat((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1));
}

export function getIndicatorTermScore(indData, actIds, term) {
  const scores = actIds
    .map(id => getActivityTermScore(indData?.[id], term))
    .filter(v => v !== null);
  if (!scores.length) return null;
  return parseFloat((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1));
}

// ── grade label from student.level (K1/K2/K3) ────────────────────────────────
export const GRADE_INFO = {
  K1: { grade: 'อนุบาลปีที่ 1', ageRange: '3–4' },
  K2: { grade: 'อนุบาลปีที่ 2', ageRange: '4–5' },
  K3: { grade: 'อนุบาลปีที่ 3', ageRange: '5–6' },
};
export function gradeLabelOf(student) {
  const info = GRADE_INFO[student?.level];
  if (!info) return '';
  return `${info.grade} (อายุ ${info.ageRange} ปี)`;
}

// ── suggest level from indicator scores (อ้างอิง INDICATORS_DATA) ─────────────
// ดึงคะแนนเฉลี่ยทุก activity ของตัวบ่งชี้นั้น แล้วแปลงเป็น level 1–3
export function suggestLevelFromIndicator(student, domainId, standardId, indicatorId, term) {
  const indKey = `${domainId}__${standardId}__${indicatorId}`;
  const indData = student?.assessments?.indicators?.[indKey];
  if (!indData || !Object.keys(indData).length) return 0;
  const scores = Object.values(indData).flatMap(actData => termScoresOf(actData, term));
  if (!scores.length) return 0;
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  if (avg >= 2.5) return 3;
  if (avg >= 1.5) return 2;
  return 1;
}

/** คะแนนเฉลี่ยทศนิยมจริงจากกิจกรรมประเมิน (ไม่ปัดเป็นระดับ) */
export function rawScoreFromIndicator(student, domainId, standardId, indicatorId, term) {
  if (!indicatorId) return null;
  const indKey = `${domainId}__${standardId}__${indicatorId}`;
  const indData = student?.assessments?.indicators?.[indKey];
  if (!indData || !Object.keys(indData).length) return null;
  const scores = Object.values(indData).flatMap(actData => termScoresOf(actData, term));
  if (!scores.length) return null;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

// ── gender helper ─────────────────────────────────────────────────────────────
export function genderOf(student) {
  if (student?.gender === 'male' || student?.gender === 'ชาย') return 'male';
  if (student?.gender === 'female' || student?.gender === 'หญิง') return 'female';
  const name = (student?.name ?? '').replace(/\s/g, '');
  if (name.includes('ชาย') || /^(ด\.?ช\.?|ดช)/.test(name)) return 'male';
  if (name.includes('หญิง') || /^(ด\.?ญ\.?|ดญ)/.test(name)) return 'female';
  return 'unknown';
}

// ── age in years/months at a given date ───────────────────────────────────────
export function ageAt(birthISO, dateISO) {
  if (!birthISO || !dateISO) return { ageYear: 0, ageMonth: 0 };
  const p = (s) => String(s).slice(0, 10).split('-').map(Number);   // แยกจากข้อความโดยตรง ไม่พึ่งเขตเวลา
  const [by, bm, bd] = p(birthISO), [ay, am, ad] = p(dateISO);
  let total = (ay - by) * 12 + (am - bm);
  if (ad < bd) total -= 1;                       // ยังไม่ครบเดือนเต็ม
  if (!(total >= 0)) return { ageYear: 0, ageMonth: 0 };
  return { ageYear: Math.floor(total / 12), ageMonth: total % 12 };
}

// ── default physical record ───────────────────────────────────────────────────
export const PHYS_KEYS   = ['t1m1', 't1m2', 't2m1', 't2m2'];
export const PHYS_LABELS = ['ภาคเรียน 1 ครั้งที่ 1', 'ภาคเรียน 1 ครั้งที่ 2',
                     'ภาคเรียน 2 ครั้งที่ 1', 'ภาคเรียน 2 ครั้งที่ 2'];
export const PHYS_MONTH_HINTS = ['มิ.ย.', 'ก.ย.', 'ธ.ค.', 'ก.พ.'];

export function emptyPhys() {
  return Object.fromEntries(
    PHYS_KEYS.map(k => [k, { date: '', weight: '', height: '', weightLevel: 0, heightLevel: 0 }])
  );
}

// ── ดึงน้ำหนัก/ส่วนสูงจากเมนู "ภาวะโภชนาการ" (nutritionRecords) ───────────────
// คืน { 'YYYY-MM': { date, weight, height } } ของนักเรียนคนนี้ — เลือกครั้งล่าสุดของแต่ละเดือน
// ใช้เฉพาะรอบที่มีค่าน้ำหนักหรือส่วนสูงจริง (> 0)
export function buildNutritionIndex(nutritionRecords, studentId, academicYear) {
  const out = {};
  const sid = String(studentId);
  Object.values(nutritionRecords ?? {}).forEach(r => {
    if (!r || !r.assessmentDate) return;
    if (academicYear && String(r.academicYear) !== String(academicYear)) return;
    const row = r.students?.[sid];
    if (!row) return;
    const w = parseFloat(row.weight) || 0;
    const h = parseFloat(row.height) || 0;
    if (!w && !h) return;
    const ym = String(r.assessmentDate).slice(0, 7);
    if (!out[ym] || String(r.assessmentDate) > out[ym].date) {
      out[ym] = { date: String(r.assessmentDate), weight: w || '', height: h || '' };
    }
  });
  return out;
}

// ── monthly growth records ────────────────────────────────────────────────────
// โครงสร้างตามแบบฟอร์มจริง อ.01:
//   ภาคเรียน 1 = พ.ค.–ต.ค. (6 เดือน)
//   ภาคเรียน 2 = ธ.ค.–เม.ย. (5 เดือน)   ← ไม่มีพ.ย. แต่มีเม.ย.
export const GROWTH_MONTHS_T1 = [
  { key: 'm5',  num: 5,  label: 'พ.ค.'  },
  { key: 'm6',  num: 6,  label: 'มิ.ย.' },
  { key: 'm7',  num: 7,  label: 'ก.ค.'  },
  { key: 'm8',  num: 8,  label: 'ส.ค.'  },
  { key: 'm9',  num: 9,  label: 'ก.ย.'  },
  { key: 'm10', num: 10, label: 'ต.ค.'  },
];
export const GROWTH_MONTHS_T2 = [
  { key: 'm12', num: 12, label: 'ธ.ค.'  },
  { key: 'm1',  num: 1,  label: 'ม.ค.'  },
  { key: 'm2',  num: 2,  label: 'ก.พ.'  },
  { key: 'm3',  num: 3,  label: 'มี.ค.' },
  { key: 'm4',  num: 4,  label: 'เม.ย.' },
];
export const GROWTH_MONTHS_ALL = [...GROWTH_MONTHS_T1, ...GROWTH_MONTHS_T2];

/**
 * ระดับน้ำหนัก/ส่วนสูงตามเกณฑ์กรมอนามัยของภาคเรียน — คำนวณจากข้อมูลภาวะโภชนาการ
 * ใช้เดือนสรุปของภาคเรียน (ภาค 1 = ก.ย., ภาค 2 = ก.พ.) ถ้าเดือนนั้นไม่มีข้อมูล ใช้เดือนล่าสุดที่มีในภาคเรียน
 */
export function growthLevelsForTerm(student, nutritionRecords, academicYear, term) {
  const none = { weightLevel: 0, heightLevel: 0 };
  if (!student?.birthDate) return none;
  const idx = buildNutritionIndex(nutritionRecords, student.id, academicYear);
  const months = (term === 1 ? GROWTH_MONTHS_T1 : GROWTH_MONTHS_T2)
    .map(m => ({ num: m.num, ym: monthRefDate(m.num, academicYear).slice(0, 7) }));
  const pref = months.find(m => String(m.num).padStart(2, '0') === SUMMARY_MONTH[term]);
  let n = pref ? idx[pref.ym] : null;
  if (!n) months.forEach(m => { if (idx[m.ym]) n = idx[m.ym]; });
  if (!n) return none;
  const { ageYear, ageMonth } = ageAt(student.birthDate, n.date);
  const lv = calcGrowthLevels(ageYear, ageMonth, n.weight, n.height, genderOf(student));
  return { weightLevel: n.weight ? lv.weightLevel : 0, heightLevel: n.height ? lv.heightLevel : 0 };
}


// ── ระดับพัฒนาการจากข้อมูลที่บันทึกไว้แล้วในระบบ (นอกเหนือจากคะแนนกิจกรรม) ─────────
// ใช้เติมเฉพาะช่องที่ยังไม่มีคะแนนกิจกรรม/ไม่มีค่าที่ครูกรอก (คำนวณสด ไม่บันทึกทับ)
//  - 1.1.3 นิสัยการกินและดูแลสุขภาพ  ← บันทึกแปรงฟัน + อาหารกลางวัน (สัดส่วนวันที่ทำ √)
//  - 1.4.2 ช่วยเหลือตนเองในกิจวัตร    ← ตรวจสุขภาพรายสัปดาห์ (ผม ปาก เล็บ หู ร่างกาย เสื้อผ้า)
const TERM_MONTH_NUMS = { 1: [5, 6, 7, 8, 9, 10], 2: [12, 1, 2, 3, 4] };
const ratioToLevel = (ratio) => (ratio >= 0.8 ? 3 : ratio >= 0.6 ? 2 : 1);   // ≥80% ดี · ≥60% พอใช้ (ตรงกับ pctToScore/สีในตาราง)
const avgToLevel = (avg) => (avg >= 2.5 ? 3 : avg >= 1.5 ? 2 : 1);

function dailyCheckLevel(records, sid, academicYear, term) {
  const months = TERM_MONTH_NUMS[term];
  let done = 0, missed = 0;
  Object.values(records ?? {}).forEach(r => {
    if (!r || String(r.academicYear) !== String(academicYear)) return;
    if (!months.includes(Number(r.month))) return;
    const days = r.students?.[sid]?.days;
    if (!days) return;
    Object.values(days).forEach(v => {
      if (v === '√' || v === true) done++;
      else if (v === '' || v === false) missed++;   // 'X' (ขาด/ลา/ป่วย) ไม่นับ
    });
  });
  const total = done + missed;
  return total >= 3 ? ratioToLevel(done / total) : 0;
}

function healthCheckLevel(records, sid, academicYear, term) {
  const months = TERM_MONTH_NUMS[term];
  const vals = [];
  Object.values(records ?? {}).forEach(r => {
    if (!r || String(r.academicYear) !== String(academicYear)) return;
    if (!months.includes(parseInt(String(r.date ?? '').slice(5, 7), 10))) return;
    const row = r.students?.[sid];
    if (!row) return;
    ['hair', 'mouth', 'nail', 'ear', 'body', 'cloth'].forEach(k => {
      const n = Number(row[k]);
      if (n >= 1 && n <= 3) vals.push(n);
    });
  });
  return vals.length >= 3 ? avgToLevel(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
}

/** { [comp.key]: level } ที่หาได้จากข้อมูลบันทึกของภาคเรียนนั้น (0 = ไม่มีข้อมูล) */
export function recordLevelsForTerm(student, recs, academicYear, term) {
  const sid = String(student?.id ?? '');
  const out = {};
  if (!sid || !recs) return out;
  const parts = [
    dailyCheckLevel(recs.toothBrushRecords, sid, academicYear, term),
    dailyCheckLevel(recs.lunchRecords,      sid, academicYear, term),
  ].filter(v => v > 0);
  if (parts.length) out.physical_1_1k_3 = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
  const hc = healthCheckLevel(recs.healthCheckRecords, sid, academicYear, term);
  if (hc) out.emotional_1_4k_2 = hc;
  return out;
}

/**
 * ระดับพัฒนาการที่ระบบเติมให้ได้ (เฉพาะช่องที่ยังเป็น 0 — ไม่ทับค่าที่ครูกรอกแล้ว)
 * - ตัวบ่งชี้ทั่วไป: จากคะแนนประเมินรายกิจกรรม
 * - 1.1ข.1 / 1.1ข.2 (น้ำหนัก/ส่วนสูงตามเกณฑ์): จากข้อมูลภาวะโภชนาการ
 * คืนค่าเป็น { [comp.key]: record ใหม่ } เฉพาะที่เปลี่ยน
 */
// ── ระดับรายข้อ (1.2.1 ฯลฯ) จากคะแนนกิจกรรมของ "รายการ" นั้น ─────────────────────
// รหัสที่เก็บในข้อมูลมี "ข" (เช่น 1.2ข.1) แต่รหัสในสมุดรายงานไม่มี → จับคู่โดยตัด "ข" ออก
let _ITEM_INDEX = null;
function itemIndex() {
  if (_ITEM_INDEX) return _ITEM_INDEX;
  const idx = {};
  INDICATORS_DATA_68.forEach(domain => domain.standards.forEach(std => std.indicators.forEach(ind => {
    const indKey = `${domain.id}__${std.id}__${ind.id}`;
    ind.items.forEach(item => {
      idx[String(item.id).replace(/ข/g, '')] = {
        indKey,
        actKeys: item.activities.map(a => `${indKey}__${item.id}__${a.no}`),
      };
    });
  })));
  _ITEM_INDEX = idx;
  return idx;
}
export function itemLevelFromActivities(student, code, term) {
  const it = itemIndex()[String(code)];
  if (!it) return 0;
  const indData = student?.assessments?.indicators?.[it.indKey];
  if (!indData) return 0;
  const vals = it.actKeys.map(k => getActivityTermScore(indData[k], term)).filter(v => v !== null);
  if (!vals.length) return 0;
  return avgToLevel(vals.reduce((a, b) => a + b, 0) / vals.length);
}

export function computeDevAssessFill(student, currentDA, nutritionRecords, academicYear, recs = null) {
  const updates = {};
  const g = { 1: growthLevelsForTerm(student, nutritionRecords, academicYear, 1),
              2: growthLevelsForTerm(student, nutritionRecords, academicYear, 2) };
  const rl = { 1: recordLevelsForTerm(student, recs, academicYear, 1),
               2: recordLevelsForTerm(student, recs, academicYear, 2) };
  DEV_ASSESS_DOMAINS.forEach(domain => {
    domainAllComponents(domain).forEach(comp => {
      if (!comp.domainId || !comp.standardId || !comp.indicatorId) return;
      const cur = currentDA?.[comp.key] ?? { t1level: 0, t2level: 0, summary: 0 };
      const pick = (term) => {
        if (comp.key === 'physical_1_1k_1' && g[term].weightLevel > 0) return g[term].weightLevel;
        if (comp.key === 'physical_1_1k_2' && g[term].heightLevel > 0) return g[term].heightLevel;
        const fromAct = itemLevelFromActivities(student, comp.code, term)
          || suggestLevelFromIndicator(student, comp.domainId, comp.standardId, comp.indicatorId, term);
        return fromAct > 0 ? fromAct : (rl[term][comp.key] ?? 0);
      };
      const fillT1 = (cur.t1level ?? 0) === 0 ? pick(1) : 0;
      const fillT2 = (cur.t2level ?? 0) === 0 ? pick(2) : 0;
      if (fillT1 > 0 || fillT2 > 0) {
        const fillSummary = (cur.summary ?? 0) === 0 ? (fillT2 || fillT1) : 0;
        updates[comp.key] = {
          ...cur,
          ...(fillT1 > 0 && { t1level: fillT1 }),
          ...(fillT2 > 0 && { t2level: fillT2 }),
          ...(fillSummary > 0 && { summary: fillSummary }),
        };
      }
    });
  });
  return updates;
}

// วันที่อ้างอิง: วันที่ 15 ของเดือนนั้นในปีการศึกษา (เพื่อคำนวณอายุ)
// เดือน 5–12 → CE = ay-543 ; เดือน 1–4 → CE = ay-542
export function monthRefDate(monthNum, academicYear) {
  const ay = parseInt(String(academicYear || '2568'));
  const ce = monthNum >= 5 ? ay - 543 : ay - 542;
  return `${ce}-${String(monthNum).padStart(2, '0')}-15`;
}

export function emptyGrowth() {
  return Object.fromEntries(
    GROWTH_MONTHS_ALL.map(m => [m.key, { weight: '', height: '' }])
  );
}

// ── อ.01 section: จุดเด่นและความสามารถผู้เรียน — labels ──────────────────────
export const DOMAIN_LABELS = [
  'ด้านสุขภาวะทางกาย',
  'ด้านอารมณ์ จิตใจ และสังคม',
  'ด้านความเป็นพลเมืองและความเป็นไทย',
  'ด้านสติปัญญา',
];
export const D4_STD_LABELS = [
  'สุขภาวะทางสติปัญญาและภาษา (1.5ข) — ภาษา การคิด และความคิดสร้างสรรค์',
];


// ── helpers: support both flat `components` and `subDomains` (d4) ─────────────
export function domainAllComponents(domain) {
  if (domain.subDomains) return domain.subDomains.flatMap(s => s.components);
  return domain.components ?? [];
}

export function emptyDevAssess() {
  const r = {};
  DEV_ASSESS_DOMAINS.forEach(d =>
    domainAllComponents(d).forEach(c => {
      r[c.key] = { t1level: 0, t1highlight: '', t2level: 0, t2highlight: '', summary: 0 };
    })
  );
  return r;
}

// level badge helper for devAssess domains (tab header)
export function devAssessDomainAvg(devAssessment, domainId) {
  const domain = DEV_ASSESS_DOMAINS.find(d => d.id === domainId);
  if (!domain) return 0;
  const levels = domainAllComponents(domain)
    .map(c => devAssessment?.[c.key]?.summary ?? 0)
    .filter(v => v > 0);
  if (!levels.length) return 0;
  return Math.round(levels.reduce((a, b) => a + b, 0) / levels.length);
}

// ═══════════════════════════════════════════════════════════════════════════════
//  Main Component
// ═══════════════════════════════════════════════════════════════════════════════


// ── ระดับความสามารถผู้เรียนที่ระบบคำนวณให้ (ตัวเลือก 1: ค่าเฉลี่ยรายด้าน) ──────────
// เอาค่าเฉลี่ยคะแนน "ประเมินพัฒนาการ" ของทุกตัวบ่งชี้ในด้านนั้น ตามภาคเรียน → ปัดเป็น 1-3
// คืน { d1, d2, d3, d4 } (d1=กาย d2=อารมณ์-สังคม d3=พลเมือง d4=สติปัญญา); ไม่มีข้อมูล = ไม่มีคีย์
const ABILITY_DOMAIN_MAP = { physical: 'd1', emotional: 'd2', citizen: 'd3', cognitive: 'd4' };
export function derivedDomainLevels(student, term) {
  const out = {};
  if (!student) return out;
  const t = Number(term) || 1;
  INDICATORS_DATA_68.forEach(domain => {
    const vals = [];
    domain.standards.forEach(std => std.indicators.forEach(ind => {
      const indKey = `${domain.id}__${std.id}__${ind.id}`;
      const indData = student.assessments?.indicators?.[indKey];
      if (!indData) return;
      const actIds = [];
      ind.items.forEach(item => item.activities.forEach(act => actIds.push(`${indKey}__${item.id}__${act.no}`)));
      const v = getIndicatorTermScore(indData, actIds, t);
      if (v !== null) vals.push(v);
    }));
    if (vals.length) {
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      out[ABILITY_DOMAIN_MAP[domain.id]] = Math.min(3, Math.max(1, Math.round(avg)));
    }
  });
  return out;
}

// ── ระดับความสามารถรายข้อ จากการจับคู่กับกิจกรรมย่อยของประเมินพัฒนาการ ──────────
// ความสามารถ = ค่าเฉลี่ยคะแนนของกิจกรรมที่จับคู่ไว้ (ดู data/competencyActivityMap.js) เฉพาะกิจกรรมที่มีคะแนนในภาคนั้น
// ข้อที่ไม่มีกิจกรรมรองรับ หรือกิจกรรมที่จับคู่ยังไม่มีคะแนนเลย → ไม่คำนวณให้ (ไม่มีคีย์)
// คืน { '1.1': level, ... } เฉพาะข้อที่คำนวณได้
export function derivedAbilityLevels(student, term) {
  const out = {};
  if (!student) return out;
  const t = Number(term) || 1;
  const actScore = {}; // no → คะแนนเฉลี่ยของกิจกรรมในภาคนี้
  INDICATORS_DATA_68.forEach(domain => domain.standards.forEach(std => std.indicators.forEach(ind => {
    const indKey = `${domain.id}__${std.id}__${ind.id}`;
    const indData = student.assessments?.indicators?.[indKey];
    if (!indData) return;
    ind.items.forEach(item => item.activities.forEach(act => {
      const v = getActivityTermScore(indData[`${indKey}__${item.id}__${act.no}`], t);
      if (v !== null) actScore[Number(act.no)] = v;
    }));
  })));
  Object.entries(COMPETENCY_ACTIVITY_MAP).forEach(([code, nos]) => {
    const vals = nos.map(n => actScore[n]).filter(v => v !== undefined);
    if (vals.length) out[code] = Math.min(3, Math.max(1, Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)));
  });
  return out;
}


/** ช่วงวันที่ของภาคเรียน (CE ISO) — ใช้ค่าที่ตั้งไว้ใน schoolTerms ถ้าไม่มีใช้ค่าเริ่มต้น (ภาค 1 พ.ค.–ต.ค., ภาค 2 พ.ย.–เม.ย.) */
export function termDateRange(schoolTerms, academicYear, term) {
  const t = Number(term) === 2 ? 2 : 1;
  const arr = (schoolTerms?.[academicYear] ?? []).filter(x => x?.open && x?.close);
  const hit = arr.find(x => String(x.label ?? '').match(/\d/)?.[0] === String(t)) ?? arr[t - 1];
  if (hit) return { open: hit.open, close: hit.close };
  const ce = (parseInt(String(academicYear || '2568'), 10) || 2568) - 543;
  return t === 1
    ? { open: `${ce}-05-01`, close: `${ce}-10-31` }
    : { open: `${ce}-11-01`, close: `${ce + 1}-04-30` };
}

/**
 * คะแนนกิจกรรมของภาคเรียน โดยดู "วันที่ประเมิน" (r{n}_date) เทียบกับช่วงวันของภาคเรียน
 * รอบที่ไม่มีวันที่ ใช้ตามรอบ (ภาค 1 = r1,r2 · ภาค 2 = r3,r4)
 */
export function termScoresByRange(actData, range, term) {
  if (!actData) return [];
  const out = [];
  [1, 2, 3, 4].forEach(r => {
    const v = actData[`r${r}`];
    if (v == null || !(v > 0)) return;
    const d = String(actData[`r${r}_date`] ?? '').slice(0, 10);
    if (d && range) { if (d >= range.open && d <= range.close) out.push(v); }
    else if ((Number(term) === 1 ? r <= 2 : r >= 3)) out.push(v);
  });
  return out;
}

/** นักเรียนมีคะแนนประเมินกิจกรรมในภาคเรียนนั้นหรือไม่ */
export function isAssessedInTerm(student, term, range = null) {
  const inds = student?.assessments?.indicators;
  if (!inds || typeof inds !== 'object') return false;
  return Object.values(inds).some(acts =>
    acts && typeof acts === 'object' &&
    Object.values(acts).some(a => termScoresByRange(a, range, term).length > 0));
}

/**
 * ระดับพัฒนาการเฉลี่ยรายด้านของนักเรียน 1 คน ในภาคเรียนที่เลือก — ที่มาเดียวกับสมุดรายงาน
 * (ค่าที่ครูกรอก + ค่าที่ระบบคำนวณ: คะแนนกิจกรรม, น้ำหนัก/ส่วนสูง, แปรงฟัน/อาหารกลางวัน, ตรวจสุขภาพ)
 * คืน { physical, emotional, citizen, cognitive } เฉพาะด้านที่มีค่า
 */
export function devAssessDomainAverages(student, savedDA, nutritionRecords, academicYear, recs, term) {
  const saved = savedDA ?? {};
  const upd = computeDevAssessFill(student, saved, nutritionRecords, academicYear, recs);
  const merged = { ...saved, ...upd };
  const out = {};
  DEV_ASSESS_DOMAINS.forEach(d => {
    const vals = domainAllComponents(d)
      .map(c => (Number(term) === 2 ? merged[c.key]?.t2level : merged[c.key]?.t1level))
      .filter(v => v > 0);
    if (vals.length) out[d.id] = vals.reduce((a, b) => a + b, 0) / vals.length;
  });
  return out;
}
