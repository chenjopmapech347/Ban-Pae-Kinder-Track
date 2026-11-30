import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { INDICATORS_DATA_68 } from '../../data/indicatorsData_68';
import {
  SCALE_C68, DOMAINS_C68, COMPETENCIES_C68, getCompetenciesByDomain,
} from '../../data/competenciesData_อ3_68';
import { COMPETENCIES_C68_อ2, getCompetenciesByDomainอ2 } from '../../data/competenciesData_อ2_68';
import { COMPETENCIES_C68_อ1, getCompetenciesByDomainอ1 } from '../../data/competenciesData_อ1_68';
import { callClaude, buildTeacherCommentPrompt, buildDomainSummaryPrompt } from '../../utils/aiHelper';
import CompCard from './report/CompCard';
import SubDomainSummaryBox from './report/SubDomainSummaryBox';
import DomainSummaryBox from './report/DomainSummaryBox';
import DomainSummarySection from './report/DomainSummarySection';
import HighlightsSection from './report/HighlightsSection';
import { isWithdrawnNow, isoToThai, compareStudents, compareClassNames, compareByClassThenCode, getClassSchoolDays, holidayISOSet } from '../../utils/helpers';
import {
  GROWTH_ROWS, PHILOSOPHY_TEXT, VISION_TEXT,
  DEV_ASSESS_DOMAINS,
} from '../../data/reportConstants';
import { calcGrowthLevels, levelColor, getActivityTermScore, getIndicatorTermScore, gradeLabelOf, suggestLevelFromIndicator, genderOf, ageAt, PHYS_KEYS, PHYS_LABELS, PHYS_MONTH_HINTS, emptyPhys, GROWTH_MONTHS_T1, GROWTH_MONTHS_T2, GROWTH_MONTHS_ALL, monthRefDate, buildNutritionIndex, emptyGrowth, domainAllComponents, emptyDevAssess, devAssessDomainAvg, computeDevAssessFill, derivedAbilityLevels } from '../../utils/reportHelpers';
import { withAutoDev, withNutritionDev } from '../../utils/autoDevelopment';
import { printReport } from '../../utils/printReport';
import { ui } from '../../ui/ui';

