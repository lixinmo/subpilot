import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import {
  Image,
  ImageSourcePropType,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { IoniconName, THEME } from '../constants/catalog';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { measureViewInWindow, usePopoverPortal } from './PopoverPortal';

export interface DropdownOption<T extends string | number> {
  value: T;
  label: string;
  subtitle?: string;
  logo?: ImageSourcePropType;
  iconName?: IoniconName;
  iconColor?: string;
  iconBg?: string;
  emoji?: string;
  badgeText?: string;
  badgeColor?: string;
  badgeBg?: string;
  dividerBefore?: boolean;
  /** 是否在下拉列表中提供删除按钮（如删除不需要的充值平台账号） */
  deletable?: boolean;
  /** 可选扩展搜索关键词（如微信号/手机号/多条备注/多个谷歌号） */
  searchKeywords?: string;
}

interface DropdownSelectProps<T extends string | number> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T, option: DropdownOption<T>) => void;
  onDeleteOption?: (value: T, option: DropdownOption<T>) => void;
  placeholder?: string;
  menuTitle?: string;
  disabled?: boolean;
  compact?: boolean;
  minMenuWidth?: number;
  maxMenuWidth?: number;
  accentColor?: string;
  triggerStyle?: StyleProp<ViewStyle>;
  customTriggerLabel?: string;
  /** 是否在下拉菜单顶部显示搜索框（适合从客户档案检索拉取老客户） */
  searchable?: boolean;
  searchPlaceholder?: string;
}

