// autoDevelopment.js — คะแนนพัฒนาการ/ความสามารถที่ "เติมอัตโนมัติจากการเช็คชื่อ"
//
// เก็บเป็นบันทึกรายวัน (ledger) แยกจากคะแนน r1–r4 ของครู จึงไม่ทับของเดิม:
//   autoDevLedger[className][dateISO] = { p: [studentId,...] (ผู้ที่มาเรียน), s: [sourceKey,...] (แหล่งข้อมูลที่ระบบเติมในวันนั้น),
//                                         e?: { [studentId]: [sourceKey,...] } (ข้อยกเว้นรายคน — สคริปต์ย้อนหลังใช้เมื่อข้อมูลจริงบอกว่าเด็กไม่ได้ทำ เช่น ไม่ดื่มนม) }
// วิธีคิดคะแนน (อัตโนมัติ): ต่อแหล่งข้อมูล 1 ครั้งที่จัด (1 วันใน ledger ที่มีแหล่งนั้นใน s) = 1 โอกาส
//   เด็กมา (อยู่ใน p และไม่ติดข้อยกเว้น e) = เข้าร่วม 1 ครั้ง ได้ครั้งละ 3 คะแนน (ไม่เข้าร่วม = 0)
//   คะแนนที่ได้ = (ครั้งที่เข้าร่วม × 3) ÷ (ครั้งที่จัดทั้งหมด × 3) × 3 = เข้าร่วม ÷ ครั้งที่จัด × 3 (ทศนิยม 2 ตำแหน่ง)
//   - กิจกรรมทุกวัน (เช็คชื่อ/นม/อาหาร ฯลฯ) = นับเป็นวัน, กิจกรรมรายสัปดาห์ (มุม/แหล่งเรียนรู้) = นับเป็นครั้งที่จัด,
//     กิจกรรมที่จัดครั้งเดียว = เข้าร่วม 3.00 / ไม่เข้าร่วม ไม่มีคะแนน
//   - กิจกรรมที่เชื่อมหลายแหล่ง รวมครั้งเข้าร่วมและครั้งที่จัดของทุกแหล่งก่อนหาสัดส่วน
//   - เข้าร่วมอย่างน้อย 1 ครั้งแต่สัดส่วนต่ำกว่า 1 คะแนน → ปรับขึ้นเป็น AUTO_MIN_LEVEL (ช่วงคะแนนเริ่มที่ 1)
// - แก้เป็นขาด/ลา/ป่วย → ถูกถอดออกจาก p → ไม่นับเป็นเข้าร่วม (แต่ยังนับเป็นครั้งที่จัด) คะแนนที่ครูให้ไม่ถูกแตะ
// - กิจกรรมที่ครูให้คะแนนเองในภาคนั้นแล้ว → ใช้ของครูก่อน (auto เติมเฉพาะที่ยังว่าง)
import { INDICATORS_DATA_68 } from '../data/indicatorsData_68';
import { SOURCE_ACTIVITY_NO, SOURCE_ACTIVITY_MAP, CORNER_KEY_ACTIVITY_NO, OUTDOOR_KEY_ACTIVITY_NO } from '../data/evaluationConstants';
import { growthLevelsForTerm } from './reportHelpers';

export const AUTO_LEVEL = 3;       // คะแนนเต็ม
export const AUTO_MIN_LEVEL = 1;   // คะแนนต่ำสุดเมื่อเข้าร่วมอย่างน้อย 1 ครั้ง

// แหล่งข้อมูลที่ระบบเติมอัตโนมัติตอนบันทึกเช็คชื่อ
export const AUTO_BASE_SOURCES    = ['attend', 'milk', 'lunch', 'tooth', 'illness'];
export const AUTO_ROUTINE_SOURCES = ['morning', 'exercise', 'circle', 'story', 'cleanup', 'dressing', 'dance'];

// ภาคเรียนจากเดือน (ค่าเริ่มต้น: ภาค 1 = พ.ค.–ต.ค., ภาค 2 = พ.ย.–เม.ย. ตรงกับ termDateRange)
export function termOfISO(dateISO) {
  const m = Number(String(dateISO).slice(5, 7));
  return m >= 5 && m <= 10 ? 1 : 2;
}

