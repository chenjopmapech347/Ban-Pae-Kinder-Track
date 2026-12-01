import { useState, lazy, Suspense } from 'react';
import { useApp } from '../context/AppContext';
import DashboardSidebar from '../components/ui/DashboardSidebar';
import ErrorBoundary from '../components/ui/ErrorBoundary';
import { ui } from '../ui/ui';

const OverviewTab            = lazy(() => import('../components/admin/OverviewTab'));
const StudentsTab            = lazy(() => import('../components/admin/StudentsTab'));
const TeachersTab            = lazy(() => import('../components/admin/TeachersTab'));
const ClassesTab             = lazy(() => import('../components/admin/ClassesTab'));
const HolidaysTab            = lazy(() => import('../components/admin/HolidaysTab'));
const SpecialHolidaysTab     = lazy(() => import('../components/admin/SpecialHolidaysTab'));
const TopicsTab              = lazy(() => import('../components/admin/TopicsTab'));
const SchoolsTab             = lazy(() => import('../components/admin/SchoolsTab'));
const ReportsTab             = lazy(() => import('../components/admin/ReportsTab'));
const IndicatorsTab          = lazy(() => import('../components/admin/IndicatorsTab'));
const ActivitiesTab          = lazy(() => import('../components/admin/ActivitiesTab'));
const ActivityMappingTab    = lazy(() => import('../components/admin/ActivityMappingTab'));
const TeacherOverviewTab     = lazy(() => import('../components/teacher/TeacherOverviewTab'));
const StandardsMapTab        = lazy(() => import('../components/admin/StandardsMapTab'));
const TermsTab               = lazy(() => import('../components/admin/TermsTab'));
const EvaluationTab          = lazy(() => import('../components/admin/EvaluationTab'));
const ActivityLogTab         = lazy(() => import('../components/admin/ActivityLogTab'));
const AttendanceTab          = lazy(() => import('../components/admin/AttendanceTab'));
const NationalStandardsTab   = lazy(() => import('../components/admin/NationalStandardsTab'));
const AnnouncementsTab       = lazy(() => import('../components/admin/AnnouncementsTab'));
const MediaTab               = lazy(() => import('../components/admin/MediaTab'));
const MediaBorrowTab         = lazy(() => import('../components/admin/MediaBorrowTab'));
const CornerTab              = lazy(() => import('../components/admin/CornerTab'));
const InnerCornerTab         = lazy(() => import('../components/admin/InnerCornerTab'));
const DevelopmentalReportTab = lazy(() => import('../components/admin/DevelopmentalReportTab'));
const HealthCheckTab         = lazy(() => import('../components/admin/HealthCheckTab'));
const IllnessCheckTab        = lazy(() => import('../components/admin/IllnessCheckTab'));
const ToothBrushTab          = lazy(() => import('../components/admin/ToothBrushTab'));
const LunchTab               = lazy(() => import('../components/admin/LunchTab'));
const MilkTab                = lazy(() => import('../components/admin/MilkTab'));
const NutritionTab           = lazy(() => import('../components/admin/NutritionTab'));
const DspmTab                = lazy(() => import('../components/admin/DspmTab'));
const DailyRoutineTab        = lazy(() => import('../components/admin/DailyRoutineTab'));
const SpecialEventTab        = lazy(() => import('../components/admin/SpecialEventTab'));
const StudentReportTab       = lazy(() => import('../components/admin/StudentReportTab'));
const AIChatTab              = lazy(() => import('../components/AIChatTab'));
const ClassAssignTab         = lazy(() => import('../components/admin/ClassAssignTab'));
const MeasurementDatesTab    = lazy(() => import('../components/admin/MeasurementDatesTab'));
const ActivityScheduleTab    = lazy(() => import('../components/admin/ActivityScheduleTab'));
const ManageInnerCornersTab  = lazy(() => import('../components/admin/ManageInnerCornersTab'));
const ManageOuterCornersTab  = lazy(() => import('../components/admin/ManageOuterCornersTab'));
const AssignInnerCornersTab  = lazy(() => import('../components/admin/AssignInnerCornersTab'));
const AssignOuterCornersTab  = lazy(() => import('../components/admin/AssignOuterCornersTab'));
const YearEndTab             = lazy(() => import('../components/admin/YearEndTab'));
const SystemLogTab           = lazy(() => import('../components/admin/SystemLogTab'));
const SystemSettingsTab      = lazy(() => import('../components/admin/SystemSettingsTab'));
const HelpTab                = lazy(() => import('../components/admin/HelpTab'));
const TourStatusTab          = lazy(() => import('../components/admin/TourStatusTab'));
const BulkActivityScoreTab   = lazy(() => import('../components/admin/BulkActivityScoreTab'));
const AbilityAssessmentTab   = lazy(() => import('../components/admin/AbilityAssessmentTab'));

