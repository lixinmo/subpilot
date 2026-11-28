import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  ImageSourcePropType,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { IoniconName, THEME } from '../constants/catalog';

export function triggerSelectionHaptic() {
  if (Platform.OS === 'ios') {
    Haptics.selectionAsync().catch(() => {});
  }
}

export function triggerImpactHaptic() {
  if (Platform.OS === 'ios') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

/**
 * 丝滑展开/收缩容器（同时兼容 iOS 原生与 Web，自适应内部高度变化）
 */
export const AnimatedCollapsible: React.FC<{
  expanded: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ expanded, children, style }) => {
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const [hasMeasured, setHasMeasured] = useState(false);
  const progress = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const animatedHeight = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(progress, {
      toValue: expanded ? 1 : 0,
      damping: 22,
      stiffness: 220,
      mass: 0.8,
      useNativeDriver: false,
    }).start();
  }, [expanded, progress]);

  useEffect(() => {
    if (!hasMeasured) return;
    Animated.spring(animatedHeight, {
      toValue: expanded ? measuredHeight : 0,
      damping: 22,
      stiffness: 220,
      mass: 0.8,
      useNativeDriver: false,
    }).start();
  }, [expanded, measuredHeight, hasMeasured, animatedHeight]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const h = Math.ceil(e.nativeEvent.layout.height);
    if (h > 0 && Math.abs(h - measuredHeight) > 1) {
      setMeasuredHeight(h);
      if (!hasMeasured) {
        setHasMeasured(true);
        animatedHeight.setValue(expanded ? h : 0);
      }
    }
  };

  const opacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0.3, 1],
  });

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-8, 0],
  });

  return (
    <Animated.View
      style={[
        styles.collapsibleClip,
        hasMeasured ? { height: animatedHeight } : !expanded && { height: 0 },
        { opacity },
        style,
      ]}
      pointerEvents={expanded ? 'auto' : 'none'}
    >
      <Animated.View
        onLayout={handleLayout}
        style={[
          !expanded || hasMeasured ? styles.collapsibleInnerAbsolute : undefined,
          { transform: [{ translateY }] },
        ]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
};

/**
 * 随展开状态旋转的箭头图标
 */
export const RotatingChevron: React.FC<{
  expanded: boolean;
  color?: string;
  size?: number;
}> = ({ expanded, color = THEME.textSecondary, size = 16 }) => {
  const anim = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: expanded ? 1 : 0,
      damping: 18,
      stiffness: 240,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [expanded, anim]);

  const rotate = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Ionicons name="chevron-down" size={size} color={color} />
    </Animated.View>
  );
};

/**
 * 切换分类时的级联入场动画容器
 */
export const CascadeCardEntrance: React.FC<{
  index: number;
  triggerKey: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ index, triggerKey, children, style }) => {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;
  const scale = useRef(new Animated.Value(0.985)).current;

  useEffect(() => {
    opacity.setValue(0);
    translateY.setValue(12);
    scale.setValue(0.985);

    const delay = Math.min(index * 45, 220);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 240,
        delay,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        damping: 20,
        stiffness: 220,
        mass: 0.8,
        delay,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 20,
        stiffness: 220,
        mass: 0.8,
        delay,
        useNativeDriver: true,
      }),
    ]).start();
  }, [triggerKey, index, opacity, translateY, scale]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  badge?: string | number;
  dotColor?: string;
  logo?: ImageSourcePropType;
  iconName?: IoniconName;
}

/**
 * 带弹簧滑块背景与图标/Logo支持的分段选择器
 */
