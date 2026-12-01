import { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { STORAGE_KEYS, clearAllStorage } from '../constants/storageKeys';
import { DEFAULT_AUTH_CONFIG, TEST_ACCOUNTS, TEST_ACCOUNTS_ENABLED } from '../constants/auth';
import {
  INITIAL_STUDENTS,
  INITIAL_TEACHERS,
  INITIAL_SCHOOLS,
  INITIAL_CLASSES,
  INITIAL_HOLIDAYS,
  DEFAULT_ASSESSMENT_TOPICS,
  DEFAULT_ANNOUNCEMENTS,
  DEFAULT_ACADEMIC_YEARS,
} from '../data/initialData';
import { INITIAL_INDICATORS, INITIAL_ACTIVITIES } from '../data/flatIndicators';
import { mergeById, indexById, MERGE_FIELDS, stableStringify } from '../lib/mergeById';
import { mergeDayRecords, recomputeAllAttendanceBySchoolDays } from '../utils/attendance';
import { getMondayOf, compareStudents, compareClassNames, registerMakeupDates } from '../utils/helpers';
import { buildAppSnapshot, validateSnapshot } from '../utils/appSnapshot';
import { pullSnapshotFromCloud, pushSnapshotToCloud } from '../lib/cloudSync';
import { isSupabaseConfigured } from '../lib/supabase';
import { isFirebaseConfigured, db } from '../lib/firebase';
import { collection, onSnapshot, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { logSync, setSyncLogContext } from '../lib/syncLog';
import { pushSystemLog, makeLogEntry, actorName } from '../lib/systemLog';

// ตัวตั้งค่าข้อมูลที่ผู้ใช้แก้ผ่านหน้าจอ → บันทึกในบันทึกการใช้งานระบบ (ครั้งแรกในรอบ 60 วินาทีต่อชุดข้อมูล)
// หมายเหตุ: ครอบเฉพาะตัวที่ส่งออกให้หน้าจอใช้ — การซิงก์/ดึงข้อมูลภายในใช้ตัวจริง จึงไม่ถูกนับเป็นการแก้ไขของผู้ใช้
const LOGGED_SETTERS = {
  setStudents: 'ข้อมูลนักเรียน', setTeachers: 'ข้อมูลครู', setClasses: 'ห้องเรียน', setSchools: 'ข้อมูลโรงเรียน',
  setHolidays: 'วันหยุด', setSpecialHolidays: 'วันหยุดพิเศษ', setSpecialEvents: 'กิจกรรมวันสำคัญ',
  setAssessmentTopics: 'หัวข้อประเมิน', setIndicators: 'ตัวบ่งชี้', setActivities: 'กิจกรรมตัวบ่งชี้',
  setQaData: 'ข้อมูลมาตรฐาน', setAnnouncements: 'ประกาศ',
  setPickupRecords: 'การรับ-ส่งนักเรียน', setMediaRecords: 'ทะเบียนผลิตสื่อ', setMediaBorrowRecords: 'ยืม-คืนสื่อ',
  setCornerRecords: 'มุมประสบการณ์', setCornerDefs: 'มุมประสบการณ์', setInnerCornerRecords: 'มุมในห้อง', setInnerCornerDefs: 'มุมในห้อง',
  setClassInnerCornerKeys: 'มุมในห้อง', setClassOuterCornerKeys: 'มุมนอกห้อง',
  setHealthCheckRecords: 'ตรวจสุขภาพ', setIllnessCheckRecords: 'คัดกรองอาการป่วย', setToothBrushRecords: 'แปรงฟัน',
  setLunchRecords: 'อาหารกลางวัน', setMilkRecords: 'นม', setNutritionRecords: 'ภาวะโภชนาการ', setDailyRoutineRecords: 'กิจวัตรประจำวัน',
  setStudentReportRecords: 'สมุดรายงาน อ.01', setAbilityAssessments: 'ประเมินความสามารถผู้เรียน',
  setMeasurementDates: 'เดือนวัดน้ำหนัก/ส่วนสูง', setParentCommentDeadlines: 'กำหนดวันความคิดเห็นผู้ปกครอง',
  setMenuPermissions: 'สิทธิ์การใช้เมนู', setAcademicYear: 'ปีการศึกษา', setAcademicYears: 'รายการปีการศึกษา',
  setCurrentTerm: 'ภาคเรียนปัจจุบัน', setLockedTerms: 'การล็อกภาคเรียน', setSchoolTerms: 'ภาคเรียน', setYearDirectors: 'ผู้อำนวยการประจำปี',
  setSchoolName: 'ข้อมูลโรงเรียน', setSchoolLogo: 'ข้อมูลโรงเรียน', setSchoolSlogan: 'ข้อมูลโรงเรียน', setLocalGovSlogan: 'ข้อมูลโรงเรียน',
  setSchoolPhilosophy: 'ข้อมูลโรงเรียน', setSchoolVision: 'ข้อมูลโรงเรียน', setSchoolDirectorName: 'ข้อมูลโรงเรียน',
  setAiApiKey: 'ค่า API key', setImgbbApiKey: 'ค่า API key',
};
const _lastLogged = {};
import { AUTO_BASE_SOURCES, AUTO_ROUTINE_SOURCES, cornerSourcesFor } from '../utils/autoDevelopment';
import { scheduleParentViewPush, pushSnapshotToFirebase, pullSnapshotFromFirebase, pullClassAssessments, pullAllClassAssessments, pushClassAssessments, pushAutoDevDay, pullAutoDevLedgers, listDailyBackups, pullDailyBackupById, pushDailyDataToFirebase, pullDailyDataFromFirebase, seedDailyBaseline, getSyncDebug, resetSyncDebug } from '../lib/firebaseSync';

import { firebaseLogin, firebaseLogout, onFirebaseAuthChange } from '../lib/firebaseAuth';
import { SERVER_AUTH, parentLoginServer, fetchMyChild, currentClaims } from '../lib/serverAuth';
import {
  readWorkbookFromFile,
  parseStudentAssessmentWorkbook,
  parseQaStandardWorkbook,
  mergeImportedStudents,
} from '../utils/importExcel2568';

const AppContext = createContext(null);

// กิจกรรม 46–49 (หลักสูตร 2568) ต้องมีเสมอ — snapshot เก่าในระบบที่ไม่มี 4 ข้อนี้ เคยทับกิจกรรมในเครื่องจนหาย
// เติมเฉพาะรหัสที่ขาด ไม่แตะรายการที่มีอยู่
const ensureCurriculumActivities = (list) => {
  const have = new Set((list ?? []).map(a => a.id));
  const add = INITIAL_ACTIVITIES.filter(a => Number(a.no) >= 46 && !have.has(a.id));
  return add.length ? [...(list ?? []), ...add] : list;
};

// รวมแมปซ้อนแบบลึก — ค่าใน b ทับค่าใน a ที่ใบเดียวกัน ส่วนที่มีแต่ใน a ยังอยู่ (ใช้รวมข้อมูลรายวันจากเมฆกับในเครื่อง)
// ตัดข้อมูลหนักออกจากนักเรียนก่อนส่ง/เทียบ (รูป base64 + คะแนน indicators ที่เก็บแยกใน classAssessments)
function stripStudentForSync(s) {
  let out = { ...s };
  if (out.photo?.startsWith('data:')) { const { photo: _p, ...rest } = out; out = rest; }
  if (out.assessments?.indicators) {
    const { indicators: _i, ...restA } = out.assessments;
    out = { ...out, assessments: restA };
  }
  return out;
}

function deepMergeObjects(a, b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return b;
  const out = { ...a };
  Object.keys(b).forEach((k) => { out[k] = deepMergeObjects(a[k], b[k]); });
  return out;
}

export function AppProvider({ children }) {
  // อ่านจาก localStorage ใน lazy initializer (synchronous → ไม่มี flash of login page)
  const [role, setRole] = useState(() => {
    try {
      const raw = localStorage.getItem('kt_role');
      return (raw && raw !== 'null') ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('kt_sessionUser');
      return (raw && raw !== 'null') ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [firebaseUser, setFirebaseUser] = useState(null);

  // เขียน role/user ลง localStorage ทันที (synchronous) — ไม่พึ่ง useEffect timing
  const persistSession = useCallback((nextRole, nextUser) => {
    setRole(nextRole);
    setUser(nextUser);
    try {
      if (nextRole) {
        localStorage.setItem('kt_role',        JSON.stringify(nextRole));
        localStorage.setItem('kt_sessionUser', JSON.stringify(nextUser));
      } else {
        localStorage.removeItem('kt_role');
        localStorage.removeItem('kt_sessionUser');
      }
    } catch { /* ignore quota errors */ }
  }, []);

  // ─── Single-session token ─────────────────────────────────────────────────
  // เก็บ token ของ session ปัจจุบัน — ใช้เปรียบเทียบกับ Firestore
  const sessionTokenRef = useRef(null);

  // สร้าง unique key ต่อ user เพื่อใช้เป็น Firestore doc id
  const getSessionKey = (r, u) => {
    if (!r || !u) return null;
    if (r === 'admin')   return 'admin';
    if (r === 'teacher') return `teacher_${u.teacherId}`;
    if (r === 'parent')  return `parent_${u.studentId}`;
    return null;
  };

  // helper: เขียน session token ลง Firestore (fire-and-forget)
  const writeSessionToken = useCallback((r, u) => {
    if (!isFirebaseConfigured || !db) return;
    const key = getSessionKey(r, u);
    if (!key) return;
    const token = Date.now().toString(36) + Math.random().toString(36).slice(2);
    sessionTokenRef.current = token;
    try { localStorage.setItem('kt_sessionToken', token); } catch { /* ignore */ }
    setDoc(doc(db, 'sessions', key), { token, loginAt: new Date().toISOString() }).catch(() => {});
  }, []);

  // ฟัง Firebase Auth state
  useEffect(() => {
    return onFirebaseAuthChange(fbUser => setFirebaseUser(fbUser));
  }, []);

  const [students, setStudents] = useLocalStorage(STORAGE_KEYS.students, INITIAL_STUDENTS);
  const [teachers, setTeachers] = useLocalStorage(STORAGE_KEYS.teachers, INITIAL_TEACHERS);
  const [classes, setClasses] = useLocalStorage(STORAGE_KEYS.classes, INITIAL_CLASSES);

  // ── Migration: อัปเดตครูรำภา สุขอยู่ แทนที่ปภัสสร เกิดเต็ม (อ.1/1) ──
  useEffect(() => {
    const OLD_EMAIL = 'Papassorn411@gmail.com';
    const OLD_EMAIL_LC = OLD_EMAIL.toLowerCase();
    const needsMigration = teachers.some(
      t => t.id === 1 && (t.email?.toLowerCase() === OLD_EMAIL_LC)
    );
    if (!needsMigration) return;
    setTeachers(prev => prev.map(t =>
      t.id === 1
        ? { ...t,
            name:     'คุณครูรำภา สุขอยู่',
            email:    'rumpa.sukyu@gmail.com',
            username: 'rumpa.sukyu',
          }
        : t
    ));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [schools, setSchools] = useLocalStorage(STORAGE_KEYS.schools, INITIAL_SCHOOLS);
  const [holidays, setHolidays] = useLocalStorage(STORAGE_KEYS.holidays, INITIAL_HOLIDAYS);
  const [specialHolidays, setSpecialHolidays] = useLocalStorage(STORAGE_KEYS.specialHolidays, []);
  // วันหยุดที่ทุกหน้าใช้ = วันหยุดราชการ + วันหยุดพิเศษของโรงเรียน (ข้อมูลดิบ holidays ยังแก้ไขแยกได้ที่หน้าวันหยุดราชการ)
  // และลงทะเบียนวันเรียนชดเชยให้ฟังก์ชันตรวจเสาร์–อาทิตย์รู้ (เขียนซ้ำได้ ไม่มีผลข้างเคียง)
  const holidaysEffective = useMemo(() => {
    registerMakeupDates((specialHolidays ?? []).map(h => h.makeupDate).filter(Boolean));
    const extra = (specialHolidays ?? [])
      .filter(h => h.offDate)
      .map(h => ({ id: `sp-${h.id}`, date: h.offDate, label: h.offLabel, type: 'Special' }));
    return [...(holidays ?? []), ...extra];
  }, [holidays, specialHolidays]);
  const [menuPermissions, setMenuPermissions] = useLocalStorage(STORAGE_KEYS.menuPermissions, {}); // { [userId]: { [tabId]: false } }

  // ── ตารางกิจกรรม (Firestore-backed) ──────────────────────────────────────
  const [activitySchedule, setActivitySchedule] = useState([]);
  useEffect(() => {
    if (!isFirebaseConfigured || !db) return;
    const unsub = onSnapshot(collection(db, 'activitySchedule'), snap => {
      if (!snap.empty) {
        setActivitySchedule(snap.docs.map(d => ({ ...d.data(), id: d.id })));
      }
    });
    return () => unsub();
  }, []);

  const [authConfig, setAuthConfig] = useLocalStorage(STORAGE_KEYS.authConfig, DEFAULT_AUTH_CONFIG);
  const [assessmentTopics, setAssessmentTopics] = useLocalStorage(
    STORAGE_KEYS.assessmentTopics,
    DEFAULT_ASSESSMENT_TOPICS,
  );
  const [announcements, setAnnouncements] = useLocalStorage(
    STORAGE_KEYS.announcements,
    DEFAULT_ANNOUNCEMENTS,
  );
  const [academicYears, setAcademicYears] = useLocalStorage(
    STORAGE_KEYS.academicYears,
    DEFAULT_ACADEMIC_YEARS,
  );
  const [schoolName, setSchoolName] = useLocalStorage(
    STORAGE_KEYS.schoolName,
    INITIAL_SCHOOLS[0].name,
  );
  const [schoolPhilosophy, setSchoolPhilosophy] = useLocalStorage(STORAGE_KEYS.schoolPhilosophy,
    'การศึกษาปฐมวัย เป็นการพัฒนาเด็กตั้งแต่แรกเกิดถึง 6 ปีบริบูรณ์ อย่างเป็นองค์รวมบนพื้นฐานการอบรมเลี้ยงดูและการส่งเสริมกระบวนการเรียนรู้ที่สนองต่อธรรมชาติและพัฒนาการตามวัยของเด็กแต่ละคนให้เต็มตามศักยภาพ ภายใต้บริบทสังคมและวัฒนธรรมที่เด็กอาศัยอยู่ ด้วยความรัก ความเอื้ออาทร และความเข้าใจของทุกคน เพื่อสร้างรากฐานคุณภาพชีวิตให้เด็กพัฒนาไปสู่ความเป็นมนุษย์ที่สมบูรณ์ เกิดคุณค่าต่อตนเอง ครอบครัว ชุมชน สังคม และประเทศชาติ');
  const [schoolVision, setSchoolVision] = useLocalStorage(STORAGE_KEYS.schoolVision,
    'หลักสูตรการศึกษาปฐมวัยมุ่งพัฒนาเด็กทุกคนให้ได้รับการพัฒนาด้านร่างกาย อารมณ์ จิตใจ สังคมและสติปัญญา อย่างมีคุณภาพและต่อเนื่อง ได้รับการจัดประสบการณ์การเรียนรู้อย่างมีความสุขและเหมาะสมตามวัย มีทักษะชีวิต และปฏิบัติตนตามหลักปรัชญาของเศรษฐกิจพอเพียง เป็นคนดี มีวินัย และสำนึกความเป็นไทย โดยความร่วมมือระหว่างสถานศึกษา พ่อแม่ ครอบครัว ชุมชน และทุกฝ่ายที่เกี่ยวข้องกับการพัฒนาเด็ก');
  const [localGovSlogan, setLocalGovSlogan] = useLocalStorage(STORAGE_KEYS.localGovSlogan,
    'เด็กเล็กเบิกบาน วิชาการก้าวหน้า เยาวชนพัฒนา ปวงประชาร่วมใจ');
  const [schoolSlogan, setSchoolSlogan] = useLocalStorage(STORAGE_KEYS.schoolSlogan,
    'วินัยดี มีวิชา กีฬาเด่น เป็นโรงเรียนของชุมชน');
  const [schoolLogo, setSchoolLogo] = useLocalStorage(STORAGE_KEYS.schoolLogo, '');
  const [schoolDirectorName, setSchoolDirectorName] = useLocalStorage(STORAGE_KEYS.schoolDirectorName, '');
  const [yearDirectors, setYearDirectors] = useLocalStorage(STORAGE_KEYS.yearDirectors, {});
  const [academicYear, setAcademicYear] = useLocalStorage(STORAGE_KEYS.academicYear, '2569');
  const [dailyRecords, setDailyRecords] = useLocalStorage(STORAGE_KEYS.dailyRecords, {});
  const [qaData, setQaData] = useLocalStorage(STORAGE_KEYS.qaData, null);
  const [indicators, setIndicators] = useLocalStorage(STORAGE_KEYS.indicators, INITIAL_INDICATORS);
  const [activities, setActivities] = useLocalStorage(STORAGE_KEYS.activities, INITIAL_ACTIVITIES);
  const [schoolTerms, setSchoolTerms] = useLocalStorage(STORAGE_KEYS.schoolTerms, {});
  const [lockedTerms, setLockedTerms] = useLocalStorage(STORAGE_KEYS.lockedTerms, {});
  const [currentTerm, setCurrentTerm] = useLocalStorage(STORAGE_KEYS.currentTerm, '1');
  const [aiApiKey, setAiApiKey] = useLocalStorage(STORAGE_KEYS.aiApiKey, '');
  const [imgbbApiKey, setImgbbApiKey] = useLocalStorage(STORAGE_KEYS.imgbbApiKey, '');
  const [activityLogs, setActivityLogs] = useLocalStorage(STORAGE_KEYS.activityLogs, []);
  const [systemLogs, setSystemLogs]     = useLocalStorage(STORAGE_KEYS.systemLogs, []);
  // บันทึกการใช้งาน: เก็บในเครื่อง + ส่งขึ้น Firestore ให้ทุกเครื่องเห็น (userName ว่าง = ใช้ผู้ใช้ปัจจุบัน)
  const logSystem = useCallback((e) => {
    const entry = makeLogEntry({ ...e, userName: e.userName || actorName(user, role) });
    setSystemLogs(prev => [entry, ...prev].slice(0, 2000));
    pushSystemLog(entry);
  }, [setSystemLogs, user, role]);
  const [pickupRecords, setPickupRecords] = useLocalStorage(STORAGE_KEYS.pickupRecords, {});
  const [mediaRecords,        setMediaRecords]        = useLocalStorage(STORAGE_KEYS.mediaRecords,        []);
  const [mediaBorrowRecords,  setMediaBorrowRecords]  = useLocalStorage(STORAGE_KEYS.mediaBorrowRecords,  []);
  const [cornerRecords,      setCornerRecords]      = useLocalStorage(STORAGE_KEYS.cornerRecords,      {});
  const [innerCornerRecords, setInnerCornerRecords] = useLocalStorage(STORAGE_KEYS.innerCornerRecords, {});
  const [cornerDefs, setCornerDefs] = useLocalStorage(STORAGE_KEYS.cornerDefs, [
    { key: 'wasteSort',    label: 'คัดแยกขยะ' },
    { key: 'organicWaste', label: 'ขยะอินทรีย์' },
    { key: 'garden',       label: 'แปลงปลูกผัก' },
    { key: 'learningRoom', label: 'ห้องแหล่งเรียนรู้' },
    { key: 'computerRoom', label: 'ห้องคอมพิวเตอร์' },
    { key: 'trafficSign',  label: 'เครื่องหมายจราจร' },
  ]);
  const [innerCornerDefs, setInnerCornerDefs] = useLocalStorage(STORAGE_KEYS.innerCornerDefs, [
    { key: 'block',    label: 'มุมบล็อก' },
    { key: 'story',    label: 'มุมนิทาน' },
    { key: 'lego',     label: 'มุมเลโก้' },
    { key: 'creative', label: 'มุมสร้างสรรค์' },
    { key: 'roleplay', label: 'มุมบทบาทสมมติ' },
    { key: 'media',    label: 'มุมสื่อ' },
  ]);
  const [classInnerCornerKeys, setClassInnerCornerKeys] = useLocalStorage(STORAGE_KEYS.classInnerCornerKeys, {});
  const [classOuterCornerKeys, setClassOuterCornerKeys] = useLocalStorage(STORAGE_KEYS.classOuterCornerKeys, {});
  const [healthCheckRecords,  setHealthCheckRecords]  = useLocalStorage(STORAGE_KEYS.healthCheckRecords,  {});
  const [illnessCheckRecords, setIllnessCheckRecords] = useLocalStorage(STORAGE_KEYS.illnessCheckRecords, {});
  const [toothBrushRecords,   setToothBrushRecords]   = useLocalStorage(STORAGE_KEYS.toothBrushRecords,   {});
  const [lunchRecords,        setLunchRecords]        = useLocalStorage(STORAGE_KEYS.lunchRecords,        {});
  const [milkRecords,         setMilkRecords]         = useLocalStorage(STORAGE_KEYS.milkRecords,         {});
  const [nutritionRecords,    setNutritionRecords]    = useLocalStorage(STORAGE_KEYS.nutritionRecords,    {});
  const [dailyRoutineRecords, setDailyRoutineRecords] = useLocalStorage(STORAGE_KEYS.dailyRoutineRecords, {});
  const [specialEvents,       setSpecialEvents]       = useLocalStorage(STORAGE_KEYS.specialEvents,       {});
  const [studentReportRecords, setStudentReportRecords] = useLocalStorage(STORAGE_KEYS.studentReportRecords, {});
  const [parentCommentRecords, setParentCommentRecords] = useLocalStorage(STORAGE_KEYS.parentCommentRecords, {});
  const [abilityAssessments,  setAbilityAssessments]  = useLocalStorage(STORAGE_KEYS.abilityAssessments, {});
  const [autoDevLedger,       setAutoDevLedger]       = useLocalStorage(STORAGE_KEYS.autoDevLedger, {});
  const [tourRecords,         setTourRecords]         = useLocalStorage(STORAGE_KEYS.tourRecords, []);
  const [lang,                setLang]                = useLocalStorage(STORAGE_KEYS.lang, 'th');
  const [measurementDates, setMeasurementDates] = useLocalStorage(STORAGE_KEYS.measurementDates, {
    t1m1: '', // ภาคเรียน 1 ครั้งที่ 1 (อ้างอิง มิ.ย.)
    t1m2: '', // ภาคเรียน 1 ครั้งที่ 2 (อ้างอิง ก.ย.)
    t2m1: '', // ภาคเรียน 2 ครั้งที่ 1 (อ้างอิง ธ.ค.)
    t2m2: '', // ภาคเรียน 2 ครั้งที่ 2 (อ้างอิง ก.พ.)
  });
  const [parentCommentDeadlines, setParentCommentDeadlines] = useLocalStorage(
    STORAGE_KEYS.parentCommentDeadlines,
    { term1: '', term2: '' } // YYYY-MM-DD — ว่างหมายถึงไม่ล็อก
  );

  // ── One-time migration: แปลง 'H' → '√' ใน milk/lunch/toothbrush records ──
  // (เดิม auto-fill ใช้ 'H' เป็นสัญลักษณ์ "ดื่มนม" ต่อมาเปลี่ยนเป็น '√')
  useEffect(() => {
    const migrateHToCheck = (records, setter) => {
      let needsUpdate = false;
      const updated = {};
      Object.entries(records).forEach(([rKey, rec]) => {
        const newStudents = {};
        let recChanged = false;
        Object.entries(rec.students ?? {}).forEach(([sid, sData]) => {
          const newDays = {};
          let dayChanged = false;
          Object.entries(sData.days ?? {}).forEach(([day, val]) => {
            if (val === 'H') { newDays[day] = '√'; dayChanged = true; }
            else newDays[day] = val;
          });
          newStudents[sid] = dayChanged ? { ...sData, days: newDays } : sData;
          if (dayChanged) recChanged = true;
        });
        updated[rKey] = recChanged ? { ...rec, students: newStudents } : rec;
        if (recChanged) needsUpdate = true;
      });
      if (needsUpdate) { console.log('[KinderTrack] migrated H→√'); setter(updated); }
    };
    migrateHToCheck(milkRecords, setMilkRecords);
    migrateHToCheck(lunchRecords, setLunchRecords);
    migrateHToCheck(toothBrushRecords, setToothBrushRecords);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // run once on mount

  // ── One-time migration: เพิ่ม domain ที่หายไปใน indicators/activities ──────
  // บางเครื่องอาจมี indicators ที่โหลดมาจาก snapshot เก่า (ก่อนเพิ่ม citizen/cognitive)
  // → เติมเฉพาะ domain ที่ขาดหายจาก INITIAL_INDICATORS
  useEffect(() => {
    const REQUIRED_DOMAINS = ['physical', 'emotional', 'citizen', 'cognitive'];
    const presentDomains = new Set((indicators ?? []).map(i => i.domainId));
    const missingDomains = REQUIRED_DOMAINS.filter(d => !presentDomains.has(d));
    if (missingDomains.length > 0) {
      const addInds = INITIAL_INDICATORS.filter(i => missingDomains.includes(i.domainId));
      const addActs = INITIAL_ACTIVITIES.filter(a => missingDomains.includes(a.domainId));
      if (addInds.length > 0) setIndicators(prev => [...(prev ?? []), ...addInds]);
      if (addActs.length > 0) setActivities(prev => [...(prev ?? []), ...addActs]);
      console.info(`[KinderTrack] Migration: restored missing indicator domains: ${missingDomains.join(', ')}`);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // run once on mount

  // ── One-time migration: เพิ่มกิจกรรมใหม่ให้ข้อมูลกิจกรรมที่บันทึกไว้เดิม ──
  // 46–48 (3.4 ประหยัด · 4.8 จำนวน · 4.9 มิติสัมพันธ์), 49 (3.2/3.3 มารยาทไทย-รักชาติ)
  // เติมครั้งเดียวต่อเครื่องต่อชุด (ถ้าลบทีหลังจะไม่เติมกลับ)
  useEffect(() => {
    if (!Array.isArray(activities) || activities.length === 0) return;
    const BATCHES = [
      { flag: 'kt_actMig_46_48', nos: ['46', '47', '48'] },
      { flag: 'kt_actMig_49',    nos: ['49'] },
      { flag: 'kt_actMig_46_49_v2', nos: ['46', '47', '48', '49'] },   // เติมซ้ำ: เครื่องที่ 46–49 หายไปหลัง pull snapshot เก่า
    ];
    BATCHES.forEach(({ flag, nos }) => {
      try { if (localStorage.getItem(flag)) return; } catch { /* ignore */ }
      const have = new Set(activities.map(a => a.id));
      const add = INITIAL_ACTIVITIES.filter(a => nos.includes(String(a.no)) && !have.has(a.id));
      if (add.length) setActivities(prev => [...(prev ?? []), ...add.filter(a => !(prev ?? []).some(p => p.id === a.id))]);
      try { localStorage.setItem(flag, '1'); } catch { /* ignore */ }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activities]);

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [evaluatingStudent, setEvaluatingStudent] = useState(null);
  const [isAdding, setIsAdding] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const getSnapshotData = useCallback(
    () => ({
      students,
      teachers,
      classes,
      schools,
      holidays,
      specialHolidays,
      authConfig,
      assessmentTopics,
      announcements,
      academicYears,
      schoolName,
      schoolPhilosophy,
      schoolVision,
      localGovSlogan,
      schoolSlogan,
      schoolDirectorName,
      yearDirectors,
      academicYear,
      schoolTerms,
      lockedTerms,
      currentTerm,
      measurementDates,
      parentCommentDeadlines,
      menuPermissions,
      // ── volatile fields ถูกตัดออกจาก main snapshot ──
      // push แยกไปยัง dailyData/latest ด้วย dot-notation merge (ดู getDailyData)
      qaData,
      indicators,
      activities,
      activityLogs,
      mediaRecords,
      mediaBorrowRecords,
      imgbbApiKey,
      abilityAssessments,
      tourRecords,
      cornerDefs,
      innerCornerDefs,
      classInnerCornerKeys,
      classOuterCornerKeys,
    }),
    [
      students,
      teachers,
      classes,
      schools,
      holidays,
      specialHolidays,
      authConfig,
      assessmentTopics,
      announcements,
      academicYears,
      schoolName,
      schoolPhilosophy,
      schoolVision,
      localGovSlogan,
      schoolSlogan,
      schoolDirectorName,
      yearDirectors,
      academicYear,
      schoolTerms,
      lockedTerms,
      currentTerm,
      measurementDates,
      parentCommentDeadlines,
      menuPermissions,
      qaData,
      indicators,
      activities,
      activityLogs,
      mediaRecords,
      mediaBorrowRecords,
      imgbbApiKey,
      abilityAssessments,
      tourRecords,
      cornerDefs,
      innerCornerDefs,
      classInnerCornerKeys,
      classOuterCornerKeys,
    ],
  );

  const restoreSnapshotData = useCallback((payload, { mergeDaily = false } = {}) => {
    if (payload.students) {
      // รูปที่ยังเป็น base64 (ไม่ได้อัปโหลดขึ้น ImgBB) ไม่ถูกส่งขึ้น Firebase — ถ้าดึงข้อมูลกลับมาทับ รูปจะหาย
      // จึงคงรูป base64 ของเครื่องนี้ไว้ ถ้าฝั่งเซิร์ฟเวอร์ไม่มีรูปของนักเรียนคนนั้น
      setStudents((prev) => {
        const local = new Map((prev ?? []).map(p => [String(p.id), p]));
        return payload.students.map((st) => {
          const ls = local.get(String(st.id));
          let out = st;
          const lp = ls?.photo;
          if (!out.photo && typeof lp === 'string' && lp.startsWith('data:')) out = { ...out, photo: lp };
          // คะแนนประเมินรายกิจกรรมไม่อยู่ใน snapshot (เก็บแยกใน classAssessments) → คงของเดิมในเครื่องไว้ ไม่ให้หายเมื่อดึง snapshot ซ้ำ
          const li = ls?.assessments?.indicators;
          if (li && !out.assessments?.indicators) out = { ...out, assessments: { ...(out.assessments ?? {}), indicators: li } };
          return out;
        });
      });
    }
    if (payload.teachers) setTeachers(payload.teachers);
    if (payload.classes) setClasses(payload.classes);
    if (payload.schools) setSchools(payload.schools);
    if (payload.holidays) setHolidays(payload.holidays);
    if (payload.specialHolidays) setSpecialHolidays(payload.specialHolidays);
    if (payload.authConfig) setAuthConfig(payload.authConfig);
    if (payload.assessmentTopics) setAssessmentTopics(payload.assessmentTopics);
    if (payload.announcements) setAnnouncements(payload.announcements);
    if (payload.academicYears) setAcademicYears(payload.academicYears);
    if (payload.schoolName) setSchoolName(payload.schoolName);
    if (payload.schoolPhilosophy) setSchoolPhilosophy(payload.schoolPhilosophy);
    if (payload.schoolVision) setSchoolVision(payload.schoolVision);
    if (payload.localGovSlogan) setLocalGovSlogan(payload.localGovSlogan);
    if (payload.schoolSlogan) setSchoolSlogan(payload.schoolSlogan);
    if (payload.schoolDirectorName) setSchoolDirectorName(payload.schoolDirectorName);
    if (payload.yearDirectors) setYearDirectors(payload.yearDirectors);
    if (payload.academicYear) setAcademicYear(payload.academicYear);
    if (payload.schoolTerms) setSchoolTerms(payload.schoolTerms);
    if (payload.lockedTerms) setLockedTerms(payload.lockedTerms);
    if (payload.currentTerm) setCurrentTerm(payload.currentTerm);
    if (payload.measurementDates) setMeasurementDates(payload.measurementDates);
    if (payload.parentCommentDeadlines) setParentCommentDeadlines(payload.parentCommentDeadlines);
    if (payload.menuPermissions) setMenuPermissions(payload.menuPermissions);
    if (payload.dailyRecords) setDailyRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.dailyRecords) : payload.dailyRecords);
    if (payload.qaData) setQaData(payload.qaData);
    if (payload.indicators) {
      // ── ป้องกัน snapshot เก่าที่มี domainId รูปแบบ 'd1'/'d2' แทน 'physical'/'emotional' ──
      // เติม domain ที่หายไปทันทีหลัง restore แทนที่จะรอ migration useEffect
      const REQUIRED_DOMAINS_2568 = ['physical', 'emotional', 'citizen', 'cognitive'];
      const incoming = payload.indicators;
      const presentDomains = new Set(incoming.map(i => i.domainId));
      const missingDomains = REQUIRED_DOMAINS_2568.filter(d => !presentDomains.has(d));
      if (missingDomains.length > 0) {
        const addInds = INITIAL_INDICATORS.filter(i => missingDomains.includes(i.domainId));
        setIndicators([...incoming, ...addInds]);
      } else {
        setIndicators(incoming);
      }
    }
    if (payload.activities) setActivities(ensureCurriculumActivities(payload.activities));
    if (payload.activityLogs) setActivityLogs(payload.activityLogs);
    if (payload.mediaRecords) setMediaRecords(payload.mediaRecords);
    if (payload.mediaBorrowRecords) setMediaBorrowRecords(payload.mediaBorrowRecords);
    if (payload.imgbbApiKey) setImgbbApiKey(payload.imgbbApiKey);
    if (payload.abilityAssessments) setAbilityAssessments(payload.abilityAssessments);
    if (Array.isArray(payload.tourRecords)) setTourRecords(payload.tourRecords);
    // บันทึกรายเดือน/รายวัน
    if (payload.nutritionRecords) setNutritionRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.nutritionRecords) : payload.nutritionRecords);
    if (payload.milkRecords) setMilkRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.milkRecords) : payload.milkRecords);
    if (payload.lunchRecords) setLunchRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.lunchRecords) : payload.lunchRecords);
    if (payload.toothBrushRecords) setToothBrushRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.toothBrushRecords) : payload.toothBrushRecords);
    if (payload.healthCheckRecords) setHealthCheckRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.healthCheckRecords) : payload.healthCheckRecords);
    if (payload.illnessCheckRecords) setIllnessCheckRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.illnessCheckRecords) : payload.illnessCheckRecords);
    if (payload.dailyRoutineRecords) setDailyRoutineRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.dailyRoutineRecords) : payload.dailyRoutineRecords);
    if (payload.cornerRecords) setCornerRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.cornerRecords) : payload.cornerRecords);
    if (payload.innerCornerRecords) setInnerCornerRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.innerCornerRecords) : payload.innerCornerRecords);
    if (payload.cornerDefs) setCornerDefs(payload.cornerDefs);
    if (payload.innerCornerDefs) setInnerCornerDefs(payload.innerCornerDefs);
    if (payload.classInnerCornerKeys) setClassInnerCornerKeys(payload.classInnerCornerKeys);
    if (payload.classOuterCornerKeys) setClassOuterCornerKeys(payload.classOuterCornerKeys);
    if (payload.studentReportRecords) setStudentReportRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.studentReportRecords) : payload.studentReportRecords);
    if (payload.specialEvents) setSpecialEvents(mergeDaily ? (prev) => deepMergeObjects(prev, payload.specialEvents) : payload.specialEvents);
    if (payload.parentCommentRecords) setParentCommentRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.parentCommentRecords) : payload.parentCommentRecords);
    if (payload.pickupRecords) setPickupRecords(mergeDaily ? (prev) => deepMergeObjects(prev, payload.pickupRecords) : payload.pickupRecords);
  }, [
    setStudents,
    setTeachers,
    setClasses,
    setSchools,
    setHolidays,
    setSpecialHolidays,
    setAuthConfig,
    setAssessmentTopics,
    setAnnouncements,
    setAcademicYears,
    setSchoolName,
    setSchoolPhilosophy,
    setSchoolVision,
    setLocalGovSlogan,
    setSchoolSlogan,
    setSchoolDirectorName,
    setYearDirectors,
    setAcademicYear,
    setSchoolTerms,
    setLockedTerms,
    setCurrentTerm,
    setMeasurementDates,
    setParentCommentDeadlines,
    setDailyRecords,
    setQaData,
    setIndicators,
    setActivities,
    setActivityLogs,
    setMediaRecords,
    setMediaBorrowRecords,
    setImgbbApiKey,
    setAbilityAssessments,
    setTourRecords,
    setNutritionRecords,
    setMilkRecords,
    setLunchRecords,
    setToothBrushRecords,
    setHealthCheckRecords,
    setIllnessCheckRecords,
    setDailyRoutineRecords,
    setCornerRecords,
    setInnerCornerRecords,
    setCornerDefs,
    setInnerCornerDefs,
    setClassInnerCornerKeys,
    setClassOuterCornerKeys,
    setStudentReportRecords,
    setSpecialEvents,
    setPickupRecords,
  ]);

  const importStudentAssessmentExcel = useCallback(
    async (file, { replace = false } = {}) => {
      try {
        const wb = await readWorkbookFromFile(file);
        const parsed = parseStudentAssessmentWorkbook(wb);
        if (!parsed.ok) return parsed;

        const merged = mergeImportedStudents(students, parsed.students, { replace });
        setStudents(merged);
        if (parsed.topics?.length) setAssessmentTopics(parsed.topics);

        if (parsed.meta?.sheet) {
          setAnnouncements((prev) => [
            {
              id: Date.now(),
              date: new Date().toLocaleDateString('th-TH'),
              title: `นำเข้าประเมิน ${parsed.meta.count} คน จาก ${file.name}`,
            },
            ...prev,
          ]);
        }

        return {
          ok: true,
          message: `นำเข้านักเรียน ${parsed.meta.count} คน · หัวข้อประเมิน ${parsed.topics.length} รายการ`,
        };
      } catch {
        return { ok: false, message: 'อ่านไฟล์ Excel ไม่สำเร็จ' };
      }
    },
    [students, setStudents, setAssessmentTopics, setAnnouncements],
  );

  const importQaStandardExcel = useCallback(
    async (file) => {
      try {
        const wb = await readWorkbookFromFile(file);
        const parsed = parseQaStandardWorkbook(wb);
        if (!parsed.ok) return parsed;

        setQaData(parsed.qaData);
        const school = parsed.qaData.schoolSummary?.['โรงเรียน'];
        if (school) setSchoolName(String(school));

        return {
          ok: true,
          message: `นำเข้ามาตรฐาน QA แล้ว (ม.1–2: ${parsed.qaData.indicators12.length} ตัวบ่งชี้, ม.3ข: ${parsed.qaData.indicators3.length} ตัวบ่งชี้)`,
        };
      } catch {
        return { ok: false, message: 'อ่านไฟล์มาตรฐานไม่สำเร็จ' };
      }
    },
    [setQaData, setSchoolName],
  );

  const exportBackupJson = useCallback(() => {
    const snapshot = buildAppSnapshot(getSnapshotData());
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KinderTrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [getSnapshotData]);

  const importBackupJson = useCallback(
    (file) =>
      new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const raw = JSON.parse(reader.result);
            const check = validateSnapshot(raw);
            if (!check.ok) {
              resolve(check);
              return;
            }
            restoreSnapshotData(check.snapshot);
            resolve({ ok: true });
          } catch {
            resolve({ ok: false, message: 'อ่านไฟล์ JSON ไม่สำเร็จ' });
          }
        };
        reader.onerror = () => resolve({ ok: false, message: 'เปิดไฟล์ไม่สำเร็จ' });
        reader.readAsText(file);
      }),
    [restoreSnapshotData],
  );

  const syncPushToCloud = useCallback(async () => {
    const payload = buildAppSnapshot(getSnapshotData());
    return pushSnapshotToCloud(payload);
  }, [getSnapshotData]);

  const syncPullFromCloud = useCallback(async () => {
    const result = await pullSnapshotFromCloud();
    if (!result.ok) return result;
    const check = validateSnapshot(result.payload);
    if (!check.ok) return check;
    restoreSnapshotData(check.snapshot);
    return { ok: true, updatedAt: result.updatedAt };
  }, [restoreSnapshotData]);

  // ─── ฐานอ้างอิงสำหรับรวมข้อมูลก่อนส่ง (ฉบับที่ดึง/ส่งสำเร็จครั้งล่าสุด) ───
  const syncBaseRef = useRef(null);
  const rememberBase = useCallback((payload) => {
    if (!payload) return;
    const base = {};
    MERGE_FIELDS.forEach((f) => {
      const list = Array.isArray(payload[f]) ? payload[f] : [];
      base[f] = f === 'students' ? list.map(stripStudentForSync) : list;
    });
    // ฟิลด์อื่นทั้งหมด (ตั้งค่า/วันหยุด/ภาคเรียน ฯลฯ) เก็บลายนิ้วมือไว้เทียบว่าเครื่องนี้แก้หรือไม่
    const all = {};
    Object.keys(payload).forEach((k) => {
      if (!MERGE_FIELDS.includes(k)) all[k] = stableStringify(payload[k]);
    });
    base.__all = all;
    syncBaseRef.current = base;
  }, []);

  // ส่งขึ้น Firebase แบบ "ตรวจก่อน รวมก่อน": ดึงฉบับล่าสุดบนเซิร์ฟเวอร์มาเทียบ
  // รายการ (นักเรียน/ครู/ห้อง/ประกาศ/ทะเบียนสื่อ/ยืม-คืนสื่อ) ที่เครื่องนี้ไม่ได้แก้ จะใช้ฉบับบนเซิร์ฟเวอร์ → ไม่ทับงานของคนอื่น
  const pushReconciled = useCallback(async (payload) => {
    let toPush = payload;
    let merged = null;
    const adopted = {};
    const base = syncBaseRef.current;
    if (base) {
      try {
        const remote = await pullSnapshotFromFirebase();
        if (remote.ok) {
          const next = { ...payload };
          merged = {};
          MERGE_FIELDS.forEach((f) => {
            if (!Array.isArray(remote.payload[f]) || !Array.isArray(payload[f])) return;
            const local = f === 'students' ? payload[f].map(stripStudentForSync) : payload[f];
            const res = mergeById(base[f], local, remote.payload[f]);
            next[f] = res.merged;
            if (res.changedFromLocal) merged[f] = res.merged;
          });
          // ฟิลด์ที่เครื่องนี้ "ไม่ได้แก้" แต่บน Firebase ถูกคนอื่นแก้ไปแล้ว → ใช้ค่าบน Firebase ไม่เขียนทับด้วยสำเนาเก่า
          const baseAll = base.__all ?? {};
          Object.keys(payload).forEach((k) => {
            if (MERGE_FIELDS.includes(k)) return;
            const rv = remote.payload[k];
            const bs = baseAll[k];
            if (rv === undefined || bs === undefined) return;
            if (stableStringify(payload[k]) === bs && stableStringify(rv) !== bs) {
              next[k] = rv;
              adopted[k] = rv;
            }
          });
          toPush = next;
        }
      } catch { /* ดึงไม่ได้ → ส่งแบบเดิม */ }
    }
    const result = await pushSnapshotToFirebase(toPush);
    if (result.ok) {
      rememberBase(toPush);
      if (Object.keys(adopted).length) restoreSnapshotData(adopted);
      // เอาของใหม่ที่ได้จากคนอื่นมาแสดงในเครื่องนี้ด้วย
      if (merged) {
        Object.entries(merged).forEach(([f, list]) => {
          if (f === 'students') {
            setStudents((prev) => {
              const pm = indexById(prev);
              return list.map((m) => {
                const p = pm.get(String(m.id));
                if (!p) return m;
                if (JSON.stringify(stripStudentForSync(p)) === JSON.stringify(m)) return p;
                const out = { ...m };
                if (p.photo?.startsWith('data:')) out.photo = p.photo;
                if (p.assessments?.indicators) out.assessments = { ...(m.assessments ?? {}), indicators: p.assessments.indicators };
                return out;
              });
            });
          } else if (f === 'teachers') setTeachers(list);
          else if (f === 'classes') setClasses(list);
          else if (f === 'announcements') setAnnouncements(list);
          else if (f === 'mediaRecords') setMediaRecords(list);
          else if (f === 'mediaBorrowRecords') setMediaBorrowRecords(list);
          else if (f === 'specialHolidays') setSpecialHolidays(list);
          else if (f === 'tourRecords') setTourRecords(list);
        });
      }
    }
    return result;
  }, [rememberBase, setStudents, setTeachers, setClasses, setAnnouncements, setMediaRecords, setMediaBorrowRecords, setSpecialHolidays, setTourRecords, restoreSnapshotData]);

  // ─── Firebase Sync ──────────────────────────────────────
  const syncPushToFirebase = useCallback(async () => {
    const payload = buildAppSnapshot(getSnapshotData());
    const result  = await pushReconciled(payload);
    if (result.ok) localStorage.setItem('kt_lastPushAt', Date.now().toString());
    return result;
  }, [getSnapshotData, pushReconciled]);

  // ลบนักเรียนแล้ว push ทันที (ไม่รอ debounce) — ป้องกันนักเรียนกลับมาถ้าปิด browser ก่อน 4 วินาที
  const deleteStudentAndSync = useCallback(async (studentId) => {
    const newStudents = students.filter(s => String(s.id) !== String(studentId));
    logSystem({ action: 'delete_student', detail: `ลบนักเรียน ${students.find(s => String(s.id) === String(studentId))?.name ?? studentId}` });
    setStudents(newStudents);
    // Build snapshot ด้วย newStudents โดยตรง ไม่รอ React state update
    const payload = buildAppSnapshot({ ...getSnapshotData(), students: newStudents });
    const result  = await pushReconciled(payload);
    if (result.ok) localStorage.setItem('kt_lastPushAt', Date.now().toString());
    return result;
  }, [students, setStudents, getSnapshotData, pushReconciled, logSystem]);

  // ลบครูแล้ว push ทันที (ไม่รอ debounce) — ถ้าบันทึกขึ้นระบบไม่สำเร็จ รายชื่อจะกลับมาเมื่อโหลดหน้าใหม่
  // เพราะระบบถือข้อมูลบน Firebase เป็นหลัก จึงคืนผลลัพธ์ให้หน้าจอแจ้งผู้ใช้
  const deleteTeacherAndSync = useCallback(async (teacherId) => {
    const newTeachers = teachers.filter(t => String(t.id) !== String(teacherId));
    logSystem({ action: 'delete_teacher', detail: `ลบครู ${teachers.find(t => String(t.id) === String(teacherId))?.name ?? teacherId}` });
    setTeachers(newTeachers);
    if (!isFirebaseConfigured) return { ok: true, local: true };
    localStorage.setItem('kt_lastPushAt', Date.now().toString()); // กัน pull เขียนทับก่อนส่งเสร็จ
    const snap = getSnapshotData();
    const payload = buildAppSnapshot({
      ...snap,
      teachers: newTeachers,
      students: (snap.students ?? []).map(stripStudentForSync),
    });
    const result = await Promise.race([
      pushReconciled(payload),
      new Promise((resolve) => setTimeout(
        () => resolve({ ok: false, message: 'ฐานข้อมูลไม่ตอบสนองภายใน 25 วินาที' }), 25000)),
    ]);
    if (result.ok) localStorage.setItem('kt_lastPushAt', Date.now().toString());
    return result;
  }, [teachers, setTeachers, getSnapshotData, pushReconciled, logSystem]);

  // getDailyData: รวบรวม volatile fields สำหรับ push ไปยัง dailyData/latest
  const getDailyData = useCallback(() => ({
    dailyRecords,
    nutritionRecords,
    milkRecords,
    lunchRecords,
    toothBrushRecords,
    healthCheckRecords,
    illnessCheckRecords,
    dailyRoutineRecords,
    cornerRecords,
    innerCornerRecords,
    studentReportRecords,
    parentCommentRecords,
    specialEvents,
    pickupRecords,
  }), [
    dailyRecords, nutritionRecords, milkRecords, lunchRecords,
    toothBrushRecords, healthCheckRecords, illnessCheckRecords,
    dailyRoutineRecords, cornerRecords, innerCornerRecords,
    studentReportRecords, parentCommentRecords, specialEvents, pickupRecords,
  ]);

  const syncPullFromFirebase = useCallback(async () => {
    if (SERVER_AUTH && role === 'parent') {
      const r = await fetchMyChild();
      if (r.ok) restoreSnapshotData(r.payload);
      return r;
    }
    // Pull main snapshot (stable data)
    const result = await pullSnapshotFromFirebase();
    if (!result.ok) return result;
    const check = validateSnapshot(result.payload);
    if (!check.ok) return check;
    restoreSnapshotData(check.snapshot);
    rememberBase(check.snapshot);
    // Pull daily data (volatile) แยก — merge กลับเข้า state
    const daily = await pullDailyDataFromFirebase();
    if (daily.ok && Object.keys(daily.payload).length > 0) {
      seedDailyBaseline(daily.payload);
      restoreSnapshotData(daily.payload, { mergeDaily: true }); // รวมกับข้อมูลที่มีอยู่ ไม่ทับทั้งก้อน
    }
    return { ok: true, updatedAt: result.updatedAt };
  }, [restoreSnapshotData, rememberBase, role]);

  // ─── Daily Backup Restore ──────────────────────────────
  const getDailyBackupList = useCallback(() => listDailyBackups(), []);

  const restoreFromDailyBackup = useCallback(async (docId) => {
    const result = await pullDailyBackupById(docId);
    if (!result.ok) return result;
    const check = validateSnapshot(result.payload);
    if (!check.ok) return { ok: false, message: 'รูปแบบ backup ไม่ถูกต้อง' };
    restoreSnapshotData(check.snapshot);
    return { ok: true };
  }, [restoreSnapshotData]);

  // ─── Auto-pull จาก Firebase เมื่อ login (parent + teacher + admin) ──
  // ป้องกันครูที่เปิด browser ใหม่/อุปกรณ์ใหม่ push localStorage ว่างเปล่าทับข้อมูลจริงใน Firebase
  const [pullSyncStatus, setPullSyncStatus] = useState('idle'); // 'idle' | 'pulling' | 'done' | 'error'
  // flag: auto-sync push ต้องรอจนกว่า pull เสร็จก่อน
  const initialPullDone = useRef(!isFirebaseConfigured); // ถ้าไม่มี Firebase ข้ามได้เลย

  // ── ดึงคะแนนประเมินรายกิจกรรม (classAssessments) แล้วรวมเข้า students ──
  // ครู: ห้องตัวเอง / admin: ทุกห้อง / ผู้ปกครองไม่ดึง
  const [assessPullStatus, setAssessPullStatus] = useState({ state: 'idle', message: '', count: 0 }); // idle|pulling|ok|error
  const reloadAssessmentsRef = useRef(async () => ({ ok: false }));
  const studentsRef = useRef([]);
  const reloadAssessments = useCallback(async () => {
    if (!isFirebaseConfigured) return { ok: false, message: 'ไม่ได้เชื่อมต่อ Firebase' };
    if (role !== 'teacher' && role !== 'admin') return { ok: true, count: 0 };
    setAssessPullStatus(p => ({ ...p, state: 'pulling' }));
    const className = role === 'teacher' ? user?.className : null;
    const res = className ? await pullClassAssessments(className) : await pullAllClassAssessments();
    if (!res.ok) {
      setAssessPullStatus({ state: 'error', message: res.message || 'ดึงข้อมูลไม่สำเร็จ', count: 0 });
      return res;
    }
    const incoming = res.students ?? {};
    const count = Object.keys(incoming).length;
    // พัฒนาการ/ความสามารถที่ระบบเติมจากเช็คชื่อ (เอกสารแยกต่อห้อง) — รวมเข้าเครื่อง (ค่าจากระบบชนะในวันเดียวกัน)
    try {
      const ad = await pullAutoDevLedgers(className);
      if (ad.ok && Object.keys(ad.ledger).length) {
        setAutoDevLedger(prev => {
          const next = { ...prev };
          Object.entries(ad.ledger).forEach(([cls, days]) => { next[cls] = { ...(next[cls] ?? {}), ...days }; });
          return next;
        });
      }
    } catch { /* ข้ามได้ */ }
    if (count > 0) {
      setStudents(prev => prev.map(s => {
        const sa = incoming[String(s.id)];
        if (!sa) return s;
        return {
          ...s,
          assessments: {
            ...(s.assessments ?? {}),
            indicators: { ...(s.assessments?.indicators ?? {}), ...(sa.indicators ?? {}) },
          },
        };
      }));
    }
    // ── ย้ายคะแนนที่ค้างในเครื่องขึ้นระบบ (ครั้งเดียวต่อห้อง) ──
    // ถ้าในเครื่องนี้มีคะแนนรายกิจกรรมของห้องใด แต่ในระบบยังไม่มีของนักเรียนห้องนั้นเลย (เช่น เคยบันทึกตอนกฎ Firestore ยังไม่เปิด)
    // → ส่งขึ้นระบบให้ (ไม่ทับห้องที่ในระบบมีข้อมูลอยู่แล้ว)
    let migrated = 0;
    try {
      const byClass = {};
      (studentsRef.current ?? []).forEach(st => {
        if (!st.className || !st.assessments?.indicators || Object.keys(st.assessments.indicators).length === 0) return;
        (byClass[st.className] ??= []).push(st);
      });
      const allByClass = {};
      (studentsRef.current ?? []).forEach(st => { (allByClass[st.className] ??= []).push(String(st.id)); });
      for (const [cls, list] of Object.entries(byClass)) {
        if (role === 'teacher' && cls !== user?.className) continue;
        const cloudHasClass = (allByClass[cls] ?? []).some(id => incoming[id]);
        if (cloudHasClass) continue;
        const data = {};
        list.forEach(st => { data[String(st.id)] = { indicators: st.assessments.indicators }; });
        const r = await pushClassAssessments(cls, data);
        if (r.ok) migrated += list.length;
      }
    } catch { /* ข้ามได้ — จะลองใหม่ครั้งถัดไป */ }
    setAssessPullStatus({ state: 'ok', message: '', count: count + migrated, migrated });
    return { ok: true, count, migrated };
  }, [role, user]); // eslint-disable-line react-hooks/exhaustive-deps
  reloadAssessmentsRef.current = reloadAssessments;
  studentsRef.current = students;

  // แอดมิน (ผู้อ่าน): กลับมาเปิดแอป/สลับกลับมาที่แท็บนี้ → ดึงคะแนนประเมินล่าสุดอัตโนมัติ (ห่างกันอย่างน้อย 30 วินาที)
  // ครูไม่ทำ เพราะครูเป็นผู้บันทึก (กันคะแนนในเครื่องที่ยังส่งไม่สำเร็จถูกทับด้วยข้อมูลเก่าในระบบ)
  useEffect(() => {
    if (role !== 'admin' || !isFirebaseConfigured) return undefined;
    let last = Date.now();
    const onVis = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 30000) return;
      last = Date.now();
      reloadAssessmentsRef.current().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [role]);

  useEffect(() => {
    if (role !== 'parent' && role !== 'teacher' && role !== 'admin') return;
    if (!isFirebaseConfigured) { initialPullDone.current = true; return; }

    // โหมดตรวจ PIN ที่เซิร์ฟเวอร์: ผู้ปกครองดึงเฉพาะข้อมูลบุตรหลานผ่าน getMyChild
    if (SERVER_AUTH && role === 'parent') {
      setPullSyncStatus('pulling');
      fetchMyChild().then((r) => {
        if (r.ok) { restoreSnapshotData(r.payload); setPullSyncStatus('done'); }
        else setPullSyncStatus('error');
      }).finally(() => { initialPullDone.current = true; setTimeout(() => setPullSyncStatus('idle'), 3000); });
      return;
    }

    setPullSyncStatus('pulling');
    pullSnapshotFromFirebase()
      .then(result => {
        if (!result.ok) { setPullSyncStatus('error'); return; }
        const check = validateSnapshot(result.payload);
        if (check.ok) {
          const cloudStudentCount = check.snapshot.students?.length ?? 0;

          if (cloudStudentCount > 0) {
            // Firebase มีข้อมูล → restore เสมอ (Firebase คือ source of truth)
            console.info(`[KinderTrack] Auto-pull from Firebase: ${cloudStudentCount} students`);
            restoreSnapshotData(check.snapshot);
            rememberBase(check.snapshot);
            setPullSyncStatus('done');
          } else {
            // Firebase ว่างเปล่า → ข้ามเพื่อรักษา local data (ยังไม่ได้ push ครั้งแรก)
            console.info('[KinderTrack] Firebase empty — keeping local data');
            setPullSyncStatus('done');
          }
        } else {
          setPullSyncStatus('error');
        }
      })
      .catch(() => { setPullSyncStatus('error'); })
      .finally(() => {
        // ── หลัง pull snapshot เสร็จ → pull classAssessments แล้ว inject เข้า students ──
        // ครู: pull เฉพาะห้องตัวเอง / admin: pull ทุกห้อง
        reloadAssessmentsRef.current().catch(() => {});

        // ── หลัง pull snapshot + assessments → pull daily data (volatile) แยก ──
        pullDailyDataFromFirebase().then(daily => {
          if (daily.ok && Object.keys(daily.payload).length > 0) {
            console.info('[KinderTrack] Auto-pull daily data from Firebase');
            seedDailyBaseline(daily.payload); // ฐานอ้างอิงสำหรับส่งเฉพาะส่วนที่เปลี่ยน
            restoreSnapshotData(daily.payload, { mergeDaily: true });
          }
        }).catch(() => {}).finally(() => {
          // อนุญาตให้ auto-sync push ได้หลังจาก pull เสร็จ (หรือ fail)
          initialPullDone.current = true;
          setTimeout(() => setPullSyncStatus('idle'), 3000);
        });
      });
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── ดึงรายชื่อครู/นักเรียนล่าสุดตั้งแต่หน้าล็อกอิน (ก่อนเข้าระบบ) ──
  // การตรวจ username/PIN ใช้ข้อมูลในเครื่อง ถ้าเครื่องไม่เคยเข้าระบบมาก่อน (หรือแอดมินเพิ่งเพิ่มครู/เปลี่ยน PIN)
  // จะมองไม่เห็นบัญชีใหม่ จึงดึงจาก Firebase หนึ่งครั้งต่อการเปิดหน้า ก่อนที่ผู้ใช้จะกดเข้าสู่ระบบ
  const prePullDone = useRef(false);
  useEffect(() => {
    if (role || prePullDone.current) return;
    if (!isFirebaseConfigured || SERVER_AUTH) return;
    prePullDone.current = true;
    pullSnapshotFromFirebase()
      .then((result) => {
        if (!result.ok) return;
        const check = validateSnapshot(result.payload);
        if (check.ok && (check.snapshot.students?.length ?? 0) > 0) {
          restoreSnapshotData(check.snapshot);
          rememberBase(check.snapshot);
        }
      })
      .catch(() => {});
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Auto-sync to Firebase (debounced 4s) ──────────────
  const [autoSyncStatus, setAutoSyncStatus] = useState('idle'); // 'idle' | 'pending' | 'syncing' | 'done' | 'error'
  const [autoSyncError,  setAutoSyncError]  = useState('');
  // lastSyncFailed: คงอยู่จนกว่า push จะสำเร็จ — ใช้แสดง banner เตือนถาวร
  const [lastSyncFailed, setLastSyncFailed] = useState(false);
  const [snapshotSizeKB, setSnapshotSizeKB] = useState(0);
  const autoSyncTimer  = useRef(null);
  const isMounted      = useRef(false);   // skip initial mount
  const lastSnapStr    = useRef('');      // snapshot หลักที่ส่งสำเร็จล่าสุด (JSON ไม่รวม exportedAt)
  const lastDailyStr   = useRef('');      // ข้อมูลรายวันที่ส่งสำเร็จล่าสุด

  useEffect(() => {
    // ครั้งแรกที่ mount ข้าม — ไม่ต้องการ overwrite Firebase ด้วยข้อมูลเริ่มต้น
    if (!isMounted.current) { isMounted.current = true; return; }
    if (!isFirebaseConfigured) return;
    // รอจนกว่า initial pull จาก Firebase จะเสร็จก่อน — ป้องกันดัน localStorage ว่างทับข้อมูลจริง
    if (!initialPullDone.current) return;
    // ผู้ปกครองอ่านอย่างเดียว ไม่ push (โหมดตรวจ PIN ที่เซิร์ฟเวอร์)
    if (SERVER_AUTH && role === 'parent') return;

    // บอก UI ว่ามีการเปลี่ยนแปลงรอ sync
    setAutoSyncStatus('pending');

    // อัปเดต timestamp ทันที (ก่อน debounce) เพื่อป้องกัน pull เขียนทับถ้าปิดแอปก่อน push เสร็จ
    localStorage.setItem('kt_lastPushAt', Date.now().toString());

    // ล้าง timer เก่า แล้วเริ่มนับใหม่
    clearTimeout(autoSyncTimer.current);
    autoSyncTimer.current = setTimeout(async () => {
      setAutoSyncStatus('syncing');
      try {
        const snapData = getSnapshotData();
        // ถ้า activities ว่างเปล่าในเครื่องนี้ → ไม่ส่ง field นี้ เพื่อป้องกันทับข้อมูล activities จากเครื่องอื่น
        // (firebaseSync ใช้ merge:true ดังนั้น field ที่ไม่ส่งจะคงอยู่ใน Firestore)
        if (!snapData.activities?.length) delete snapData.activities;

        // ── Strip ข้อมูลขนาดใหญ่ออกจาก students ก่อน push ──
        // 1) base64 photos (data: URL) — อาจใหญ่ 100–300KB ต่อรูป → เกิน Firestore 1MB limit ทำให้ push ล้มเหลว
        //    รูปที่อัปโหลดผ่าน ImgBB จะเป็น https:// URL → ไม่ถูก strip
        // 2) assessments.indicators — เก็บแยกใน classAssessments
        if (snapData.students?.length) {
          snapData.students = snapData.students.map(s => {
            let out = { ...s };
            // Strip base64 photo
            if (out.photo?.startsWith('data:')) {
              const { photo: _p, ...rest } = out;
              out = rest;
            }
            // Strip assessments.indicators
            if (out.assessments?.indicators) {
              const { indicators: _removed, ...restAssess } = out.assessments;
              out = { ...out, assessments: restAssess };
            }
            return out;
          });
        }

        const payload = buildAppSnapshot(snapData);

        // แยกส่ง 2 ส่วน: (1) snapshot หลัก (นักเรียน/ครู/ตั้งค่า ฯลฯ ก้อนใหญ่) (2) ข้อมูลรายวัน (เช็คชื่อ/นม/อาหารกลางวัน ฯลฯ)
        // บันทึกทั่วไปของครูเปลี่ยนแค่ส่วน (2) → ข้ามการดึง+รวม+อัปโหลด snapshot หลักทั้งก้อน (ช้าที่สุด) ไปเลย
        // ตัด exportedAt ออกก่อนเทียบ เพราะเป็นเวลาที่เปลี่ยนทุกครั้ง
        const snapStr  = JSON.stringify({ ...payload, exportedAt: null });
        const dailyData = getDailyData();
        const dailyStr = JSON.stringify(dailyData);
        const snapChanged  = snapStr  !== lastSnapStr.current;
        const dailyChanged = dailyStr !== lastDailyStr.current;
        if (!snapChanged && !dailyChanged) {
          setAutoSyncStatus('idle');
          return;
        }

        // ── ตรวจขนาด snapshot ก่อน push ──
        // Firestore document limit = 1MB (1,048,576 bytes)
        // ถ้า JSON > 900KB มีความเสี่ยงสูงที่จะ push ล้มเหลว
        const payloadSizeKB = Math.round(snapStr.length / 1024);
        setSnapshotSizeKB(payloadSizeKB);
        if (snapChanged && payloadSizeKB > 900) {
          const msg = `ข้อมูลขนาดใหญ่เกินไป (${payloadSizeKB} KB) — อาจไม่ถูกบันทึกลงระบบ กรุณาแจ้งผู้ดูแลระบบ`;
          setAutoSyncError(msg);
          setAutoSyncStatus('error');
          setLastSyncFailed(true);
          logSync({ part: 'snap', ok: false, kb: payloadSizeKB, error: msg });
          return;
        }

        // Firestore setDoc จะรอเซิร์ฟเวอร์ตอบรับ ถ้าเครือข่ายสะดุด/เอกสารถูกปฏิเสธช้า สัญลักษณ์จะหมุนค้างไม่จบ
        // → จำกัดเวลา 25 วินาที แล้วแจ้งเป็น error (ข้อมูลยังอยู่ในเครื่อง และจะลองส่งใหม่เมื่อมีการแก้ไขครั้งถัดไป)
        const SYNC_TIMEOUT_MS = 25000;
        let timeoutId;
        // วัดเวลาแต่ละส่วนไว้ดูภายหลัง: localStorage 'kt_syncTiming' (20 รายการล่าสุด)
        resetSyncDebug();
        const t0 = performance.now();
        const timing = { at: new Date().toISOString(), snapKB: snapChanged ? Math.round(snapStr.length / 1024) : 0, dailyKB: dailyChanged ? Math.round(dailyStr.length / 1024) : 0, snapMs: null, dailyMs: null };
        const snapPromise  = snapChanged  ? pushReconciled(payload).then(r => { timing.snapMs = Math.round(performance.now() - t0); return r; }) : Promise.resolve({ ok: true });
        // ข้อมูลรายวันส่งเฉพาะ key ที่เปลี่ยน (delta) — ส่งขนานกับ snapshot ไม่ต้องรอกัน
        const dailyPromise = dailyChanged ? pushDailyDataToFirebase(dailyData).then(r => { timing.dailyMs = Math.round(performance.now() - t0); return r; }) : Promise.resolve({ ok: true });
        const [snapRes, dailyRes] = await Promise.race([
          Promise.all([snapPromise, dailyPromise]),
          new Promise((resolve) => {
            timeoutId = setTimeout(() => {
              const timeoutRes = {
                ok: false,
                message: 'ฐานข้อมูลไม่ตอบสนองภายใน 25 วินาที — ตรวจอินเทอร์เน็ต แล้วกดปุ่ม "บันทึก" อีกครั้ง',
              };
              resolve([timeoutRes, timeoutRes]);
            }, SYNC_TIMEOUT_MS);
          }),
        ]);
        clearTimeout(timeoutId);
        try {
          timing.totalMs = Math.round(performance.now() - t0);
          timing.dbg = getSyncDebug();   // เอกสารไหนค้าง/ช้า (ms เป็น null = ยังไม่ได้รับการยืนยัน)
          timing.ok = !!(snapRes.ok && dailyRes.ok);
          const prevT = JSON.parse(localStorage.getItem('kt_syncTiming') || '[]');
          localStorage.setItem('kt_syncTiming', JSON.stringify([...prevT, timing].slice(-20)));
          console.info('[sync]', timing);
          // ส่งขึ้น syncLogs ให้ผู้ดูแลตรวจย้อนหลัง (แยกส่วนที่ล้มเหลวพร้อมข้อความ error)
          if (snapChanged) logSync({ part: 'snap', ok: !!snapRes.ok, ms: timing.snapMs ?? timing.totalMs, kb: timing.snapKB, error: snapRes.ok ? undefined : snapRes.message });
          if (dailyChanged) logSync({ part: 'daily', ok: !!dailyRes.ok, ms: timing.dailyMs ?? timing.totalMs, kb: timing.dailyKB, error: dailyRes.ok ? undefined : dailyRes.message });
        } catch { /* ignore */ }
        const result = snapRes.ok ? dailyRes : snapRes;
        // โหมด Firebase Auth: อัปเดตข้อมูลรายบุตรหลานให้ผู้ปกครอง (ครู = ห้องตัวเอง, แอดมิน = ทุกห้อง)
        if (SERVER_AUTH && result.ok && (role === 'admin' || role === 'teacher')) {
          scheduleParentViewPush(
            { students: snapData.students, teachers: snapData.teachers, announcements: snapData.announcements,
              dailyRecords: dailyData.dailyRecords, schoolName: snapData.schoolName },
            role === 'teacher' ? user?.className : null,
          );
        }
        if (result.ok) localStorage.setItem('kt_lastPushAt', Date.now().toString());
        if (result.ok) {
          lastSnapStr.current  = snapStr;
          lastDailyStr.current = dailyStr;
          setAutoSyncError('');
          setAutoSyncStatus('done');
          setLastSyncFailed(false);
        } else {
          // ส่วนที่สำเร็จแล้วจำไว้ ไม่ต้องส่งซ้ำรอบหน้า
          if (snapRes.ok)  lastSnapStr.current  = snapStr;
          if (dailyRes.ok) lastDailyStr.current = dailyStr;
          setAutoSyncError(result.message ?? '');
          setAutoSyncStatus('error');
          setLastSyncFailed(true);
        }
      } catch (e) {
        logSync({ part: 'all', ok: false, error: e?.message ?? 'unknown error' });
        setAutoSyncError(e?.message ?? 'unknown error');
        setAutoSyncStatus('error');
        setLastSyncFailed(true);
      }
      // reset status กลับ idle หลัง 3 วินาที (lastSyncFailed ยังคงอยู่จนกว่าจะ push สำเร็จ)
      setTimeout(() => setAutoSyncStatus('idle'), 3000);
    }, 1500);   // debounce 1.5 วินาที (ลดจาก 4 วินาที เพื่อป้องกันข้อมูลหายเมื่อปิด browser เร็ว)

    return () => clearTimeout(autoSyncTimer.current);
  }, [
    // ข้อมูลทั้งหมดที่ต้องการ watch
    students, teachers, classes, schools, holidays, authConfig,
    assessmentTopics, announcements, academicYears, schoolName, academicYear,
    dailyRecords, qaData, indicators, activities, activityLogs,
    pickupRecords, mediaRecords, cornerRecords, innerCornerRecords,
    healthCheckRecords, illnessCheckRecords, toothBrushRecords,
    lunchRecords, milkRecords, nutritionRecords, dailyRoutineRecords, studentReportRecords, parentCommentRecords,
    specialEvents, specialHolidays, abilityAssessments, tourRecords,
    cornerDefs, innerCornerDefs,
    // ตั้งค่าที่ต้องมีผลกับทุกเครื่องทันที (เดิมไม่ได้ watch → แก้แล้วไม่ถูกส่งขึ้น Firebase จนกว่าจะมีข้อมูลอื่นเปลี่ยน)
    schoolTerms, lockedTerms, currentTerm, classInnerCornerKeys, classOuterCornerKeys,
    measurementDates, parentCommentDeadlines, menuPermissions,
    imgbbApiKey,   // ← ต้องอยู่ใน dep เพื่อให้ push ขึ้น Firebase ทันทีที่ตั้งค่า
    getDailyData,  // ← volatile fields wrapper
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── รับการเปลี่ยนแปลง "ล็อกภาคเรียน / วันเปิด-ปิดเรียน" จากเครื่องอื่นแบบเรียลไทม์ ───
  // แอดมินล็อก/ปลดล็อกแล้ว ทุกเครื่องที่เปิดอยู่ (ครู ฯลฯ) ต้องเห็นทันที ไม่ต้องรีโหลดหน้า
  const syncStatusRef = useRef('idle');
  const termsLocalRef = useRef({ lockedTerms: null, schoolTerms: null });
  useEffect(() => { syncStatusRef.current = autoSyncStatus; }, [autoSyncStatus]);
  useEffect(() => { termsLocalRef.current = { lockedTerms, schoolTerms }; }, [lockedTerms, schoolTerms]);
  useEffect(() => {
    if (!isFirebaseConfigured || !role) return undefined;
    if (SERVER_AUTH && role === 'parent') return undefined;
    const unsub = onSnapshot(
      doc(db, 'schools', 'default', 'snapshots', 'latest'),
      (snap) => {
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;
        if (!initialPullDone.current) return;
        // เครื่องนี้มีการแก้ที่ยังไม่ได้ส่ง → ไม่ทับ (ตอนส่งจะรวมกับฉบับบนเซิร์ฟเวอร์เอง)
        if (syncStatusRef.current === 'pending' || syncStatusRef.current === 'syncing') return;
        const d = snap.data();
        const cur = termsLocalRef.current;
        if (d.lockedTerms && stableStringify(d.lockedTerms) !== stableStringify(cur.lockedTerms)) {
          setLockedTerms(d.lockedTerms);
          if (syncBaseRef.current?.__all) syncBaseRef.current.__all.lockedTerms = stableStringify(d.lockedTerms);
        }
        if (d.schoolTerms && stableStringify(d.schoolTerms) !== stableStringify(cur.schoolTerms)) {
          setSchoolTerms(d.schoolTerms);
          if (syncBaseRef.current?.__all) syncBaseRef.current.__all.schoolTerms = stableStringify(d.schoolTerms);
        }
      },
      () => { /* ฟังไม่ได้ (offline/สิทธิ์) → ใช้ค่าที่ดึงตอนเข้าระบบ */ },
    );
    return () => unsub();
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Firebase Auth login (async, admin/teacher) ─────────
  const loginWithFirebase = useCallback(async (nextRole, email, password) => {
    const result = await firebaseLogin(email, password);
    if (!result.ok) return result;

    let r = nextRole === 'admin' ? 'admin' : 'teacher';
    let userData = { name: result.user.displayName || email.split('@')[0], email };
    if (SERVER_AUTH) {
      // โหมดตรวจที่เซิร์ฟเวอร์: บทบาทมาจาก custom claims เท่านั้น ไม่เชื่อค่าที่ผู้ใช้เลือกเอง
      const claims = await currentClaims();
      if (claims.role !== 'admin' && claims.role !== 'teacher') {
        await firebaseLogout();
        return { ok: false, message: 'บัญชีนี้ยังไม่ได้รับสิทธิ์ใช้งาน กรุณาติดต่อผู้ดูแลระบบ' };
      }
      r = claims.role;
      if (r === 'teacher') {
        const t = teachers.find(x => x.email?.trim().toLowerCase() === email.trim().toLowerCase());
        userData = { ...userData, name: t?.name ?? userData.name, teacherId: t?.id, level: t?.level, className: claims.className };
      }
    }
    persistSession(r, userData);
    writeSessionToken(r, userData);
    return { ok: true };
  }, [persistSession, writeSessionToken, teachers]);

  // ผู้ปกครอง (โหมดตรวจ PIN ที่เซิร์ฟเวอร์) — รหัสนักเรียน + PIN
  const loginParentServer = useCallback(async (studentId, pin) => {
    const res = await parentLoginServer(studentId, pin);
    if (!res.ok) return res;
    const parentData = { name: 'ผู้ปกครอง', guardianName: '', studentId: res.studentId };
    persistSession('parent', parentData);
    writeSessionToken('parent', parentData);
    return { ok: true };
  }, [persistSession, writeSessionToken]);

  const updateAuthConfig = useCallback(
    (patch) => {
      setAuthConfig((prev) => ({
        admin: { ...prev.admin, ...patch.admin },
        teacher: { ...prev.teacher, ...patch.teacher },
      }));
    },
    [setAuthConfig],
  );

  // ─── Activity Log ─────────────────────────────────────────────────────────
  const addActivityLog = useCallback((entry) => {
    setActivityLogs((prev) => [entry, ...prev].slice(0, 500));
  }, [setActivityLogs]);

  // ─── System Log ───────────────────────────────────────────────────────────
  // action: ประเภทการกระทำ (login, logout, add_student, edit_teacher, delete_class, ...)
  // detail: รายละเอียดเพิ่มเติม
  // userName: ชื่อผู้ใช้ที่กระทำ (ถ้าไม่ระบุใช้ค่าจาก role/user ปัจจุบัน)
  const addSystemLog = useCallback((action, detail = '', userName = '') => {
    logSystem({ action, detail, userName });
  }, [logSystem]);

  // ไม่มี Master PIN ฝังในโค้ดอีกต่อไป — ถ้า admin ลืม PIN ให้ล้างข้อมูลเบราว์เซอร์ของเครื่องนั้น
  // (authConfig เก็บเฉพาะในเครื่อง จึงรีเซ็ตกลับค่าเริ่มต้นได้)

  const login = useCallback(
    (nextRole, credentials) => {
      if (nextRole === 'admin') {
        if (credentials.username !== 'admin') {
          return { ok: false, message: 'ชื่อผู้ใช้ไม่ถูกต้อง' };
        }
        const validPin =
          credentials.pin === authConfig.admin.pin ||
          (TEST_ACCOUNTS_ENABLED && credentials.pin === TEST_ACCOUNTS.admin.pin);
        if (!validPin) {
          return { ok: false, message: 'รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง' };
        }
        persistSession('admin', { name: authConfig.admin.name });
        writeSessionToken('admin', { name: authConfig.admin.name });
        logSystem({ action: 'login', detail: 'เข้าสู่ระบบสำเร็จ', userName: 'admin (ผู้ดูแลระบบ)' });
        return { ok: true };
      }
      if (nextRole === 'teacher') {
        // test account — ทำงานได้เสมอ ไม่ขึ้นกับ localStorage
        // แต่ดึง className/level จาก teachers array ก่อน เพื่อให้การแก้ไขข้อมูลครูจาก admin มีผล
        if (TEST_ACCOUNTS_ENABLED && credentials.username === TEST_ACCOUNTS.teacher.username &&
            credentials.pin     === TEST_ACCOUNTS.teacher.pin) {
          const testTeacherRecord = teachers.find(
            t => String(t.id) === String(TEST_ACCOUNTS.teacher.id)
          );
          const testTeacherData = {
            name:      testTeacherRecord?.name      ?? TEST_ACCOUNTS.teacher.name,
            teacherId: TEST_ACCOUNTS.teacher.id,
            level:     testTeacherRecord?.level     ?? TEST_ACCOUNTS.teacher.level,
            className: testTeacherRecord?.className ?? TEST_ACCOUNTS.teacher.className,
          };
          persistSession('teacher', testTeacherData);
          writeSessionToken('teacher', testTeacherData);
          return { ok: true };
        }
        // ตรวจสอบ username + PIN กับครูทุกคนในระบบ
        // fallback: ถ้าไม่มี username ให้ลองจับคู่ด้วย email หรือชื่อ-นามสกุล
        const matchedTeacher = teachers.find((t) => {
          const inputU = credentials.username?.trim().toLowerCase();
          const byUsername = t.username?.trim().toLowerCase() === inputU;
          const byEmail    = t.email?.trim().toLowerCase() === inputU;
          const byName     = t.name?.trim() === credentials.username?.trim();
          return (byUsername || byEmail || byName) && t.pin === credentials.pin;
        });
        if (!matchedTeacher) {
          return { ok: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
        }
        const teacherData = {
          name: matchedTeacher.name,
          teacherId: matchedTeacher.id,
          level: matchedTeacher.level,
          className: matchedTeacher.className,
        };
        persistSession('teacher', teacherData);
        writeSessionToken('teacher', teacherData);
        logSystem({ action: 'login', detail: `เข้าสู่ระบบสำเร็จ — ห้อง ${matchedTeacher.className ?? '-'}`, userName: `${matchedTeacher.name} (ครู)` });
        return { ok: true };
      }
      if (nextRole === 'parent') {
        const student = students.find(
          (s) => String(s.id) === String(credentials.studentId)
        );
        if (!student) {
          return { ok: false, message: 'ไม่พบนักเรียน' };
        }
        if (credentials.pin !== student.parentPin) {
          return { ok: false, message: 'รหัส PIN ผู้ปกครองไม่ถูกต้อง' };
        }
        const guardianName = student.guardianName?.trim() || `ผู้ปกครอง ${student.name.split(' ').slice(-1)[0]}`;
        const parentData = {
          name: guardianName,
          guardianName: student.guardianName?.trim() || '',
          studentId: student.id,
        };
        persistSession('parent', parentData);
        writeSessionToken('parent', parentData);
        logSystem({ action: 'login', detail: `เข้าสู่ระบบสำเร็จ — นักเรียน ${student.name}`, userName: `${guardianName} (ผู้ปกครอง)` });
        return { ok: true };
      }
      return { ok: false, message: 'บทบาทไม่ถูกต้อง' };
    },
    [students, teachers, authConfig, logSystem, persistSession],
  );

  // ─── เปลี่ยนรหัสผ่าน ──────────────────────────────────────
  const changePassword = useCallback(
    (role, { currentPin, newPin, teacherId } = {}) => {
      if (!newPin || newPin.length < 4)
        return { ok: false, message: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร' };

      if (role === 'admin') {
        if (currentPin !== authConfig.admin.pin)
          return { ok: false, message: 'รหัสผ่านเดิมไม่ถูกต้อง' };
        setAuthConfig((prev) => ({ ...prev, admin: { ...prev.admin, pin: newPin } }));
        return { ok: true };
      }

      if (role === 'teacher') {
        const idx = teachers.findIndex((t) => t.id === teacherId);
        if (idx === -1) return { ok: false, message: 'ไม่พบข้อมูลครู' };
        if (currentPin !== teachers[idx].pin)
          return { ok: false, message: 'รหัสผ่านเดิมไม่ถูกต้อง' };
        const updated = teachers.map((t) =>
          t.id === teacherId ? { ...t, pin: newPin } : t
        );
        setTeachers(updated);
        return { ok: true };
      }

      return { ok: false, message: 'บทบาทไม่รองรับการเปลี่ยนรหัสผ่าน' };
    },
    [authConfig, teachers, setAuthConfig, setTeachers]
  );

  const logout = useCallback(() => {
    // ลบ session ออกจาก Firestore (fire-and-forget)
    if (isFirebaseConfigured && db && role && user) {
      const key = getSessionKey(role, user);
      if (key) deleteDoc(doc(db, 'sessions', key)).catch(() => {});
    }
    sessionTokenRef.current = null;
    try { localStorage.removeItem('kt_sessionToken'); } catch { /* ignore */ }
    // บันทึก log ก่อน clear user
    logSystem({ action: 'logout', detail: 'ออกจากระบบ', userName: actorName(user, role) || 'ผู้ใช้' });
    persistSession(null, null);
    setSelectedStudent(null);
    setEvaluatingStudent(null);
    if (isFirebaseConfigured) firebaseLogout();
  }, [user, role, logSystem, persistSession]);

  // ─── Single-session watcher: ถ้ามีคนอื่น login ด้วย account เดิม → kick out ────
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !role || !user) return;
    const key = getSessionKey(role, user);
    if (!key) return;
    // restore token จาก localStorage กรณี page refresh (token เดิมยังอยู่)
    if (!sessionTokenRef.current) {
      try {
        const stored = localStorage.getItem('kt_sessionToken');
        if (stored) sessionTokenRef.current = stored;
      } catch { /* ignore */ }
    }
    const unsub = onSnapshot(doc(db, 'sessions', key), (snap) => {
      if (!snap.exists()) return;
      const remoteToken = snap.data()?.token;
      const localToken  = sessionTokenRef.current;
      if (!localToken || !remoteToken) return;
      if (remoteToken !== localToken) {
        // มีคน login ด้วย account นี้จากที่อื่น → บังคับออก
        unsub();
        try {
          localStorage.removeItem('kt_role');
          localStorage.removeItem('kt_sessionUser');
          localStorage.removeItem('kt_sessionToken');
        } catch { /* ignore */ }
        alert('⚠️ บัญชีนี้ถูกเข้าสู่ระบบจากอุปกรณ์อื่น\nคุณถูกออกจากระบบโดยอัตโนมัติ');
        window.location.reload();
      }
    });
    return () => unsub();
  }, [role, user?.teacherId, user?.studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetAllData = useCallback(() => {
    clearAllStorage();
    window.location.reload();
  }, []);

  const handleImport = useCallback(
    (type, text, opts = {}) => {
      try {
        // detect separator: ถ้า header row มี ';' มากกว่า ',' → ใช้ semicolon (Excel ไทย/ยุโรป)
        const firstLine = text.trim().split('\n')[0] ?? '';
        const sep = (firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',';
        const rows = text.trim().split('\n').map((row) => row.split(sep).map((cell) => cell.trim()));
        const dataRows = rows.slice(1);

        if (type === 'students') {
          // Header columns (full template):
          // 0:ชื่อ-นามสกุล 1:ชื่อเล่น 2:เพศ 3:เลขประจำตัว 4:เลขบัตรประชาชน
          // 5:ระดับ 6:ห้องเรียน 7:วันเกิด(YYYY-MM-DD) 8:อายุ 9:น้ำหนัก 10:ส่วนสูง 11:parentPin
          // 12:ชื่อบิดา 13:อาชีพบิดา 14:ชื่อมารดา 15:อาชีพมารดา 16:เบอร์ผู้ปกครอง 17:ที่อยู่
          const header = rows[0];
          const idx = (col) => header.findIndex(h => h === col);
          const iName   = idx('ชื่อ-นามสกุล');
          const iNick   = idx('ชื่อเล่น');
          const iGender = idx('เพศ');
          const iCode   = idx('เลขประจำตัว');
          const iNid    = idx('เลขบัตรประชาชน');
          const iLevel  = idx('ระดับ');
          const iClass  = idx('ห้องเรียน');
          const iBirth  = idx('วันเกิด');
          const iAge    = idx('อายุ');
          const iWeight = idx('น้ำหนัก');
          const iHeight = idx('ส่วนสูง');
          const iPin    = idx('parentPin');
          const iFather = idx('ชื่อบิดา');
          const iMother = idx('ชื่อมารดา');
          const iPhone  = idx('เบอร์ผู้ปกครอง');
          const iAddr   = idx('ที่อยู่');
          // คำนวณอายุจากวันเกิด ISO (YYYY-MM-DD)
          const calcAgeFromISO = (iso) => {
            if (!iso) return null;
            const birth = new Date(iso);
            if (isNaN(birth)) return null;
            const today = new Date();
            let a = today.getFullYear() - birth.getFullYear();
            if (today < new Date(today.getFullYear(), birth.getMonth(), birth.getDate())) a--;
            return a < 0 ? 0 : a;
          };
          // Fallback for minimal CSV (name,level,age,weight,height)
          const isMinimal = iName === -1;
          const newStudents = dataRows
            .filter(row => row.some(c => c))
            .map((row) => {
              const name         = isMinimal ? row[0] : (row[iName]   || '');
              const level        = opts.forceLevel || (isMinimal ? (row[1] || 'K1')        : (row[iLevel]  || 'K1'));
              const className    = opts.forceClassName || (isMinimal ? ''                       : (row[iClass]  || ''));
              const birthDate    = isMinimal ? '' : (row[iBirth] || '');
              const ageFromBirth = calcAgeFromISO(birthDate);
              const age          = ageFromBirth ?? (isMinimal ? parseInt(row[2]) || 5 : (parseInt(row[iAge]) || 5));
              const weight       = isMinimal ? parseFloat(row[3]) || 0 : (parseFloat(row[iWeight]) || 0);
              const height       = isMinimal ? parseFloat(row[4]) || 0 : (parseFloat(row[iHeight]) || 0);
              return {
                id:           Date.now() + Math.random(),
                name,
                nickname:     isMinimal ? '' : (row[iNick]   || ''),
                gender:       isMinimal ? '' : (row[iGender] || ''),
                studentCode:  isMinimal ? '' : (row[iCode]   || ''),
                nationalId:   isMinimal ? '' : (row[iNid]    || ''),
                level,
                className,
                birthDate,
                age,
                weight,
                height,
                parentPin:    isMinimal ? String(1000 + Math.floor(Math.random() * 9000)) : (row[iPin]    || String(1000 + Math.floor(Math.random() * 9000))),
                fatherName:   isMinimal ? '' : (row[iFather] || ''),
                motherName:   isMinimal ? '' : (row[iMother] || ''),
                guardianPhone:isMinimal ? '' : (row[iPhone]  || ''),
                address:      isMinimal ? '' : (row[iAddr]   || ''),
                assessments:  {},
                attendance:   { present: 0, absent: 0, total: 0 },
              };
            });
          // ครูประจำชั้น: ข้ามรายชื่อที่ซ้ำ (เลขประจำตัว/ชื่อ) ในห้องเดียวกัน
          let toAdd = newStudents.filter(n => n.name);
          let skipped = 0;
          if (opts.forceClassName) {
            const exist = (students ?? []).filter(x => x.className === opts.forceClassName);
            const codes = new Set(exist.map(x => String(x.studentCode || x.studentId || '')).filter(Boolean));
            const names = new Set(exist.map(x => String(x.name || '').trim()));
            toAdd = toAdd.filter(n => {
              const dup = (n.studentCode && codes.has(String(n.studentCode))) || names.has(String(n.name).trim());
              if (dup) skipped++;
              return !dup;
            });
          }
          if (!toAdd.length) return { ok: false, message: skipped ? `ไม่มีรายชื่อใหม่ (ข้ามรายชื่อซ้ำ ${skipped} คน)` : 'ไม่พบข้อมูลนักเรียนในไฟล์ (ตรวจสอบหัวตารางให้ตรงกับ Template)' };
          setStudents((prev) => [...prev, ...toAdd]);
          logSystem({ action: 'import', detail: `นำเข้านักเรียน ${toAdd.length} คน${opts.forceClassName ? ' ห้อง ' + opts.forceClassName : ''}` });
          return { ok: true, count: toAdd.length, skipped };
        } else if (type === 'teachers') {
          const newTeachers = dataRows.map((row) => ({
            id: Date.now() + Math.random(),
            name: row[0],
            level: row[1] || 'K1',
            status: 'Active',
          }));
          setTeachers((prev) => [...prev, ...newTeachers]);
          logSystem({ action: 'import', detail: `นำเข้าครู ${newTeachers.length} คน` });
        }
        return { ok: true };
      } catch {
        return { ok: false, message: 'รูปแบบข้อมูลไม่ถูกต้อง' };
      }
    },
    [setStudents, setTeachers, logSystem, students],
  );

  const handleSaveEvaluation = useCallback(
    (summary) => {
      if (!evaluatingStudent) return;
      setStudents((prev) =>
        prev.map((s) =>
          s.id === evaluatingStudent.id
            ? { ...s, assessments: { ...s.assessments, summary } }
            : s,
        ),
      );
      logSystem({ action: 'save', detail: `บันทึกผลประเมิน ${evaluatingStudent.name ?? ''}`.trim() });
      setEvaluatingStudent(null);
    },
    [evaluatingStudent, setStudents, logSystem],
  );

  // รีเฟรชสถิติมาเรียนของนักเรียน เมื่อบันทึกเช็คชื่อ/ปฏิทินวันหยุด/ช่วงเปิด–ปิดเรียน/ปีการศึกษาเปลี่ยน
  // (ไม่มีอะไรเปลี่ยน → คืนค่าเดิม จึงไม่เกิดการซิงค์ซ้ำ; ข้ามถ้ายังไม่มีบันทึกรายวันเลย)
  useEffect(() => {
    setStudents((prev) =>
      recomputeAllAttendanceBySchoolDays(prev, dailyRecords, schoolTerms?.[academicYear] ?? [], holidaysEffective),
    );
  }, [dailyRecords, schoolTerms, academicYear, holidaysEffective, setStudents]);

  const saveDailyAttendance = useCallback(
    (date, recordsByStudentId) => {
      logSystem({ action: 'save', detail: `บันทึกเช็คชื่อ ${date} (${Object.keys(recordsByStudentId ?? {}).length} คน)` });
      const merged = mergeDayRecords(dailyRecords, date, recordsByStudentId);
      setDailyRecords(merged);
      // สถิติมาเรียน = วันเรียนจริงของห้อง (นิยามเดียวกับสมุดรายงานประจำตัว)
      setStudents((prev) =>
        recomputeAllAttendanceBySchoolDays(prev, merged, schoolTerms?.[academicYear] ?? [], holidaysEffective),
      );

      // ── Auto-sync: เมื่อครูบันทึกการมาเรียน → เช็คอัตโนมัติในทุก tab ──
      // เฉพาะนักเรียนที่สถานะ "มา" และยังไม่มีข้อมูลในวันนั้น (ไม่ overwrite)
      const [jsYear, moNum, dayNum] = date.split('-').map(Number);
      const thaiYear = jsYear + 543;
      const month    = moNum;
      const day      = dayNum;

      // รวบรวม studentId จัดกลุ่มตามห้อง แยกมา / ขาด-ลา / ป่วย
      const byClass        = {}; // มา
      const byClassAbsent  = {}; // ขาด / ลา
      const byClassSick    = {}; // ป่วย
      Object.entries(recordsByStudentId).forEach(([id, rec]) => {
        const stu = students.find(s => String(s.id) === String(id));
        if (!stu) return;
        if (rec.attendance === 'มา') {
          (byClass[stu.className] ??= []).push(String(id));
        } else if (['ขาด', 'ลา'].includes(rec.attendance)) {
          (byClassAbsent[stu.className] ??= []).push(String(id));
        } else if (rec.attendance === 'ป่วย') {
          (byClassSick[stu.className] ??= []).push(String(id));
        }
      });

      // รวม ขาด/ลา + ป่วย สำหรับกรณีที่ต้องการ X ทั้งคู่
      const mergeClassMaps = (a, b) => {
        const result = { ...a };
        Object.entries(b).forEach(([cls, ids]) => { (result[cls] ??= []).push(...ids); });
        return result;
      };
      const byClassAllAbsent = mergeClassMaps(byClassAbsent, byClassSick);

      const monthStr = String(month).padStart(2, '0');
      const makeKey  = (cls) => `${cls}__${academicYear}__${thaiYear}-${monthStr}`;

      // ── Milk, Lunch, ToothBrush → auto-link จากการเช็คชื่อ ──
      // นักเรียนที่ "มา" → '√' (เข้าร่วมกิจกรรมอัตโนมัติ ครูแก้ได้ภายหลัง)
      // นักเรียนที่ "ขาด/ลา/ป่วย" → 'X' (ไม่ได้รับการดูแล)
      // วันที่ยังไม่มีข้อมูล → เติม; ถ้าครูแก้สถานะมา↔ขาด → อัปเดตตาม (ค่าที่ครูตั้งเองระหว่างมาเรียนคงไว้)
      const applyAttendanceLink = (setter) => {
        setter(prev => {
          const next = { ...prev };
          // √ สำหรับนักเรียนที่มา
          Object.entries(byClass).forEach(([cls, ids]) => {
            const k   = makeKey(cls);
            const rec = next[k]
              ? { ...next[k], students: { ...next[k].students } }
              : { id: k, className: cls, academicYear, year: thaiYear, month, students: {} };
            ids.forEach(id => {
              const sData = rec.students[id] ?? { days: {} };
              const cur   = sData.days?.[day];
              // ยังไม่มีข้อมูล หรือเดิมเป็น X (ครูแก้ขาด→มา) → √ ; ค่าอื่น (เช่น '' ที่ครูตั้ง) คงไว้
              if (cur === undefined || cur === 'X') {
                rec.students[id] = { ...sData, days: { ...(sData.days ?? {}), [day]: '√' } };
              }
            });
            next[k] = rec;
          });
          // X สำหรับนักเรียนที่ขาด/ลา/ป่วย
          Object.entries(byClassAllAbsent).forEach(([cls, ids]) => {
            const k   = makeKey(cls);
            const rec = next[k]
              ? { ...next[k], students: { ...next[k].students } }
              : { id: k, className: cls, academicYear, year: thaiYear, month, students: {} };
            ids.forEach(id => {
              const sData = rec.students[id] ?? { days: {} };
              // ขาด/ลา/ป่วย → X เสมอ (รวมกรณีครูแก้มา→ขาด ที่เดิมเป็น √ หรือ '')
              if (sData.days?.[day] !== 'X') {
                rec.students[id] = { ...sData, days: { ...(sData.days ?? {}), [day]: 'X' } };
              }
            });
            next[k] = rec;
          });
          return next;
        });
      };
      applyAttendanceLink(setMilkRecords);
      applyAttendanceLink(setLunchRecords);
      applyAttendanceLink(setToothBrushRecords);

      // ── DailyRoutine → ทำกิจกรรมปกติ 7 key = true สำหรับห้องที่มีนักเรียนมา ──
      // เป็น record ระดับห้องเรียน (ไม่ใช่รายนักเรียน) — เช็ค class-level เท่านั้น
      {
        const DAILY_ROUTINE_KEYS = ['morning', 'exercise', 'circle', 'story', 'cleanup', 'dressing', 'dance'];
        const allTrue = Object.fromEntries(DAILY_ROUTINE_KEYS.map(k => [k, true]));
        setDailyRoutineRecords(prev => {
          const next = { ...prev };
          Object.keys(byClass).forEach(cls => {
            const k   = makeKey(cls);
            const rec = next[k]
              ? { ...next[k], days: { ...next[k].days } }
              : { id: k, className: cls, academicYear, year: thaiYear, month, days: {} };
            // เติมเฉพาะวันที่ยังไม่มีข้อมูล (ไม่ overwrite ที่ครูบันทึกแล้ว)
            if (!(day in (rec.days ?? {}))) {
              rec.days[day] = { ...allTrue };
            }
            next[k] = rec;
          });
          return next;
        });
      }

      // ── IllnessCheck → มา:'√' | ขาด/ลา:'X' | ป่วย:'C' ──
      setIllnessCheckRecords(prev => {
        const next = { ...prev };
        const applyIllness = (classMap, statusVal) => {
          Object.entries(classMap).forEach(([cls, ids]) => {
            const k   = makeKey(cls);
            const rec = next[k]
              ? { ...next[k], students: { ...next[k].students } }
              : { id: k, className: cls, academicYear, year: thaiYear, month, students: {} };
            ids.forEach(id => {
              const sData   = rec.students[id] ?? { days: {}, weight: 0, height: 0 };
              const existing = sData.days?.[day];
              const cur      = existing?.v ?? '';

              // กำหนดว่าควรเขียนค่าใหม่หรือไม่:
              // - วันที่ยังไม่มีข้อมูล → เขียนเสมอ
              // - ขาด/ลา (X) → อัปเดตเสมอ (แก้กรณีที่เคยบันทึกว่ามาแล้วแก้เป็นขาด)
              // - มา (√) → อัปเดตเฉพาะถ้าปัจจุบันเป็น X (ครูแก้จากขาด→มา), รักษา C/D ที่ครูตั้ง
              // - ป่วย (C) → อัปเดตถ้าปัจจุบันเป็น X หรือ √, รักษา D ที่ครูแก้แล้ว
              let shouldWrite = !existing;
              if (existing) {
                if      (statusVal === 'X') shouldWrite = cur !== 'X';
                else if (statusVal === '√') shouldWrite = cur === 'X';
                else if (statusVal === 'C') shouldWrite = cur === 'X' || cur === '√';
              }

              if (shouldWrite) {
                rec.students[id] = {
                  ...sData,
                  days: { ...(sData.days ?? {}), [day]: { v: statusVal, sep: 0, home: false, fam: false, note: '' } },
                };
              }
            });
            next[k] = rec;
          });
        };
        applyIllness(byClass,       '√');
        applyIllness(byClassAbsent, 'X');
        applyIllness(byClassSick,   'C'); // ป่วย → C (ไม่มาเรียน + ป่วยหวัด/ไข้) ครูเปลี่ยน D เองถ้าอุจจาระร่วง
        return next;
      });

      let isHealthCheckDay = false; // ใช้ตัดสินแหล่งข้อมูลที่เติมให้พัฒนาการ (autoDevLedger)
      // ── HealthCheck → วันแรกของสัปดาห์ที่ไม่ใช่วันหยุด (จันทร์→อังคาร→พุธ→พฤหัส→ศุกร์) ──
      // key: className__academicYear__YYYY-MM-DD
      // ค่า: null=ยังไม่ตรวจ | 3 = ผ่าน (auto-fill ค่าคงที่ 3 ทุกหมวด)
      (() => {
        // ฟังก์ชันตรวจสอบว่า ISO date ตรงกับวันหยุดใน holidays หรือไม่
        // รองรับทั้ง YYYY-MM-DD (ค.ศ.) และ DD/MM/YYYY (พ.ศ. เดิม)
        const isHoliday = (isoDate) => holidaysEffective.some(h => {
          if (!h.date) return false;
          if (h.date.includes('/')) {
            const [dd, mm, bYear] = h.date.split('/');
            const adYear = parseInt(bYear, 10) - 543;
            return `${adYear}-${mm.padStart(2,'0')}-${dd.padStart(2,'0')}` === isoDate;
          }
          return h.date === isoDate;
        });

        // หาวัน health check ของสัปดาห์นี้: จันทร์ → อังคาร → พุธ → พฤหัส → ศุกร์
        // (เลื่อนไปวันถัดไปถ้าวันก่อนหน้าเป็นวันหยุดทั้งหมด)
        const d = new Date(date);
        const dow = d.getDay(); // 0=อาทิตย์ 1=จันทร์ ... 6=เสาร์
        const mondayOfWeek = new Date(d);
        mondayOfWeek.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));
        let healthCheckDay = null;
        for (let offset = 0; offset <= 4; offset++) {
          const candidate = new Date(mondayOfWeek);
          candidate.setDate(mondayOfWeek.getDate() + offset);
          const iso = candidate.toISOString().split('T')[0];
          if (!isHoliday(iso)) { healthCheckDay = iso; break; }
        }
        if (healthCheckDay !== date) return; // วันนี้ไม่ใช่ health check day ของสัปดาห์นี้
        isHealthCheckDay = true;

        const healthEntry = (val) => ({
          body: val, hair: val, cloth: val,
          ear: val,  mouth: val, nail: val, note: '',
        });

        setHealthCheckRecords(prev => {
          const next = { ...prev };
          // มา → เติมค่า 3 ทุกหมวด
          Object.entries(byClass).forEach(([cls, ids]) => {
            const k   = `${cls}__${academicYear}__${date}`;
            const rec = next[k]
              ? { ...next[k], students: { ...next[k].students } }
              : { id: k, className: cls, academicYear, date, students: {} };
            ids.forEach(id => { if (!rec.students[id]) rec.students[id] = healthEntry(3); });
            next[k] = rec;
          });
          // ขาด/ลา/ป่วย → บันทึก record เปล่า (null = ยังไม่ได้ตรวจ)
          Object.entries(byClassAllAbsent).forEach(([cls, ids]) => {
            const k   = `${cls}__${academicYear}__${date}`;
            const rec = next[k]
              ? { ...next[k], students: { ...next[k].students } }
              : { id: k, className: cls, academicYear, date, students: {} };
            ids.forEach(id => { if (!rec.students[id]) rec.students[id] = healthEntry(null); });
            next[k] = rec;
          });
          return next;
        });
      })();

      // ── Corner & InnerCorner (รายสัปดาห์) ──
      // เช็คเฉพาะกิจกรรมที่กำหนดไว้สำหรับห้องนั้นในวันนั้น
      // (จาก classOuterCornerKeys / classInnerCornerKeys)
      const monday = getMondayOf(date);
      const THAI_DAYS = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
      const thaiDay  = THAI_DAYS[new Date(date).getDay()];

      // คืนค่า key[] ที่กำหนดให้วันนั้น, หรือ null ถ้ายังไม่ได้กำหนด
      function getKeysForDay(stored, day) {
        if (!stored || stored.length === 0) return null;
        if (typeof stored[0] === 'string') return stored; // รูปแบบเก่ามาก: key[] ทั้งหมด
        const keys = [];
        stored.forEach(e => {
          if (e.dayTimes && Object.keys(e.dayTimes).length > 0) {
            if (day in e.dayTimes) keys.push(e.key); // รูปแบบใหม่: {key, dayTimes}
          } else if (e.days?.includes(day)) {
            keys.push(e.key); // รูปแบบเก่า: {key, days[], time}
          }
        });
        return keys;
      }

      setCornerRecords(prev => {
        const next     = { ...prev };
        const emptyRec = Object.fromEntries((cornerDefs ?? []).map(c => [c.key, false]));
        // มา → เช็คเฉพาะ key ที่กำหนดสำหรับวันนั้นใน classOuterCornerKeys
        Object.entries(byClass).forEach(([cls, ids]) => {
          const dayKeys = getKeysForDay(classOuterCornerKeys[cls], thaiDay);
          if (!dayKeys || dayKeys.length === 0) return; // วันนี้ไม่มีกิจกรรมนอกห้อง
          const markRec  = Object.fromEntries(dayKeys.map(k => [k, true]));
          const weekKey  = `${cls}||${monday}`;
          const weekData = { ...(next[weekKey] ?? {}) };
          ids.forEach(id => {
            weekData[id] = { ...emptyRec, ...(weekData[id] ?? {}), ...markRec };
          });
          next[weekKey] = weekData;
        });
        // หมายเหตุ: นักเรียนขาด/ลา/ป่วย → ไม่ auto-mark แหล่งเรียนรู้เป็น ✗
        // ครูสามารถดูสถานะขาดจาก dailyRecords ได้โดยตรง (ไม่เซ็ต __absent อีกต่อไป)
        return next;
      });

      setInnerCornerRecords(prev => {
        const next     = { ...prev };
        const emptyRec = Object.fromEntries((innerCornerDefs ?? []).map(c => [c.key, false]));
        // มา → เช็คเฉพาะ key ที่กำหนดสำหรับวันนั้นใน classInnerCornerKeys
        Object.entries(byClass).forEach(([cls, ids]) => {
          const dayKeys = getKeysForDay(classInnerCornerKeys[cls], thaiDay);
          if (!dayKeys || dayKeys.length === 0) return; // วันนี้ไม่มีกิจกรรมในห้อง
          const markRec  = Object.fromEntries(dayKeys.map(k => [k, true]));
          const weekKey  = `${cls}||${monday}`;
          const weekData = { ...(next[weekKey] ?? {}) };
          ids.forEach(id => {
            weekData[id] = { ...emptyRec, ...(weekData[id] ?? {}), ...markRec };
          });
          next[weekKey] = weekData;
        });
        // หมายเหตุ: นักเรียนขาด/ลา/ป่วย → ไม่ auto-mark แหล่งเรียนรู้เป็น ✗
        // InnerCornerTab อ่านสถานะขาดจาก dailyRecords โดยตรงอยู่แล้ว
        return next;
      });

      // ── พัฒนาการ/ความสามารถ → บันทึกรายวัน (autoDevLedger) ──
      // มา = ได้ระดับ 3 ในกิจกรรมที่เชื่อมกับแหล่งข้อมูลที่ระบบเติมวันนั้น; แก้เป็นขาด/ลา/ป่วย = ถอดออก (ระดับ 0)
      // เก็บแยกจากคะแนน r1–r4 ของครู จึงไม่ทับ/ไม่ลบคะแนนที่ครูให้เอง
      {
        const touched = new Set([...Object.keys(byClass), ...Object.keys(byClassAllAbsent)]);
        const next = { ...autoDevLedger };
        const pushes = [];
        touched.forEach(cls => {
          const presentIds = (byClass[cls] ?? []).map(String);
          const absentIds  = new Set((byClassAllAbsent[cls] ?? []).map(String));
          const oldDay     = next[cls]?.[date];
          const keep       = (oldDay?.p ?? []).map(String).filter(id => !absentIds.has(id) && !presentIds.includes(id));
          const p          = [...keep, ...presentIds];
          const days       = { ...(next[cls] ?? {}) };
          let entry = null;
          if (!p.length) { delete days[date]; }
          else {
            const sources = [...AUTO_BASE_SOURCES, ...AUTO_ROUTINE_SOURCES];
            if (isHealthCheckDay) sources.push('health_check');
            sources.push(...cornerSourcesFor('outdoor', getKeysForDay(classOuterCornerKeys[cls], thaiDay)));
            sources.push(...cornerSourcesFor('corner', getKeysForDay(classInnerCornerKeys[cls], thaiDay)));
            const e = oldDay?.e ? Object.fromEntries(Object.entries(oldDay.e).filter(([id]) => !absentIds.has(String(id)))) : null;
            entry = { p, s: sources, ...(e && Object.keys(e).length ? { e } : {}) };
            days[date] = entry;
          }
          next[cls] = days;
          pushes.push([cls, entry]);
        });
        setAutoDevLedger(next);
        // ส่งขึ้นระบบแยกเอกสารต่อห้อง ทีละวัน (ไม่ทับห้องอื่น/วันอื่น)
        pushes.forEach(([cls, entry]) => { pushAutoDevDay(cls, date, entry).catch(() => {}); });
      }

      return { ok: true };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      dailyRecords, setDailyRecords, setStudents, students, academicYear, schoolTerms, logSystem,
      milkRecords,       setMilkRecords,
      lunchRecords,      setLunchRecords,
      toothBrushRecords, setToothBrushRecords,
      setDailyRoutineRecords, autoDevLedger, setAutoDevLedger,
      setIllnessCheckRecords,
      healthCheckRecords, setHealthCheckRecords,
      cornerRecords,      setCornerRecords,      cornerDefs,      classOuterCornerKeys,
      innerCornerRecords, setInnerCornerRecords, innerCornerDefs, classInnerCornerKeys,
      holidaysEffective, activitySchedule,
    ],
  );

  // ── backfillHealthCheckRecords ──
  // สแกน dailyRecords ย้อนหลัง เติม healthCheckRecords ที่ขาดหายในวัน health check
  // ใช้ค่า 3 สำหรับนักเรียนที่มา, null สำหรับขาด/ลา/ป่วย (ไม่ overwrite ข้อมูลที่มีอยู่แล้ว)
  // คืนค่าจำนวนวัน health check ที่พบใน dailyRecords ทั้งหมด
  const backfillHealthCheckRecords = useCallback(() => {
    const isHolidayFn = (isoDate) => holidaysEffective.some(h => {
      if (!h.date) return false;
      if (h.date.includes('/')) {
        const [dd, mm, bYear] = h.date.split('/');
        const adYear = parseInt(bYear, 10) - 543;
        return `${adYear}-${mm.padStart(2,'0')}-${dd.padStart(2,'0')}` === isoDate;
      }
      return h.date === isoDate;
    });

    // หา health check day ของสัปดาห์ที่มี isoDate นั้น
    const getHealthCheckDay = (isoDate) => {
      const d = new Date(isoDate);
      const dow = d.getDay();
      const monday = new Date(d);
      monday.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));
      for (let offset = 0; offset <= 4; offset++) {
        const candidate = new Date(monday);
        candidate.setDate(monday.getDate() + offset);
        const iso = candidate.toISOString().split('T')[0];
        if (!isHolidayFn(iso)) return iso;
      }
      return null;
    };

    const healthEntry = (val) => ({
      body: val, hair: val, cloth: val,
      ear: val,  mouth: val, nail: val, note: '',
    });

    let daysProcessed = 0;
    setHealthCheckRecords(prev => {
      const next = { ...prev };
      Object.entries(dailyRecords).forEach(([date, dayData]) => {
        if (getHealthCheckDay(date) !== date) return; // ไม่ใช่ health check day
        daysProcessed++;
        const byClassPresent = {};
        const byClassAbsent  = {};
        Object.entries(dayData).forEach(([id, rec]) => {
          const stu = students.find(s => String(s.id) === String(id));
          if (!stu) return;
          if (rec.attendance === 'มา') {
            (byClassPresent[stu.className] ??= []).push(String(id));
          } else if (['ขาด', 'ลา', 'ป่วย'].includes(rec.attendance)) {
            (byClassAbsent[stu.className] ??= []).push(String(id));
          }
        });
        // นักเรียนที่มา → ค่า 3
        Object.entries(byClassPresent).forEach(([cls, ids]) => {
          const k = `${cls}__${academicYear}__${date}`;
          const rec = next[k]
            ? { ...next[k], students: { ...next[k].students } }
            : { id: k, className: cls, academicYear, date, students: {} };
          ids.forEach(id => { if (!rec.students[id]) rec.students[id] = healthEntry(3); });
          next[k] = rec;
        });
        // นักเรียนที่ขาด/ลา/ป่วย → null (ยังไม่ตรวจ)
        Object.entries(byClassAbsent).forEach(([cls, ids]) => {
          const k = `${cls}__${academicYear}__${date}`;
          const rec = next[k]
            ? { ...next[k], students: { ...next[k].students } }
            : { id: k, className: cls, academicYear, date, students: {} };
          ids.forEach(id => { if (!rec.students[id]) rec.students[id] = healthEntry(null); });
          next[k] = rec;
        });
      });
      return next;
    });
    return daysProcessed;
  }, [dailyRecords, students, holidaysEffective, academicYear, setHealthCheckRecords]);

  const saveDailyHygiene = useCallback(
    (date, recordsByStudentId) => {
      const merged = mergeDayRecords(dailyRecords, date, recordsByStudentId);
      setDailyRecords(merged);
      return { ok: true };
    },
    [dailyRecords, setDailyRecords],
  );

  const addStudent = useCallback(
    (data) => {
      setStudents((prev) => [
        ...prev,
        {
          ...data,
          id: Date.now(),
          assessments: {},
          attendance: { present: 0, absent: 0, total: 0 },
          parentPin: data.parentPin || String(1000 + Math.floor(Math.random() * 9000)),
        },
      ]);
      setIsAdding(false);
      logSystem({ action: 'add_student', detail: `เพิ่มนักเรียน ${data?.name ?? ''} ${data?.className ? `(${data.className})` : ''}`.trim() });
    },
    [setStudents, logSystem],
  );

  // รายชื่อห้องเรียนทั้งหมด (dynamic — ไม่ hardcode)
  const allClassNames = useMemo(() => {
    // รวมห้องจาก classes collection + ห้องที่นักเรียนมีจริงแต่ไม่ได้ลงทะเบียน
    const fromClasses  = (classes  ?? []).map(c => c.name ?? c.id).filter(Boolean);
    const fromStudents = (students ?? []).map(s => s.className).filter(Boolean);
    return [...new Set([...fromClasses, ...fromStudents])].sort(compareClassNames);
  }, [classes, students]);

  // แผนที่ห้องเรียนจัดกลุ่มตามระดับชั้น { K1: ['อ.1/1', ...], K2: [...], K3: [...] }
  const classMap = useMemo(() => {
    const map = { K1: [], K2: [], K3: [] };
    (classes ?? []).forEach(c => {
      const name = c.name ?? c.id;
      // ห้องที่เพิ่มจากหน้า "จัดการห้องเรียน" อาจไม่มี level → เดาจากชื่อ เช่น อ.1/4 → K1
      const level = map[c.level] ? c.level : (String(name).match(/อ\.?\s*([123])/) ? `K${String(name).match(/อ\.?\s*([123])/)[1]}` : null);
      if (name && level && map[level] && !map[level].includes(name)) map[level].push(name);
    });
    // เพิ่มห้องที่นักเรียนมีอยู่จริงแต่ไม่ได้ลงทะเบียนใน classes
    (students ?? []).forEach(s => {
      if (s.className && s.level && map[s.level] && !map[s.level].includes(s.className)) {
        map[s.level].push(s.className);
      }
    });
    Object.keys(map).forEach(k => map[k].sort(compareClassNames));
    return map;
  }, [classes, students]);

  // ครู: ห้อง/ระดับ/ชื่อ ใช้ค่าล่าสุดจากทะเบียนครู (teachers) เสมอ
  // เพราะ session เก็บค่า ณ ตอนล็อกอิน ถ้า admin ย้ายห้องภายหลัง ค่าใน session จะค้างเป็นห้องเดิม
  const effectiveUser = useMemo(() => {
    if (role !== 'teacher' || !user) return user;
    const rec = (teachers ?? []).find(
      t => String(t.id) === String(user.teacherId ?? user.id),
    );
    if (!rec) return user;
    return {
      ...user,
      name:      rec.name      ?? user.name,
      level:     rec.level     ?? user.level,
      className: rec.className ?? user.className,
    };
  }, [role, user, teachers]);

  // บอกโมดูลบันทึกการซิงก์ว่าเครื่องนี้ใครใช้อยู่ (บทบาท/ชื่อ/ห้อง) — ไม่มีข้อมูลนักเรียน
  useEffect(() => {
    setSyncLogContext({
      role: role ?? '',
      userName: effectiveUser?.name ?? '',
      className: effectiveUser?.className ?? '',
    });
  }, [role, effectiveUser]);

  // รายชื่อนักเรียนที่หน้าจอทุกหน้าใช้ — เรียงตามเลขประจำตัวเสมอ (ข้อมูลดิบยังเก็บตามเดิม)
  const studentsSorted = useMemo(() => [...(students ?? [])].sort(compareStudents), [students]);

  const value = {
    role,
    user: effectiveUser,
    login,
    logout,
    changePassword,
    authConfig,
    updateAuthConfig,
    students: studentsSorted,
    setStudents,
    teachers,
    setTeachers,
    classes,
    setClasses,
    schools,
    setSchools,
    holidays: holidaysEffective,
    rawHolidays: holidays,
    setHolidays,
    assessmentTopics,
    setAssessmentTopics,
    announcements,
    setAnnouncements,
    academicYears,
    setAcademicYears,
    schoolName,
    setSchoolName,
    schoolPhilosophy,
    setSchoolPhilosophy,
    schoolVision,
    setSchoolVision,
    localGovSlogan,
    setLocalGovSlogan,
    schoolSlogan,
    setSchoolSlogan,
    schoolLogo,
    setSchoolLogo,
    schoolDirectorName,
    setSchoolDirectorName,
    yearDirectors,
    setYearDirectors,
    academicYear,
    setAcademicYear,
    dailyRecords,
    qaData,
    setQaData,
    indicators,
    setIndicators,
    activities,
    setActivities,
    schoolTerms,
    setSchoolTerms,
    lockedTerms,
    setLockedTerms,
    currentTerm,
    setCurrentTerm,
    importStudentAssessmentExcel,
    importQaStandardExcel,
    selectedStudent,
    setSelectedStudent,
    evaluatingStudent,
    setEvaluatingStudent,
    isAdding,
    setIsAdding,
    isSettingsOpen,
    setIsSettingsOpen,
    handleImport,
    handleSaveEvaluation,
    saveDailyAttendance,
    saveDailyHygiene,
    addStudent,
    resetAllData,
    exportBackupJson,
    importBackupJson,
    syncPushToCloud,
    syncPullFromCloud,
    isSupabaseConfigured,
    allClassNames,
    classMap,
    // Firebase
    isFirebaseConfigured,
    firebaseUser,
    loginWithFirebase,
    loginParentServer,
    syncPushToFirebase,
    syncPullFromFirebase,
    getDailyBackupList,
    restoreFromDailyBackup,
    getDailyData,
    deleteStudentAndSync,
    deleteTeacherAndSync,
    autoSyncStatus,
    autoSyncError,
    lastSyncFailed,
    snapshotSizeKB,
    pullSyncStatus,
    assessPullStatus, reloadAssessments,
    // Activity Log (evaluation-specific)
    activityLogs,
    addActivityLog,
    // System Log (ระดับระบบ — login, CRUD, รายงาน)
    systemLogs,
    setSystemLogs,
    addSystemLog,
    // AI
    aiApiKey,
    setAiApiKey,
    imgbbApiKey: imgbbApiKey || import.meta.env.VITE_IMGBB_API_KEY || '',
    setImgbbApiKey,
    // Pickup
    pickupRecords,
    setPickupRecords,
    // Media
    mediaRecords,
    setMediaRecords,
    mediaBorrowRecords,
    setMediaBorrowRecords,
    // Corner / Outside Learning
    cornerRecords,
    setCornerRecords,
    cornerDefs,
    setCornerDefs,
    // Inner Corner / Inside Learning
    innerCornerRecords,
    setInnerCornerRecords,
    innerCornerDefs,
    setInnerCornerDefs,
    classInnerCornerKeys,
    setClassInnerCornerKeys,
    classOuterCornerKeys,
    setClassOuterCornerKeys,
    // Health Check
    healthCheckRecords,
    setHealthCheckRecords,
    backfillHealthCheckRecords,
    // Illness Check
    illnessCheckRecords,
    setIllnessCheckRecords,
    // Tooth Brush
    toothBrushRecords,
    setToothBrushRecords,
    // Lunch
    lunchRecords,
    setLunchRecords,
    // Milk
    milkRecords,
    setMilkRecords,
    // Nutrition
    nutritionRecords,
    setNutritionRecords,
    // Daily Routine (กิจกรรมประจำวันระดับชั้น)
    dailyRoutineRecords,
    setDailyRoutineRecords,
    // Special Events (กิจกรรมวันสำคัญ)
    specialEvents,
    setSpecialEvents,
    // Special Holidays (วันหยุดพิเศษ + วันเรียนทดแทน)
    specialHolidays,
    setSpecialHolidays,
    // Student Report Book (อ.01)
    studentReportRecords,
    setStudentReportRecords,
    parentCommentRecords,
    setParentCommentRecords,
    // Measurement dates config (อ.01 physical section)
    measurementDates,
    setMeasurementDates,
    // Parent comment deadline (วันปิดรับความคิดเห็นผู้ปกครอง)
    parentCommentDeadlines,
    setParentCommentDeadlines,
    menuPermissions,
    setMenuPermissions,
    // ประเมินความสามารถผู้เรียน หลักสูตรปฐมวัย 2560
    abilityAssessments,    setAbilityAssessments,
    tourRecords,           setTourRecords,
    lang,                  setLang,
    autoDevLedger,
  };

  // ตัวตั้งค่าที่บันทึกการแก้ไข (ตัวเดียวกันตลอด ไม่เปลี่ยนทุกครั้งที่ render)
  const rawValueRef = useRef(value);
  rawValueRef.current = value;
  const logSystemRef = useRef(logSystem);
  logSystemRef.current = logSystem;
  const wrappedSetters = useMemo(() => Object.fromEntries(Object.entries(LOGGED_SETTERS).map(([name, label]) => [
    name,
    (...args) => {
      const r = rawValueRef.current[name](...args);
      const now = Date.now();
      if (now - (_lastLogged[label] ?? 0) > 60000) {
        _lastLogged[label] = now;
        logSystemRef.current({ action: 'edit', detail: `แก้ไข${label}` });
      }
      return r;
    },
  ])), []);
  const loggedValue = { ...value };
  Object.keys(wrappedSetters).forEach(k => { if (typeof value[k] === 'function') loggedValue[k] = wrappedSetters[k]; });

  return <AppContext.Provider value={loggedValue}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook paired with provider
export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
