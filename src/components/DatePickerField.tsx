import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { THEME } from '../constants/catalog';
import {
  addDaysToDateString,
  addMonthsToDateString,
  diffDaysBetweenDates,
  getRenewalStatus,
  isValidDateString,
  parseDateString,
  shiftMonthsFromDateString,
  toDateString,
} from '../utils/formatters';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { measureViewInWindow, usePopoverPortal } from './PopoverPortal';

const WEEKDAYS_CN = ['一', '二', '三', '四', '五', '六', '日'];
const WEEKDAY_FULL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

interface CalendarCell {
  dateStr: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // 周一为第一列：0=周一 ... 6=周日
  const mondayBasedOffset = (firstOfMonth.getDay() + 6) % 7;
  const startCursor = new Date(year, monthIndex, 1 - mondayBasedOffset);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(
      startCursor.getFullYear(),
      startCursor.getMonth(),
      startCursor.getDate() + i
    );
    cells.push({
      dateStr: toDateString(d),
      day: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
    });
  }
  return cells;
}

export type DatePickerBadgeMode = 'expiry' | 'event';

export interface DatePickerCustomBadge {
  label: string;
  textColor: string;
  bgColor: string;
  borderColor: string;
}

interface CalendarPopupBodyProps {
  initialDate: string;
  accentColor: string;
  mode: DatePickerBadgeMode;
  onSelectDate: (nextDateStr: string) => void;
  onClose: () => void;
}