/** ช่วงวันที่ของปีการศึกษา (พ.ศ.) : 1 พ.ค. (ay−543) – 30 เม.ย. (ay−542) — ตรงกับ termOfISO และ monthRefDate */
export function academicYearRange(academicYear) {
  const ay = parseInt(String(academicYear ?? ''), 10);
  if (!ay) return null;
  return { from: `${ay - 543}-05-01`, to: `${ay - 542}-04-30` };
}

/** วันที่ (YYYY-MM-DD หรือ YYYY-MM) อยู่ในปีการศึกษานี้ไหม — ไม่ระบุปี/อ่านวันที่ไม่ได้ = นับว่าอยู่ (ไม่ตัดทิ้ง) */
export function dateInAcademicYear(dateISO, academicYear) {
  const r = academicYearRange(academicYear);
  const d = String(dateISO ?? '');
  if (!r) return true;
  if (/^\d{4}-\d{2}$/.test(d)) return d >= r.from.slice(0, 7) && d <= r.to.slice(0, 7);
  if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return true;
  const day = d.slice(0, 10);
  return day >= r.from && day <= r.to;
}

// แหล่งข้อมูล → รหัสกิจกรรม (no) ของหลักสูตร 2568 ใช้ตารางเดียวกับปุ่ม "บันทึกกิจกรรมที่เชื่อมโยง": SOURCE_ACTIVITY_NO (data/evaluationConstants.js)
const AUTO_SOURCES = [...AUTO_BASE_SOURCES, ...AUTO_ROUTINE_SOURCES, 'health_check', 'outdoor', 'corner'];
export const AUTO_SOURCE_ACTIVITY_NO = {
  ...Object.fromEntries(AUTO_SOURCES.map(k => [k, SOURCE_ACTIVITY_NO[k] ?? []])),
  ...Object.fromEntries(Object.entries(CORNER_KEY_ACTIVITY_NO).map(([k, v]) => [`corner:${k}`, v])),
  ...Object.fromEntries(Object.entries(OUTDOOR_KEY_ACTIVITY_NO).map(([k, v]) => [`outdoor:${k}`, v])),
};

/** แหล่งข้อมูลของมุม/แหล่งเรียนรู้ตามรหัสที่ตั้งไว้ในวันนั้น — รหัสที่ไม่มีในตารางใช้ค่ากลาง ('corner'/'outdoor') */
export function cornerSourcesFor(prefix, keys) {
  const table = prefix === 'corner' ? CORNER_KEY_ACTIVITY_NO : OUTDOOR_KEY_ACTIVITY_NO;
  const out = new Set();
  (keys ?? []).forEach(k => out.add(table[k] ? `${prefix}:${k}` : prefix));
  return [...out];
}

let _ACT_SOURCES = null; // actId (หลักสูตร 2568) → [sourceKey]
function actSources() {
  if (_ACT_SOURCES) return _ACT_SOURCES;
  const keyByNo = {};
  INDICATORS_DATA_68.forEach(d => d.standards.forEach(st => st.indicators.forEach(ind => ind.items.forEach(it => it.activities.forEach(a => {
    keyByNo[Number(a.no)] = `${d.id}__${st.id}__${ind.id}__${it.id}__${a.no}`;
  })))));
  const idx = {};
  Object.entries(AUTO_SOURCE_ACTIVITY_NO).forEach(([src, nos]) => nos.forEach(n => {
    const k = keyByNo[n];
    if (k) (idx[k] ??= []).push(src);
  }));
  _ACT_SOURCES = idx;
  return idx;
}

