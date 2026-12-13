import React from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { useAuthSession } from "@/hooks/use-session";
import { ConvexImage } from "@/components/ConvexImage";

export default function BlockedUsersScreen() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuthSession();
  const blockedUsers = useQuery(api.userBlocks.listMine, isAuthenticated ? {} : "skip");
  const unblockUser = useMutation(api.userBlocks.unblock);

  const confirmUnblock = (userId: string, displayName: string) => {
    Alert.alert("Desbloquear usuario", `¿Desbloquear a ${displayName}?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Desbloquear",
        onPress: async () => {
          try {
            await unblockUser({ userId });
          } catch (error: any) {
            Alert.alert("Error", typeof error?.data === "string" ? error.data : "No se pudo desbloquear");
          }
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2E7D32" />
        </View>
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#212121" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Usuarios bloqueados</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.description}>
          Los usuarios bloqueados no pueden enviarte mensajes y sus publicaciones no aparecen en tus búsquedas.
        </Text>

        {blockedUsers === undefined ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color="#2E7D32" />
          </View>
        ) : blockedUsers.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="checkmark-circle-outline" size={44} color="#BDBDBD" />
            <Text style={styles.emptyText}>No bloqueaste a ningún usuario</Text>
          </View>
        ) : (
          blockedUsers.map((blockedUser) => (
            <View key={blockedUser.userId} style={styles.row}>
              <View style={styles.rowLeft}>
                {blockedUser.avatarId ? (
                  <ConvexImage
                    storageId={blockedUser.avatarId}
                    style={styles.avatar}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.avatar}>
                    <Ionicons name="person" size={20} color="#9E9E9E" />
                  </View>
                )}
                <Text style={styles.name} numberOfLines={1}>
                  {blockedUser.displayName}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.unblockButton}
                onPress={() => confirmUnblock(blockedUser.userId, blockedUser.displayName)}
                accessibilityRole="button"
              >
                <Text style={styles.unblockText}>Desbloquear</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#212121",
  },
  backButton: {
    padding: 4,
  },
  placeholder: {
    width: 32,
  },
  content: {
    padding: 16,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    color: "#757575",
    marginBottom: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 40,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 40,
    gap: 8,
  },
  emptyText: {
    fontSize: 15,
    color: "#757575",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    padding: 14,
    borderRadius: 16,
    marginBottom: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  rowLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#EEEEEE",
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    color: "#212121",
  },
  unblockButton: {
    borderWidth: 1,
    borderColor: "#2E7D32",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  unblockText: {
    color: "#2E7D32",
    fontSize: 14,
    fontWeight: "600",
  },
});
