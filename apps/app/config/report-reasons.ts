// Reasons a user can pick when reporting a listing (see convex/schema/productReports.ts).
// Review reports use the same list without "fraud".
export const PRODUCT_REPORT_REASONS = [
  "fraud",
  "spam",
  "false_information",
  "inappropriate",
  "harassment",
  "other",
] as const;

export type ProductReportReason = (typeof PRODUCT_REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ProductReportReason, string> = {
  fraud: "Estafa o fraude",
  spam: "Spam o publicación repetida",
  false_information: "Información falsa o engañosa",
  inappropriate: "Contenido inapropiado",
  harassment: "Acoso u ofensas",
  other: "Otro motivo",
};

export const REPORT_DETAILS_MAX_LENGTH = 500;

export const REPORT_THANKS_MESSAGE = "Gracias, el equipo de Agroalva lo va a revisar.";
