"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "convex/react"
import { Check, EyeOff, Flag, Loader2, LogIn, PauseCircle, ShieldAlert, X } from "lucide-react"
import { api } from "../../../../app/convex/_generated/api"
import type { Id } from "../../../../app/convex/_generated/dataModel"
import { REPORT_REASON_LABELS } from "../../../../app/config/report-reasons"
import { LISTING_STATUS_LABELS, getListingStatus } from "../../../../app/config/listing-status"
import { authClient } from "@/lib/auth-client"
import { useAuthSession } from "@/hooks/use-auth-session"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})

function getErrorMessage(error: unknown) {
  if (error && typeof error === "object" && "data" in error && typeof error.data === "string") return error.data
  return "No se pudo completar la acción. Probá de nuevo."
}

function UserName({ userId }: { userId: string }) {
  const profile = useQuery(api.users.getByUserId, { userId })
  return (
    <Link href={`/profile/${userId}`} target="_blank" className="font-semibold text-foreground hover:underline">
      {profile === undefined ? "…" : profile?.displayName || "Usuario eliminado"}
    </Link>
  )
}

function ReportMeta({ reason, details, createdAt, reporter }: { reason: keyof typeof REPORT_REASON_LABELS; details?: string; createdAt: number; reporter: ReactNode }) {
  return (
    <div className="space-y-2 rounded-2xl bg-muted/50 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="destructive">{REPORT_REASON_LABELS[reason]}</Badge>
        <span className="text-muted-foreground">{dateFormatter.format(createdAt)}</span>
      </div>
      <p className="text-muted-foreground">Reportado por {reporter}</p>
      {details ? <p className="whitespace-pre-wrap text-foreground">“{details}”</p> : null}
    </div>
  )
}

