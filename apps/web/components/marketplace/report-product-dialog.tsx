"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { CheckCircle2, Flag, Loader2 } from "lucide-react";
import { api, type Id } from "@/lib/convex-api";
import { useAuthSession } from "@/hooks/use-auth-session";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
    PRODUCT_REPORT_REASONS,
    REPORT_DETAILS_MAX_LENGTH,
    REPORT_REASON_LABELS,
    REPORT_THANKS_MESSAGE,
    type ProductReportReason,
} from "../../../app/config/report-reasons";

export function ReportProductButton({ productId }: { productId: string }) {
    const router = useRouter();
    const { isAuthenticated } = useAuthSession();
    const typedId = productId as Id<"products">;
    const hasReported = useQuery(api.productReports.hasReported, isAuthenticated ? { productId: typedId } : "skip");
    const reportProduct = useMutation(api.productReports.create);
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState<ProductReportReason | null>(null);
    const [details, setDetails] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState(false);

    const openDialog = () => {
        if (!isAuthenticated) {
            router.push(`/sign-in?redirect=${encodeURIComponent(`/product/${productId}`)}`);
            return;
        }
        setReason(null);
        setDetails("");
        setError(null);
        setSent(false);
        setOpen(true);
    };

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!reason) return;
        setSubmitting(true);
        setError(null);
        try {
            await reportProduct({ productId: typedId, reason, details: details.trim() || undefined });
            setSent(true);
        } catch (submitError) {
            setError(getErrorMessage(submitError));
        } finally {
            setSubmitting(false);
        }
    };

    const alreadyReported = hasReported === true && !open;

    return (
        <>
            <Button
                type="button"
                variant="ghost"
                className="h-11 w-full rounded-full text-stone-500 hover:text-red-700"
                onClick={openDialog}
                disabled={alreadyReported}
            >
                {alreadyReported ? <CheckCircle2 className="size-4 text-emerald-700" /> : <Flag className="size-4" />}
                {alreadyReported ? "Publicación reportada" : "Reportar publicación"}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-lg">
                    {sent ? (
                        <>
                            <DialogHeader>
                                <DialogTitle>Reporte enviado</DialogTitle>
                                <DialogDescription>{REPORT_THANKS_MESSAGE}</DialogDescription>
                            </DialogHeader>
                            <DialogFooter>
                                <Button type="button" className="rounded-full bg-emerald-800" onClick={() => setOpen(false)}>Listo</Button>
                            </DialogFooter>
                        </>
                    ) : (
                        <form onSubmit={submit} className="space-y-5">
                            <DialogHeader>
                                <DialogTitle>Reportar publicación</DialogTitle>
                                <DialogDescription>Contanos qué pasa con esta publicación. El equipo de Agroalva revisa cada reporte.</DialogDescription>
                            </DialogHeader>
                            <fieldset className="space-y-2">
                                <legend className="sr-only">Motivo</legend>
                                {PRODUCT_REPORT_REASONS.map((option) => (
                                    <label key={option} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${reason === option ? "border-emerald-700 bg-emerald-50 text-emerald-950" : "border-stone-200 text-stone-800 hover:bg-stone-50"}`}>
                                        <input type="radio" name="report-reason" value={option} checked={reason === option} onChange={() => setReason(option)} className="size-4 accent-emerald-800" />
                                        {REPORT_REASON_LABELS[option]}
                                    </label>
                                ))}
                            </fieldset>
                            <div className="space-y-2">
                                <label htmlFor="report-details" className="text-sm font-semibold text-stone-800">Detalle (opcional)</label>
                                <Textarea id="report-details" value={details} onChange={(event) => setDetails(event.target.value)} maxLength={REPORT_DETAILS_MAX_LENGTH} rows={3} placeholder="Agregá información que nos ayude a revisarla" />
                                <p className="text-right text-xs text-stone-400">{details.length}/{REPORT_DETAILS_MAX_LENGTH}</p>
                            </div>
                            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
                            <DialogFooter>
                                <Button type="button" variant="outline" className="rounded-full" onClick={() => setOpen(false)} disabled={submitting}>Cancelar</Button>
                                <Button type="submit" className="rounded-full bg-red-700 hover:bg-red-800" disabled={!reason || submitting}>
                                    {submitting && <Loader2 className="size-4 animate-spin" />} Enviar reporte
                                </Button>
                            </DialogFooter>
                        </form>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}

function getErrorMessage(error: unknown) {
    if (error && typeof error === "object" && "data" in error && typeof error.data === "string") return error.data;
    return "No se pudo enviar el reporte. Probá de nuevo.";
}
