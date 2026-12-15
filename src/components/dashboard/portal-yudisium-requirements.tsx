"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { VERIFIER_UNITS, VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import type { PeriodRequirements, RequirementPage, StudentRequirements, VerifierRequirements } from "@/lib/yudisium-requirements";
import { RequirementList, RequirementLoadState, RequirementPager, useRequirementData } from "./requirement-controls";

export function StudentRequirementChecklist({ requirements }: { requirements: PeriodRequirements }) {
  const units = VERIFIER_UNITS.filter((unit) => requirements[unit]?.length);
  if (!units.length) return <RequirementList items={[]} />;
  return <div className="space-y-3">{units.map((unit) => <section key={unit} className="space-y-1.5">
    <h3 className="font-medium">{VERIFIER_UNIT_LABELS[unit]}</h3>
    <RequirementList items={requirements[unit] ?? []} />
  </section>)}</div>;
}

const summary = "control-focus flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-3 py-2.5 wrap-anywhere [&::-webkit-details-marker]:hidden";

export function PortalYudisiumRequirements({ role }: { role: "student" | "verifier" }) {
  const [page, setPage] = useState(1);
  const base = role === "student" ? "/api/students" : "/api/verifiers";
  const query = useRequirementData<RequirementPage<StudentRequirements | VerifierRequirements>>(`${base}/yudisium-requirements?page=${page}`);
  return <section className="max-w-3xl space-y-3">
    <h2 className="text-base font-semibold">{role === "student" ? "Persyaratan Pengajuan" : "Persyaratan per Pengajuan"}</h2>
    <RequirementLoadState {...query} />
    {query.data?.rows.length === 0 && <p className="text-muted-foreground">
      {role === "student" ? "Belum ada periode terbuka atau pengajuan tersimpan pada halaman ini." : "Belum ada pengajuan pada halaman ini."}
    </p>}
    <div className="space-y-2">{query.data?.rows.map((row) => <details key={row.id} className="group rounded-md border bg-surface">
      <summary className={summary}>
        <span className="min-w-0">
          <span className="block font-medium">{"student" in row ? row.student : row.period}</span>
          <span className="block text-xs text-muted-foreground">
            {"student" in row ? [row.nim, row.period].filter(Boolean).join(" · ") : row.submitted ? "Pengajuan tersimpan" : "Pendaftaran terbuka"}
          </span>
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
      </summary>
      <div className="border-t p-3">
        {"student" in row ? <RequirementList items={row.requirements} /> : <StudentRequirementChecklist requirements={row.requirements} />}
      </div>
    </details>)}</div>
    {query.data && <RequirementPager page={page} hasNext={query.data.hasNext} onChange={setPage} label="Halaman daftar pengajuan" />}
  </section>;
}