export default function StudentReportTab({ teacherClassFilter = null, initialStudentId = null }) {
  const {
    
    students, teachers, academicYear, schoolName,
    schoolPhilosophy, schoolVision, schoolLogo, schoolDirectorName, yearDirectors, schools,
    dailyRecords, schoolTerms, holidays,
    studentReportRecords, setStudentReportRecords, parentCommentRecords, setParentCommentRecords,
    indicators, activities, assessmentTopics,
    aiApiKey,
    measurementDates,
    abilityAssessments,
    nutritionRecords,
    toothBrushRecords, lunchRecords, healthCheckRecords,
    addSystemLog,
    assessPullStatus, reloadAssessments, autoDevLedger,
  } = useApp();

  // เปิดหน้านี้ → ดึงคะแนนประเมินรายกิจกรรมล่าสุดจากระบบอีกครั้ง (กันกรณีดึงตอนเข้าสู่ระบบไม่สำเร็จหรือครูเพิ่งบันทึกใหม่)
  useEffect(() => { reloadAssessments?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [aiCommentLoading, setAiCommentLoading] = useState({ 1: false, 2: false });
  const [aiCommentError,   setAiCommentError]   = useState({ 1: '', 2: '' });
  const [aiDomainLoading,  setAiDomainLoading]  = useState({});
  const [aiDomainError,    setAiDomainError]    = useState({});

  const [selStudentId, setSelStudentId] = useState(initialStudentId ? String(initialStudentId) : null);
  const [showWithdrawn, setShowWithdrawn] = useState(false); // แสดงนักเรียนที่ลาออก (ดูอย่างเดียว พิมพ์ไม่ได้)
  const [activeSection, setActiveSection] = useState('physical');
  const [devAssessTab, setDevAssessTab] = useState('physical');

  // ── filtered students ─────────────────────────────────────────────────────
  const filteredStudents = useMemo(() => {
    if (teacherClassFilter) return students.filter(s => s.className === teacherClassFilter);
    return students;
  }, [students, teacherClassFilter]);

  // sorted students by class then name
  const sortedStudents = useMemo(() =>
    [...filteredStudents].sort((a, b) =>
      compareByClassThenCode(a, b)
    ), [filteredStudents]);

  // นักเรียน + คะแนนพัฒนาการที่ระบบเติมจากเช็คชื่อ (เฉพาะกิจกรรมที่ครูยังไม่ให้คะแนน)
  const student = useMemo(() =>
    withNutritionDev(withAutoDev((() => {
      const st = students.find(s => String(s.id) === String(selStudentId)) ?? null;
      // ลาออกแล้ว: ไม่แสดง เว้นแต่เปิดตัวเลือก "แสดงนักเรียนที่ลาออก" (ผู้ปกครองที่เปิดจากหน้าบุตรไม่เกี่ยว)
      return st && !initialStudentId && !showWithdrawn && isWithdrawnNow(st) ? null : st;
    })(), autoDevLedger), nutritionRecords, academicYear)
  , [students, selStudentId, autoDevLedger, showWithdrawn, initialStudentId, nutritionRecords, academicYear]);

  // ── record key ────────────────────────────────────────────────────────────
  const recKey = selStudentId ? `${selStudentId}__${academicYear}` : null;

  const rec = useMemo(() => {
    if (!recKey) return null;
    return studentReportRecords[recKey] ?? {
      studentId: selStudentId,
      academicYear,
      physicalRecords: emptyPhys(),
      growthRecords: emptyGrowth(),
      devAssessment: emptyDevAssess(),
      healthServices: [],
      teacherComments:  { term1: '', term2: '' },
      parentComments:   { term1: '', term2: '' },
      directorsComment: '',
      highlights: {},
    };
  }, [recKey, studentReportRecords, selStudentId, academicYear]);

  // ดึงข้อมูลจากบันทึก — ถ้ายังไม่มีวันที่ ให้ใช้ค่าเริ่มต้นจากเมนู "กำหนดวันวัดน้ำหนัก/ส่วนสูง"
  // น้ำหนัก/ส่วนสูงที่บันทึกในเมนู "ภาวะโภชนาการ" แยกตามเดือน (YYYY-MM) — ใช้เติมให้อัตโนมัติ
  const nutriIdx = useMemo(
    () => (student ? buildNutritionIndex(nutritionRecords, student.id, academicYear) : {}),
    [nutritionRecords, student, academicYear]
  );
  const PHYS_DEFAULT_MONTH_NUM = [6, 9, 12, 2];

  const physData = (() => {
    const raw = rec?.physicalRecords ?? emptyPhys();
    const result = {};
    PHYS_KEYS.forEach((k, i) => {
      const r = { ...(raw[k] ?? { date: '', weight: '', height: '', weightLevel: 0, heightLevel: 0 }) };
      r.date = r.date || (measurementDates?.[k] ?? '');
      // ถ้าครูยังไม่กรอกเองในสมุดพก → ดึงจากเมนูภาวะโภชนาการ (เดือนที่กำหนดไว้ หรือเดือนมาตรฐานของรอบนั้น)
      if (!r.weight && !r.height) {
        const ym = (measurementDates?.[k] && String(measurementDates[k]).slice(0, 7))
          || monthRefDate(PHYS_DEFAULT_MONTH_NUM[i], academicYear).slice(0, 7);
        const n = nutriIdx[ym];
        if (n) {
          r.weight = n.weight; r.height = n.height; r.date = n.date; r.fromNutrition = true;
          if (student?.birthDate) {
            const { ageYear, ageMonth } = ageAt(student.birthDate, n.date);
            const lv = calcGrowthLevels(ageYear, ageMonth, n.weight, n.height, genderOf(student));
            if (n.weight) r.weightLevel = lv.weightLevel;
            if (n.height) r.heightLevel = lv.heightLevel;
          }
        }
      }
      result[k] = r;
    });
    return result;
  })();
  const growthData = (() => {
    const raw = rec?.growthRecords ?? emptyGrowth();
    const result = { ...raw };
    GROWTH_MONTHS_ALL.forEach(m => {
      const g = raw[m.key] ?? { weight: '', height: '' };
      if (!g.weight && !g.height) {
        const n = nutriIdx[monthRefDate(m.num, academicYear).slice(0, 7)];
        result[m.key] = n ? { ...g, weight: n.weight, height: n.height, fromNutrition: true } : g;
      } else {
        result[m.key] = g;
      }
    });
    return result;
  })();
  // ระดับพัฒนาการ: ค่าที่บันทึกไว้จริง (raw) + ค่าที่ระบบคำนวณให้แสดงในช่องว่าง (ไม่ได้บันทึก)
  // — คำนวณสดจากคะแนนประเมินรายกิจกรรม และข้อมูลภาวะโภชนาการ (1.1ข.1/1.1ข.2)
  // — ค่าที่ครูกรอกเองไม่ถูกทับ, ค่าที่คำนวณจะถูกบันทึกก็ต่อเมื่อครูแก้ไขช่องนั้น
  const devAssessRaw = rec?.devAssessment ?? emptyDevAssess();
  const devAssessData = useMemo(() => {
    if (!student) return devAssessRaw;
    const upd = computeDevAssessFill(student, devAssessRaw, nutritionRecords, academicYear,
      { toothBrushRecords, lunchRecords, healthCheckRecords });
    return Object.keys(upd).length ? { ...devAssessRaw, ...upd } : devAssessRaw;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student, rec?.devAssessment, nutritionRecords, toothBrushRecords, lunchRecords, healthCheckRecords, academicYear]);
  const healthServices = rec?.healthServices ?? [];
  const teacherComments  = rec?.teacherComments  ?? { term1: '', term2: '' };
  // ความคิดเห็นผู้ปกครอง: ที่ผู้ปกครองพิมพ์เองในเว็บ (parentCommentRecords) ก่อน ถ้าไม่มีใช้ค่าเดิมในสมุดรายงาน
  const webParent = (recKey && parentCommentRecords?.[recKey]) || {};
  const parentComments   = {
    term1: webParent.term1 || rec?.parentComments?.term1 || '',
    term2: webParent.term2 || rec?.parentComments?.term2 || '',
  };
  const directorsComment = rec?.directorsComment ?? '';
  const highlights       = rec?.highlights       ?? {};

  // ── save helper ───────────────────────────────────────────────────────────
  const saveRec = useCallback((rawPatch) => {
    if (!recKey) return;
    let patch = rawPatch;
    if (rawPatch.devAssessment) {
      // ไม่บันทึกค่าที่ระบบคำนวณให้ (ยังไม่ถูกแก้) — เก็บเฉพาะช่องที่ครูแก้จริง
      const clean = {};
      Object.entries(rawPatch.devAssessment).forEach(([k, v]) => {
        if (JSON.stringify(v) === JSON.stringify(devAssessData[k])) {
          if (devAssessRaw[k] !== undefined) clean[k] = devAssessRaw[k];
        } else clean[k] = v;
      });
      patch = { ...rawPatch, devAssessment: clean };
    }
    setStudentReportRecords(prev => ({
      ...prev,
      [recKey]: { ...(prev[recKey] ?? { studentId: selStudentId, academicYear, physicalRecords: emptyPhys(), growthRecords: emptyGrowth(), devAssessment: emptyDevAssess(), healthServices: [], teacherComments: { term1: '', term2: '' }, parentComments: { term1: '', term2: '' }, directorsComment: '', highlights: {} }), ...patch },
    }));
  }, [recKey, setStudentReportRecords, selStudentId, academicYear, devAssessRaw, devAssessData]);

  // ── highlights update helper ──────────────────────────────────────────────
  // rowKey: 'd0','d1','d2','d3s0'–'d3s4'  |  term: 'term1'|'term2'  |  role: 'teacher'|'parent'
  const saveHighlight = useCallback((rowKey, term, role, value) => {
    const current = highlights[rowKey] ?? { term1: { teacher: '', parent: '' }, term2: { teacher: '', parent: '' } };
    const updated  = { ...current, [term]: { ...current[term], [role]: value } };
    saveRec({ highlights: { ...highlights, [rowKey]: updated } });
  }, [highlights, saveRec]);

  // ── physical record update ────────────────────────────────────────────────
  const updatePhys = useCallback((key, field, value) => {
    const current = physData[key] ?? { date: '', weight: '', height: '', weightLevel: 0, heightLevel: 0 };
    const updated  = { ...current, [field]: value };

    // auto-calc levels if we have weight/height + student birth date
    if ((field === 'weight' || field === 'height' || field === 'date') && updated.date && student?.birthDate) {
      const { ageYear, ageMonth } = ageAt(student.birthDate, updated.date);
      const gender = genderOf(student);
      const lvls = calcGrowthLevels(ageYear, ageMonth, updated.weight, updated.height, gender);
      if (updated.weight) updated.weightLevel = lvls.weightLevel;
      if (updated.height) updated.heightLevel = lvls.heightLevel;
    }

    saveRec({ physicalRecords: { ...physData, [key]: updated } });
  }, [physData, saveRec, student]);

  // ── monthly growth record update ──────────────────────────────────────────
  const updateGrowth = useCallback((key, field, value) => {
    const current = growthData[key] ?? { weight: '', height: '' };
    saveRec({ growthRecords: { ...growthData, [key]: { ...current, [field]: value } } });
  }, [growthData, saveRec]);


  // ── suggest levels from indicator scores for a whole domain ──────────────
  const handleSuggestDomain = useCallback((domain) => {
    if (!student) return;
    const comps = domainAllComponents(domain);
    const updates = {};
    let hasAny = false;
    comps.forEach(comp => {
      const t1 = suggestLevelFromIndicator(student, comp.domainId, comp.standardId, comp.indicatorId, 1);
      const t2 = suggestLevelFromIndicator(student, comp.domainId, comp.standardId, comp.indicatorId, 2);
      if (t1 > 0 || t2 > 0) {
        const current = devAssessData[comp.key] ?? { t1level: 0, t1highlight: '', t2level: 0, t2highlight: '', summary: 0 };
        const summary = t2 > 0 ? t2 : (t1 > 0 ? t1 : current.summary);
        updates[comp.key] = {
          ...current,
          ...(t1 > 0 ? { t1level: t1 } : {}),
          ...(t2 > 0 ? { t2level: t2 } : {}),
          summary,
        };
        hasAny = true;
      }
    });
    if (hasAny) {
      saveRec({ devAssessment: { ...devAssessData, ...updates } });
    } else {
      alert('ไม่พบข้อมูลประเมินผลพัฒนาการสำหรับด้านนี้');
    }
  }, [student, devAssessData, saveRec]);

  // ── AI domain summary ─────────────────────────────────────────────────────
  const handleAIDomainSummary = useCallback(async (domain) => {
    if (!aiApiKey || !student) return;
    const comps = domainAllComponents(domain);
    const compScores = comps.map(comp => {
      const d = devAssessData[comp.key] ?? {};
      return { code: comp.code, label: comp.label, t1level: d.t1level ?? 0, t2level: d.t2level ?? 0 };
    });
    setAiDomainLoading(p => ({ ...p, [domain.id]: true }));
    setAiDomainError(p => ({ ...p, [domain.id]: '' }));
    try {
      const result = await callClaude(aiApiKey, buildDomainSummaryPrompt(student, domain, compScores));
      const key = `__domainSummary_${domain.id}`;
      saveRec({ devAssessment: { ...devAssessData, [key]: result } });
    } catch (e) {
      setAiDomainError(p => ({ ...p, [domain.id]: e.message }));
    } finally {
      setAiDomainLoading(p => ({ ...p, [domain.id]: false }));
    }
  }, [aiApiKey, student, devAssessData, saveRec]);

  // (เดิมมี effect เติมระดับอัตโนมัติแล้วบันทึกตอนเลือกนักเรียน — เปลี่ยนเป็นคำนวณแสดงสดที่ devAssessData แทน)

  // ── attendance summary (computed from dailyRecords) ───────────────────────
  // เวลาเรียนเต็ม = จำนวนวันเรียนจริงของ "ห้อง" ในภาคเรียนนั้น (นับเหมือนกันทุกคนในห้อง)
  //   มาเรียน = วันเรียนจริงที่นักเรียนคนนี้ "มา", ไม่มาเรียน = เวลาเรียนเต็ม − มาเรียน
  // วันหยุด / เสาร์–อาทิตย์ / นอกช่วงเปิด–ปิดเรียน ไม่ถูกนับ (ตรงกับหน้า "การมาเรียน")
  const attendanceSummary = useMemo(() => {
    if (!student) return { term1: {}, term2: {} };
    const classIds = students
      .filter(s => s.className === student.className && !String(s.name).startsWith('(ว่าง)'))
      .map(s => s.id);
    const days = getClassSchoolDays({
      dailyRecords,
      studentIds: classIds,
      terms: schoolTerms?.[academicYear] ?? [],
      holidaySet: holidayISOSet(holidays),
    });
    const summary = {};
    [1, 2].forEach(t => {
      const list = days[`term${t}`];
      const present = list.filter(d => {
        const rec = dailyRecords[d]?.[String(student.id)];
        const att = rec?.attendance ?? rec?.status;
        return att === 'มา' || att === 'present';
      }).length;
      summary[`term${t}`] = { totalDays: list.length, presentDays: present, absentDays: list.length - present };
    });
    return summary;
  }, [dailyRecords, student, students, schoolTerms, academicYear, holidays]);

  // ── developmental domains (from indicators + student.assessments) ─────────
  // รายการกิจกรรม/ตัวบ่งชี้ในสมุดรายงานยึดตาม "จัดการจับคู่ กิจกรรม ↔ ตัวบ่งชี้ ↔ ความสามารถผู้เรียน"
  // (state activities/indicators — เพิ่ม ลบ ย้าย แก้ชื่อกิจกรรมแล้วสมุดรายงานตามทันที) ใช้ INDICATORS_DATA_68 เป็นโครงด้าน/มาตรฐานและค่าเริ่มต้นเท่านั้น
  const devDomains = useMemo(() => {
    if (!student) return [];
    const hasStore = (activities?.length ?? 0) > 0;
    const actsByInd = {};
    (activities ?? []).forEach(a => { (actsByInd[a.indicatorId] ??= []).push(a); });
    const buildInd = (domainId, indKey, base) => {
      const indData = student.assessments?.indicators?.[indKey] ?? {};
      let list;
      if (hasStore) {
        list = (actsByInd[indKey] ?? []).slice().sort((x, y) => Number(x.no) - Number(y.no)).map(a => ({ id: a.id, label: a.label }));
      } else {
        list = (base.items ?? []).flatMap(item => item.activities.map(act => ({ id: `${indKey}__${item.id}__${act.no}`, label: act.label })));
      }
      const actIds = list.map(x => x.id);
      const actLabels = Object.fromEntries(list.map(x => [x.id, x.label]));
      const scores = {};
      actIds.forEach(id => {
        scores[id] = { term1: getActivityTermScore(indData[id], 1), term2: getActivityTermScore(indData[id], 2) };
      });
      const indScores = { term1: getIndicatorTermScore(indData, actIds, 1), term2: getIndicatorTermScore(indData, actIds, 2) };
      // ตัดตัวอักษร "ข" ท้ายเลขตัวบ่งชี้ (1.1ข → 1.1) ทั้งในหน้าจอและตอนพิมพ์
      const label = String(base.label ?? '').replace(/(\d)ข/g, '$1');
      return { ...base, label, indKey, actIds, actLabels, scores, indScores };
    };
    return INDICATORS_DATA_68.map(domain => ({
      ...domain,
      standards: domain.standards.map(std => {
        const known = new Set(std.indicators.map(i => i.id));
        const fromData = std.indicators.map(ind => {
          const indKey = `${domain.id}__${std.id}__${ind.id}`;
          const stored = (indicators ?? []).find(i => i.id === indKey);
          return buildInd(domain.id, indKey, { ...ind, label: stored?.label ?? ind.label });
        });
        // ตัวบ่งชี้ที่เพิ่มเองในระบบ (ไม่อยู่ในไฟล์หลักสูตร) ภายในมาตรฐานเดียวกัน
        const extras = (indicators ?? [])
          .filter(i => i.domainId === domain.id && i.standardId === std.id && !known.has(i.indicatorCode))
          .map(i => buildInd(domain.id, i.id, { id: i.indicatorCode, label: i.label, items: [] }));
        return { ...std, indicators: [...fromData, ...extras] };
      }),
    }));
  }, [student, activities, indicators]);

  // ── section tabs ──────────────────────────────────────────────────────────
  const SECTIONS = [
    { id: 'physical',    label: '⚖️ ร่างกาย'              },
    { id: 'attendance',  label: '📅 เวลาเรียน'             },  // อ.01: ส่วนที่ 2
    { id: 'devreport',   label: '📋 พัฒนาการ'              },
    { id: 'summary',     label: '📊 สรุป 4 มาตรฐาน'       },
    { id: 'domain4',     label: '🎯 สรุปพัฒนาการ 4 ด้าน'  },
    { id: 'comments',    label: '💬 ความคิดเห็น'           },
    { id: 'ability',     label: '📊 ความสามารถผู้เรียน'   },
    { id: 'philosophy',  label: '📖 ปรัชญา/วิสัยทัศน์'    },
    { id: 'growthtable', label: '📏 เกณฑ์การเจริญเติบโต'  },
  ];

  // ── classes for selector ──────────────────────────────────────────────────
  const classNames = useMemo(() => {
    const all = teacherClassFilter
      ? [teacherClassFilter]
      : [...new Set(sortedStudents.map(s => s.className).filter(Boolean))].sort(compareClassNames);
    return all;
  }, [sortedStudents, teacherClassFilter]);

  const [selClass, setSelClass] = useState(classNames[0] ?? '');
  const studentsInClass = useMemo(() =>
    sortedStudents.filter(s => s.className === selClass && (showWithdrawn || !isWithdrawnNow(s))),
  [sortedStudents, selClass, showWithdrawn]);
  const withdrawnCount = useMemo(() =>
    sortedStudents.filter(s => s.className === selClass && isWithdrawnNow(s)).length,
  [sortedStudents, selClass]);

  // ── เติมระดับพัฒนาการให้ทั้งห้อง (เฉพาะช่องที่ยังว่าง) ───────────────────────────
  const [bulkMsg, setBulkMsg] = useState('');
  const [abilityTerm, setAbilityTerm] = useState(null); // null = เลือกภาคที่มีข้อมูลให้อัตโนมัติ
  const bulkStudents = studentsInClass.filter(s => !isWithdrawnNow(s)); // ไม่เติมให้นักเรียนที่ลาออก
  const handleBulkFill = () => {
    if (!bulkStudents.length) return;
    if (!window.confirm(`เติมระดับพัฒนาการอัตโนมัติให้นักเรียน ${bulkStudents.length} คน ห้อง ${selClass}\n\n• เติมเฉพาะช่องที่ยังว่าง ไม่ทับค่าที่ครูกรอกไว้\n• ใช้คะแนนประเมินรายกิจกรรม และข้อมูลภาวะโภชนาการ (น้ำหนัก/ส่วนสูง)\n\nดำเนินการต่อหรือไม่?`)) return;
    const next = { ...studentReportRecords };
    let nStudents = 0, nCells = 0;
    bulkStudents.forEach(st => {
      const key = `${st.id}__${academicYear}`;
      const base = next[key] ?? {
        studentId: String(st.id), academicYear,
        physicalRecords: emptyPhys(), growthRecords: emptyGrowth(),
        devAssessment: emptyDevAssess(), healthServices: [],
        teacherComments: { term1: '', term2: '' }, parentComments: { term1: '', term2: '' },
        directorsComment: '', highlights: {},
      };
      const cur = base.devAssessment ?? emptyDevAssess();
      const upd = computeDevAssessFill(st, cur, nutritionRecords, academicYear,
        { toothBrushRecords, lunchRecords, healthCheckRecords });
      const n = Object.keys(upd).length;
      if (!n) return;
      next[key] = { ...base, devAssessment: { ...cur, ...upd } };
      nStudents += 1; nCells += n;
    });
    if (nStudents) setStudentReportRecords(next);
    setBulkMsg(nStudents
      ? `✅ เติมแล้ว ${nStudents}/${bulkStudents.length} คน (${nCells} ตัวบ่งชี้) — คนที่เหลือไม่มีข้อมูลให้คำนวณ หรือกรอกครบแล้ว`
      : 'ℹ️ ไม่มีช่องที่เติมได้ — ยังไม่มีคะแนนประเมินรายกิจกรรม/ข้อมูลโภชนาการ หรือกรอกครบแล้ว');
  };

  // ── UI ────────────────────────────────────────────────────────────────────
  const ACCENT = '#7c3aed';
  const BG     = '#f5f3ff';

  return (
    <div {...ui('glass p-6 animate-fade')}>
      <div {...ui('page-header mb-5')}>
        <h3>📒 สมุดรายงานประจำตัวเด็กปฐมวัย (อ.01)</h3>
      </div>

      {/* ── Selector (ซ่อนเมื่อ parent เปิดจาก ParentView) ── */}
      {!initialStudentId && <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        {/* Class selector */}
        <div style={{ minWidth: '140px' }}>
          <div style={{ fontSize: '.72rem', fontWeight: 700, color: '#6b7280', marginBottom: '.25rem' }}>ห้องเรียน</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem' }}>
            {classNames.map(cn => (
              <button key={cn} type="button"
                onClick={() => { setSelClass(cn); setSelStudentId(null); }}
                style={{
                  padding: '.28rem .65rem', borderRadius: '8px', border: `1.5px solid ${selClass === cn ? ACCENT : '#e5e7eb'}`,
                  background: selClass === cn ? ACCENT : 'white', color: selClass === cn ? 'white' : '#4b5563',
                  fontFamily: 'inherit', fontWeight: 700, fontSize: '.8rem', cursor: 'pointer',
                }}>
                {cn}
              </button>
            ))}
          </div>
        </div>

        {/* Student selector */}
        <div style={{ flex: 1, minWidth: '200px' }}>
          <div style={{ fontSize: '.72rem', fontWeight: 700, color: '#6b7280', marginBottom: '.25rem' }}>
            นักเรียน ({studentsInClass.length} คน)
            {withdrawnCount > 0 && (
              <label style={{ marginLeft: '.75rem', fontWeight: 500, cursor: 'pointer' }}>
                <input type="checkbox" checked={showWithdrawn} onChange={e => { setShowWithdrawn(e.target.checked); if (!e.target.checked) setSelStudentId(null); }} />
                {' '}แสดงนักเรียนที่ลาออก ({withdrawnCount}) — ดูอย่างเดียว
              </label>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem', maxHeight: '120px', overflowY: 'auto' }}>
            {studentsInClass.map(s => {
              const isActive = String(s.id) === String(selStudentId);
              return (
                <button key={s.id} type="button"
                  onClick={() => setSelStudentId(String(s.id))}
                  style={{
                    padding: '.28rem .65rem', borderRadius: '8px',
                    border: `1.5px solid ${isActive ? ACCENT : '#e5e7eb'}`,
                    background: isActive ? BG : 'white', color: isActive ? ACCENT : '#4b5563',
                    fontFamily: 'inherit', fontWeight: isActive ? 700 : 500, fontSize: '.8rem', cursor: 'pointer',
                  }}>
                  {s.name}{isWithdrawnNow(s) ? ' (ลาออก)' : ''}
                </button>
              );
            })}
          </div>
          {!!studentsInClass.length && (
            <div style={{ marginTop: '.5rem', display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={handleBulkFill}
                style={{
                  padding: '.3rem .8rem', borderRadius: '8px', border: `1.5px solid ${ACCENT}`,
                  background: 'white', color: ACCENT, fontFamily: 'inherit', fontWeight: 700,
                  fontSize: '.78rem', cursor: 'pointer',
                }}>
                ✨ เติมระดับทั้งห้อง ({selClass})
              </button>
              {bulkMsg && <span style={{ fontSize: '.75rem', color: '#4b5563' }}>{bulkMsg}</span>}
            </div>
          )}
        </div>
      </div>}

      {!student ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af', fontSize: '.9rem' }}>
          เลือกนักเรียนเพื่อดูสมุดรายงาน
        </div>
      ) : (
        <>
          {/* ── Student Info Bar ── */}
          <div style={{
            background: BG, border: `1.5px solid ${ACCENT}30`, borderRadius: '12px',
            padding: '.75rem 1.25rem', marginBottom: '1.25rem',
            display: 'flex', flexWrap: 'wrap', gap: '.5rem 2rem', alignItems: 'center',
          }}>
            <span style={{ fontWeight: 800, fontSize: '.95rem', color: ACCENT }}>{student.name}</span>
            <span style={{ fontSize: '.82rem', color: '#6b7280' }}>ชั้น {student.className ?? student.level}</span>
            {student.birthDate && (
              <span style={{ fontSize: '.82rem', color: '#6b7280' }}>เกิด {isoToThai(student.birthDate)}</span>
            )}
            {(student.guardianName || student.parentName) && (
              <span style={{ fontSize: '.82rem', color: '#6b7280' }}>ผู้ปกครอง: {student.guardianName || student.parentName}</span>
            )}
            <button type="button"
              disabled={isWithdrawnNow(student)}
              title={isWithdrawnNow(student) ? 'นักเรียนลาออกแล้ว — พิมพ์รายงานไม่ได้' : undefined}
              onClick={() => {
                if (isWithdrawnNow(student)) return; // ลาออกแล้ว: ห้ามพิมพ์
                const classTeacher = teachers?.find(t => t.className === (student?.className ?? student?.level));
                addSystemLog?.('report', `พิมพ์สมุดรายงาน ${student?.name ?? ''} ปี ${academicYear}`);
                printReport({ student, physData, growthRecords: growthData, devAssessment: devAssessData, attendanceSummary, healthServices, devDomains, teacherComments, parentComments, directorsComment, highlights, academicYear, schoolName, schoolPhilosophy, schoolVision, schoolLogo, teacherName: classTeacher?.name ?? '', directorName: yearDirectors?.[academicYear] || schoolDirectorName || schools?.[0]?.principal || '' });
              }}
              style={{
                marginLeft: 'auto', padding: '.35rem 1rem', borderRadius: '8px', border: 'none',
                background: isWithdrawnNow(student) ? '#9ca3af' : ACCENT, color: 'white', fontFamily: 'inherit', fontWeight: 700, fontSize: '.82rem',
                cursor: isWithdrawnNow(student) ? 'not-allowed' : 'pointer',
              }}>
              {isWithdrawnNow(student) ? '🚫 ลาออกแล้ว — พิมพ์ไม่ได้' : '🖨️ พิมพ์รายงาน'}
            </button>
          </div>

          {/* ── Section Navigation ── */}
          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
            {SECTIONS.map(sec => {
              const isAct = activeSection === sec.id;
              return (
                <button key={sec.id} type="button" onClick={() => setActiveSection(sec.id)}
                  style={{
                    padding: '.35rem .85rem', borderRadius: '8px', cursor: 'pointer',
                    border: `1.5px solid ${isAct ? ACCENT : '#e5e7eb'}`,
                    background: isAct ? ACCENT : 'white', color: isAct ? 'white' : '#4b5563',
                    fontFamily: 'inherit', fontWeight: isAct ? 700 : 500, fontSize: '.82rem',
                    transition: 'all .15s',
                  }}>
                  {sec.label}
                </button>
              );
            })}
          </div>

          {/* ── สถานะการดึงคะแนนประเมินรายกิจกรรม ── */}
          {(() => {
            const hasInd = Object.keys(student?.assessments?.indicators ?? {}).length > 0;
            const st = assessPullStatus?.state;
            if (st === 'ok' && hasInd) return null;
            if (st === 'pulling') return (
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e40af', borderRadius: '8px', padding: '.5rem .8rem', fontSize: '.8rem', marginBottom: '.9rem' }}>
                ⏳ กำลังดึงคะแนนประเมินรายกิจกรรมจากระบบ…
              </div>
            );
            const isErr = st === 'error';
            return (
              <div style={{ background: isErr ? '#fef2f2' : '#fffbeb', border: `1px solid ${isErr ? '#fecaca' : '#fde68a'}`, color: isErr ? '#991b1b' : '#92400e', borderRadius: '8px', padding: '.55rem .8rem', fontSize: '.8rem', marginBottom: '.9rem', display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
                <span style={{ flex: 1, minWidth: '220px' }}>
                  {isErr
                    ? `⚠️ ดึงคะแนนประเมินจากระบบไม่สำเร็จ: ${assessPullStatus.message}`
                    : 'ℹ️ ยังไม่พบคะแนนประเมินรายกิจกรรมของนักเรียนคนนี้ในระบบ (ถ้าครูบันทึกแล้ว ให้กดดึงข้อมูลอีกครั้ง)'}
                </span>
                <button type="button" onClick={() => reloadAssessments?.()}
                  style={{ padding: '.3rem .8rem', borderRadius: '6px', border: '1px solid currentColor', background: 'white', color: 'inherit', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: '.78rem' }}>
                  🔄 ดึงข้อมูลอีกครั้ง
                </button>
              </div>
            );
          })()}

          {/* ══════════════════════════════════════════════════════════
              SECTION 1: Physical Measurements
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'physical' && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '.9rem', color: '#111', marginBottom: '1rem' }}>
                บันทึกพัฒนาการด้านร่างกาย (น้ำหนัก/ส่วนสูง)
              </div>
              <div style={{ fontSize: '.75rem', color: '#6b7280', marginBottom: '.75rem' }}>
                ระดับ 3 = ดี (ตามเกณฑ์) · ระดับ 2 = พอใช้ (ค่อนข้างเกิน/ต่ำ) · ระดับ 1 = ปรับปรุง (เกิน/ต่ำกว่าเกณฑ์)
                {student.birthDate ? '' : ' · ⚠️ ไม่พบวันเกิด — ไม่สามารถคำนวณระดับอัตโนมัติ'}
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.82rem' }}>
                  <thead>
                    <tr style={{ background: '#f3f4f6' }}>
                      <th style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center', minWidth: '160px' }}>การวัด</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center', minWidth: '140px' }}>
                        วันที่วัด<br/>
                        <span style={{ fontWeight: 400, fontSize: '.72rem', color: '#9ca3af' }}>(เดือนอ้างอิง)</span>
                      </th>
                      <th style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center', width: '110px' }}>น้ำหนัก (กก.)</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center', width: '90px' }}>ระดับ</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center', width: '110px' }}>ส่วนสูง (ซม.)</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center', width: '90px' }}>ระดับ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PHYS_KEYS.map((k, i) => {
                      const p   = physData[k] ?? { date: '', weight: '', height: '', weightLevel: 0, heightLevel: 0 };
                      const wc  = levelColor(p.weightLevel);
                      const hc  = levelColor(p.heightLevel);
                      const isT2 = i >= 2;
                      return (
                        <tr key={k} style={{ background: isT2 ? '#f0fdf4' : 'white' }}>
                          <td style={{ padding: '8px 10px', border: '1px solid #e5e7eb', fontWeight: 700 }}>
                            {PHYS_LABELS[i]}
                            <div style={{ fontSize: '.7rem', color: '#9ca3af', fontWeight: 400 }}>
                              อ้างอิงเดือน {PHYS_MONTH_HINTS[i]}
                            </div>
                            {p.fromNutrition && (
                              <div style={{ fontSize: '.68rem', color: '#059669', fontWeight: 600 }}>
                                ✓ ดึงจากเมนูภาวะโภชนาการ
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '6px 10px', border: '1px solid #e5e7eb' }}>
                            <input type="date" value={p.date}
                              onChange={e => updatePhys(k, 'date', e.target.value)}
                              style={{ width: '100%', padding: '4px 6px', border: '1px solid #d1d5db', borderRadius: '6px', fontFamily: 'inherit', fontSize: '.8rem' }} />
                          </td>
                          <td style={{ padding: '6px 10px', border: '1px solid #e5e7eb', textAlign: 'center' }}>
                            <input type="number" value={p.weight} min={0} step={0.1}
                              onChange={e => updatePhys(k, 'weight', e.target.value)}
                              placeholder="0.0"
                              style={{ width: '80px', padding: '4px 6px', border: '1px solid #d1d5db', borderRadius: '6px', fontFamily: 'inherit', fontSize: '.8rem', textAlign: 'center' }} />
                          </td>
                          <td style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center' }}>
                            <select value={p.weightLevel}
                              onChange={e => updatePhys(k, 'weightLevel', Number(e.target.value))}
                              style={{ padding: '4px 6px', border: '1px solid #d1d5db', borderRadius: '6px', fontFamily: 'inherit', fontSize: '.8rem', background: wc.bg, color: wc.color, fontWeight: 700 }}>
                              <option value={0}>—</option>
                              <option value={3}>3 ดี</option>
                              <option value={2}>2 พอใช้</option>
                              <option value={1}>1 ปรับปรุง</option>
                            </select>
                          </td>
                          <td style={{ padding: '6px 10px', border: '1px solid #e5e7eb', textAlign: 'center' }}>
                            <input type="number" value={p.height} min={0} step={0.1}
                              onChange={e => updatePhys(k, 'height', e.target.value)}
                              placeholder="0.0"
                              style={{ width: '80px', padding: '4px 6px', border: '1px solid #d1d5db', borderRadius: '6px', fontFamily: 'inherit', fontSize: '.8rem', textAlign: 'center' }} />
                          </td>
                          <td style={{ padding: '8px 10px', border: '1px solid #e5e7eb', textAlign: 'center' }}>
                            <select value={p.heightLevel}
                              onChange={e => updatePhys(k, 'heightLevel', Number(e.target.value))}
                              style={{ padding: '4px 6px', border: '1px solid #d1d5db', borderRadius: '6px', fontFamily: 'inherit', fontSize: '.8rem', background: hc.bg, color: hc.color, fontWeight: 700 }}>
                              <option value={0}>—</option>
                              <option value={3}>3 ดี</option>
                              <option value={2}>2 พอใช้</option>
                              <option value={1}>1 ปรับปรุง</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: '1rem', padding: '.75rem 1rem', background: '#fefce8', border: '1px solid #fde047', borderRadius: '8px', fontSize: '.78rem', color: '#713f12' }}>
                <strong>หมายเหตุ:</strong> ระดับคุณภาพอ้างอิงเกณฑ์มาตรฐานการเจริญเติบโตขององค์การอนามัยโลก (WHO 2006) ตามคู่มือกรมอนามัย กระทรวงสาธารณสุข
                — อายุ 3–6 ปี · ระบบจะคำนวณอัตโนมัติเมื่อกรอกวันที่วัดและมีวันเกิดของนักเรียน
              </div>

              {/* ── บันทึกการเจริญเติบโตรายเดือน (แนวนอน) ── */}
              <div style={{ fontWeight: 800, fontSize: '.9rem', color: '#111', margin: '1.5rem 0 .6rem' }}>
                📈 บันทึกการเจริญเติบโตของร่างกาย
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: '.8rem', minWidth: '700px' }}>
                  <thead>
                    {/* แถว 1: รายการ | ภาคเรียน 1 | ภาคเรียน 2 */}
                    <tr style={{ background: '#f3f4f6' }}>
                      <th rowSpan={2} style={{ padding: '7px 12px', border: '1px solid #e5e7eb', textAlign: 'left', minWidth: '110px' }}>รายการ</th>
                      <th colSpan={6} style={{ padding: '6px 10px', border: '1px solid #e5e7eb', textAlign: 'center', background: '#dbeafe', color: '#1e40af' }}>
                        ภาคเรียนที่ 1
                      </th>
                      <th colSpan={5} style={{ padding: '6px 10px', border: '1px solid #e5e7eb', textAlign: 'center', background: '#d1fae5', color: '#065f46' }}>
                        ภาคเรียนที่ 2
                      </th>
                    </tr>
                    {/* แถว 2: เดือน */}
                    <tr>
                      {GROWTH_MONTHS_T1.map(m => (
                        <th key={m.key} style={{ padding: '5px 8px', border: '1px solid #e5e7eb', textAlign: 'center', background: '#eff6ff', minWidth: '62px', fontSize: '.75rem' }}>
                          {m.label}
                        </th>
                      ))}
                      {GROWTH_MONTHS_T2.map(m => (
                        <th key={m.key} style={{ padding: '5px 8px', border: '1px solid #e5e7eb', textAlign: 'center', background: '#f0fdf4', minWidth: '62px', fontSize: '.75rem' }}>
                          {m.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {/* แถวอายุ — คำนวณอัตโนมัติ */}
                    <tr>
                      <td style={{ padding: '6px 12px', border: '1px solid #e5e7eb', fontWeight: 600 }}>อายุ</td>
                      {GROWTH_MONTHS_ALL.map(m => {
                        const { ageYear, ageMonth } = ageAt(student?.birthDate, monthRefDate(m.num, academicYear));
                        return (
                          <td key={m.key} style={{ padding: '5px 4px', border: '1px solid #e5e7eb', textAlign: 'center', color: '#4b5563', fontSize: '.72rem' }}>
                            {student?.birthDate ? `${ageYear}ปี ${ageMonth}ด.` : ''}
                          </td>
                        );
                      })}
                    </tr>
                    {/* แถวน้ำหนัก */}
                    <tr>
                      <td style={{ padding: '6px 12px', border: '1px solid #e5e7eb', fontWeight: 600 }}>น้ำหนัก (กก.)</td>
                      {GROWTH_MONTHS_ALL.map(m => {
                        const g = growthData[m.key] ?? {};
                        return (
                          <td key={m.key} style={{ padding: '3px 4px', border: '1px solid #e5e7eb', textAlign: 'center' }}>
                            <input type="number" value={g.weight ?? ''} min={0} step={0.1}
                              onChange={e => updateGrowth(m.key, 'weight', e.target.value)}
                              placeholder="—"
                              style={{ width: '52px', padding: '3px 4px', border: '1px solid #d1d5db', borderRadius: '5px', fontFamily: 'inherit', fontSize: '.78rem', textAlign: 'center' }} />
                          </td>
                        );
                      })}
                    </tr>
                    {/* แถวส่วนสูง */}
                    <tr>
                      <td style={{ padding: '6px 12px', border: '1px solid #e5e7eb', fontWeight: 600 }}>ส่วนสูง (ซม.)</td>
                      {GROWTH_MONTHS_ALL.map(m => {
                        const g = growthData[m.key] ?? {};
                        return (
                          <td key={m.key} style={{ padding: '3px 4px', border: '1px solid #e5e7eb', textAlign: 'center' }}>
                            <input type="number" value={g.height ?? ''} min={0} step={0.1}
                              onChange={e => updateGrowth(m.key, 'height', e.target.value)}
                              placeholder="—"
                              style={{ width: '52px', padding: '3px 4px', border: '1px solid #d1d5db', borderRadius: '5px', fontFamily: 'inherit', fontSize: '.78rem', textAlign: 'center' }} />
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
              <div style={{ marginTop: '.5rem', fontSize: '.72rem', color: '#9ca3af' }}>
                อายุคำนวณอัตโนมัติจากวันเกิด ณ วันที่ 15 ของแต่ละเดือน &nbsp;·&nbsp;
                ระดับ 3 = ปกติ / ตามเกณฑ์ &nbsp;·&nbsp; ระดับ 2 = ค่อนข้างปกติ &nbsp;·&nbsp; ระดับ 1 = ไม่ปกติ ควรส่งเสริม
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION 2: Attendance
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'attendance' && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '.9rem', color: '#111', marginBottom: '1rem' }}>
                เวลามาเรียน (คิดเป็นวัน)
              </div>
              <table style={{ borderCollapse: 'collapse', fontSize: '.84rem' }}>
                <thead>
                  <tr style={{ background: '#f3f4f6' }}>
                    <th style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center' }}>ภาคเรียน</th>
                    <th style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center' }}>เวลาเรียนเต็ม</th>
                    <th style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center' }}>มาเรียน</th>
                    <th style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center' }}>ไม่มาเรียน</th>
                  </tr>
                </thead>
                <tbody>
                  {[1, 2].map(t => {
                    const a = attendanceSummary[`term${t}`] ?? {};
                    return (
                      <tr key={t}>
                        <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb', fontWeight: 700 }}>ภาคเรียนที่ {t}</td>
                        <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{a.totalDays ?? 0}</td>
                        <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center', color: '#059669', fontWeight: 700 }}>{a.presentDays ?? 0}</td>
                        <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center', color: '#dc2626', fontWeight: 700 }}>{a.absentDays ?? 0}</td>
                      </tr>
                    );
                  })}
                  <tr style={{ background: '#f0fdf4', fontWeight: 800 }}>
                    <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb' }}>ตลอดปี</td>
                    <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center' }}>
                      {(attendanceSummary.term1?.totalDays ?? 0) + (attendanceSummary.term2?.totalDays ?? 0)}
                    </td>
                    <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center', color: '#059669' }}>
                      {(attendanceSummary.term1?.presentDays ?? 0) + (attendanceSummary.term2?.presentDays ?? 0)}
                    </td>
                    <td style={{ padding: '8px 16px', border: '1px solid #e5e7eb', textAlign: 'center', color: '#dc2626' }}>
                      {(attendanceSummary.term1?.absentDays ?? 0) + (attendanceSummary.term2?.absentDays ?? 0)}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div style={{ marginTop: '.75rem', fontSize: '.78rem', color: '#6b7280' }}>
                ข้อมูลคำนวณจากการบันทึกการมาเรียนในระบบ ตามช่วงเปิด–ปิดเรียนของแต่ละภาคเรียน (ไม่นับวันหยุด เสาร์–อาทิตย์ และวันนอกภาคเรียน)
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION 3: Dev Assessment — 4 Domains (อ.01 form)
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'devreport' && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '.9rem', color: '#111', marginBottom: '.25rem' }}>
                บันทึกผลการประเมินพัฒนาการ (ความสามารถผู้เรียน)
              </div>
              <div style={{ fontSize: '.75rem', color: '#6b7280', marginBottom: '1rem' }}>
                ระดับ 3 = ดี · ระดับ 2 = พอใช้ · ระดับ 1 = ปรับปรุง · สรุประดับคุณภาพคำนวณจากค่าเฉลี่ยภาคเรียนที่ 2
              </div>

              {/* ── Domain tabs ── */}
              <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                {DEV_ASSESS_DOMAINS.map(d => {
                  const avg = devAssessDomainAvg(devAssessData, d.id);
                  const isAct = devAssessTab === d.id;
                  const lc = avg > 0 ? levelColor(avg) : { bg: '#f3f4f6', color: '#6b7280' };
                  return (
                    <button key={d.id} type="button" onClick={() => setDevAssessTab(d.id)}
                      style={{
                        padding: '.35rem .9rem', borderRadius: '10px', cursor: 'pointer',
                        border: `2px solid ${isAct ? d.color : '#e5e7eb'}`,
                        background: isAct ? d.bg : 'white',
                        color: isAct ? d.color : '#4b5563',
                        fontFamily: 'inherit', fontWeight: isAct ? 800 : 500, fontSize: '.82rem',
                        display: 'flex', alignItems: 'center', gap: '.45rem',
                        transition: 'all .15s',
                      }}>
                      <span>{d.emoji} {d.label}</span>
                      {avg > 0 && (
                        <span style={{
                          padding: '1px 7px', borderRadius: '12px', fontSize: '.72rem',
                          fontWeight: 800, ...lc,
                        }}>{avg}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* ── Active domain content ── */}
              {DEV_ASSESS_DOMAINS.filter(d => d.id === devAssessTab).map(domain => {
                return (
                  <div key={domain.id}>
                    {/* domain header */}
                    <div style={{
                      background: domain.bg, border: `2px solid ${domain.color}30`,
                      borderRadius: '10px', padding: '.55rem 1rem', marginBottom: '1rem',
                      fontWeight: 900, fontSize: '.88rem', color: domain.color,
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    }}>
                      <span>{domain.emoji} พัฒนาการ{domain.label}{gradeLabelOf(student) ? ` — ${gradeLabelOf(student)}` : ''}</span>
                      <button
                        onClick={() => handleSuggestDomain(domain)}
                        style={{
                          background: domain.color, color: 'white', border: 'none',
                          borderRadius: '6px', padding: '4px 10px', cursor: 'pointer',
                          fontSize: '.75rem', fontWeight: 700, flexShrink: 0,
                        }}
                        title="แนะนำระดับจากข้อมูลประเมินผลพัฒนาการ"
                      >
                        ✨ แนะนำระดับ
                      </button>
                    </div>

                    {domain.subDomains ? (
                      // domain with sub-domains: render per-sub section
                      (() => {
                        let globalIdx = 0;
                        return domain.subDomains.map(sub => (
                          <div key={sub.key} style={{ marginBottom: '1.25rem' }}>
                            <div style={{
                              background: `${domain.color}15`, borderLeft: `4px solid ${domain.color}`,
                              borderRadius: '6px', padding: '.4rem .9rem', marginBottom: '.6rem',
                              fontWeight: 800, fontSize: '.82rem', color: domain.color,
                            }}>
                              {sub.label}
                            </div>
                            {sub.components.map(comp => {
                              const ci = globalIdx++;
                              return (
                                <CompCard
                                  key={comp.key}
                                  comp={comp}
                                  ci={ci}
                                  domain={domain}
                                  devAssessData={devAssessData}
                                  student={student}
                                  saveRec={saveRec}
                                />
                              );
                            })}
                            <SubDomainSummaryBox
                              sub={sub}
                              domainColor={domain.color}
                              devAssessData={devAssessData}
                            />
                          </div>
                        ));
                      })()
                    ) : (
                      // flat components (D1–D3)
                      domain.components.map((comp, ci) => (
                        <CompCard
                          key={comp.key}
                          comp={comp}
                          ci={ci}
                          domain={domain}
                          devAssessData={devAssessData}
                          student={student}
                          saveRec={saveRec}
                        />
                      ))
                    )}

                    {/* ── Domain-level summary ─────────────────────────── */}
                    <DomainSummaryBox
                      domain={domain}
                      domAvg={devAssessDomainAvg(devAssessData, domain.id)}
                      dsValue={devAssessData[`__domainSummary_${domain.id}`] ?? ''}
                      aiApiKey={aiApiKey}
                      loading={aiDomainLoading[domain.id] ?? false}
                      error={aiDomainError[domain.id] ?? ''}
                      onAiSummary={() => handleAIDomainSummary(domain)}
                      onSave={val => saveRec({ devAssessment: { ...devAssessData, [`__domainSummary_${domain.id}`]: val } })}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION 5: Summary — 12 Standards
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'summary' && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '.9rem', color: '#111', marginBottom: '.5rem' }}>
                สรุปผลการประเมินพัฒนาการตามมาตรฐานคุณลักษณะที่พึงประสงค์การศึกษาปฐมวัย
              </div>
              <div style={{ fontSize: '.75rem', color: '#6b7280', marginBottom: '1rem' }}>
                คำนวณจากค่าเฉลี่ยของตัวบ่งชี้ในแต่ละมาตรฐาน · สรุปตลอดปี = นำค่าภาคเรียน 2 มาหารจำนวนมาตรฐานในด้านนั้น
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.8rem' }}>
                  <thead>
                    <tr style={{ background: '#f3f4f6' }}>
                      <th style={{ padding: '7px 8px', border: '1px solid #e5e7eb', textAlign: 'center', width: '60px' }}>ตัวบ่งชี้</th>
                      <th style={{ padding: '7px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>ตัวบ่งชี้คุณลักษณะที่พึงประสงค์</th>
                      <th style={{ padding: '7px 8px', border: '1px solid #e5e7eb', textAlign: 'center', width: '90px' }}>ภาคเรียน 1</th>
                      <th style={{ padding: '7px 8px', border: '1px solid #e5e7eb', textAlign: 'center', width: '90px' }}>ภาคเรียน 2</th>
                      <th style={{ padding: '7px 8px', border: '1px solid #e5e7eb', textAlign: 'center', minWidth: '70px' }}>สรุปตลอดปี</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devDomains.map(domain => {
                      const _ds = (term) => domain.standards.flatMap(std =>
                        std.indicators.map(ind => ind.indScores[term]).filter(v => v !== null)
                      );
                      const domainT2Scores = _ds('term2').length ? _ds('term2') : _ds('term1');
                      const domainYearly = domainT2Scores.length
                        ? Math.round(domainT2Scores.reduce((a,b)=>a+b,0)/domainT2Scores.length)
                        : null;
                      return [
                        <tr key={`dom-${domain.id}`} style={{ background: domain.bg }}>
                          <td colSpan={4} style={{ padding: '5px 10px', border: '1px solid #e5e7eb', fontWeight: 900, fontSize: '.82rem', color: domain.color }}>
                            {domain.emoji} ด้าน{domain.label}
                          </td>
                          <td style={{ padding: '5px 10px', border: '1px solid #e5e7eb', textAlign: 'center', fontWeight: 900, fontSize: '.82rem', color: domain.color,
                            ...(domainYearly ? levelColor(domainYearly) : {}) }}>
                            {domainYearly ?? '—'}
                          </td>
                        </tr>,
                        ...domain.standards.flatMap(std => std.indicators).map((ind, si) => {
                          const r = v => (v === null || v === undefined) ? null : Math.round(v);
                          const t1 = r(ind.indScores.term1);
                          const t2 = r(ind.indScores.term2);
                          return (
                            <tr key={`ind-${domain.id}-${ind.id}`} style={{ background: si % 2 === 0 ? 'white' : '#fafafa' }}>
                              <td style={{ padding: '6px 8px', border: '1px solid #e5e7eb', textAlign: 'center', fontWeight: 700, color: '#6b7280' }}>{String(ind.id).replace(/(\d)ข/g,'$1')}</td>
                              <td style={{ padding: '6px 8px', border: '1px solid #e5e7eb', fontSize: '.78rem' }}>{String(ind.label).replace(/^ตัวบ่งชี้\s*[\d.ข]+\s*/, '')}</td>
                              <td style={{ padding: '6px 8px', border: '1px solid #e5e7eb', textAlign: 'center', fontWeight: 800, ...(t1 ? levelColor(t1) : {}) }}>
                                {t1 ?? '—'}
                              </td>
                              <td style={{ padding: '6px 8px', border: '1px solid #e5e7eb', textAlign: 'center', fontWeight: 800, ...(t2 ? levelColor(t2) : {}) }}>
                                {t2 ?? '—'}
                              </td>
                              <td style={{ padding: '6px 8px', border: '1px solid #e5e7eb', textAlign: 'center', fontWeight: 800, ...((t2 ?? t1) ? levelColor(t2 ?? t1) : {}) }}>
                                {t2 ?? t1 ?? '—'}
                              </td>
                            </tr>
                          );
                        }),
                      ];
                    })}
                  </tbody>
                </table>
              </div>

            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION 6: 4-Domain Yearly Summary + Criteria
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'domain4' && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '.9rem', color: '#111', marginBottom: '1rem' }}>
                ผลการประเมินความพร้อมด้านพัฒนาการทั้ง 4 ด้าน ตลอดปีการศึกษา
              </div>

              {/* ── 4-Domain summary table + bar chart ── */}
              <DomainSummarySection devDomains={devDomains} academicYear={academicYear} />


              {/* ── เกณฑ์สรุปผลการตัดสิน ── */}
              <div style={{
                border: '1.5px solid #e5e7eb',
                borderRadius: '12px',
                padding: '1.1rem 1.25rem',
                background: '#fafafa',
              }}>
                <div style={{ fontWeight: 800, fontSize: '.88rem', color: '#111', marginBottom: '1rem' }}>
                  เกณฑ์สรุปผลการตัดสิน
                </div>
                {[
                  { n: 3, label: 'ดี', desc: 'ผ่านเกณฑ์การประเมินในระดับดี มีพัฒนาการสูงกว่าหรือเป็นไปตามเกณฑ์มาตรฐาน' },
                  { n: 2, label: 'พอใช้', desc: 'ผ่านเกณฑ์การประเมินในระดับพอใช้ มีพัฒนาการเป็นไปตามเกณฑ์แต่ควรได้รับการส่งเสริมบางส่วน' },
                  { n: 1, label: 'ควรส่งเสริม', desc: 'ยังไม่ผ่านเกณฑ์การประเมินในบางรายการ ควรได้รับการดูแลช่วยเหลือเป็นพิเศษ' },
                ].map(({ n, label, desc }) => {
                  const lc = levelColor(n);
                  return (
                    <div key={n} style={{ display: 'flex', alignItems: 'flex-start', gap: '.85rem', marginBottom: '.75rem' }}>
                      <span style={{
                        flexShrink: 0,
                        background: lc.bg, color: lc.color,
                        borderRadius: '8px', padding: '3px 12px',
                        fontWeight: 800, fontSize: '.82rem',
                        border: `1.5px solid ${lc.color}55`,
                        whiteSpace: 'nowrap',
                      }}>
                        ระดับ {n} ({label})
                      </span>
                      <span style={{ fontSize: '.84rem', color: '#374151', lineHeight: 1.7, paddingTop: '2px' }}>
                        {desc}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION 6b: จุดเด่นและความสามารถผู้เรียน (ทั้ง 2 ภาคเรียน)
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'highlights' && (
            <HighlightsSection
              devDomains={devDomains}
              highlights={highlights}
              saveHighlight={saveHighlight}
            />
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION 7: Comments (Teacher / Parent / Director)
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'comments' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

              {/* Teacher Comments */}
              <div style={{ background: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: '12px', padding: '1rem 1.25rem' }}>
                <div style={{ fontWeight: 800, fontSize: '.88rem', color: '#1d4ed8', marginBottom: '1rem' }}>
                  🧑‍🏫 ความคิดเห็นของครู
                </div>
                {[1, 2].map(t => {
                  const topicScores = assessmentTopics?.map(topic => {
                    const inds = indicators.filter(i => i.domainId === topic.id);
                    const scores = inds.flatMap(ind =>
                      activities.filter(a => a.indicatorId === ind.id)
                        .map(act => student?.assessments?.indicators?.[ind.id]?.[act.id]?.score ?? null)
                    ).filter(v => v !== null);
                    return { label: topic.label, score: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
                  }) ?? [];

                  const handleAiComment = async () => {
                    if (!aiApiKey || !student) return;
                    setAiCommentLoading(p => ({ ...p, [t]: true }));
                    setAiCommentError(p => ({ ...p, [t]: '' }));
                    try {
                      const result = await callClaude(aiApiKey, buildTeacherCommentPrompt(student, topicScores, t));
                      saveRec({ teacherComments: { ...teacherComments, [`term${t}`]: result } });
                    } catch (e) {
                      setAiCommentError(p => ({ ...p, [t]: e.message }));
                    } finally {
                      setAiCommentLoading(p => ({ ...p, [t]: false }));
                    }
                  };

                  return (
                    <div key={t} style={{ marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', marginBottom: '.35rem' }}>
                        <div style={{ fontWeight: 700, fontSize: '.8rem', color: '#374151' }}>ภาคเรียนที่ {t}</div>
                        {aiApiKey && student && (
                          <button type="button" onClick={handleAiComment} disabled={aiCommentLoading[t]}
                            style={{
                              padding: '.2rem .65rem', borderRadius: '6px', border: 'none',
                              background: '#dbeafe', color: '#1d4ed8', fontFamily: 'inherit',
                              fontWeight: 700, fontSize: '.75rem', cursor: aiCommentLoading[t] ? 'wait' : 'pointer',
                            }}>
                            {aiCommentLoading[t] ? '⏳ กำลังเขียน…' : '✨ AI ช่วยเขียน'}
                          </button>
                        )}
                      </div>
                      {aiCommentError[t] && (
                        <div style={{ fontSize: '.78rem', color: '#dc2626', marginBottom: '.3rem' }}>❌ {aiCommentError[t]}</div>
                      )}
                      <textarea
                        value={teacherComments[`term${t}`]}
                        onChange={e => saveRec({ teacherComments: { ...teacherComments, [`term${t}`]: e.target.value } })}
                        rows={4}
                        placeholder={`บันทึกความคิดเห็นของครูประจำชั้น ภาคเรียนที่ ${t}...`}
                        style={{
                          width: '100%', padding: '8px 10px', border: '1px solid #93c5fd',
                          borderRadius: '8px', fontFamily: 'inherit', fontSize: '.82rem',
                          resize: 'vertical', boxSizing: 'border-box', background: 'white',
                        }}
                      />
                      <div style={{ display: 'flex', gap: '3rem', marginTop: '.5rem', fontSize: '.75rem', color: '#6b7280' }}>
                        <span>ลงชื่อ _________________________ (ครูประจำชั้น)</span>
                        <span>_________________________ ผู้อำนวยการ</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Parent Comments — ผู้ปกครองพิมพ์เองในหน้าผู้ปกครอง · ครูดู/พิมพ์แทนได้ */}
              <div style={{ background: '#faf5ff', border: '1.5px solid #e9d5ff', borderRadius: '12px', padding: '1rem 1.25rem' }}>
                <div style={{ fontWeight: 800, fontSize: '.88rem', color: '#7c3aed', marginBottom: '.25rem' }}>
                  👨‍👩‍👧 ความคิดเห็นของผู้ปกครอง
                </div>
                <div style={{ fontSize: '.74rem', color: '#6b7280', marginBottom: '.75rem' }}>
                  ผู้ปกครองพิมพ์เองได้ในหน้าผู้ปกครอง · ถ้าผู้ปกครองไม่สะดวก ครูพิมพ์แทนได้ที่นี่ (ขึ้นในแบบฟอร์มพิมพ์ อ.01 ทั้งสองแบบ)
                </div>
                {[1, 2].map(t => (
                  <div key={t} style={{ marginBottom: '.9rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '.8rem', color: '#374151', marginBottom: '.3rem' }}>
                      ภาคเรียนที่ {t}
                      {webParent[`term${t}At`] && <span style={{ marginLeft: '.5rem', color: '#059669', fontWeight: 600, fontSize: '.72rem' }}>
                        ✓ {webParent.by === 'teacher' ? 'ครูบันทึก' : 'ผู้ปกครองบันทึก'} {String(webParent[`term${t}At`]).slice(0, 10)}
                      </span>}
                    </div>
                    <textarea
                      value={parentComments[`term${t}`]}
                      onChange={e => recKey && setParentCommentRecords(prev => ({
                        ...prev,
                        [recKey]: { ...(prev?.[recKey] ?? {}), [`term${t}`]: e.target.value, [`term${t}At`]: new Date().toISOString(), by: 'teacher' },
                      }))}
                      rows={3}
                      placeholder={`ความคิดเห็นของผู้ปกครอง ภาคเรียนที่ ${t}...`}
                      style={{ width: '100%', padding: '8px 10px', border: '1px solid #d8b4fe', borderRadius: '8px', fontFamily: 'inherit', fontSize: '.82rem', resize: 'vertical', boxSizing: 'border-box', background: 'white' }}
                    />
                  </div>
                ))}
              </div>

              {/* Director's Comment — removed input; data stored via Admin panel */}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION: ความสามารถผู้เรียน (จาก AbilityAssessmentTab)
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'ability' && student && (() => {
            // ชุดความสามารถผู้เรียน หลักสูตร 2568 ตามระดับชั้นของห้อง (อ.1 / อ.2 / อ.3)
            const cn = student.className ?? '';
            const lvl = /อ\.?1|อนุบาล ?[1๑]/.test(cn) ? 'k1' : /อ\.?2|อนุบาล ?[2๒]/.test(cn) ? 'k2' : 'k3';
            const DSX = {
              k1: { key: 'c68_อ1', label: 'อ.1', list: COMPETENCIES_C68_อ1, byDomain: getCompetenciesByDomainอ1 },
              k2: { key: 'c68_อ2', label: 'อ.2', list: COMPETENCIES_C68_อ2, byDomain: getCompetenciesByDomainอ2 },
              k3: { key: 'c68',    label: 'อ.3', list: COMPETENCIES_C68,    byDomain: getCompetenciesByDomain },
            }[lvl];
            const scoresOfTerm = t => {
              const auto = derivedAbilityLevels(student, t); // ช่องที่ไม่ได้บันทึก → ใช้ค่าที่ระบบคำนวณจากประเมินพัฒนาการ
              return Object.fromEntries(
                DSX.list.map(i => [i.code, abilityAssessments?.[`${student.id}||${academicYear}||${t}||${DSX.key}`]?.[i.code] || (auto[i.code] ?? 0)])
              );
            };
            const countOfTerm = t => Object.values(scoresOfTerm(t)).filter(v => v > 0).length;
            const termFilled = { '1': countOfTerm('1'), '2': countOfTerm('2') };
            const abTerm = abilityTerm ?? (termFilled['1'] === 0 && termFilled['2'] > 0 ? '2' : '1');
            const c68Scores = scoresOfTerm(abTerm);
            const c68Filled = DSX.list.filter(i => c68Scores[i.code] > 0).length;

            const avgOf = (scores, indicators) => {
              const vals = indicators.map(i => scores[i.code]).filter(v => v > 0);
              return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
            };
            const labelColor = v => v >= 2.5 ? '#059669' : v >= 1.5 ? '#d97706' : v > 0 ? '#dc2626' : '#9ca3af';
            const levelLabel = v => v >= 2.5 ? 'ดี' : v >= 1.5 ? 'พอใช้' : v > 0 ? 'ควรส่งเสริม' : '—';

            return (
              <div {...ui('space-y-6 mt-4')}>
                <p {...ui('text-xs text-gray-400')}>
                  ข้อมูลนี้ดึงจากเมนู "ประเมินความสามารถผู้เรียนหลักสูตร 2568" · ปีการศึกษา {academicYear} · ภาคเรียนที่ {abTerm}
                </p>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  {['1','2'].map(t => (
                    <button key={t} type="button" onClick={() => setAbilityTerm(t)}
                      style={{ padding: '4px 14px', borderRadius: '999px', fontSize: '.78rem', cursor: 'pointer', fontWeight: abTerm === t ? 700 : 400,
                        border: abTerm === t ? '1px solid #7c3aed' : '1px solid #e5e7eb',
                        background: abTerm === t ? '#7c3aed' : '#fff', color: abTerm === t ? '#fff' : '#374151' }}>
                      ภาคเรียน {t} ({termFilled[t]}/{DSX.list.length})
                    </button>
                  ))}
                </div>

                {/* ─── C68: ความสามารถสิ้นปี อ.3 ─────────────────── */}
                {(
                  <div {...ui('bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden')}>
                    <div {...ui('px-4 py-3 bg-purple-50 border-b border-purple-100 flex items-center justify-between')}>
                      <div>
                        <span {...ui('font-semibold text-sm text-purple-800')}>🎯 ความสามารถผู้เรียนสิ้นปี พ.ศ. 2568 ({DSX.label})</span>
                        <span {...ui('ml-2 text-xs text-purple-500')}>4 ด้าน · {DSX.list.length} ความสามารถ</span>
                      </div>
                      <span {...ui(`text-xs font-medium ${c68Filled > 0 ? 'text-purple-600' : 'text-gray-400'}`)}>
                        ประเมินแล้ว {c68Filled}/{DSX.list.length} ข้อ
                      </span>
                    </div>
                    {c68Filled === 0 ? (
                      <p {...ui('px-4 py-8 text-center text-gray-400 text-sm')}>ยังไม่มีข้อมูลการประเมิน</p>
                    ) : (
                      <div {...ui('divide-y divide-gray-50')}>
                        {DOMAINS_C68.map(d => {
                          const items = DSX.byDomain(d.id);
                          const avg = avgOf(c68Scores, items);
                          const passCount = items.filter(i => c68Scores[i.code] >= 2).length;
                          return (
                            <div key={d.id} {...ui('px-4 py-3')}>
                              <div {...ui('flex items-center justify-between mb-2')}>
                                <span {...ui('text-sm font-semibold', { color: d.color })}>
                                  {d.icon} {d.label}
                                </span>
                                {avg > 0 && (
                                  <span {...ui('text-xs font-bold', { color: labelColor(avg) })}>
                                    ผ่าน {passCount}/{items.length} · เฉลี่ย {avg.toFixed(2)}
                                  </span>
                                )}
                              </div>
                              <div {...ui('space-y-1.5')}>
                                {items.map(ind => {
                                  const sc = c68Scores[ind.code];
                                  const meta = SCALE_C68[sc];
                                  const passed = sc >= 2;
                                  return (
                                    <div key={String(ind.code).replace(/(\d)ข/g,'$1')}
                                      {...ui('flex items-start gap-2 text-xs')}>
                                      <div {...ui(`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center font-bold shrink-0 text-[10px] ${
                                        sc === 0 ? 'bg-gray-100 text-gray-300' :
                                        passed ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-500'
                                      }`)}>{sc === 0 ? '—' : passed ? '✓' : '✗'}</div>
                                      <div {...ui('flex-1')}>
                                        <span {...ui('font-mono font-bold', { color: d.color })}>{String(ind.code).replace(/(\d)ข/g,'$1')}</span>
                                        <span {...ui('text-gray-700 ml-1')}>{ind.label}</span>
                                        {meta && <span {...ui('ml-1 font-semibold', { color: meta.color })}>({meta.label})</span>}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

              </div>
            );
          })()}

          {/* ══════════════════════════════════════════════════════════
              SECTION 7: Philosophy & Vision (static)
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'philosophy' && (
            <div>
              {/* Philosophy */}
              <div style={{
                background: '#fefce8', border: '2px solid #fde047',
                borderRadius: '12px', padding: '1.25rem 1.5rem', marginBottom: '1.25rem',
              }}>
                <div style={{ fontWeight: 900, fontSize: '.95rem', color: '#713f12', textAlign: 'center', marginBottom: '.75rem', letterSpacing: '.04em' }}>
                  ปรัชญาการศึกษาปฐมวัย
                </div>
                <p style={{ fontSize: '.85rem', color: '#374151', lineHeight: 1.9, margin: 0, textAlign: 'justify', textIndent: '2em' }}>
                  {schoolPhilosophy?.trim() || PHILOSOPHY_TEXT}
                </p>
              </div>

              {/* Vision */}
              <div style={{
                background: '#f0fdf4', border: '2px solid #86efac',
                borderRadius: '12px', padding: '1.25rem 1.5rem',
              }}>
                <div style={{ fontWeight: 900, fontSize: '.95rem', color: '#15803d', textAlign: 'center', marginBottom: '.75rem', letterSpacing: '.04em' }}>
                  วิสัยทัศน์
                </div>
                <p style={{ fontSize: '.85rem', color: '#374151', lineHeight: 1.9, margin: 0, textAlign: 'justify', textIndent: '2em' }}>
                  {schoolVision?.trim() || VISION_TEXT}
                </p>
              </div>

              <div style={{ marginTop: '.75rem', fontSize: '.72rem', color: '#9ca3af', textAlign: 'center' }}>
                ตามหลักสูตรการศึกษาปฐมวัย พุทธศักราช 2568
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              SECTION 8: Growth Standard Table (WHO 2006)
          ══════════════════════════════════════════════════════════ */}
          {activeSection === 'growthtable' && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '.9rem', color: '#111', marginBottom: '.25rem' }}>
                ตารางแสดงการเจริญเติบโตของเพศชายและหญิง อายุ 3–6 ปี
              </div>
              <div style={{ fontSize: '.72rem', color: '#6b7280', marginBottom: '.75rem' }}>
                มาตรฐานการเจริญเติบโตองค์การอนามัยโลก WHO 2006 (5 ปี 1–11 เดือนใช้ WHO 2007 · 6 ปีขึ้นไปใช้เกณฑ์อ้างอิงกรมอนามัย พ.ศ. 2564) · ตั้งแต่ = –2SD · จนถึง = +2SD
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: '.76rem', width: '100%' }}>
                  <thead>
                    <tr style={{ background: '#1e3a5f', color: 'white' }}>
                      <th rowSpan={3} style={{ padding: '6px 10px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>ปี</th>
                      <th rowSpan={3} style={{ padding: '6px 10px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>เดือน</th>
                      <th colSpan={4} style={{ padding: '6px 10px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>น้ำหนักมาตรฐาน (กิโลกรัม)</th>
                      <th colSpan={4} style={{ padding: '6px 10px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>ส่วนสูงมาตรฐาน (เซนติเมตร)</th>
                    </tr>
                    <tr style={{ background: '#1e3a5f', color: 'white' }}>
                      <th colSpan={2} style={{ padding: '4px 8px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>ชาย</th>
                      <th colSpan={2} style={{ padding: '4px 8px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>หญิง</th>
                      <th colSpan={2} style={{ padding: '4px 8px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>ชาย</th>
                      <th colSpan={2} style={{ padding: '4px 8px', border: '1px solid #374151', background: '#1e3a5f', color: 'white', textAlign: 'center' }}>หญิง</th>
                    </tr>
                    <tr style={{ background: '#2d4a6e', color: '#e5e7eb', fontSize: '.7rem' }}>
                      {['ตั้งแต่','จนถึง','ตั้งแต่','จนถึง','ตั้งแต่','จนถึง','ตั้งแต่','จนถึง'].map((l,i) => (
                        <th key={i} style={{ padding: '3px 6px', border: '1px solid #374151', background: '#2d4a6e', color: '#e5e7eb', textAlign: 'center', fontWeight: 500 }}>{l}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {GROWTH_ROWS.map((r, idx) => {
                      const isFirstOfYear = r.month === 0;
                      return (
                        <tr key={idx} style={{ background: isFirstOfYear ? '#eff6ff' : idx % 2 === 0 ? 'white' : '#f9fafb' }}>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center', fontWeight: isFirstOfYear ? 800 : 400 }}>{r.month === 0 ? r.year : ''}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.month}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.bwl}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.bwh}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.gwl}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.gwh}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.bhl}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.bhh}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.ghl}</td>
                          <td style={{ padding: '4px 8px', border: '1px solid #e5e7eb', textAlign: 'center' }}>{r.ghh}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Legend */}
              <div style={{
                marginTop: '1rem', display: 'flex', gap: '1rem', flexWrap: 'wrap',
                padding: '.75rem 1rem', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', fontSize: '.78rem',
              }}>
                <div><strong>น้ำหนักตามเกณฑ์อายุ:</strong> ดัชนีบ่งชี้ภาวะโภชนาการที่เป็นอยู่ปัจจุบัน</div>
                <div><strong>ส่วนสูงตามเกณฑ์อายุ:</strong> ดัชนีบ่งชี้ภาวะโภชนาการระยะยาว (การเจริญเติบโตทางโครงสร้าง)</div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
