import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Dimensions,
  Keyboard,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OpenPopoverConfig {
  anchorRect: AnchorRect;
  minWidth?: number;
  maxWidth?: number;
  estimatedHeight?: number;
  renderContent: (helpers: {
    close: () => void;
    maxHeight: number;
  }) => React.ReactNode;
}

interface PopoverPortalContextValue {
  openPopover: (config: OpenPopoverConfig) => void;
  closePopover: () => void;
}

const PopoverPortalContext = createContext<PopoverPortalContextValue | null>(
  null
);

export function measureViewInWindow(
  viewRef: React.RefObject<View | null>
): Promise<AnchorRect | null> {
  return new Promise((resolve) => {
    const node = viewRef.current;
    if (!node || typeof node.measureInWindow !== 'function') {
      resolve(null);
      return;
    }
    node.measureInWindow((x, y, width, height) => {
      if (width <= 0 && height <= 0) {
        resolve(null);
        return;
      }
      resolve({ x, y, width, height });
    });
  });
}

export const PopoverPortalProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const hostRef = useRef<View | null>(null);
  const [hostSize, setHostSize] = useState(() => {
    const win = Dimensions.get('window');
    return { width: win.width, height: win.height };
  });
  const [hostOffset, setHostOffset] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState<OpenPopoverConfig | null>(null);
  const anim = useRef(new Animated.Value(0)).current;

  const closePopover = useCallback(() => {
    Animated.timing(anim, {
      toValue: 0,
      duration: 130,
      useNativeDriver: true,
    }).start(() => {
      setActive(null);
    });
  }, [anim]);

  const openPopover = useCallback(
    (config: OpenPopoverConfig) => {
      Keyboard.dismiss();
      const applyOpen = (hx: number, hy: number) => {
        setHostOffset({ x: hx, y: hy });
        anim.setValue(0);
        setActive(config);
        Animated.spring(anim, {
          toValue: 1,
          damping: 22,
          stiffness: 300,
          mass: 0.7,
          useNativeDriver: true,
        }).start();
      };

      if (hostRef.current && typeof hostRef.current.measureInWindow === 'function') {
        hostRef.current.measureInWindow((hx, hy, hw, hh) => {
          if (hw > 0 && hh > 0) {
            setHostSize({ width: hw, height: hh });
          }
          applyOpen(hx || 0, hy || 0);
        });
      } else {
        applyOpen(0, 0);
      }
    },
    [anim]
  );

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      setHostSize({ width: window.width, height: window.height });
    });
    return () => {
      sub.remove();
    };
  }, []);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setHostSize({ width, height });
    }
  };

  const renderOverlay = () => {
    if (!active) return null;

    const { anchorRect, minWidth = 210, maxWidth, estimatedHeight = 280 } = active;
    const relX = anchorRect.x - hostOffset.x;
    const relY = anchorRect.y - hostOffset.y;

    const availW = Math.max(260, hostSize.width - 24);
    const desiredW = Math.max(anchorRect.width, minWidth);
    const menuWidth = Math.min(availW, maxWidth ? Math.min(desiredW, maxWidth) : desiredW);
    const left = Math.max(
      12,
      Math.min(relX, hostSize.width - menuWidth - 12)
    );

    const spaceBelow = hostSize.height - (relY + anchorRect.height) - 18;
    const spaceAbove = relY - 44;

    let positionStyle: {
      top?: number;
      bottom?: number;
      width: number;
      left: number;
    };
    let maxMenuHeight = 320;

    if (spaceBelow >= Math.min(estimatedHeight, 250) || spaceBelow >= spaceAbove) {
      const top = Math.max(36, relY + anchorRect.height + 6);
      maxMenuHeight = Math.max(180, hostSize.height - top - 18);
      // 若下方剩余高度实在不足以容纳日历等较高浮层，自动向上微调保证完整落入屏幕内
      if (maxMenuHeight < Math.min(estimatedHeight, hostSize.height - 64)) {
        const clampedTop = Math.max(
          36,
          hostSize.height - estimatedHeight - 18
        );
        positionStyle = { top: clampedTop, left, width: menuWidth };
        maxMenuHeight = Math.max(200, hostSize.height - clampedTop - 18);
      } else {
        positionStyle = { top, left, width: menuWidth };
      }
    } else {
      const bottom = Math.max(16, hostSize.height - relY + 6);
      maxMenuHeight = Math.max(180, relY - 40);
      if (maxMenuHeight < Math.min(estimatedHeight, hostSize.height - 64)) {
        const clampedTop = Math.max(
          36,
          Math.min(relY - estimatedHeight - 6, hostSize.height - estimatedHeight - 18)
        );
        positionStyle = { top: clampedTop, left, width: menuWidth };
        maxMenuHeight = Math.max(200, hostSize.height - clampedTop - 18);
      } else {
        positionStyle = { bottom, left, width: menuWidth };
      }
    }

    const scale = anim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.95, 1],
    });

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Animated.View
          style={[styles.backdrop, { opacity: anim }]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={closePopover} />
        </Animated.View>

        <Animated.View
          style={[
            styles.popoverCard,
            positionStyle,
            {
              opacity: anim,
              transform: [{ scale }],
            },
          ]}
        >
          {active.renderContent({
            close: closePopover,
            maxHeight: maxMenuHeight,
          })}
        </Animated.View>
      </View>
    );
  };

  return (
    <PopoverPortalContext.Provider value={{ openPopover, closePopover }}>
      <View ref={hostRef} onLayout={handleLayout} style={styles.host}>
        {children}
        {renderOverlay()}
      </View>
    </PopoverPortalContext.Provider>
  );
};

export function usePopoverPortal(): PopoverPortalContextValue {
  const ctx = useContext(PopoverPortalContext);
  if (!ctx) {
    throw new Error(
      'usePopoverPortal must be used within PopoverPortalProvider'
    );
  }
  return ctx;
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.18)',
  },
  popoverCard: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 14,
    overflow: 'hidden',
  },
});
