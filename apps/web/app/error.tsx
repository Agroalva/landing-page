"use client";

import { startTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

type ErrorPageProps = {
    error: Error & { digest?: string };
    reset: () => void;
};

export default function ErrorPage({ error, reset }: ErrorPageProps) {
    const router = useRouter();

    useEffect(() => {
        console.error(error);
    }, [error]);

    const retry = () => {
        // Refresh re-runs server components; reset re-renders the failed segment.
        startTransition(() => {
            router.refresh();
            reset();
        });
    };

    return (
        <main className="flex min-h-[70vh] items-center justify-center bg-[#f7f6ef] px-4 py-16">
            <div className="form-section w-full max-w-md text-center">
                <div>
                    <p className="form-kicker">Agroalva</p>
                    <h1 className="form-title">Algo salió mal</h1>
                    <p className="mt-3 text-sm leading-6 text-stone-600">
                        No pudimos cargar esta página. Probá de nuevo en unos segundos.
                    </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
                    <Button
                        type="button"
                        size="lg"
                        onClick={retry}
                        className="h-12 rounded-full bg-[#1f5b3b] px-6 font-bold hover:bg-[#17472e]"
                    >
                        <RotateCcw />
                        Reintentar
                    </Button>
                    <Button
                        asChild
                        size="lg"
                        variant="outline"
                        className="h-12 rounded-full px-6 font-bold"
                    >
                        <Link href="/">Volver al inicio</Link>
                    </Button>
                </div>
                {error.digest ? (
                    <p className="text-xs text-stone-400">Código: {error.digest}</p>
                ) : null}
            </div>
        </main>
    );
}
