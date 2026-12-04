import { AIAccount } from '../types/models';
import { addDaysToDateString, toDateString } from '../utils/formatters';

/**
 * 初始示例数据（仅在设备本地完全没有历史数据时首次注入，且所有平台号/账号均可随时删除）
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
      tier: 'Ultra 20x',
      renewalDate: addDaysToDateString(today, 4),
      price: 8999.99,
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
              name: '林工',
              wechatNickname: '林工',
              wechatId: 'lin_dev',
              googleEmails: ['lin.dev01@gmail.com'],
              note: 'iOS独立开发',
              renewalDate: addDaysToDateString(today, 3),
              price: 168,
              currency: 'CNY',
              schemaV2: true,
            },
            {
              id: 'cust_102',
              name: '小周同学',
              wechatNickname: '小周同学',
              wechatId: 'zhou_ai',
              googleEmails: ['zhou.stu@gmail.com'],
              note: '家庭组2号位',
              renewalDate: addDaysToDateString(today, 12),
              price: 168,
              currency: 'CNY',
              schemaV2: true,
            },
            {
              id: 'cust_103',
              name: '北辰AI工作室',
              wechatNickname: '北辰AI工作室',
              phone: '13800138001',
              googleEmails: [
                'beichen.seat1@gmail.com',
                'beichen.seat2@gmail.com',
              ],
              note: '包2席位老客',
              renewalDate: addDaysToDateString(today, 19),
              price: 320,
              currency: 'CNY',
              schemaV2: true,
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
              name: '林工',
              wechatNickname: '林工',
              wechatId: 'lin_dev',
              googleEmails: ['lin.flow@gmail.com'],
              note: '拉家庭组出片',
              renewalDate: addDaysToDateString(today, 4),
              startDate: addDaysToDateString(today, -11),
              price: 128,
              currency: 'CNY',
              flowMode: 'family_invite',
              schemaV2: true,
            },
          ],
        },
        {
          id: 'svc_g1_colab',
          type: 'colab',
          customers: [
            {
              id: 'cust_105',
              name: '陈博',
              wechatNickname: '陈博',
              wechatId: 'chen_phd',
              note: '晚间跑实验',
              renewalDate: addDaysToDateString(today, 4),
              startDate: addDaysToDateString(today, -6),
              price: 95,
              currency: 'CNY',
              schemaV2: true,
            },
          ],
        },
        {
          id: 'svc_g1_app',
          type: 'gemini_app',
          customers: [
            {
              id: 'cust_106',
              name: '苏苏',
              wechatNickname: '苏苏',
              wechatId: 'susu_copy',
              renewalDate: addDaysToDateString(today, 22),
              price: 68,
              currency: 'CNY',
              schemaV2: true,
            },
          ],
        },
      ],
    },
    {
      id: 'acc_gpt_plus_tr_01',
      product: 'chatgpt',
      accountEmail: 'gpt.plus.tr01@example.com',
      alias: '土区 Plus 独享车',
      platformType: 'apple_id',
      platformAccount: 'tr-apple-main@example.com',
      subscriptionChannel: 'ChatGPT',
      tier: 'Plus',
      renewalDate: addDaysToDateString(today, 14),
      price: 499.99,
      currency: 'TRY',
      createdAt: nowIso,
      updatedAt: nowIso,
      services: [
        {
          id: 'svc_gpt_tr_rental',
          type: 'gpt_rental',
          customers: [
            {
              id: 'cust_301',
              name: '沈同学',
              wechatNickname: '沈同学',
              phone: '13900139002',
              note: '论文润色',
              renewalDate: addDaysToDateString(today, 2),
              price: 155,
              currency: 'CNY',
              schemaV2: true,
            },
          ],
        },
      ],
    },
    {
      id: 'acc_gpt_pro20_bo_01',
      product: 'chatgpt',
      accountEmail: 'gpt.pro20x.bo@example.com',
      alias: '玻区 Pro20x 顶配车队',
      platformType: 'google_play',
      platformAccount: 'bo-play-billing@example.com',
      paymentCard: '招行Visa 8848',
      subscriptionChannel: 'ChatGPT',
      tier: 'Pro 20x',
      renewalDate: addDaysToDateString(today, 9),
      price: 1379.99,
      currency: 'BOB',
      createdAt: nowIso,
      updatedAt: nowIso,
      services: [
        {
          id: 'svc_gpt_bo_rental',
          type: 'gpt_rental',
          customers: [
            {
              id: 'cust_401',
              name: '量化投研拼车群',
              wechatNickname: '量化投研拼车群',
              wechatId: 'quant_group',
              note: '月付固定群',
              renewalDate: addDaysToDateString(today, 5),
              price: 1480,
              currency: 'CNY',
              schemaV2: true,
            },
          ],
        },
      ],
    },
  ];
}
