// buildDevDomains.js — ตัวบ่งชี้/กิจกรรม/คะแนนรายภาคเรียนของนักเรียน 1 คน แยกตาม 4 ด้านพัฒนาการ
// ใช้ร่วมกันระหว่างสมุดรายงาน (StudentReportTab) และหน้าผู้ปกครอง (ParentView)
import { INDICATORS_DATA_68 } from '../data/indicatorsData_68';
import { getActivityTermScore, getIndicatorTermScore } from './reportHelpers';

export function buildDevDomains(student, activities, indicators) {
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
}
