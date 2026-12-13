import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalQuery } from "./_generated/server";
import { resend } from "./emails";
import { REPORT_REASON_LABELS } from "../config/report-reasons";

const DIGEST_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_LISTED_REPORTS = 10;
const MAX_COUNTED_PENDING = 1000;
const DEFAULT_WEB_URL = "https://www.agroalva.com.ar";

const digestReportValidator = v.object({
    kind: v.union(v.literal("product"), v.literal("review")),
    title: v.string(),
    reason: v.string(),
    createdAt: v.number(),
});

// Pending reports created since `since`, plus the total still pending.
export const collect = internalQuery({
    args: { since: v.number() },
    returns: v.object({
        newProductReports: v.number(),
        newReviewReports: v.number(),
        totalPending: v.number(),
        latest: v.array(digestReportValidator),
    }),
    handler: async (ctx, args) => {
        const [newProductReports, newReviewReports, pendingProducts, pendingReviews] = await Promise.all([
            ctx.db
                .query("productReports")
                .withIndex("by_status_createdAt", (q) =>
                    q.eq("status", "pending").gte("createdAt", args.since),
                )
                .order("desc")
                .take(MAX_COUNTED_PENDING),
            ctx.db
                .query("reviewReports")
                .withIndex("by_status_createdAt", (q) =>
                    q.eq("status", "pending").gte("createdAt", args.since),
                )
                .order("desc")
                .take(MAX_COUNTED_PENDING),
            ctx.db
                .query("productReports")
                .withIndex("by_status_createdAt", (q) => q.eq("status", "pending"))
                .take(MAX_COUNTED_PENDING),
            ctx.db
                .query("reviewReports")
                .withIndex("by_status_createdAt", (q) => q.eq("status", "pending"))
                .take(MAX_COUNTED_PENDING),
        ]);

        const latestProducts = await Promise.all(
            newProductReports.slice(0, MAX_LISTED_REPORTS).map(async (report) => {
                const product = await ctx.db.get(report.productId);
                return {
                    kind: "product" as const,
                    title: product ? `Publicación: ${product.name}` : "Publicación eliminada",
                    reason: REPORT_REASON_LABELS[report.reason],
                    createdAt: report.createdAt,
                };
            }),
        );
        const latestReviews = newReviewReports.slice(0, MAX_LISTED_REPORTS).map((report) => ({
            kind: "review" as const,
            title: "Reseña",
            reason: REPORT_REASON_LABELS[report.reason],
            createdAt: report.createdAt,
        }));

        return {
            newProductReports: newProductReports.length,
            newReviewReports: newReviewReports.length,
            totalPending: pendingProducts.length + pendingReviews.length,
            latest: [...latestProducts, ...latestReviews]
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, MAX_LISTED_REPORTS),
        };
    },
});

function escapeHtml(value: string) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function parseRecipients(value: string | undefined) {
    return (value ?? "")
        .split(",")
        .map((email) => email.trim())
        .filter((email) => email.includes("@"));
}

/**
 * Daily cron: emails the moderation team a summary of reports received in the
 * last 24 hours. Does nothing when REPORTS_DIGEST_EMAIL is not set (it accepts
 * a comma-separated list) or when there are no new pending reports.
 */
export const sendDailyDigest = internalAction({
    args: {},
    returns: v.null(),
    handler: async (ctx) => {
        const recipients = parseRecipients(process.env.REPORTS_DIGEST_EMAIL);
        if (recipients.length === 0) {
            console.log("REPORTS_DIGEST_EMAIL is not set; skipping the reports digest");
            return null;
        }

        const digest = await ctx.runQuery(internal.reportsDigest.collect, {
            since: Date.now() - DIGEST_WINDOW_MS,
        });
        const newReports = digest.newProductReports + digest.newReviewReports;
        if (newReports === 0) {
            return null;
        }

        const webUrl = (process.env.WEB_SITE_URL?.trim() || DEFAULT_WEB_URL).replace(/\/$/, "");
        const panelUrl = `${webUrl}/admin/reportes`;
        const from = process.env.RESEND_FROM_EMAIL || "Agroalva <no-reply@agroalva.com.ar>";
        const items = digest.latest
            .map((item) =>
                `<li>${escapeHtml(item.title)} · ${escapeHtml(item.reason)}</li>`,
            )
            .join("");

        const subject = newReports === 1
            ? "Agroalva: 1 reporte nuevo para revisar"
            : `Agroalva: ${newReports} reportes nuevos para revisar`;
        const html = `
                <p>Hola,</p>
                <p>En las últimas 24 horas entraron reportes nuevos en Agroalva:</p>
                <ul>
                    <li>Publicaciones: ${digest.newProductReports}</li>
                    <li>Reseñas: ${digest.newReviewReports}</li>
                </ul>
                <p>Reportes pendientes en total: ${digest.totalPending}.</p>
                ${items ? `<p>Últimos reportes:</p><ul>${items}</ul>` : ""}
                <p><a href="${escapeHtml(panelUrl)}">Revisar en el panel de reportes</a></p>
            `;

        // The Resend component takes one recipient per email.
        for (const to of recipients) {
            await resend.sendEmail(ctx, { from, to, subject, html });
        }

        return null;
    },
});