const TAB_GROUPS = [
  {
    label: 'ภาพรวม',
    color: '#7c3aed',
    tabs: [
      { id: 'overview',      label: '🏠 ภาพรวม'     },
      { id: 'announcements', label: '📢 ประกาศ'      },
      { id: 'aichat',        label: '🤖 AI ผู้ช่วย' },
    ],
  },
  {
    label: 'บันทึกประจำวัน',
    color: '#0891b2',
    tabs: [
      { id: 'todayoverview', label: '📊 ภาพรวมวันนี้'     },
      { id: 'attendance',   label: '✅ การมาเรียน'        },
      { id: 'healthcheck',  label: '🏥 ตรวจสุขภาพ'        },
      { id: 'illnesscheck', label: '🤒 คัดกรองอาการป่วย'  },
      { id: 'milk',         label: '🥛 ดื่มนม'            },
      { id: 'dailyroutine', label: '🗓️ กิจกรรมประจำวัน'  },
      { id: 'lunch',        label: '🍱 อาหารกลางวัน'     },
      { id: 'toothbrush',   label: '🪥 แปรงฟัน'           },
    ],
  },
  {
    label: 'บันทึกประจำสัปดาห์',
    color: '#059669',
    tabs: [
      { id: 'innercorner', label: '🏡 มุมประสบการณ์ในห้อง'  },
      { id: 'corner',      label: '🌿 แหล่งเรียนรู้นอกห้อง' },
    ],
  },
  {
    label: 'บันทึกตามโอกาส',
    color: '#7c3aed',
    tabs: [
      { id: 'nutrition',    label: '⚖️ ภาวะโภชนาการ'   },
      { id: 'dspm',         label: '🧩 คัดกรองพัฒนาการ DSPM' },
      { id: 'specialevent', label: '🎉 กิจกรรมวันสำคัญ' },
    ],
  },
  {
    label: 'รายงานและประเมินผล',
    color: '#4f46e5',
    tabs: [
      { id: 'evaluation',    label: '📊 ประเมินพัฒนาการ'        },
      { id: 'bulkscore',     label: '📝 กรอกคะแนนกิจกรรมแบบตาราง' },
      { id: 'abilityassess', label: '🎯 ประเมินความสามารถผู้เรียนหลักสูตร 2568' },
      { id: 'activitylog',   label: '📜 ประวัติการประเมิน'      },
      { id: 'devreport',     label: '📑 ผลการประเมินพัฒนาการ'   },
      { id: 'reports',       label: '📈 รายงานสรุปผลการประเมินพัฒนาการ' },
      { id: 'studentreport', label: '📒 สมุดรายงาน อ.01'       },
      { id: 'nationalstd',   label: '🏛 มาตรฐานแห่งชาติ'       },
    ],
  },
  {
    label: 'บุคลากรและสื่อ',
    color: '#059669',
    tabs: [
      { id: 'students',    label: '👶 นักเรียน'              },
      { id: 'classassign', label: '🚪 จัดนักเรียนเข้าห้อง'  },
      { id: 'classes',     label: '🏫 ห้องเรียน'             },
      { id: 'teachers',    label: '👩‍🏫 ครู'                  },
      { id: 'media',       label: '📚 ทะเบียนผลิตสื่อ'       },
      { id: 'mediaborrow', label: '🔄 ยืม-คืนสื่อ'           },
    ],
  },
  {
    label: 'ตั้งค่าระบบ',
    color: '#6b7280',
    tabs: [
      { id: 'schools',           label: '🏛️ โรงเรียน'                  },
      { id: 'terms',             label: '📅 ภาคเรียน'                   },
      { id: 'yearend',           label: '🎓 จัดการสิ้นปีการศึกษา'        },
      { id: 'holidays',          label: '🏖️ วันหยุดราชการ'               },
      { id: 'specialholidays',   label: '📵 วันหยุดพิเศษและวันชดเชย'      },
      { id: 'measurementdates',  label: '📏 เดือนวัดน้ำหนัก/ส่วนสูง'  },
      { id: 'systemlog',         label: '📋 บันทึกการใช้งานระบบ'        },
      { id: 'syssettings',       label: '🔧 ระบบและความปลอดภัย'         },
    ],
  },
  {
    label: 'ตั้งค่ากิจกรรม',
    color: '#0891b2',
    tabs: [
      { id: 'activityschedule',    label: '🗓️ กิจกรรมภายใน-นอกห้องเรียน'     },
      { id: 'manageinnercorners',  label: '🏡 จัดการกิจกรรมภายในห้องเรียน'   },
      { id: 'assigninnercorners',  label: '🏡 กำหนดกิจกรรมภายในห้องเรียน'    },
      { id: 'manageoutercorners',  label: '🌿 จัดการกิจกรรมภายนอกห้องเรียน'  },
      { id: 'assignoutercorners',  label: '🌿 กำหนดกิจกรรมภายนอกห้องเรียน'   },
    ],
  },
  {
    label: 'ตั้งค่าหลักสูตรและประเมิน',
    color: '#7c3aed',
    tabs: [
      { id: 'standards',    label: '🗺️ มาตรฐานปฐมวัย'    },
      { id: 'topics',       label: '📝 หัวข้อประเมิน'     },
      { id: 'indicators',   label: '🔬 ตัวบ่งชี้'          },
      { id: 'activities',   label: '🎯 กิจกรรมตัวบ่งชี้'  },
      { id: 'activitymap',  label: '🧭 จัดการจับคู่ กิจกรรม–ตัวบ่งชี้' },
    ],
  },
  {
    label: 'ช่วยเหลือ',
    color: '#7c3aed',
    tabs: [
      { id: 'help', label: '📖 คู่มือการใช้งาน' },
      { id: 'tourstatus', label: '🎓 สถานะทัวร์แนะนำ' },
    ],
  },
];

