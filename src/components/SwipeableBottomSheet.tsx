import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { PopoverPortalProvider } from './PopoverPortal';

interface SwipeableBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  /** 顶部标题栏区域（与顶部横杠一起支持手势下拉关闭，内部按钮点击不受影响） */
  header?: React.ReactNode;
  children: React.ReactNode;
  maxHeightPct?: `${number}%`;
  sheetStyle?: StyleProp<ViewStyle>;
}

/**
 * 支持从顶部横杠与标题区手势下拉顺滑收起的通用底部抽屉组件
 */
export const SwipeableBottomSheet: React.FC<SwipeableBottomSheetProps> = ({
  visible,
  onClose,
  header,
  children,
  maxHeightPct = '92%',
  sheetStyle,
}) => {
  const screenHeight = Dimensions.get('window').height || 840;
  const [mounted, setMounted] = useState(visible);
  const translateY = useRef(new Animated.Value(screenHeight)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      closingRef.current = false;
      setMounted(true);
      translateY.setValue(screenHeight * 0.78);
      backdropAnim.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          damping: 24,
          stiffness: 260,
          mass: 0.85,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 210,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (mounted && !closingRef.current) {
      closingRef.current = true;
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: screenHeight,
          duration: 190,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start(() => {
        closingRef.current = false;
        setMounted(false);
      });
    }
  }, [visible, mounted, screenHeight, translateY, backdropAnim]);

  const animateDismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    Keyboard.dismiss();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: screenHeight,
        duration: 190,
        useNativeDriver: true,
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      closingRef.current = false;
      setMounted(false);
      onCloseRef.current();
    });
  }, [screenHeight, translateY, backdropAnim]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // 不拦截轻点（保证右上角 × 等按钮正常点击），一旦向下拖动超过 4px 立即接管下拉手势
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gs) =>
          gs.dy > 4 && Math.abs(gs.dy) > Math.abs(gs.dx) * 0.8,
        onMoveShouldSetPanResponderCapture: (_, gs) =>
          gs.dy > 7 && Math.abs(gs.dy) > Math.abs(gs.dx),
        onPanResponderGrant: () => {
          Keyboard.dismiss();
        },
        onPanResponderMove: (_, gs) => {
          const offset = gs.dy < 0 ? gs.dy * 0.14 : gs.dy;
          translateY.setValue(offset);
          const nextBackdrop = Math.max(
            0,
            Math.min(1, 1 - Math.max(0, gs.dy) / (screenHeight * 0.5))
          );
          backdropAnim.setValue(nextBackdrop);
        },
        onPanResponderRelease: (_, gs) => {
          if (gs.dy > 82 || (gs.dy > 24 && gs.vy > 0.65)) {
            triggerSelectionHaptic();
            animateDismiss();
          } else {
            Animated.parallel([
              Animated.spring(translateY, {
                toValue: 0,
                damping: 22,
                stiffness: 280,
                mass: 0.75,
                useNativeDriver: true,
              }),
              Animated.timing(backdropAnim, {
                toValue: 1,
                duration: 150,
                useNativeDriver: true,
              }),
            ]).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.parallel([
            Animated.spring(translateY, {
              toValue: 0,
              damping: 22,
              stiffness: 280,
              mass: 0.75,
              useNativeDriver: true,
            }),
            Animated.timing(backdropAnim, {
              toValue: 1,
              duration: 150,
              useNativeDriver: true,
            }),
          ]).start();
        },
      }),
    [screenHeight, translateY, backdropAnim, animateDismiss]
  );

  // 专门针对最上方横杠区域的手势：手指按下横杠立即接管，零延迟下拉
  const handleBarPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          Keyboard.dismiss();
        },
        onPanResponderMove: (_, gs) => {
          const offset = gs.dy < 0 ? gs.dy * 0.14 : gs.dy;
          translateY.setValue(offset);
          const nextBackdrop = Math.max(
            0,
            Math.min(1, 1 - Math.max(0, gs.dy) / (screenHeight * 0.5))
          );
          backdropAnim.setValue(nextBackdrop);
        },
        onPanResponderRelease: (_, gs) => {
          if (gs.dy > 72 || (gs.dy > 18 && gs.vy > 0.55)) {
            triggerSelectionHaptic();
            animateDismiss();
          } else {
            Animated.parallel([
              Animated.spring(translateY, {
                toValue: 0,
                damping: 22,
                stiffness: 280,
                mass: 0.75,
                useNativeDriver: true,
              }),
              Animated.timing(backdropAnim, {
                toValue: 1,
                duration: 150,
                useNativeDriver: true,
              }),
            ]).start();
          }
        },
      }),
    [screenHeight, translateY, backdropAnim, animateDismiss]
  );

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      animationType="none"
      transparent
      onRequestClose={animateDismiss}
    >
      <PopoverPortalProvider>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.overlay}
        >
          <Animated.View
            style={[styles.backdrop, { opacity: backdropAnim }]}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={animateDismiss} />
          </Animated.View>

          <Animated.View
            style={[
              styles.sheet,
              { maxHeight: maxHeightPct, transform: [{ translateY }] },
              sheetStyle,
            ]}
          >
            {/* 顶部横杠热区：大触控范围按下即拉动 */}
            <View
              {...handleBarPanResponder.panHandlers}
              style={styles.handleTouchZone}
            >
              <View style={styles.handlePill} />
            </View>

            {/* 标题栏区域：同样支持向下滑动拉起关闭，同时保留右侧关闭按钮点击 */}
            {header ? (
              <View {...panResponder.panHandlers}>{header}</View>
            ) : null}

            {children}
          </Animated.View>
        </KeyboardAvoidingView>
      </PopoverPortalProvider>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingBottom: Platform.OS === 'ios' ? 30 : 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 16,
  },
  handleTouchZone: {
    width: '100%',
    paddingTop: 10,
    paddingBottom: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handlePill: {
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
});
