import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Bottom padding that fixed bottom bars (publish, save, contact) used before. */
export const BOTTOM_BAR_PADDING = 28;

/**
 * Height of the Android system navigation bar (3 buttons or gesture handle),
 * or 0 on iOS.
 *
 * With targetSdk 36, Android 16 always draws the app edge to edge, so the
 * system bar sits on top of anything anchored to the bottom of the screen.
 * `edgeToEdgeEnabled: false` in app.json still applies on Android 15 and
 * earlier, where this inset is 0, so those devices keep today's layout.
 * iOS keeps its hand-tuned values, so it gets 0 here too.
 */
export function useAndroidBottomInset(): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === "android" ? insets.bottom : 0;
}

/**
 * Bottom padding for a fixed bottom bar: the usual 28, or enough to keep the
 * buttons 16 above the Android system bar when that is taller.
 */
export function getBottomBarPadding(androidBottomInset: number): number {
  return Math.max(BOTTOM_BAR_PADDING, 16 + androidBottomInset);
}
