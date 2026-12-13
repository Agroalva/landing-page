"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/lib/convex-api";
import { Button } from "@/components/ui/button";

export function BlockedUsersList() {
    const blockedUsers = useQuery(api.userBlocks.listMine, {});
    const unblockUser = useMutation(api.userBlocks.unblock);
    const [busyUserId, setBusyUserId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const unblock = async (userId: string, displayName: string) => {
        if (!window.confirm(`¿Desbloquear a ${displayName}?`)) return;
        setBusyUserId(userId);
        setError(null);
        try {
            await unblockUser({ userId });
        } catch (unblockError) {
            setError(unblockError && typeof unblockError === "object" && "data" in unblockError && typeof unblockError.data === "string" ? unblockError.data : "No se pudo desbloquear. Probá de nuevo.");
        } finally {
            setBusyUserId(null);
        }
    };

    return (
        <section id="usuarios-bloqueados" className="mt-12 rounded-[2rem] border border-emerald-950/10 bg-white p-6 shadow-sm">
            <h2 className="text-2xl font-black text-stone-950">Usuarios bloqueados</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">Los usuarios bloqueados no pueden enviarte mensajes y sus publicaciones no aparecen en tus búsquedas.</p>
            {blockedUsers === undefined ? (
                <div className="mt-5 h-16 animate-pulse rounded-2xl bg-stone-100" />
            ) : blockedUsers.length === 0 ? (
                <p className="mt-5 rounded-2xl border border-dashed p-6 text-center text-sm text-stone-500">No bloqueaste a ningún usuario.</p>
            ) : (
                <ul className="mt-5 divide-y">
                    {blockedUsers.map((blockedUser) => (
                        <li key={blockedUser.userId} className="flex items-center justify-between gap-4 py-3">
                            <Link href={`/profile/${blockedUser.userId}`} className="flex min-w-0 items-center gap-3 font-bold text-stone-900 hover:text-emerald-800">
                                {blockedUser.avatarUrl ? (
                                    <Image src={blockedUser.avatarUrl} alt={blockedUser.displayName} width={40} height={40} className="size-10 rounded-full object-cover" unoptimized />
                                ) : (
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-black text-emerald-800">{blockedUser.displayName.charAt(0)}</span>
                                )}
                                <span className="truncate">{blockedUser.displayName}</span>
                            </Link>
                            <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={busyUserId === blockedUser.userId} onClick={() => unblock(blockedUser.userId, blockedUser.displayName)}>
                                Desbloquear
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
        </section>
    );
}
