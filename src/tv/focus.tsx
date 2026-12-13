import React from 'react';
import {
  Animated, Dimensions, Pressable, StyleSheet, Text, TVFocusGuideView, View,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { C, u } from './ui';
import { nativeTap, hasNativeTap } from './native-input';
import { useBackHandler } from './nav';
import { RemoteKeysBridge, hasNativeKeys, useKeyCapture, useRemoteKeys } from './keys';

/**
 * Where the viewer last was on each screen, so coming back from a title page puts the focus ring back on the
 * same poster instead of jumping to the top-left.
 */
const memory: Record<string, string> = {};
export const rememberFocus = (scope: string, id: string) => { memory[scope] = id; };
export const recalledFocus = (scope: string): string | undefined => memory[scope];

/** The element that had the focus ring just before the cursor took over, so it can be given back. */
let lastFocused: { current: any } | null = null;

type Props = {
  children: React.ReactNode | ((focused: boolean) => React.ReactNode);
  onPress?: () => void;
  onLongPress?: () => void;
  onFocus?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Style for the wrapper that does the growing (rarely needed). */
  outerStyle?: StyleProp<ViewStyle>;
  focusedStyle?: StyleProp<ViewStyle>;
  /** Ask the TV to put the focus ring here (on mount, and when this turns true). */
  preferred?: boolean;
  /** Only the first of these is honoured by "preferred" at mount; set false to skip the later nudge. */
  nudge?: boolean;
  scope?: string;
  fid?: string;
  /** How much to grow when focused (1 = not at all). */
  grow?: number;
  disabled?: boolean;
};

/** The one building block for everything you can select with the remote. */
export function Focusable({
  children, onPress, onLongPress, onFocus, style, outerStyle, focusedStyle, preferred, nudge = true,
  scope, fid, grow = 1.06, disabled,
}: Props) {
  const [focused, setFocused] = React.useState(false);
  const scale = React.useRef(new Animated.Value(1)).current;
  const ref = React.useRef<any>(null);

  React.useEffect(() => {
    Animated.timing(scale, { toValue: focused ? grow : 1, duration: 120, useNativeDriver: true }).start();
  }, [focused, grow, scale]);

  // hasTVPreferredFocus only works when the view appears; this nudge covers "it was already on screen".
  // Callers must only set `preferred` for a short moment (never follow the user's focus with it), otherwise
  // the nudge pulls focus back to a place the user has already left.
  React.useEffect(() => {
    if (!preferred || !nudge) return;
    const t = setTimeout(() => {
      try { ref.current?.requestTVFocus?.(); } catch { /* older builds: the prop alone has to do */ }
    }, 90);
    return () => clearTimeout(t);
  }, [preferred, nudge]);

  return (
    <Animated.View style={[outerStyle, { transform: [{ scale }], zIndex: focused ? 20 : 0 }]}>
      <Pressable
        ref={ref}
        collapsable={false}
        focusable={!disabled}
        hasTVPreferredFocus={!!preferred}
        onPress={onPress}
        onLongPress={onLongPress}
        onFocus={() => {
          setFocused(true);
          lastFocused = ref;
          if (scope && fid) rememberFocus(scope, fid);
          onFocus?.();
        }}
        onBlur={() => setFocused(false)}
        style={[style, focused && (focusedStyle ?? { borderColor: C.accent.primary })]}
      >
        {typeof children === 'function' ? children(focused) : children}
      </Pressable>
    </Animated.View>
  );
}

// ------------------------------------------------------------------------------------------------
// Cursor: press MENU (the ≡ key) anywhere, or choose "Cursor" in Settings / the player menu.
// Arrows move the dot, OK sends a real tap at that spot, Back switches the cursor off.
// ------------------------------------------------------------------------------------------------
type CursorCtx = { enabled: boolean; setEnabled: (v: boolean) => void };
const CursorContext = React.createContext<CursorCtx>({ enabled: false, setEnabled: () => {} });
export const useTvCursor = () => React.useContext(CursorContext);

let cursorOn = false;
/** Synchronous answer for key handlers (React state would lag a render behind). */
export const isCursorOn = () => cursorOn;

/** Optional extra: screens can say how to click when the native tap is missing (e.g. the player's script). */
let fallbackTap: ((fx: number, fy: number) => void) | null = null;
export const setCursorFallback = (fn: ((fx: number, fy: number) => void) | null) => { fallbackTap = fn; };

export function TvCursorProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = React.useState(false);
  const [pos, setPos] = React.useState({ x: 0.5, y: 0.5 });
  const posRef = React.useRef(pos);
  posRef.current = pos;
  const streak = React.useRef({ at: 0, n: 0 });
  const ripple = React.useRef(new Animated.Value(0)).current;
  const [rippleAt, setRippleAt] = React.useState(pos);

  const setEnabled = React.useCallback((v: boolean) => {
    cursorOn = v;
    setEnabledState(v);
    if (!v) {
      // give the focus ring back to whatever had it
      setTimeout(() => { try { lastFocused?.current?.requestTVFocus?.(); } catch { /* ignore */ } }, 120);
    }
  }, []);

  const click = React.useCallback(async () => {
    const { x, y } = posRef.current;
    setRippleAt({ x, y });
    ripple.setValue(0);
    Animated.timing(ripple, { toValue: 1, duration: 420, useNativeDriver: true }).start();
    const ok = hasNativeTap() ? await nativeTap(x, y) : false;
    if (!ok) fallbackTap?.(x, y);
  }, [ripple]);

  useBackHandler(() => {
    if (!cursorOn) return false;
    setEnabled(false);
    return true;
  }, true);

  // While the cursor is on, arrows and OK belong to it (swallowed at the window, so no focus ring wandering).
  useKeyCapture(enabled, ['up', 'down', 'left', 'right', 'select']);

  useRemoteKeys((key) => {
    if (key === 'menu') { setEnabled(!cursorOn); return; }
    if (!cursorOn) return;
    if (key === 'select' || key === 'longSelect') { if (key === 'select') void click(); return; }
    if (key === 'left' || key === 'right' || key === 'up' || key === 'down') {
      const now = Date.now();
      const s = streak.current;
      s.n = now - s.at < 220 ? Math.min(s.n + 1, 24) : 0;
      s.at = now;
      // Starts slow for precision, speeds up while the key is held.
      const dx = 0.007 + s.n * 0.0022;
      const dy = dx * 1.78;
      setPos((p) => ({
        x: Math.max(0.004, Math.min(0.996, p.x + (key === 'left' ? -dx : key === 'right' ? dx : 0))),
        y: Math.max(0.006, Math.min(0.994, p.y + (key === 'up' ? -dy : key === 'down' ? dy : 0))),
      }));
    }
  });

  const value = React.useMemo(() => ({ enabled, setEnabled }), [enabled, setEnabled]);
  const { width, height } = Dimensions.get('window');

  return (
    <CursorContext.Provider value={value}>
      <View style={styles.fill}>
        <RemoteKeysBridge />
        {children}
        {enabled ? (
          <TVFocusGuideView style={StyleSheet.absoluteFill} pointerEvents="box-none" trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
            {!hasNativeKeys() ? (
              // No native key hook in this build: a tiny focusable holds the remote and OK becomes the tap.
              <Pressable
                focusable
                hasTVPreferredFocus
                onPress={() => void click()}
                style={styles.sink}
                ref={(r: any) => { setTimeout(() => { try { r?.requestTVFocus?.(); } catch { /* ignore */ } }, 60); }}
              />
            ) : null}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Animated.View
                style={[
                  styles.ripple,
                  {
                    left: rippleAt.x * width - u(30), top: rippleAt.y * height - u(30),
                    opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
                    transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.6] }) }],
                  },
                ]}
              />
              <View style={[styles.cursor, { left: pos.x * width - u(13), top: pos.y * height - u(13) }]}>
                <View style={styles.cursorDot} />
              </View>
              <View style={styles.hint}>
                <Text style={styles.hintText}>CURSOR  ·  arrows move  ·  OK taps  ·  Back or Menu turns it off</Text>
              </View>
            </View>
          </TVFocusGuideView>
        ) : null}
      </View>
    </CursorContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sink: { position: 'absolute', left: 0, top: 0, width: 2, height: 2, opacity: 0.01 },
  cursor: {
    position: 'absolute', width: u(26), height: u(26), borderRadius: u(13), borderWidth: u(3), borderColor: '#fff',
    backgroundColor: 'rgba(229,184,105,0.55)', alignItems: 'center', justifyContent: 'center',
  },
  cursorDot: { width: u(6), height: u(6), borderRadius: u(3), backgroundColor: '#fff' },
  ripple: { position: 'absolute', width: u(60), height: u(60), borderRadius: u(30), borderWidth: u(3), borderColor: C.accent.primary },
  hint: {
    position: 'absolute', bottom: u(18), alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.78)',
    borderRadius: u(18), paddingHorizontal: u(16), paddingVertical: u(7),
  },
  hintText: { color: '#fff', fontSize: u(12), fontWeight: '700' },
});
