// tourSteps.js — ข้อความทัวร์แนะนำการใช้งานแยกตามบทบาท (admin / teacher / parent) × ภาษา (th / en)
//
// target  : ค่า data-tour ขององค์ประกอบที่จะไฮไลต์ (เมนูซ้ายใช้ `tab-<tabId>`; ส่วนหัวใช้ hdr-*; ผู้ปกครองใช้ parent-*)
//           ถ้าหาไม่เจอ (เช่น กลุ่มเมนูถูกพับอยู่) จะแสดงการ์ดกลางจอพร้อมบรรทัด where บอกว่าเมนูอยู่กลุ่มไหน
// where   : ข้อความบอกตำแหน่งเมนู (ใช้เมื่อไฮไลต์ไม่ได้)
// body    : ใช้ \n ขึ้นบรรทัดใหม่ ขึ้นต้นบรรทัดด้วย "• " หรือ "1) " ได้
//
// แก้ข้อความที่ไฟล์นี้ที่เดียว — เพิ่ม TOUR_VERSION เมื่อแก้เนื้อหาครั้งใหญ่ และต้องการให้ทุกคนทำทัวร์ใหม่
export const TOUR_VERSION = 1;

export const TOUR_STEPS = {
  /* ───────────────────────── ผู้ดูแลระบบ ───────────────────────── */
  admin: [
    {
      id: 'welcome', target: null,
      th: {
        title: 'ยินดีต้อนรับผู้ดูแลระบบ',
        body: 'ทัวร์นี้ใช้เวลาราว 2 นาที พาไปดู 7 จุดที่ผู้ดูแลระบบต้องรู้:\n• ตั้งปีการศึกษา/ภาคเรียน\n• เตรียมข้อมูลตั้งต้น (ห้อง ครู นักเรียน)\n• ดูภาพรวมรายวัน\n• ลงคะแนนประเมิน\n• ดูสมุดรายงาน อ.01\n• ดูว่าใครทำทัวร์แล้วบ้าง\nกด "ข้าม" ได้ทุกเมื่อ และกลับมาดูใหม่ได้จากปุ่ม "ทัวร์" ที่แถบด้านบน',
      },
      en: {
        title: 'Welcome, administrator',
        body: 'This tour takes about 2 minutes and covers the 7 things an administrator needs to know:\n• Set the academic year and term\n• Prepare base data (rooms, teachers, students)\n• Check the daily overview\n• Enter assessment scores\n• Review the student report book (Form 01)\n• See who has finished the tour\nYou can press "Skip" at any time and replay it from the "Tour" button in the top bar.',
      },
    },
    {
      id: 'year-term', target: 'hdr-year',
      th: {
        title: 'เลือกปีการศึกษาและภาคเรียนก่อนทุกครั้ง',
        body: 'ช่องนี้กำหนดว่าข้อมูลทั้งระบบจะถูกบันทึกและแสดงในปีการศึกษาไหน\n• ปีการศึกษาเริ่ม 1 พ.ค. – 30 เม.ย. ปีถัดไป\n• ภาคเรียน 1 = พ.ค.–ต.ค., ภาคเรียน 2 = พ.ย.–เม.ย.\n• ก่อนลงคะแนน ตรวจว่าตรงกับปีและภาคที่ต้องการ ไม่เช่นนั้นคะแนนจะไปอยู่ในปีอื่น',
      },
      en: {
        title: 'Always pick the academic year and term first',
        body: 'This selector decides which academic year all data is saved to and shown from.\n• The academic year runs 1 May – 30 April of the next year\n• Term 1 = May–Oct, Term 2 = Nov–Apr\n• Before entering scores, check that it matches the year and term you want, or the scores will land in another year.',
      },
    },
    {
      id: 'setup', target: 'tab-classes',
      where: { th: 'เมนูซ้าย → กลุ่ม "บุคลากรและสื่อ"', en: 'Left menu → group "บุคลากรและสื่อ" (Staff & media)' },
      th: {
        title: 'เตรียมข้อมูลตั้งต้นตามลำดับ',
        body: 'ทำครั้งเดียวต้นปีการศึกษา ตามลำดับนี้:\n1) "ห้องเรียน" — สร้างห้อง เช่น อ.1/1\n2) "ครู" — เพิ่มครูและกำหนด PIN เข้าระบบ พร้อมผูกห้อง\n3) "นักเรียน" — เพิ่ม/นำเข้านักเรียนและตั้ง PIN ผู้ปกครอง\n4) "จัดนักเรียนเข้าห้อง" — ย้ายเด็กเข้าห้องที่ถูกต้อง\nต้องมีห้องและครูก่อน จึงจะจัดเด็กเข้าห้องได้',
      },
      en: {
        title: 'Prepare base data in order',
        body: 'Do this once at the start of the year, in this order:\n1) "Classes" — create rooms such as อ.1/1\n2) "Teachers" — add teachers, set their login PIN and link a room\n3) "Students" — add or import students and set parent PINs\n4) "Assign students to rooms" — move each child into the right room\nRooms and teachers must exist before you can place students.',
      },
    },
    {
      id: 'today', target: 'tab-todayoverview',
      where: { th: 'เมนูซ้าย → กลุ่ม "บันทึกประจำวัน"', en: 'Left menu → group "บันทึกประจำวัน" (Daily records)' },
      th: {
        title: 'ดูภาพรวมวันนี้ของแต่ละห้อง',
        body: 'เลือกห้องจากรายการด้านบนของหน้า แล้วดูว่าวันนี้ห้องนั้นบันทึกอะไรไปแล้วบ้าง (เช็คชื่อ ตรวจสุขภาพ นม อาหารกลางวัน แปรงฟัน)\nถ้ามีรายการที่ยังไม่ทำ ให้กดเข้าไปบันทึกแทนครูได้เลย เหมาะกับตรวจตอนสายหรือบ่ายก่อนปิดวัน',
      },
      en: {
        title: "See today's overview for each room",
        body: 'Pick a room at the top of the page to see what that room has recorded today (attendance, health check, milk, lunch, tooth brushing).\nIf something is still missing you can open it and record it on the teacher\'s behalf. A good check late morning or before the end of the day.',
      },
    },
    {
      id: 'score', target: 'tab-bulkscore',
      where: { th: 'เมนูซ้าย → กลุ่ม "รายงานและประเมินผล"', en: 'Left menu → group "รายงานและประเมินผล" (Reports & assessment)' },
      th: {
        title: 'ลงคะแนนประเมิน: เลือกเส้นทางให้ถูก',
        body: 'มี 2 เมนูที่ใช้ลงคะแนน:\n• "ประเมินพัฒนาการ" — ทีละกิจกรรม: หัวข้อประเมิน → ตัวบ่งชี้ → กิจกรรม → ห้อง → ครั้งที่ประเมิน + วันที่ → ให้ผลรายคน → บันทึก\n• "กรอกคะแนนกิจกรรมแบบตาราง" (เมนูนี้) — ทีละห้อง: เลือกห้อง → เลือกภาคเรียน → แตะช่อง (ว่าง→3→2→1→ว่าง) → กด "บันทึก"\nวันที่ต้องอยู่ในปีการศึกษาที่เลือก ถ้าช่องวันที่เป็นสีแดงจะบันทึกไม่ได้',
      },
      en: {
        title: 'Entering scores: pick the right path',
        body: 'Two menus are used to enter scores:\n• "Assess development" — one activity at a time: assessment topic → indicator → activity → room → round + date → score each child → save\n• "Fill activity scores in a table" (this menu) — one room at a time: choose room → choose term → tap a cell (blank→3→2→1→blank) → press "Save"\nThe date must fall inside the selected academic year; a red date field blocks saving.',
      },
    },
    {
      id: 'report', target: 'tab-studentreport',
      where: { th: 'เมนูซ้าย → กลุ่ม "รายงานและประเมินผล"', en: 'Left menu → group "รายงานและประเมินผล" (Reports & assessment)' },
      th: {
        title: 'ตรวจผลที่สมุดรายงาน อ.01',
        body: 'หลังลงคะแนนแล้วมาตรวจที่นี่:\n• ข้อ 4 ผลการประเมินตัวบ่งชี้ — ช่อง "—" คือยังไม่มีคะแนนในภาคนั้น และจะไม่ถูกนับในค่าเฉลี่ย\n• ข้อ 3 ความสามารถผู้เรียนเมื่อจบชั้นปี — คำนวณใหม่เองจากข้อ 4 ไม่ต้องกรอกซ้ำ\nถ้าข้อมูลยังไม่ขึ้น ให้กดปุ่ม "รีเฟรช" ที่แถบด้านบนก่อน',
      },
      en: {
        title: 'Check results in the report book (Form 01)',
        body: 'After scoring, verify here:\n• Section 4, indicator results — a "—" means no score yet for that term and is left out of the average\n• Section 3, learner ability at year end — recalculated automatically from section 4, no need to type it again\nIf data does not appear yet, press "Refresh" in the top bar first.',
      },
    },
    {
      id: 'sync', target: 'hdr-sync',
      th: {
        title: 'ข้อมูลบันทึกขึ้นฐานข้อมูลให้อัตโนมัติ',
        body: 'ระบบส่งข้อมูลขึ้นฐานข้อมูลเองหลังแก้ไขไม่กี่วินาที ดูสถานะได้ที่แถบนี้\n• "บันทึก" — สั่งส่งทันที ใช้ก่อนปิดเครื่องหรือเมื่อสถานะขึ้นผิดพลาด\n• "รีเฟรช" — ดึงงานล่าสุดของครูท่านอื่นมาดู\nถ้าขึ้น "บันทึกเฉพาะในเครื่องนี้" แปลว่ายังไม่ได้เชื่อมฐานข้อมูล',
      },
      en: {
        title: 'Your data is saved to the database automatically',
        body: 'A few seconds after each change the system uploads your data; watch the status in this bar.\n• "Save" — upload immediately; use it before shutting down or when the status shows an error\n• "Refresh" — pull in the latest work from other teachers\nIf it says "saved on this device only", the database is not connected yet.',
      },
    },
    {
      id: 'tour-status', target: 'tab-tourstatus',
      where: { th: 'เมนูซ้าย → กลุ่ม "ช่วยเหลือ"', en: 'Left menu → group "ช่วยเหลือ" (Help)' },
      th: {
        title: 'ดูว่าใครทำทัวร์จบแล้ว',
        body: 'เมนู "สถานะทัวร์แนะนำ" แสดงตารางรายคน:\n• ทำจบแล้ว / ข้าม / ยังไม่ทำ พร้อมวันเวลาและภาษาที่ใช้\n• กรองตามบทบาท (ครู ผู้ดูแล ผู้ปกครอง)\n• ปุ่ม "ให้ทำใหม่" ล้างสถานะของคนนั้น ทัวร์จะเริ่มอีกครั้งเมื่อเขาเข้าระบบครั้งถัดไป\nคู่มือฉบับเต็มอยู่ที่เมนู "คู่มือการใช้งาน" ในกลุ่มเดียวกัน',
      },
      en: {
        title: 'See who has finished the tour',
        body: 'The "Tour status" menu lists everyone:\n• Finished / Skipped / Not yet, with date, time and language used\n• Filter by role (teacher, admin, parent)\n• "Reset" clears one person\'s status so the tour starts again the next time they sign in\nThe full manual is under "User guide" in the same group.',
      },
    },
  ],

  /* ───────────────────────── ครู ───────────────────────── */
  teacher: [
    {
      id: 'welcome', target: null,
      th: {
        title: 'ยินดีต้อนรับคุณครู',
        body: 'ทัวร์ 2 นาทีนี้พาไปดูลำดับงานในหนึ่งวันของครูประจำชั้น:\n• เช้า: เช็คชื่อ ตรวจสุขภาพ คัดกรองอาการป่วย\n• ระหว่างวัน: นม กิจกรรมประจำวัน อาหารกลางวัน แปรงฟัน\n• ทุกสัปดาห์: มุมประสบการณ์/แหล่งเรียนรู้\n• ตามรอบ: ประเมินพัฒนาการและดูสมุดรายงาน อ.01\nระบบจะแสดงเฉพาะห้องของคุณครู กด "ข้าม" ได้ทุกเมื่อ',
      },
      en: {
        title: 'Welcome, teacher',
        body: 'This 2-minute tour walks through a class teacher\'s day:\n• Morning: attendance, health check, illness screening\n• During the day: milk, daily routine, lunch, tooth brushing\n• Weekly: experience corners / learning sources\n• Each round: development assessment and the report book (Form 01)\nThe system only shows your own room. You can press "Skip" at any time.',
      },
    },
    {
      id: 'attendance', target: 'tab-attendance',
      where: { th: 'เมนูซ้าย → กลุ่ม "บันทึกประจำวัน"', en: 'Left menu → group "บันทึกประจำวัน" (Daily records)' },
      th: {
        title: 'เริ่มทุกเช้าที่ "การมาเรียน"',
        body: 'คลิกเมนู "การมาเรียน" เลือกวันที่ แล้วติ๊กสถานะของเด็กแต่ละคน (มา / ขาด / ลา / ป่วย)\nสำคัญ: การเช็คชื่อทำให้ระบบเติมคะแนนกิจกรรมประจำวันให้อัตโนมัติ เด็กที่ขาด ลา หรือป่วยจะไม่ถูกนับเป็นเข้าร่วม\nถัดมาทำ "ตรวจสุขภาพ" และ "คัดกรองอาการป่วย" ในกลุ่มเดียวกัน',
      },
      en: {
        title: 'Start each morning at "Attendance"',
        body: 'Click "Attendance", pick the date, then set each child\'s status (present / absent / leave / sick).\nImportant: taking attendance lets the system fill in daily-activity scores automatically; children who are absent, on leave or sick are not counted as participating.\nNext do "Health check" and "Illness screening" from the same group.',
      },
    },
    {
      id: 'daily', target: 'tab-dailyroutine',
      where: { th: 'เมนูซ้าย → กลุ่ม "บันทึกประจำวัน"', en: 'Left menu → group "บันทึกประจำวัน" (Daily records)' },
      th: {
        title: 'บันทึกกิจกรรมระหว่างวัน',
        body: 'ในกลุ่มเดียวกัน บันทึกตามที่ทำจริงในวันนั้น:\n• "ดื่มนม" และ "แปรงฟัน" — ติ๊กทีละคน หรือกด "เลือกทั้งหมด" แล้วยกเว้นเฉพาะคนที่ไม่ได้ทำ\n• "กิจกรรมประจำวัน" — เช่น เคลื่อนไหว เล่านิทาน เก็บของ ติ๊กกิจกรรมที่จัดวันนี้\n• "อาหารกลางวัน" — บันทึกการรับประทาน\nทุกรายการนี้คือหลักฐานที่ระบบใช้คิดคะแนนอัตโนมัติ',
      },
      en: {
        title: "Record the day's activities",
        body: 'In the same group, record what really happened that day:\n• "Milk" and "Tooth brushing" — tick one by one, or press "Select all" and untick only those who did not take part\n• "Daily routine" — e.g. movement, storytelling, tidying up; tick the activities held today\n• "Lunch" — record how each child ate\nAll of these are evidence the system uses to calculate scores automatically.',
      },
    },
    {
      id: 'weekly', target: 'tab-innercorner',
      where: { th: 'เมนูซ้าย → กลุ่ม "บันทึกประจำสัปดาห์"', en: 'Left menu → group "บันทึกประจำสัปดาห์" (Weekly records)' },
      th: {
        title: 'สัปดาห์ละครั้ง: มุมและแหล่งเรียนรู้',
        body: '• "มุมประสบการณ์ในห้อง" — เลือกมุมที่เด็กใช้ในสัปดาห์นั้น เช่น มุมบล็อก มุมศิลปะ\n• "แหล่งเรียนรู้นอกห้อง" — เช่น สวน ห้องพละ จุดคัดแยกขยะ\nการเลือกให้ตรงกับที่จัดจริงสำคัญ เพราะระบบใช้ข้อมูลนี้เติมคะแนนทักษะกล้ามเนื้อใหญ่/เล็ก (GM/FM) และกิจกรรมที่เชื่อมโยงให้เอง ถ้าไม่ได้เลือก ครูต้องลงคะแนนข้อนั้นเอง',
      },
      en: {
        title: 'Once a week: corners and learning sources',
        body: '• "Experience corners" — choose the corners children used that week, e.g. block corner, art corner\n• "Outdoor learning sources" — e.g. garden, PE area, waste-sorting point\nPicking exactly what you ran matters: the system uses it to fill gross/fine-motor (GM/FM) and linked activity scores. If you do not pick them, you must enter those scores yourself.',
      },
    },
    {
      id: 'evaluate', target: 'tab-evaluation',
      where: { th: 'เมนูซ้าย → กลุ่ม "รายงานและประเมินผล"', en: 'Left menu → group "รายงานและประเมินผล" (Reports & assessment)' },
      th: {
        title: 'ประเมินพัฒนาการ: คลิกเมนูนี้แล้วทำตามลำดับ',
        body: '1) เลือก "หัวข้อประเมิน" → "ตัวบ่งชี้" → "กิจกรรม"\n2) ห้องของคุณครูถูกเลือกให้แล้ว\n3) เลือก "ครั้งที่ประเมิน" (ภาคเรียน 1 ครั้งที่ 1–2, ภาคเรียน 2 ครั้งที่ 1–2) และใส่ "วันที่ประเมิน"\n4) ให้ผลรายคน: 3 ดีมาก, 2 พอใช้, 1 ต้องพัฒนา\n5) ช่องที่ขึ้น "ระบบคิด x.xx · ยังไม่บันทึก" คือค่าที่ระบบคำนวณจากการเช็คชื่อ ไม่แตะก็ไม่ถูกเขียนทับ\n6) กดบันทึก\nกิจกรรมที่ครูต้องลงเองเสมอ: ชั่งน้ำหนัก วัดส่วนสูง ซ้อมหนีไฟ ฉันดูแลตัวเองได้ ฉันทำได้ เกมทีม',
      },
      en: {
        title: 'Assess development: click here and follow the order',
        body: '1) Choose the "assessment topic" → "indicator" → "activity"\n2) Your own room is already selected\n3) Choose the "round" (Term 1 round 1–2, Term 2 round 1–2) and enter the "assessment date"\n4) Score each child: 3 very good, 2 fair, 1 needs support\n5) A cell showing "System calc x.xx · not saved" is the value computed from attendance; if you leave it, it is not overwritten\n6) Press save\nActivities you always score yourself: weighing, height, fire drill, "I can take care of myself", "I can do it", team games.',
      },
    },
    {
      id: 'bulk', target: 'tab-bulkscore',
      where: { th: 'เมนูซ้าย → กลุ่ม "รายงานและประเมินผล"', en: 'Left menu → group "รายงานและประเมินผล" (Reports & assessment)' },
      th: {
        title: 'ลงหลายกิจกรรมพร้อมกันด้วยตาราง',
        body: 'เมื่อต้องเติมหลายกิจกรรมทั้งห้อง ใช้เมนู "กรอกคะแนนกิจกรรมแบบตาราง":\n1) เลือกห้อง\n2) เลือก "ภาคเรียนที่ 1 หรือ 2"\n3) แตะช่องเพื่อเปลี่ยนคะแนน: ว่าง → 3 → 2 → 1 → ว่าง\n4) กด "บันทึก" (จะบอกจำนวนช่องที่แก้ไว้)\nถ้าช่องวันที่ขึ้นสีแดง แปลว่าอยู่นอกปีการศึกษา ให้แก้วันที่ก่อน จึงจะบันทึกได้',
      },
      en: {
        title: 'Enter many activities at once with the table',
        body: 'When you need to fill several activities for the whole room, use "Fill activity scores in a table":\n1) Choose the room\n2) Choose "Term 1 or Term 2"\n3) Tap a cell to change the score: blank → 3 → 2 → 1 → blank\n4) Press "Save" (it shows how many cells you changed)\nA red date field means the date is outside the academic year; fix the date first, then you can save.',
      },
    },
    {
      id: 'report', target: 'tab-studentreport',
      where: { th: 'เมนูซ้าย → กลุ่ม "รายงานและประเมินผล"', en: 'Left menu → group "รายงานและประเมินผล" (Reports & assessment)' },
      th: {
        title: 'ตรวจผลที่ "สมุดรายงาน อ.01"',
        body: 'เปิดสมุดของเด็กทีละคนเพื่อตรวจ:\n• ข้อ 4 — ช่อง "—" คือยังไม่มีคะแนนในภาคนั้น (ไม่นับในค่าเฉลี่ย)\n• ข้อ 3 — คำนวณใหม่เองจากข้อ 4\n• ช่องความเห็นครู — กรอกในหน้านี้\nพบช่อง "—" ที่ควรมีคะแนน ให้กลับไปลงคะแนนที่เมนูประเมินพัฒนาการหรือแบบตาราง',
      },
      en: {
        title: 'Check results in the report book (Form 01)',
        body: 'Open each child\'s book to check:\n• Section 4 — a "—" means no score yet for that term (left out of the average)\n• Section 3 — recalculated automatically from section 4\n• Teacher comment box — written on this page\nIf a "—" should have a score, go back to the assessment menu or the table and enter it.',
      },
    },
    {
      id: 'sync', target: 'hdr-sync',
      th: {
        title: 'ข้อมูลของคุณครูบันทึกขึ้นฐานข้อมูลเอง',
        body: 'หลังแก้ไขไม่กี่วินาทีระบบจะส่งข้อมูลขึ้นฐานข้อมูลเอง ดูสถานะได้ที่แถบนี้\n• "บันทึก" — กดเมื่ออยากส่งทันทีหรือสถานะขึ้นผิดพลาด\n• "รีเฟรช" — ดึงข้อมูลล่าสุดจากฐานข้อมูล\nเมนู "คู่มือการใช้งาน" ในกลุ่ม "ช่วยเหลือ" มีรายละเอียดทุกหน้า และกดปุ่ม "ทัวร์" ด้านบนเพื่อดูซ้ำได้',
      },
      en: {
        title: 'Your work is saved to the database automatically',
        body: 'A few seconds after each change the system uploads your data; watch the status in this bar.\n• "Save" — press it to upload immediately or when the status shows an error\n• "Refresh" — pull the latest data from the database\n"User guide" in the "ช่วยเหลือ" (Help) group covers every page, and the "Tour" button above replays this tour.',
      },
    },
  ],

  /* ───────────────────────── ผู้ปกครอง ───────────────────────── */
  parent: [
    {
      id: 'welcome', target: null,
      th: {
        title: 'ยินดีต้อนรับผู้ปกครอง',
        body: 'หน้านี้ใช้ติดตามพัฒนาการของบุตรหลานได้ทุกวัน ทัวร์สั้นๆ นี้จะพาดู 5 ส่วน:\n• ผลการประเมินพัฒนาการ 4 ด้าน\n• ช่องความคิดเห็นของผู้ปกครอง\n• สถิติการมาเรียน\n• ข้อมูลร่างกาย (น้ำหนัก/ส่วนสูง)\n• ปุ่มรีเฟรชข้อมูลล่าสุด\nหน้านี้ดูได้อย่างเดียว ข้อมูลทั้งหมดมาจากครูประจำชั้น',
      },
      en: {
        title: 'Welcome, parent or guardian',
        body: 'Use this page to follow your child\'s development at any time. This short tour covers 5 sections:\n• Development results in 4 areas\n• The parent comment box\n• Attendance statistics\n• Body measurements (weight / height)\n• The refresh button for the latest data\nThis page is view-only; everything comes from the class teacher.',
      },
    },
    {
      id: 'results', target: 'parent-results',
      th: {
        title: 'ผลการประเมินพัฒนาการทั้ง 4 ด้าน',
        body: 'ส่วนนี้แสดงผลของบุตรหลานในปีการศึกษาที่เลือก แยกเป็นด้านร่างกาย อารมณ์-จิตใจ สังคม และสติปัญญา ระดับที่แสดงคือ "ดี / พอใช้ / ควรส่งเสริม"\nถ้าด้านใดขึ้น "ควรส่งเสริม" ลองชวนเด็กทำกิจกรรมที่เกี่ยวข้องที่บ้านและปรึกษาครูประจำชั้น ผลอาจยังไม่ครบถ้วนเมื่อครูยังประเมินไม่เสร็จในภาคเรียนนั้น',
      },
      en: {
        title: 'Development results in 4 areas',
        body: 'This section shows your child\'s results for the selected academic year across physical, emotional, social and intellectual development. Levels are "Good / Fair / Needs support".\nIf an area shows "Needs support", try related activities at home and talk to the class teacher. Results may be incomplete while the teacher has not finished assessing that term.',
      },
    },
    {
      id: 'comment', target: 'parent-comment',
      th: {
        title: 'เขียนความคิดเห็นของผู้ปกครอง',
        body: 'ช่องนี้ให้ผู้ปกครองเขียนความเห็นต่อพัฒนาการของบุตรหลานแยกตามภาคเรียน ข้อความจะไปปรากฏในสมุดรายงานของเด็ก\nโรงเรียนอาจกำหนดวันสุดท้ายของการกรอก หากพ้นกำหนดแล้วช่องจะถูกล็อก ให้กรอกก่อนวันที่ระบุ',
      },
      en: {
        title: 'Write the parent comment',
        body: 'Use this box to write your comments on your child\'s development for each term; they appear in your child\'s report book.\nThe school may set a last date for entries; after the deadline the box is locked, so write before the stated date.',
      },
    },
    {
      id: 'attendance', target: 'parent-attendance',
      th: {
        title: 'สถิติการมาเรียน',
        body: 'สรุปจำนวนวันที่มาเรียน ขาด ลา และป่วยของบุตรหลาน หากตัวเลขไม่ตรงกับที่ทราบ (เช่น แจ้งลาแล้วแต่ยังไม่ขึ้น) ให้แจ้งครูประจำชั้นเพื่อตรวจสอบการเช็คชื่อ',
      },
      en: {
        title: 'Attendance statistics',
        body: 'A summary of the days your child was present, absent, on leave or sick. If a number does not match what you know (for example a leave you reported is not shown), tell the class teacher so they can check the attendance record.',
      },
    },
    {
      id: 'body', target: 'parent-body',
      th: {
        title: 'ข้อมูลร่างกาย',
        body: 'แสดงน้ำหนัก ส่วนสูง และการประเมินภาวะโภชนาการที่ครูชั่ง/วัดตามรอบของโรงเรียน (ปีละ 4 ครั้ง) ใช้ดูว่าเด็กเติบโตตามเกณฑ์หรือไม่ ไม่ใช่การวินิจฉัยทางการแพทย์ หากกังวลควรปรึกษาแพทย์หรือเจ้าหน้าที่สาธารณสุข',
      },
      en: {
        title: 'Body measurements',
        body: 'Shows weight, height and the nutrition assessment taken by the teacher at the school\'s rounds (4 times a year). Use it to see whether your child is growing as expected; it is not a medical diagnosis. If you are worried, consult a doctor or health worker.',
      },
    },
    {
      id: 'refresh', target: 'parent-refresh',
      th: {
        title: 'กด "รีเฟรช" เพื่อดูข้อมูลล่าสุด',
        body: 'ครูอาจบันทึกข้อมูลหลังจากที่คุณเปิดหน้านี้ไปแล้ว กดปุ่ม "รีเฟรช" เพื่อโหลดข้อมูลล่าสุด\nต้องการดูทัวร์นี้อีกครั้ง กดปุ่ม "ทัวร์" ที่แถบด้านบนได้ทุกเมื่อ',
      },
      en: {
        title: 'Press "Refresh" to see the latest data',
        body: 'The teacher may record data after you opened this page. Press "Refresh" to load the newest data.\nTo see this tour again, press the "Tour" button in the top bar at any time.',
      },
    },
  ],
};

// ข้อความส่วนควบคุม (ปุ่ม/ป้าย) ของหน้าทัวร์ ตามภาษา
export const TOUR_UI = {
  th: { next: 'ถัดไป', back: 'ย้อนกลับ', skip: 'ข้าม', done: 'เสร็จสิ้น', step: 'ขั้นที่', of: 'จาก', where: 'ตำแหน่ง', close: 'ปิด', lang: 'ภาษา' },
  en: { next: 'Next', back: 'Back', skip: 'Skip', done: 'Finish', step: 'Step', of: 'of', where: 'Where', close: 'Close', lang: 'Language' },
};