/**
 * สถิติรายแหล่งข้อมูลของนักเรียนต่อภาคเรียน: { 1: { src: { att, occ } }, 2: {...} }
 *  occ = จำนวนครั้งที่จัด (วันใน ledger ของห้องที่เด็กอยู่ ณ ช่วงนั้น ที่มีแหล่งนั้นใน s)
 *  att = จำนวนครั้งที่เด็กเข้าร่วม (อยู่ใน p และไม่ติดข้อยกเว้น e)
 * ledger เก็บแยกตามห้อง ณ วันนั้น — เด็กที่ย้ายห้องกลางปีจึงนับ "ช่วงที่อยู่ห้องนั้น" เท่านั้น:
 *  ห้องเดิม = ตั้งแต่วันแรกถึงวันสุดท้ายที่เด็กมาในห้องนั้น, ห้องปัจจุบัน = ตั้งแต่วันแรกที่เด็กมาในห้องนั้นจนถึงปัจจุบัน
 */
export function studentAutoStats(student, ledger, academicYear = null) {
  const out = { 1: {}, 2: {} };
  if (!student || !ledger) return out;
  const sid = String(student.id);
  const cur = student.className;
  const inYear = (date) => !academicYear || dateInAcademicYear(date, academicYear);

  const span = {};   // ห้อง → วันที่มาครั้งแรก/ล่าสุด
  let globalFirst = null;
  Object.entries(ledger).forEach(([cls, days]) => {
    Object.entries(days ?? {}).forEach(([date, d]) => {
      if (!d?.p?.some(x => String(x) === sid) || !inYear(date)) return;
      const sp = (span[cls] ??= { first: date, last: date });
      if (date < sp.first) sp.first = date;
      if (date > sp.last) sp.last = date;
      if (!globalFirst || date < globalFirst) globalFirst = date;
    });
  });
  if (!globalFirst) return out;   // ไม่เคยมาเลยในปีนี้ → ไม่มีข้อมูลให้เติม

  const classes = new Set(Object.keys(span));
  if (cur && ledger[cur]) classes.add(cur);
  classes.forEach(cls => {
    const sp = span[cls];
    const from = sp ? sp.first : globalFirst;
    const to = cls === cur ? null : sp?.last;
    Object.entries(ledger[cls] ?? {}).forEach(([date, d]) => {
      if (!inYear(date) || date < from || (to && date > to)) return;
      const t = termOfISO(date);
      const here = d?.p?.some(x => String(x) === sid);
      const skip = d?.e?.[sid];
      (d?.s ?? []).forEach(src => {
        const st = (out[t][src] ??= { att: 0, occ: 0 });
        st.occ += 1;
        if (here && !skip?.includes(src)) st.att += 1;
      });
    });
  });
  return out;
}

const round2 = (x) => Math.round(x * 100) / 100;

/** เข้าร่วม ÷ ครั้งที่จัด × 3 (ทศนิยม 2 ตำแหน่ง) — 0 = ไม่เคยเข้าร่วม/ไม่มีโอกาส */
export function autoLevelFromCounts(att, occ) {
  if (!(occ > 0) || !(att > 0)) return 0;
  return Math.min(AUTO_LEVEL, Math.max(AUTO_MIN_LEVEL, round2((att / occ) * AUTO_LEVEL)));
}

/**
 * คืนสำเนานักเรียนที่เติม auto เข้าไปใน assessments.indicators[ind][actId] เป็นฟิลด์ autoT1/autoT2 (คะแนน 1–3 ทศนิยม 2 ตำแหน่ง)
 * (ไม่แก้ r1–r4) — reportHelpers.termScoresOf ใช้ฟิลด์นี้เมื่อครูยังไม่มีคะแนนของภาคนั้น
 */
export function withAutoDev(student, ledger, academicYear = null) {
  if (!student || !ledger) return student;
  const stats = studentAutoStats(student, ledger, academicYear);
  if (!Object.keys(stats[1]).length && !Object.keys(stats[2]).length) return student;
  const prev = student.assessments?.indicators ?? {};
  const next = { ...prev };
  Object.entries(actSources()).forEach(([actId, sources]) => {
    const lv = [1, 2].map(t => {
      let att = 0, occ = 0;
      sources.forEach(src => { const st = stats[t][src]; if (st) { att += st.att; occ += st.occ; } });
      return autoLevelFromCounts(att, occ);
    });
    if (!lv[0] && !lv[1]) return;
    const indId = actId.split('__').slice(0, 3).join('__');
    const group = { ...(next[indId] ?? {}) };
    group[actId] = { ...(group[actId] ?? {}), ...(lv[0] ? { autoT1: lv[0] } : {}), ...(lv[1] ? { autoT2: lv[1] } : {}) };
    next[indId] = group;
  });
  return { ...student, assessments: { ...(student.assessments ?? {}), indicators: next } };
}