export function DropdownSelect<T extends string | number>({
  value,
  options,
  onChange,
  onDeleteOption,
  placeholder = '请选择',
  menuTitle,
  disabled = false,
  compact = false,
  minMenuWidth = 220,
  maxMenuWidth,
  accentColor = '#4F46E5',
  triggerStyle,
  customTriggerLabel,
  searchable = false,
  searchPlaceholder = '输入关键词检索...',
}: DropdownSelectProps<T>) {
  const triggerRef = useRef<View | null>(null);
  const { openPopover } = usePopoverPortal();

  const selectedOption = options.find((opt) => opt.value === value);

  const renderLeadingVisual = (
    opt: DropdownOption<T> | undefined,
    size: 'sm' | 'md'
  ) => {
    if (!opt) return null;
    const boxSize = size === 'sm' ? 16 : 22;
    if (opt.logo) {
      return (
        <Image
          source={opt.logo}
          style={[
            styles.logoImg,
            {
              width: boxSize,
              height: boxSize,
              borderRadius: size === 'sm' ? 4 : 5.5,
            },
          ]}
          resizeMode="contain"
        />
      );
    }
    if (opt.emoji) {
      return (
        <Text style={{ fontSize: size === 'sm' ? 13 : 15 }}>{opt.emoji}</Text>
      );
    }
    if (opt.iconName) {
      if (opt.iconBg && size === 'md') {
        return (
          <View
            style={[
              styles.iconCircle,
              {
                width: boxSize,
                height: boxSize,
                backgroundColor: opt.iconBg,
              },
            ]}
          >
            <Ionicons
              name={opt.iconName}
              size={13}
              color={opt.iconColor ?? accentColor}
            />
          </View>
        );
      }
      return (
        <Ionicons
          name={opt.iconName}
          size={size === 'sm' ? 13 : 15}
          color={opt.iconColor ?? THEME.textSecondary}
        />
      );
    }
    return null;
  };

  const handlePressTrigger = async () => {
    if (disabled || options.length === 0) return;
    triggerSelectionHaptic();
    const rect = await measureViewInWindow(triggerRef);
    if (!rect) return;

    const rowHeight = options.some((o) => o.subtitle) ? 52 : 42;
    const estimatedHeight = Math.min(
      options.length * rowHeight +
        (menuTitle ? 36 : 12) +
        (searchable ? 46 : 0),
      370
    );

    const PopoverMenuContent: React.FC<{
      close: () => void;
      maxHeight: number;
    }> = ({ close, maxHeight }) => {
      const [kw, setKw] = useState('');
      const filteredOpts = useMemo(() => {
        const clean = kw.trim().toLowerCase();
        if (!searchable || !clean) return options;
        const tokens = clean.split(/\s+/).filter(Boolean);
        return options.filter((o) => {
          const hay = `${o.label} ${o.subtitle ?? ''} ${
            o.searchKeywords ?? ''
          }`.toLowerCase();
          return tokens.every((tk) => hay.includes(tk));
        });
      }, [kw]);

      return (
        <View style={{ maxHeight }}>
          {menuTitle ? (
            <View style={styles.menuHeader}>
              <Text numberOfLines={1} style={styles.menuTitleText}>
                {menuTitle}
              </Text>
            </View>
          ) : null}
          {searchable ? (
            <View style={styles.searchWrap}>
              <Ionicons
                name="search-outline"
                size={14}
                color={THEME.textMuted}
              />
              <TextInput
                value={kw}
                onChangeText={setKw}
                placeholder={searchPlaceholder}
                placeholderTextColor={THEME.textMuted}
                autoCapitalize="none"
                style={styles.searchInput}
              />
              {kw.length > 0 && (
                <Pressable hitSlop={6} onPress={() => setKw('')}>
                  <Ionicons
                    name="close-circle"
                    size={15}
                    color={THEME.textMuted}
                  />
                </Pressable>
              )}
            </View>
          ) : null}
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.menuScroll}
          >
            {filteredOpts.length === 0 ? (
              <Text style={styles.emptySearchText}>无匹配结果</Text>
            ) : (
              filteredOpts.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <React.Fragment key={String(opt.value)}>
                    {opt.dividerBefore ? <View style={styles.divider} /> : null}
                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic();
                        onChange(opt.value, opt);
                        close();
                      }}
                      style={({ pressed }) => [
                        styles.optionRow,
                        isSelected && {
                          backgroundColor: `${accentColor}12`,
                        },
                        pressed && styles.optionRowPressed,
                      ]}
                    >
                      {renderLeadingVisual(opt, 'md')}

                      <View style={styles.optionTextCol}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.optionLabel,
                            isSelected && {
                              color: accentColor,
                              fontWeight: '800',
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                        {opt.subtitle ? (
                          <Text numberOfLines={1} style={styles.optionSubtitle}>
                            {opt.subtitle}
                          </Text>
                        ) : null}
                      </View>

                      {opt.badgeText ? (
                        <View
                          style={[
                            styles.optionBadge,
                            {
                              backgroundColor: opt.badgeBg ?? '#F1F5F9',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.optionBadgeText,
                              {
                                color: opt.badgeColor ?? THEME.textSecondary,
                              },
                            ]}
                          >
                            {opt.badgeText}
                          </Text>
                        </View>
                      ) : null}

                      {isSelected ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={17}
                          color={accentColor}
                        />
                      ) : (
                        <View style={{ width: 17 }} />
                      )}

                      {opt.deletable && onDeleteOption ? (
                        <Pressable
                          hitSlop={8}
                          onPress={(e) => {
                            e.stopPropagation();
                            triggerSelectionHaptic();
                            close();
                            onDeleteOption(opt.value, opt);
                          }}
                          style={styles.deleteIconBtn}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={15}
                            color={THEME.danger}
                          />
                        </Pressable>
                      ) : null}
                    </Pressable>
                  </React.Fragment>
                );
              })
            )}
          </ScrollView>
        </View>
      );
    };

    openPopover({
      anchorRect: rect,
      minWidth: minMenuWidth,
      maxWidth: maxMenuWidth,
      estimatedHeight,
      renderContent: (props) => <PopoverMenuContent {...props} />,
    });
  };

  return (
    <View ref={triggerRef} collapsable={false}>
      <Pressable
        disabled={disabled}
        onPress={handlePressTrigger}
        style={({ pressed }) => [
          compact ? styles.triggerCompact : styles.triggerField,
          disabled && styles.triggerDisabled,
          pressed && !disabled && styles.triggerPressed,
          triggerStyle,
        ]}
      >
        <View style={styles.triggerLeft}>
          {renderLeadingVisual(selectedOption, compact ? 'sm' : 'md')}
          <Text
            numberOfLines={1}
            style={[
              compact ? styles.triggerTextCompact : styles.triggerText,
              !selectedOption && !customTriggerLabel && styles.placeholderText,
            ]}
          >
            {customTriggerLabel ?? selectedOption?.label ?? placeholder}
          </Text>
        </View>

        <View style={styles.triggerRight}>
          {!compact && selectedOption?.badgeText ? (
            <View
              style={[
                styles.triggerBadge,
                {
                  backgroundColor: selectedOption.badgeBg ?? '#EEF2FF',
                },
              ]}
            >
              <Text
                style={[
                  styles.triggerBadgeText,
                  {
                    color: selectedOption.badgeColor ?? accentColor,
                  },
                ]}
              >
                {selectedOption.badgeText}
              </Text>
            </View>
          ) : null}
          <Ionicons
            name="chevron-down"
            size={compact ? 13 : 15}
            color={disabled ? '#CBD5E1' : THEME.textSecondary}
          />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  triggerField: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    minHeight: 42,
  },
  triggerCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 8.5,
    paddingVertical: 4.5,
  },
  triggerPressed: {
    backgroundColor: '#F1F5F9',
  },
  triggerDisabled: {
    opacity: 0.58,
  },
  triggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  triggerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  triggerText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  triggerTextCompact: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  placeholderText: {
    color: THEME.textMuted,
    fontWeight: '500',
  },
  triggerBadge: {
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  triggerBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  logoImg: {
    backgroundColor: '#FFFFFF',
  },
  iconCircle: {
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuHeader: {
    paddingHorizontal: 13,
    paddingVertical: 8.5,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FAFBFD',
  },
  menuTitleText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 8,
    marginTop: 7,
    marginBottom: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    color: THEME.textPrimary,
    paddingVertical: 1,
  },
  emptySearchText: {
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: 'center',
    paddingVertical: 16,
  },
  menuScroll: {
    paddingVertical: 5,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    marginHorizontal: 5,
    borderRadius: 10,
  },
  optionRowPressed: {
    backgroundColor: '#F8FAFC',
  },
  optionTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1.5,
  },
  optionLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  optionSubtitle: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  optionBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    flexShrink: 0,
  },
  optionBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  deleteIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
    flexShrink: 0,
  },
});
