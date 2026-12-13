import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import {
  PRODUCT_REPORT_REASONS,
  REPORT_DETAILS_MAX_LENGTH,
  REPORT_REASON_LABELS,
  REPORT_THANKS_MESSAGE,
  type ProductReportReason,
} from "../config/report-reasons";

interface ReportProductModalProps {
  productId: Id<"products">;
  visible: boolean;
  onClose: () => void;
}

export function ReportProductModal({ productId, visible, onClose }: ReportProductModalProps) {
  const reportProduct = useMutation(api.productReports.create);
  const [reason, setReason] = useState<ProductReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason(null);
      setDetails("");
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (!reason || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await reportProduct({
        productId,
        reason,
        details: details.trim() || undefined,
      });
      onClose();
      Alert.alert("Reporte enviado", REPORT_THANKS_MESSAGE);
    } catch (error: any) {
      Alert.alert(
        "Error",
        typeof error?.data === "string" ? error.data : "No se pudo enviar el reporte"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Cerrar"
        />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.title}>Reportar publicación</Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={24} color="#212121" />
            </TouchableOpacity>
          </View>
          <Text style={styles.subtitle}>
            Contanos qué pasa con esta publicación. El equipo de Agroalva revisa cada reporte.
          </Text>

          <ScrollView keyboardShouldPersistTaps="handled" style={styles.body}>
            {PRODUCT_REPORT_REASONS.map((option) => {
              const selected = option === reason;
              return (
                <TouchableOpacity
                  key={option}
                  style={[styles.option, selected && styles.optionSelected]}
                  onPress={() => setReason(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Ionicons
                    name={selected ? "radio-button-on" : "radio-button-off"}
                    size={20}
                    color={selected ? "#2E7D32" : "#9E9E9E"}
                  />
                  <Text style={styles.optionText}>{REPORT_REASON_LABELS[option]}</Text>
                </TouchableOpacity>
              );
            })}

            <Text style={styles.detailsLabel}>Detalle (opcional)</Text>
            <TextInput
              style={styles.detailsInput}
              value={details}
              onChangeText={setDetails}
              placeholder="Agrega información que nos ayude a revisarla"
              placeholderTextColor="#9E9E9E"
              multiline
              maxLength={REPORT_DETAILS_MAX_LENGTH}
              textAlignVertical="top"
            />
            <Text style={styles.counter}>
              {details.length}/{REPORT_DETAILS_MAX_LENGTH}
            </Text>
          </ScrollView>

          <TouchableOpacity
            style={[styles.submitButton, (!reason || isSubmitting) && styles.submitButtonDisabled]}
            onPress={handleSubmit}
            disabled={!reason || isSubmitting}
            accessibilityRole="button"
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>Enviar reporte</Text>
            )}
          </TouchableOpacity>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  sheet: {
    maxHeight: "90%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#212121",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: "#757575",
    marginTop: 6,
    marginBottom: 12,
  },
  body: {
    flexGrow: 0,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EEEEEE",
    marginBottom: 8,
  },
  optionSelected: {
    borderColor: "#2E7D32",
    backgroundColor: "#F1F8E9",
  },
  optionText: {
    fontSize: 15,
    color: "#212121",
  },
  detailsLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#424242",
    marginTop: 8,
    marginBottom: 6,
  },
  detailsInput: {
    minHeight: 90,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: "#212121",
  },
  counter: {
    alignSelf: "flex-end",
    fontSize: 12,
    color: "#9E9E9E",
    marginTop: 4,
  },
  submitButton: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#C62828",
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 12,
  },
  submitButtonDisabled: {
    backgroundColor: "#E0E0E0",
  },
  submitText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
});