/**
 * คืนสำเนานักเรียนที่ตัดคะแนนครู (r1–r4) ซึ่งมีวันที่ประเมิน "นอกปีการศึกษา" ที่เลือกออก
 * (คะแนนเก็บรวมในนักเรียน ไม่แยกปี การสรุปภาคจึงต้องกรองจากวันที่ r{n}_date)
 * คะแนนที่ไม่มีวันที่: ตัดเมื่อวันที่ประเมินล่าสุดของกิจกรรมอยู่ก่อนต้นปี นอกนั้นคงไว้ (ระบุปีไม่ได้)
 */
export function withYearScores(student, academicYear) {
  const yr = academicYearRange(academicYear);
  if (!student || !yr) return student;
  const yearFrom = yr.from;
  const prev = student.assessments?.indicators;
  if (!prev) return student;
  let changed = false;
  const next = {};
  Object.entries(prev).forEach(([indId, group]) => {
    const g = {};
    Object.entries(group ?? {}).forEach(([actId, a]) => {
      if (!a || typeof a !== 'object') { g[actId] = a; return; }
      let na = a;
      // คะแนนเก่าที่ไม่มี r{n}_date: ใช้ "วันที่ประเมินล่าสุดของกิจกรรม" (a.date) เป็นเพดาน —
      // ทุกครั้งที่ประเมินเกิดก่อนหรือเท่ากับวันนั้น ถ้า a.date อยู่ก่อนต้นปีการศึกษา = คะแนนเหล่านั้นเป็นของปีก่อนแน่นอน
      const lastDate = String(a.date ?? '').slice(0, 10);
      const allBefore = /^\d{4}-\d{2}-\d{2}$/.test(lastDate) && lastDate < yearFrom;
      [1, 2, 3, 4].forEach(r => {
        const dt = a[`r${r}_date`];
        const drop = dt ? !dateInAcademicYear(dt, academicYear) : (allBefore && a[`r${r}`] != null);
        if (drop) {
          if (na === a) na = { ...a };
          delete na[`r${r}`]; delete na[`r${r}_date`];
          changed = true;
        }
      });
      g[actId] = na;
    });
    next[indId] = g;
  });
  return changed ? { ...student, assessments: { ...(student.assessments ?? {}), indicators: next } } : student;
}

/**
 * เติมคะแนนกิจกรรมชั่งน้ำหนัก (no.1) / วัดส่วนสูง (no.3) จากข้อมูลภาวะโภชนาการ (nutritionRecords) ตามภาคเรียน
 * ระดับ = ผลเทียบเกณฑ์ที่คำนวณจากน้ำหนัก/ส่วนสูงจริง (1–3) ไม่ใช่ค่าคงที่ — ไม่แตะคะแนนที่ครูให้ (r1–r4)
 */
export function withNutritionDev(student, nutritionRecords, academicYear) {
  if (!student || !nutritionRecords) return student;
  const [weightAct, heightAct] = SOURCE_ACTIVITY_MAP.nutrition ?? [];
  if (!weightAct && !heightAct) return student;
  const next = { ...(student.assessments?.indicators ?? {}) };
  let changed = false;
  [1, 2].forEach(t => {
    const lv = growthLevelsForTerm(student, nutritionRecords, academicYear, t);
    [[weightAct, lv.weightLevel], [heightAct, lv.heightLevel]].forEach(([actId, level]) => {
      if (!actId || !(level > 0)) return;
      const indId = actId.split('__').slice(0, 3).join('__');
      const group = { ...(next[indId] ?? {}) };
      group[actId] = { ...(group[actId] ?? {}), [`autoT${t}`]: level };
      next[indId] = group;
      changed = true;
    });
  });
  return changed ? { ...student, assessments: { ...(student.assessments ?? {}), indicators: next } } : student;
}
