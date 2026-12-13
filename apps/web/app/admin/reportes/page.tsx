import type { Metadata } from "next"
import { AdminReportsClient } from "@/app/admin/reportes/admin-reports-client"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Reportes | Agroalva",
  robots: { index: false, follow: false },
}

export default function AdminReportsPage() {
  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#f7f2e7_0%,#eef5ea_100%)] px-6 py-10">
      <AdminReportsClient />
    </main>
  )
}
