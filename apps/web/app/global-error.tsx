"use client";

import { GeistSans } from "geist/font/sans";
import ErrorPage from "./error";
import "./globals.css";

type GlobalErrorProps = {
    error: Error & { digest?: string };
    reset: () => void;
};

// Replaces the root layout when it fails, so it must render its own <html> and <body>.
export default function GlobalError({ error, reset }: GlobalErrorProps) {
    return (
        <html lang="es">
            <head>
                <title>Algo salió mal - Agroalva</title>
            </head>
            <body className={`font-sans ${GeistSans.variable}`}>
                <ErrorPage error={error} reset={reset} />
            </body>
        </html>
    );
}