function ProductReportsSection() {
  const reports = useQuery(api.productReports.listPending, { limit: 100 })
  const resolve = useMutation(api.productReports.resolve)
  const pauseProduct = useMutation(api.productReports.pauseProduct)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (reportId: string, action: () => Promise<unknown>) => {
    setBusyId(reportId)
    setError(null)
    try {
      await action()
    } catch (actionError) {
      setError(getErrorMessage(actionError))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Card className="border-border/60 bg-card/95 shadow-sm">
      <CardHeader>
        <CardTitle>Publicaciones reportadas {reports ? `(${reports.length})` : ""}</CardTitle>
        <CardDescription>
          «Pausar publicación» la saca del inicio y de las búsquedas, y marca como revisados todos sus reportes pendientes. El autor puede reactivarla.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
        {reports === undefined ? (
          <div className="flex justify-center p-8"><Loader2 className="size-5 animate-spin text-primary" /></div>
        ) : reports.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">No hay publicaciones reportadas pendientes.</p>
        ) : (
          reports.map((report) => {
            const busy = busyId === report._id
            const status = report.product ? getListingStatus(report.product.status) : null
            return (
              <article key={report._id} className="grid gap-4 rounded-3xl border border-border/60 p-4 md:grid-cols-[120px_1fr]">
                <div className="aspect-square overflow-hidden rounded-2xl bg-muted">
                  {report.product?.imageUrl ? (
                    <img src={report.product.imageUrl} alt={report.product.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Sin foto</div>
                  )}
                </div>
                <div className="space-y-3">
                  {report.product ? (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/product/${report.productId}`} target="_blank" className="text-lg font-semibold hover:underline">
                          {report.product.name}
                        </Link>
                        {status ? <Badge variant={status === "active" ? "secondary" : "outline"}>{LISTING_STATUS_LABELS[status]}</Badge> : null}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Publicada por{" "}
                        <Link href={`/profile/${report.product.authorId}`} target="_blank" className="font-semibold text-foreground hover:underline">
                          {report.product.authorName}
                        </Link>
                      </p>
                      {report.product.description ? (
                        <p className="line-clamp-3 text-sm text-muted-foreground">{report.product.description}</p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="font-semibold text-muted-foreground">La publicación fue eliminada.</p>
                  )}
                  <ReportMeta
                    reason={report.reason}
                    details={report.details}
                    createdAt={report.createdAt}
                    reporter={
                      <Link href={`/profile/${report.reportedBy}`} target="_blank" className="font-semibold text-foreground hover:underline">
                        {report.reporterName}
                      </Link>
                    }
                  />
                  <div className="flex flex-wrap gap-2">
                    {report.product && status === "active" ? (
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`¿Pausar “${report.product?.name}”?`)) return
                          void run(report._id, () => pauseProduct({ reportId: report._id }))
                        }}
                      >
                        <PauseCircle className="size-4" /> Pausar publicación
                      </Button>
                    ) : null}
                    <Button type="button" disabled={busy} onClick={() => run(report._id, () => resolve({ reportId: report._id, status: "reviewed" }))}>
                      <Check className="size-4" /> Revisado
                    </Button>
                    <Button type="button" variant="outline" disabled={busy} onClick={() => run(report._id, () => resolve({ reportId: report._id, status: "dismissed" }))}>
                      <X className="size-4" /> Descartar
                    </Button>
                    {busy ? <Loader2 className="size-4 animate-spin self-center text-primary" /> : null}
                  </div>
                </div>
              </article>
            )
          })
        )}
      </CardContent>
    </Card>
  )
}

function ReviewReportsSection() {
  const reports = useQuery(api.reviews.listPendingReports, { limit: 100 })
  const resolve = useMutation(api.reviews.resolveReport)
  const setVisibility = useMutation(api.reviews.setVisibility)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (reportId: string, action: () => Promise<unknown>) => {
    setBusyId(reportId)
    setError(null)
    try {
      await action()
    } catch (actionError) {
      setError(getErrorMessage(actionError))
    } finally {
      setBusyId(null)
    }
  }

  const hideReview = (reportId: Id<"reviewReports">, reviewId: Id<"reviews">) =>
    run(reportId, async () => {
      await setVisibility({ reviewId, status: "hidden" })
      await resolve({ reportId, status: "reviewed" })
    })

  return (
    <Card className="border-border/60 bg-card/95 shadow-sm">
      <CardHeader>
        <CardTitle>Reseñas reportadas {reports ? `(${reports.length})` : ""}</CardTitle>
        <CardDescription>
          «Ocultar reseña» la saca del perfil y del promedio del usuario calificado, y marca el reporte como revisado.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
        {reports === undefined ? (
          <div className="flex justify-center p-8"><Loader2 className="size-5 animate-spin text-primary" /></div>
        ) : reports.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">No hay reseñas reportadas pendientes.</p>
        ) : (
          reports.map((report) => {
            const busy = busyId === report._id
            return (
              <article key={report._id} className="space-y-3 rounded-3xl border border-border/60 p-4">
                {report.review ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <span>
                        <UserName userId={report.review.reviewerId} /> calificó a <UserName userId={report.review.reviewedUserId} />
                      </span>
                      <Badge variant="secondary">{"★".repeat(report.review.rating)}{"☆".repeat(Math.max(0, 5 - report.review.rating))}</Badge>
                      {report.review.status !== "published" ? <Badge variant="outline">{report.review.status === "hidden" ? "Oculta" : "Eliminada"}</Badge> : null}
                    </div>
                    <p className="whitespace-pre-wrap text-foreground">{report.review.comment}</p>
                  </div>
                ) : (
                  <p className="font-semibold text-muted-foreground">La reseña fue eliminada.</p>
                )}
                <ReportMeta
                  reason={report.reason}
                  details={report.details}
                  createdAt={report.createdAt}
                  reporter={<UserName userId={report.reportedBy} />}
                />
                <div className="flex flex-wrap gap-2">
                  {report.review?.status === "published" ? (
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm("¿Ocultar esta reseña?")) return
                        void hideReview(report._id, report.reviewId)
                      }}
                    >
                      <EyeOff className="size-4" /> Ocultar reseña
                    </Button>
                  ) : null}
                  <Button type="button" disabled={busy} onClick={() => run(report._id, () => resolve({ reportId: report._id, status: "reviewed" }))}>
                    <Check className="size-4" /> Revisado
                  </Button>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => run(report._id, () => resolve({ reportId: report._id, status: "dismissed" }))}>
                    <X className="size-4" /> Descartar
                  </Button>
                  {busy ? <Loader2 className="size-4 animate-spin self-center text-primary" /> : null}
                </div>
              </article>
            )
          })
        )}
      </CardContent>
    </Card>
  )
}

export function AdminReportsClient() {
  const { isAuthenticated, isLoading, user } = useAuthSession()
  const profile = useQuery(api.users.getMe, isAuthenticated ? {} : "skip")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [signInError, setSignInError] = useState<string | null>(null)
  const [isSigningIn, setIsSigningIn] = useState(false)
  const isAdmin = profile?.role === "admin"

  const handleSignIn = async () => {
    setSignInError(null)
    setIsSigningIn(true)
    try {
      const { error } = await authClient.signIn.email({ email: email.trim(), password })
      if (error) {
        setSignInError("No se pudo iniciar sesión con esas credenciales.")
      }
    } catch {
      setSignInError("No se pudo iniciar sesión con esas credenciales.")
    } finally {
      setIsSigningIn(false)
    }
  }

  if (isLoading || (isAuthenticated && profile === undefined)) {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center rounded-3xl border border-border/60 bg-card/90 p-16 shadow-sm">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md">
        <Card className="border-border/60 bg-card/95 shadow-lg">
          <CardHeader>
            <CardTitle className="text-2xl">Ingresar al panel de reportes</CardTitle>
            <CardDescription>Usá una cuenta con rol de administrador para revisar los reportes de publicaciones y reseñas.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="email">Correo electrónico</label>
              <Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="password">Contraseña</label>
              <Input id="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </div>
            {signInError ? <p className="text-sm text-destructive">{signInError}</p> : null}
            <Button className="w-full" onClick={handleSignIn} disabled={isSigningIn}>
              {isSigningIn ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
              Ingresar
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card className="border-amber-300/70 bg-amber-50/90 shadow-lg">
          <CardHeader>
            <div className="flex items-center gap-3 text-amber-900">
              <ShieldAlert className="size-5" />
              <CardTitle>Acceso restringido</CardTitle>
            </div>
            <CardDescription className="text-amber-900/80">
              La cuenta {user?.email ?? "actual"} no tiene rol de administrador en Convex.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <section className="rounded-[2rem] border border-emerald-950/10 bg-[radial-gradient(circle_at_top_left,rgba(27,94,32,0.16),transparent_32%),linear-gradient(135deg,rgba(255,253,248,0.96),rgba(243,247,238,0.98))] p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.24em] text-primary/80">Panel de administración</p>
        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight text-foreground">
              <Flag className="size-7 text-primary" /> Reportes pendientes
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Publicaciones y reseñas que los usuarios reportaron. Los más antiguos aparecen primero.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="ghost">
              <Link href="/admin/banners">Anuncios</Link>
            </Button>
            <Button variant="outline" onClick={() => authClient.signOut()}>
              Cerrar sesión
            </Button>
          </div>
        </div>
      </section>

      <ProductReportsSection />
      <ReviewReportsSection />
    </div>
  )
}