export function SlidingSegmentedBar<T extends string>({
  options,
  value,
  onChange,
  accentColor,
  compact = false,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  accentColor?: string;
  compact?: boolean;
}) {
  const [barWidth, setBarWidth] = useState(0);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const translateX = useRef(new Animated.Value(0)).current;
  const padding = 3;
  const segmentWidth =
    barWidth > 0 ? (barWidth - padding * 2) / options.length : 0;

  useEffect(() => {
    if (segmentWidth <= 0) return;
    Animated.spring(translateX, {
      toValue: activeIndex * segmentWidth,
      damping: 21,
      stiffness: 240,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, segmentWidth, translateX]);

  return (
    <View
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      style={[styles.segContainer, compact && styles.segContainerCompact]}
    >
      {segmentWidth > 0 && (
        <Animated.View
          style={[
            styles.segThumb,
            compact && styles.segThumbCompact,
            {
              width: segmentWidth,
              transform: [{ translateX }],
            },
            accentColor ? { borderColor: `${accentColor}30` } : undefined,
          ]}
        />
      )}
      {options.map((opt) => {
        const selected = opt.value === value;
        const iconTint = selected
          ? accentColor ?? '#0F172A'
          : '#64748B';
        return (
          <Pressable
            key={opt.value}
            onPress={() => {
              if (opt.value !== value) {
                triggerSelectionHaptic();
                onChange(opt.value);
              }
            }}
            style={[styles.segItem, compact && styles.segItemCompact]}
          >
            {opt.logo ? (
              <Image
                source={opt.logo}
                style={[
                  styles.segLogo,
                  compact && styles.segLogoCompact,
                  { opacity: selected ? 1 : 0.72 },
                ]}
                resizeMode="contain"
              />
            ) : opt.iconName ? (
              <Ionicons
                name={opt.iconName}
                size={compact ? 12.5 : 14}
                color={iconTint}
              />
            ) : opt.dotColor ? (
              <View
                style={[
                  styles.segDot,
                  {
                    backgroundColor: opt.dotColor,
                    opacity: selected ? 1 : 0.55,
                  },
                ]}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[
                styles.segLabel,
                compact && styles.segLabelCompact,
                selected && styles.segLabelActive,
                selected && accentColor ? { color: accentColor } : undefined,
              ]}
            >
              {opt.label}
            </Text>
            {opt.badge !== undefined ? (
              <View
                style={[
                  styles.segBadge,
                  selected && styles.segBadgeActive,
                  selected && accentColor
                    ? { backgroundColor: `${accentColor}16` }
                    : undefined,
                ]}
              >
                <Text
                  style={[
                    styles.segBadgeText,
                    selected && styles.segBadgeTextActive,
                    selected && accentColor ? { color: accentColor } : undefined,
                  ]}
                >
                  {opt.badge}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  collapsibleClip: {
    overflow: 'hidden',
  },
  collapsibleInnerAbsolute: {
    width: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  segContainer: {
    flexDirection: 'row',
    backgroundColor: '#EEF2F7',
    borderRadius: 12,
    padding: 3,
    position: 'relative',
    alignItems: 'center',
  },
  segContainerCompact: {
    borderRadius: 10,
    padding: 3,
  },
  segThumb: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    backgroundColor: '#FFFFFF',
    borderRadius: 9.5,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.06)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 4,
    elevation: 2,
  },
  segThumbCompact: {
    borderRadius: 7.5,
  },
  segItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 3,
    gap: 4.5,
    zIndex: 1,
  },
  segItemCompact: {
    paddingVertical: 6.5,
    gap: 3.5,
  },
  segLogo: {
    width: 15,
    height: 15,
    borderRadius: 3.5,
  },
  segLogoCompact: {
    width: 13,
    height: 13,
    borderRadius: 3,
  },
  segDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  segLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
    flexShrink: 1,
  },
  segLabelCompact: {
    fontSize: 11.5,
  },
  segLabelActive: {
    color: '#0F172A',
    fontWeight: '700',
  },
  segBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(100, 116, 139, 0.14)',
  },
  segBadgeActive: {
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
  },
  segBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#64748B',
  },
  segBadgeTextActive: {
    color: '#0F172A',
  },
});
