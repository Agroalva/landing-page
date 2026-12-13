import { defineTable } from "convex/server";
import { v } from "convex/values";

// Same reasons as review reports, plus "fraud" (scams are the most likely
// problem in a marketplace).
export const productReportReasonValidator = v.union(
    v.literal("spam"),
    v.literal("harassment"),
    v.literal("inappropriate"),
    v.literal("false_information"),
    v.literal("fraud"),
    v.literal("other"),
);

export const reportStatusValidator = v.union(
    v.literal("pending"),
    v.literal("reviewed"),
    v.literal("dismissed"),
);

export const productReportsTable = defineTable({
    productId: v.id("products"),
    reportedBy: v.string(),
    reason: productReportReasonValidator,
    details: v.optional(v.string()),
    status: reportStatusValidator,
    createdAt: v.number(),
    updatedAt: v.number(),
})
    .index("by_productId", ["productId"])
    .index("by_productId_reportedBy", ["productId", "reportedBy"])
    .index("by_reportedBy", ["reportedBy"])
    .index("by_status_createdAt", ["status", "createdAt"]);
