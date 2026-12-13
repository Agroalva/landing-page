import { Stack, type ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import ConvexClientProvider from "../components/ConvexClientProvider";
import { useNotifications } from "../hooks/use-notifications";
import { useAuthSession } from "../hooks/use-session";
import LoadingScreen from "../components/LoadingScreen";
import { initializeMetaEvents } from "@/lib/meta-events";

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

// Shown by expo-router when a screen throws while rendering. `retry` re-renders
// the failed route without restarting the app.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error("Unhandled screen error:", error);
    // The error can happen before the splash screen is hidden.
    SplashScreen.hideAsync().catch(() => {});
  }, [error]);

  return (
    <View style={errorStyles.container}>
      <StatusBar style="dark" />
      <Text style={errorStyles.title}>Algo salió mal</Text>
      <Text style={errorStyles.message}>
        No pudimos mostrar esta pantalla. Probá de nuevo en unos segundos.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          retry().catch((retryError) => {
            console.warn("Retry after screen error failed:", retryError);
          });
        }}
        style={({ pressed }) => [errorStyles.button, pressed && errorStyles.buttonPressed]}
      >
        <Text style={errorStyles.buttonText}>Reintentar</Text>
      </Pressable>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    backgroundColor: "#ffffff",
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: "#1f1a14",
    textAlign: "center",
  },
  message: {
    marginTop: 12,
    fontSize: 16,
    lineHeight: 22,
    color: "#666666",
    textAlign: "center",
  },
  button: {
    marginTop: 28,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: "#2E7D32",
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
  },
});

function NotificationInitializer() {
  useNotifications();
  return null;
}

function AppContent() {
  const { user, isLoading: isAuthLoading } = useAuthSession();
  const [appIsReady, setAppIsReady] = useState(false);
  const hasHiddenSplashRef = useRef(false);

  const isLoading = isAuthLoading;
  const userId = user?.id || user?.userId || null;

  useEffect(() => {
    if (isAuthLoading || !appIsReady) {
      return;
    }

    initializeMetaEvents(userId);
  }, [appIsReady, isAuthLoading, userId]);

  const markAppReady = useCallback(async () => {
    if (hasHiddenSplashRef.current) {
      return;
    }

    hasHiddenSplashRef.current = true;
    setAppIsReady(true);
    await SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const prepare = async () => {
      try {
        if (!isLoading) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          if (!cancelled) {
            await markAppReady();
          }
        }
      } catch (e) {
        console.warn(e);
        if (!cancelled) {
          await markAppReady();
        }
      }
    };

    prepare();

    return () => {
      cancelled = true;
    };
  }, [isLoading, markAppReady]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      markAppReady().catch((error) => {
        console.warn("Failed to hide splash screen after timeout:", error);
      });
    }, 2500);

    return () => clearTimeout(timeoutId);
  }, [markAppReady]);

  // Show loading screen only after splash screen is hidden (if still loading)
  // While splash screen is visible, we don't render anything (splash screen handles it)
  if (!appIsReady) {
    return null; // Let the native splash screen show
  }

  // If still loading after splash screen is hidden, show our loading screen
  if (isLoading) {
    return <LoadingScreen />;
  }

  return (
    <>
      <NotificationInitializer />
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="product/[id]" options={{ presentation: "card" }} />
        <Stack.Screen name="product-stats/[id]" options={{ presentation: "card" }} />
        <Stack.Screen name="user-profile/[userId]" options={{ presentation: "card" }} />
        <Stack.Screen name="review/[userId]" options={{ presentation: "modal" }} />
        <Stack.Screen name="create-post" options={{ presentation: "modal" }} />
        <Stack.Screen name="new-message" options={{ presentation: "card" }} />
        <Stack.Screen name="chat/[id]" options={{ presentation: "card" }} />
        <Stack.Screen name="notifications" options={{ presentation: "card" }} />
        <Stack.Screen name="saved-searches" options={{ presentation: "card" }} />
        <Stack.Screen name="blocked-users" options={{ presentation: "card" }} />
        <Stack.Screen name="field-pulse" options={{ presentation: "card" }} />
        <Stack.Screen name="edit-profile" options={{ presentation: "modal" }} />
        <Stack.Screen name="edit-product/[id]" options={{ presentation: "modal" }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ConvexClientProvider>
      <AppContent />
    </ConvexClientProvider>
  );
}