// ภาพรวมวันนี้ของแอดมิน — เลือกห้องแล้วดูรายการที่ต้องบันทึกเหมือนฝั่งครู
function TodayOverview({ onTabChange, validTabs }) {
  const { allClassNames } = useApp();
  const [cls, setCls] = useState(() => {
    try { return localStorage.getItem('kt_adminOverviewClass') || ''; } catch { return ''; }
  });
  const current = allClassNames.includes(cls) ? cls : (allClassNames[0] ?? '');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem' }}>
        <label style={{ fontWeight: 700, fontSize: '.85rem' }}>ห้องเรียน</label>
        <select
          value={current}
          onChange={e => { setCls(e.target.value); try { localStorage.setItem('kt_adminOverviewClass', e.target.value); } catch { /* ignore */ } }}
          {...ui('input', { width: 'auto', minWidth: '8rem' })}
        >
          {allClassNames.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <TeacherOverviewTab
        className={current}
        onTabChange={tab => { if (validTabs.includes(tab)) onTabChange(tab); }}
      />
    </div>
  );
}

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState(() => localStorage.getItem('kt_adminTab') || 'overview');

  return (
    <div {...ui('animate-fade', { display: 'flex', gap: '1rem', alignItems: 'flex-start' })}>

      {/* ── Left sidebar ── */}
      <DashboardSidebar
        groups={TAB_GROUPS}
        activeTab={activeTab}
        onTabChange={(tab) => { setActiveTab(tab); localStorage.setItem('kt_adminTab', tab); }}
      />

      {/* ── Main content ── */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <ErrorBoundary>
        <Suspense fallback={
          <div style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af', fontSize: '.9rem' }}>
            กำลังโหลด…
          </div>
        }>
          {activeTab === 'overview'       && <OverviewTab />}
          {activeTab === 'todayoverview'  && (
            <TodayOverview
              validTabs={TAB_GROUPS.flatMap(g => g.tabs.map(t => t.id))}
              onTabChange={(tab) => { setActiveTab(tab); localStorage.setItem('kt_adminTab', tab); }}
            />
          )}
          {activeTab === 'announcements'  && <AnnouncementsTab />}
          {activeTab === 'aichat'         && <AIChatTab />}
          {activeTab === 'attendance'     && <AttendanceTab />}
          {activeTab === 'healthcheck'    && <HealthCheckTab />}
          {activeTab === 'illnesscheck'   && <IllnessCheckTab />}
          {activeTab === 'toothbrush'     && <ToothBrushTab />}
          {activeTab === 'lunch'          && <LunchTab />}
          {activeTab === 'milk'           && <MilkTab />}
          {activeTab === 'nutrition'      && <NutritionTab />}
          {activeTab === 'dspm'           && <DspmTab />}
          {activeTab === 'dailyroutine'   && <DailyRoutineTab />}
          {activeTab === 'specialevent'   && <SpecialEventTab />}
          {activeTab === 'studentreport'  && <StudentReportTab />}
          {activeTab === 'evaluation'     && <EvaluationTab />}
          {activeTab === 'bulkscore'      && <BulkActivityScoreTab />}
          {activeTab === 'abilityassess'  && <AbilityAssessmentTab />}
          {activeTab === 'reports'        && <ReportsTab />}
          {activeTab === 'activitylog'    && <ActivityLogTab />}
          {activeTab === 'nationalstd'    && <NationalStandardsTab />}
          {activeTab === 'students'       && <StudentsTab />}
          {activeTab === 'classassign'    && <ClassAssignTab />}
          {activeTab === 'yearend'        && <YearEndTab />}
          {activeTab === 'teachers'       && <TeachersTab />}
          {activeTab === 'classes'        && <ClassesTab />}
          {activeTab === 'media'          && <MediaTab viewMode="entry" />}
          {activeTab === 'mediaborrow'    && <MediaBorrowTab />}
          {activeTab === 'corner'         && <CornerTab />}
          {activeTab === 'innercorner'    && <InnerCornerTab />}
          {activeTab === 'devreport'      && <DevelopmentalReportTab />}
          {activeTab === 'schools'        && <SchoolsTab />}
          {activeTab === 'topics'         && <TopicsTab />}
          {activeTab === 'indicators'     && <IndicatorsTab />}
          {activeTab === 'activities'     && <ActivitiesTab />}
          {activeTab === 'activitymap'    && <ActivityMappingTab />}
          {activeTab === 'terms'          && <TermsTab />}
          {activeTab === 'holidays'         && <HolidaysTab />}
          {activeTab === 'specialholidays' && <SpecialHolidaysTab />}
          {activeTab === 'standards'        && <StandardsMapTab />}
          {activeTab === 'measurementdates'  && <MeasurementDatesTab />}
          {activeTab === 'activityschedule'    && <ActivityScheduleTab />}
          {activeTab === 'manageinnercorners' && <ManageInnerCornersTab />}
          {activeTab === 'manageoutercorners' && <ManageOuterCornersTab />}
          {activeTab === 'assigninnercorners' && <AssignInnerCornersTab />}
          {activeTab === 'assignoutercorners' && <AssignOuterCornersTab />}
          {activeTab === 'syssettings'        && <SystemSettingsTab />}
          {activeTab === 'systemlog'          && <SystemLogTab />}
          {activeTab === 'help'             && <HelpTab />}
          {activeTab === 'tourstatus'       && <TourStatusTab />}
        </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  );
}
