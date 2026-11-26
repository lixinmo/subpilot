import { AIAccount } from '../types/models';
import { addDaysToDateString, toDateString } from '../utils/formatters';

/**
 * 初始示例数据：展示
 * 1) 同一个土区 Apple ID (tr-apple-main@icloud.com) 同时给 ChatGPT + 2个不同途径的 Gemini 账号付费（土耳其币 ₺ / 美元 $）
 * 2) 同一个玻区 Google Play 账号 (bo-play-billing@gmail.com) 同时给 Gemini + ChatGPT 付费（玻利维亚币 Bs.）
 */
export function buildInitialSeedAccounts(): AIAccount[] {
  const today = toDateString(new Date());
  const nowIso = new Date().toISOString();

  return [
    {
      id: 'acc_gemini_ultra_01',
      product: 'gemini',
      accountEmail: 'gemini.ultra01@example.com',
      alias: '土区 Ultra 一号车',
      platformType: 'apple_id',
      platformAccount: 'tr-apple-main@example.com',
      subscriptionChannel: 'Google One',
      tier: 'Ultra',
      renewalDate: addDaysToDateString(today, 4),
      price: 3299.99,
      currency: 'TRY',
      createdAt: nowIso,
      updatedAt: nowIso,
      services: [
        {
          id: 'svc_g1_ag',
          type: 'antigravity_family',
          carSize: 5,
          customers: [
            {
              id: 'cust_101',
              name: '林工 (iOS独立开发)',
              note: '微信 lin_dev',
              renewalDate: addDaysToDateString(today, 3),
              price: 168,
              currency: 'CNY',
            },
            {
              id: 'cust_102',
              name: '小周同学',
              note: '家庭组2号位',
              renewalDate: addDaysToDateString(today, 12),
              price: 168,
              currency: 'CNY',
            },
            {
              id: 'cust_103',
              name: '北辰AI工作室群',
              note: '包2席位老客',
              renewalDate: addDaysToDateString(today, 19),
              price: 320,
              currency: 'CNY',
            },
          ],
        },
        {
          id: 'svc_g1_flow',
          type: 'flow',
          flowMode: 'family_invite',
          customers: [
            {
              id: 'cust_104',
              name: '阿K视觉短片群',
              note: '拉家庭组出片',
              renewalDate: addDaysToDateString(today, 2),
              price: 128,
              currency: 'CNY',
              flowMode: 'family_invite',
            },
          ],
        },
        {
          id: 'svc_g1_colab',
          type: 'colab',
          customers: [
            {
              id: 'cust_105',
              name: '陈博 (模型微调)',
              note: '晚间跑实验',
              renewalDate: addDaysToDateString(today, 15),
              price: 95,
              currency: 'CNY',
            },
          ],
        },
        {
          id: 'svc_g1_app',
          type: 'gemini_app',
          customers: [
            {
              id: 'cust_106',
              name: '苏苏 (跨境文案)',
              renewalDate: addDaysToDateString(today, 22),
              price: 68,
              currency: 'CNY',
            },
          ],
        },
      ],
    },
    {
      id: 'acc_gemini_notebook_02',
      product: 'gemini',
      accountEmail: 'gemini.nb.car02@example.com',
      alias: '土区 Pro 二号车(notebook途径)',
      platformType: 'apple_id',
      platformAccount: 'tr-apple-main@example.com',
      subscriptionChannel: 'notebook',
      tier: 'Pro',
      renewalDate: addDaysToDateString(today, 11),
      price: 719.99,
      currency: 'TRY',
      createdAt: nowIso,
      updatedAt: nowIso,
      services: [
        {
          id: 'svc_gnb_ag',
          type: 'antigravity_family',
          carSize: 4,
          customers: [
            {
              id: 'cust_201',
              name: '老唐前端',
              renewalDate: addDaysToDateString(today, 6),
              price: 68,
              currency: 'CNY',
            },
            {
              id: 'cust_202',
              name: 'Momo',
              renewalDate: addDaysToDateString(today, 25),
              price: 68,
              currency: 'CNY',
            },
          ],
        },
        {
          id: 'svc_gnb_flow',
          type: 'flow',
          flowMode: 'login',
          customers: [
            {
              id: 'cust_203',
              name: '木子剪辑',
              note: '主号直登使用',
              renewalDate: addDaysToDateString(today, -1),
              price: 55,
              currency: 'CNY',
              flowMode: 'login',
            },
          ],
        },
        {
          id: 'svc_gnb_colab',
          type: 'colab',
          customers: [],
        },
        {
          id: 'svc_gnb_app',
          type: 'gemini_app',
          customers: [
            {
              id: 'cust_204',
              name: '外贸翻译3人群',
              renewalDate: addDaysToDateString(today, 14),
              price: 88,
              currency: 'CNY',
            },
          ],
        },
      ],
    },
    {
      id: 'acc_gpt_pro20_01',
      product: 'chatgpt',
      accountEmail: 'gpt.pro20x.alpha@example.com',
      alias: 'GPT Pro 顶配车队',
      platformType: 'apple_id',
      platformAccount: 'tr-apple-main@example.com',
      subscriptionChannel: 'ChatGPT',
      tier: 'Pro 20x',
      renewalDate: addDaysToDateString(today, 5),
      price: 6999.99,
      currency: 'TRY',
      createdAt: nowIso,
      updatedAt: nowIso,
      services: [
        {
          id: 'svc_gpt1_rental',
          type: 'gpt_rental',
          customers: [
            {
              id: 'cust_301',
              name: '量化投研4人拼车群',
              note: '月付固定群',
              renewalDate: addDaysToDateString(today, 4),
              price: 1480,
              currency: 'CNY',
            },
            {
              id: 'cust_302',
              name: 'Alex (海外算法)',
              note: '美金结算',
              renewalDate: addDaysToDateString(today, 16),
              price: 55,
              currency: 'USD',
            },
          ],
        },
      ],
    },
    {
      id: 'acc_gemini_bob_03',
      product: 'gemini',
      accountEmail: 'gemini.bo.car03@example.com',
      alias: '玻区 Pro 三号车',
      platformType: 'google_play',
      platformAccount: 'bo-play-billing@example.com',
      subscriptionChannel: 'Gemini',
      tier: 'Pro',
      renewalDate: addDaysToDateString(today, 19),
      price: 138,
      currency: 'BOB',
      createdAt: nowIso,
      updatedAt: nowIso,
      services: [
        {
          id: 'svc_gbo_ag',
          type: 'antigravity_family',
          carSize: 5,
          customers: [
            {
              id: 'cust_501',
              name: '阿哲全栈',
              renewalDate: addDaysToDateString(today, 9),
              price: 65,
              currency: 'CNY',
            },
          ],
        },
        {
          id: 'svc_gbo_flow',
          type: 'flow',
          flowMode: 'family_invite',
          customers: [],
        },
        {
          id: 'svc_gbo_colab',
          type: 'colab',
          customers: [],
        },
        {
          id: 'svc_gbo_app',
          type: 'gemini_app',
          customers: [],
        },
      ],
    },
    {
      id: 'acc_gpt_plus_02',
      product: 'chatgpt',
      accountEmail: 'gpt.plus.daily08@example.com',
      alias: '玻区 Plus 租号08',
      platformType: 'google_play',
      platformAccount: 'bo-play-billing@example.com',
      subscriptionChannel: 'ChatGPT',
      tier: 'Plus',
      renewalDate: addDaysToDateString(today, 23),
      price: 139,
      currency: 'BOB',
      createdAt: nowIso,
      updatedAt: nowIso,
      services: [
        {
          id: 'svc_gpt2_rental',
          type: 'gpt_rental',
          customers: [
            {
              id: 'cust_401',
              name: '沈同学 (论文润色)',
              renewalDate: addDaysToDateString(today, 1),
              price: 155,
              currency: 'CNY',
            },
          ],
        },
      ],
    },
  ];
}
