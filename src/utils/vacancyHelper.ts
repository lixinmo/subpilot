import {
  AccountServiceSlot,
  AIAccount,
  ProductFilter,
} from '../types/models';
import { getRenewalStatus, RenewalStatus, toDateString } from './formatters';

export type StrongVacancyKind =
  | 'flow_unsold'
  | 'colab_unsold'
  | 'antigravity_seat'
  | 'gpt_unsold';

export interface StrongVacancyItem {
  id: string;
  kind: StrongVacancyKind;
  account: AIAccount;
  service: AccountServiceSlot;
  renewalStatus: RenewalStatus;
  /** 空缺席位数（反重力为 n - 已加人数，其余为 1） */
  emptyCount: number;
  occupiedCount: number;
  capacityCount: number;
}

export interface WeakWebFamilyVacancyItem {
  id: string;
  account: AIAccount;
  geminiAppService: AccountServiceSlot;
  renewalStatus: RenewalStatus;
  maxFamilySize: 6;
  usedFamilySpots: number;
  remainingFamilySpots: number;
  netExtraAfterReserved: number;
  breakdownText: string;
}

/**
 * 判断 colab / Flow 在当前订阅周期内是否已经售出过且尚未到达下一个订阅刷新日
 * 若已售过且今天 < 订阅刷新日，则本周期不再提示未售空位；到达订阅刷新日当天自动恢复提醒
 */
export function isServiceCycleAlreadySold(
  service: AccountServiceSlot | undefined,
  todayStr = toDateString(new Date())
): boolean {
  if (!service?.soldUntilDate) return false;
  return todayStr < service.soldUntilDate;
}

export function analyzeAccountVacancies(
  accounts: AIAccount[],
  productFilter: ProductFilter = 'all'
): {
  strongVacancies: StrongVacancyItem[];
  weakWebReminders: WeakWebFamilyVacancyItem[];
} {
  const todayStr = toDateString(new Date());
  const filtered =
    productFilter === 'all'
      ? accounts
      : accounts.filter((a) => a.product === productFilter);

  const strongVacancies: StrongVacancyItem[] = [];
  const weakWebReminders: WeakWebFamilyVacancyItem[] = [];

  for (const acc of filtered) {
    const renewalStatus = getRenewalStatus(acc.renewalDate);

    if (acc.product === 'gemini') {
      const agSvc = acc.services.find((s) => s.type === 'antigravity_family');
      const flowSvc = acc.services.find((s) => s.type === 'flow');
      const colabSvc = acc.services.find((s) => s.type === 'colab');
      const appSvc = acc.services.find((s) => s.type === 'gemini_app');

      const flowSoldThisCycle = isServiceCycleAlreadySold(flowSvc, todayStr);
      const colabSoldThisCycle = isServiceCycleAlreadySold(colabSvc, todayStr);

      // 11a: Flow 本周期未卖（若本周期已卖过且未到下一个订阅刷新日则不提醒）
      if (flowSvc && flowSvc.customers.length === 0 && !flowSoldThisCycle) {
        strongVacancies.push({
          id: `vac_flow_${acc.id}`,
          kind: 'flow_unsold',
          account: acc,
          service: flowSvc,
          renewalStatus,
          emptyCount: 1,
          occupiedCount: 0,
          capacityCount: 1,
        });
      }

      // 11a: colab 本周期未卖（若本周期已卖过且未到下一个订阅刷新日则不提醒）
      if (colabSvc && colabSvc.customers.length === 0 && !colabSoldThisCycle) {
        strongVacancies.push({
          id: `vac_colab_${acc.id}`,
          kind: 'colab_unsold',
          account: acc,
          service: colabSvc,
          renewalStatus,
          emptyCount: 1,
          occupiedCount: 0,
          capacityCount: 1,
        });
      }

      // 11b: 反重力家庭组（设置 n 人车，但当前加入人数 < n）
      if (agSvc) {
        const carCap = agSvc.carSize ?? 5;
        const joined = agSvc.customers.length;
        if (joined < carCap) {
          strongVacancies.push({
            id: `vac_ag_${acc.id}`,
            kind: 'antigravity_seat',
            account: acc,
            service: agSvc,
            renewalStatus,
            emptyCount: carCap - joined,
            occupiedCount: joined,
            capacityCount: carCap,
          });
        }
      }

      // 11c: 当前家庭组还能加人（6人上限，弱提醒可加网页端）
      if (appSvc) {
        const selfSpot = 1;
        const agJoined = agSvc?.customers.length ?? 0;
        const flowFamilyJoined = (flowSvc?.customers ?? []).filter(
          (c) => (c.flowMode ?? flowSvc?.flowMode) === 'family_invite'
        ).length;
        const appJoined = appSvc.customers.length;

        const usedFamilySpots =
          selfSpot + agJoined + flowFamilyJoined + appJoined;
        const remainingFamilySpots = Math.max(0, 6 - usedFamilySpots);

        if (remainingFamilySpots > 0) {
          const agReserved = agSvc
            ? Math.max(0, (agSvc.carSize ?? 5) - agJoined)
            : 0;
          const flowReserved =
            flowSvc &&
            flowSvc.customers.length === 0 &&
            !flowSoldThisCycle &&
            (flowSvc.flowMode ?? 'family_invite') === 'family_invite'
              ? 1
              : 0;
          const netExtraAfterReserved = Math.max(
            0,
            remainingFamilySpots - agReserved - flowReserved
          );

          const parts: string[] = ['自己 1', `反重力 ${agJoined}`];
          if (flowFamilyJoined > 0) {
            parts.push(`Flow家庭组 ${flowFamilyJoined}`);
          } else if (flowSvc && flowSvc.customers.length > 0) {
            parts.push('Flow登号 0占');
          }
          if (appJoined > 0) {
            parts.push(`网页端 ${appJoined}`);
          }

          weakWebReminders.push({
            id: `weak_web_${acc.id}`,
            account: acc,
            geminiAppService: appSvc,
            renewalStatus,
            maxFamilySize: 6,
            usedFamilySpots,
            remainingFamilySpots,
            netExtraAfterReserved,
            breakdownText: parts.join(' + '),
          });
        }
      }
    } else if (acc.product === 'chatgpt') {
      const gptSvc = acc.services.find((s) => s.type === 'gpt_rental');
      if (gptSvc && gptSvc.customers.length === 0) {
        strongVacancies.push({
          id: `vac_gpt_${acc.id}`,
          kind: 'gpt_unsold',
          account: acc,
          service: gptSvc,
          renewalStatus,
          emptyCount: 1,
          occupiedCount: 0,
          capacityCount: 1,
        });
      }
    }
  }

  strongVacancies.sort(
    (a, b) => a.renewalStatus.daysLeft - b.renewalStatus.daysLeft
  );
  weakWebReminders.sort(
    (a, b) => b.netExtraAfterReserved - a.netExtraAfterReserved
  );

  return { strongVacancies, weakWebReminders };
}