const CalendarPopupBody: React.FC<CalendarPopupBodyProps> = ({
  initialDate,
  accentColor,
  mode,
  onSelectDate,
  onClose,
}) => {
  const todayStr = toDateString(new Date());
  const parsedInit = parseDateString(initialDate);

  const [selectedStr, setSelectedStr] = useState(
    isValidDateString(initialDate) ? initialDate : todayStr
  );
  const [viewYear, setViewYear] = useState(parsedInit.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsedInit.getMonth());

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const shiftMonth = (deltaMonths: number) => {
    triggerSelectionHaptic();
    const next = new Date(viewYear, viewMonth + deltaMonths, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const applyAndSyncCalendar = (nextStr: string, shouldClose: boolean) => {
    triggerSelectionHaptic();
    setSelectedStr(nextStr);
    const d = parseDateString(nextStr);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    onSelectDate(nextStr);
    if (shouldClose) {
      onClose();
    }
  };

  const shortcuts =
    mode === 'event'
      ? [
          { label: '今天', calc: () => todayStr },
          { label: '昨天', calc: () => addDaysToDateString(todayStr, -1) },
          { label: '-2天', calc: () => addDaysToDateString(todayStr, -2) },
          { label: '-3天', calc: () => addDaysToDateString(todayStr, -3) },
          { label: '-7天', calc: () => addDaysToDateString(todayStr, -7) },
          {
            label: '-1月',
            calc: () => shiftMonthsFromDateString(selectedStr, -1),
          },
        ]
      : [
          { label: '今天', calc: () => todayStr },
          { label: '+7天', calc: () => addDaysToDateString(selectedStr, 7) },
          { label: '+1月', calc: () => addMonthsToDateString(selectedStr, 1) },
          { label: '+3月', calc: () => addMonthsToDateString(selectedStr, 3) },
          { label: '+半年', calc: () => addMonthsToDateString(selectedStr, 6) },
          { label: '+1年', calc: () => addMonthsToDateString(selectedStr, 12) },
        ];

  return (
    <View style={styles.calContainer}>
      {/* 顶部年月前后切换栏 */}
      <View style={styles.calNavHeader}>
        <View style={styles.calNavGroup}>
          <Pressable
            hitSlop={6}
            onPress={() => shiftMonth(-12)}
            style={styles.navIconBtn}
          >
            <Ionicons name="play-back-outline" size={13} color={THEME.textSecondary} />
          </Pressable>
          <Pressable
            hitSlop={6}
            onPress={() => shiftMonth(-1)}
            style={styles.navIconBtn}
          >
            <Ionicons name="chevron-back" size={16} color={THEME.textPrimary} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            const cur = parseDateString(selectedStr);
            setViewYear(cur.getFullYear());
            setViewMonth(cur.getMonth());
          }}
          style={styles.monthTitleBtn}
        >
          <Ionicons name="calendar-outline" size={14} color={accentColor} />
          <Text style={styles.monthTitleText}>
            {viewYear}年 {viewMonth + 1}月
          </Text>
        </Pressable>

        <View style={styles.calNavGroup}>
          <Pressable
            hitSlop={6}
            onPress={() => shiftMonth(1)}
            style={styles.navIconBtn}
          >
            <Ionicons
              name="chevron-forward"
              size={16}
              color={THEME.textPrimary}
            />
          </Pressable>
          <Pressable
            hitSlop={6}
            onPress={() => shiftMonth(12)}
            style={styles.navIconBtn}
          >
            <Ionicons
              name="play-forward-outline"
              size={13}
              color={THEME.textSecondary}
            />
          </Pressable>
        </View>
      </View>

      {/* 星期表头 */}
      <View style={styles.weekHeaderRow}>
        {WEEKDAYS_CN.map((w) => (
          <Text key={w} style={styles.weekHeaderText}>
            {w}
          </Text>
        ))}
      </View>

      {/* 6x7 日期点选网格 */}
      <View style={styles.daysGrid}>
        {cells.map((cell) => {
          const isSelected = cell.dateStr === selectedStr;
          const isToday = cell.dateStr === todayStr;
          return (
            <Pressable
              key={cell.dateStr}
              onPress={() => applyAndSyncCalendar(cell.dateStr, true)}
              style={styles.dayCellWrap}
            >
              <View
                style={[
                  styles.dayCircle,
                  isToday && !isSelected && {
                    borderWidth: 1,
                    borderColor: accentColor,
                  },
                  isSelected && {
                    backgroundColor: accentColor,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    !cell.inCurrentMonth && styles.dayTextOutside,
                    isToday && !isSelected && {
                      color: accentColor,
                      fontWeight: '800',
                    },
                    isSelected && styles.dayTextSelected,
                  ]}
                >
                  {cell.day}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* 底部快捷加减时间条 */}
      <View style={styles.shortcutRow}>
        {shortcuts.map((s) => (
          <Pressable
            key={s.label}
            onPress={() => applyAndSyncCalendar(s.calc(), false)}
            style={[
              styles.shortcutChip,
              { backgroundColor: `${accentColor}12` },
            ]}
          >
            <Text style={[styles.shortcutText, { color: accentColor }]}>
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

function buildEventRelativeBadge(
  safeDateStr: string,
  accentColor: string
): DatePickerCustomBadge {
  const todayStr = toDateString(new Date());
  const diffFromDateToToday = diffDaysBetweenDates(safeDateStr, todayStr);
  if (diffFromDateToToday === 0) {
    return {
      label: '今天',
      textColor: accentColor,
      bgColor: `${accentColor}14`,
      borderColor: `${accentColor}38`,
    };
  }
  if (diffFromDateToToday === 1) {
    return {
      label: '昨天',
      textColor: '#475569',
      bgColor: '#F1F5F9',
      borderColor: '#E2E8F0',
    };
  }
  if (diffFromDateToToday > 1) {
    return {
      label: `${diffFromDateToToday}天前`,
      textColor: '#475569',
      bgColor: '#F1F5F9',
      borderColor: '#E2E8F0',
    };
  }
  return {
    label: `${Math.abs(diffFromDateToToday)}天后`,
    textColor: '#0284C7',
    bgColor: '#F0F9FF',
    borderColor: '#BAE6FD',
  };
}

interface DatePickerFieldProps {
  value: string;
  onChange: (nextDate: string) => void;
  accentColor?: string;
  /** 'expiry'(默认): 到期/续费日；'event': 退出日/下车日/订阅起算日/记账日（不显示逾期或今日到期） */
  mode?: DatePickerBadgeMode;
  /** 可选自定义右侧胶囊标签（如退出日直接展示「剩余 X 天」） */
  customBadge?: DatePickerCustomBadge;
}

export const DatePickerField: React.FC<DatePickerFieldProps> = ({
  value,
  onChange,
  accentColor = '#4F46E5',
  mode = 'expiry',
  customBadge,
}) => {
  const barRef = useRef<View | null>(null);
  const { openPopover } = usePopoverPortal();

  const safeDateStr = isValidDateString(value)
    ? value
    : toDateString(new Date());
  const parsed = parseDateString(safeDateStr);
  const weekdayLabel = WEEKDAY_FULL[parsed.getDay()];

  const badge: DatePickerCustomBadge = useMemo(() => {
    if (customBadge) return customBadge;
    if (mode === 'event') {
      return buildEventRelativeBadge(safeDateStr, accentColor);
    }
    const st = getRenewalStatus(safeDateStr);
    return {
      label: st.shortLabel,
      textColor: st.textColor,
      bgColor: st.bgColor,
      borderColor: st.borderColor,
    };
  }, [customBadge, mode, safeDateStr, accentColor]);

  const handleStepDay = (deltaDays: number) => {
    triggerSelectionHaptic();
    onChange(addDaysToDateString(safeDateStr, deltaDays));
  };

  const handleOpenCalendar = async () => {
    triggerSelectionHaptic();
    const rect = await measureViewInWindow(barRef);
    if (!rect) return;

    openPopover({
      anchorRect: rect,
      minWidth: 308,
      maxWidth: 344,
      estimatedHeight: 332,
      renderContent: ({ close }) => (
        <CalendarPopupBody
          initialDate={safeDateStr}
          accentColor={accentColor}
          mode={mode}
          onSelectDate={onChange}
          onClose={close}
        />
      ),
    });
  };

  return (
    <View ref={barRef} collapsable={false} style={styles.fieldBar}>
      <Pressable
        hitSlop={6}
        onPress={() => handleStepDay(-1)}
        style={({ pressed }) => [
          styles.stepEdgeBtn,
          pressed && styles.stepEdgeBtnPressed,
        ]}
      >
        <Ionicons name="chevron-back" size={16} color={THEME.textSecondary} />
      </Pressable>

      <Pressable
        onPress={handleOpenCalendar}
        style={({ pressed }) => [
          styles.centerDateBtn,
          pressed && styles.stepEdgeBtnPressed,
        ]}
      >
        <View style={styles.centerLeft}>
          <Ionicons name="calendar" size={16} color={accentColor} />
          <Text style={styles.dateMainText}>{safeDateStr}</Text>
          <Text style={styles.weekdayText}>{weekdayLabel}</Text>
        </View>

        <View style={styles.centerRight}>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: badge.bgColor,
                borderColor: badge.borderColor,
              },
            ]}
          >
            <Text style={[styles.statusBadgeText, { color: badge.textColor }]}>
              {badge.label}
            </Text>
          </View>
          <Ionicons
            name="chevron-down"
            size={14}
            color={THEME.textSecondary}
          />
        </View>
      </Pressable>

      <Pressable
        hitSlop={6}
        onPress={() => handleStepDay(1)}
        style={({ pressed }) => [
          styles.stepEdgeBtn,
          pressed && styles.stepEdgeBtnPressed,
        ]}
      >
        <Ionicons
          name="chevron-forward"
          size={16}
          color={THEME.textSecondary}
        />
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  fieldBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    overflow: 'hidden',
    minHeight: 43,
  },
  stepEdgeBtn: {
    paddingHorizontal: 11,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepEdgeBtnPressed: {
    backgroundColor: '#EEF2F7',
  },
  centerDateBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  centerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateMainText: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.textPrimary,
    letterSpacing: 0.2,
  },
  weekdayText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  centerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusBadge: {
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  calContainer: {
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 12,
    gap: 8,
  },
  calNavHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calNavGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  navIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
  },
  monthTitleText: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  weekHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 2,
  },
  weekHeaderText: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 3,
  },
  dayCellWrap: {
    width: '14.28%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 1.5,
  },
  dayCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  dayTextOutside: {
    color: '#CBD5E1',
    fontWeight: '500',
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  shortcutRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    justifyContent: 'space-between',
  },
  shortcutChip: {
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 7,
  },
  shortcutText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
