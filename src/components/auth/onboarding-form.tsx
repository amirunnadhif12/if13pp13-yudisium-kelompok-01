"use client";

import { Select } from "@animate-ui/react/primitives/base-ui/select";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthField, useInvalidFieldFocus } from "@/components/auth/auth-field";
import { useAuth } from "@/components/auth/auth-provider";
import { LogoutButton } from "@/components/auth/logout-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { fetchStudyPrograms } from "@/lib/auth-client";
import { studentNimFormatError, studentNimProgramError } from "@/lib/student-nim";
import type { StudyProgramOption } from "@/lib/study-programs";
import { resolveSafeNextPath, type CurrentUser } from "@/lib/auth-types";

interface FieldErrors {
  name?: string;
  nim?: string;
  studyProgramCode?: string;
}

export function OnboardingForm() {
  const router = useRouter();
  const { user, setAuthenticatedUser, clearAuth, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [nim, setNim] = useState("");
  const [studyProgramCode, setStudyProgramCode] = useState("");
  const [studyPrograms, setStudyPrograms] = useState<StudyProgramOption[]>([]);
  const [isLoadingPrograms, setIsLoadingPrograms] = useState(true);
  const [programsError, setProgramsError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [profileAlreadyCompleted, setProfileAlreadyCompleted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [programAttempt, setProgramAttempt] = useState(0);
  const { formRef, requestInvalidFocus } = useInvalidFieldFocus(fieldErrors);
  const notify = useToast();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (controller.signal.aborted) return;
      try {
        const options = await fetchStudyPrograms(controller.signal);
        if (controller.signal.aborted) return;
        setStudyPrograms(options);
        setProgramsError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          setProgramsError(error instanceof Error ? error.message : "Gagal memuat daftar Program Studi.");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingPrograms(false);
      }
    }
    queueMicrotask(() => void load());
    return () => controller.abort();
  }, [programAttempt]);

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();

    if (!trimmedName) {
      errors.name = "Nama lengkap wajib diisi.";
    } else if (trimmedName.length > 120) {
      errors.name = "Nama lengkap maksimal 120 karakter.";
    }

    if (!studyProgramCode) {
      errors.studyProgramCode = "Silakan pilih Program Studi Anda.";
    } else if (!studyPrograms.some((program) => program.code === studyProgramCode)) {
      errors.studyProgramCode = "Program Studi tidak lagi tersedia. Pilih kembali.";
    }

    const nimError = studentNimFormatError(nim) ?? studentNimProgramError(nim, studyProgramCode);
    if (nimError) errors.nim = nimError;

    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileAlreadyCompleted || isSubmitting || isLoadingPrograms || !studyPrograms.length) return;
    setFormError(null);

    const errors = validate();
    requestInvalidFocus();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/students/me/profile", {
        method: "PUT",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name.trim(),
          nim,
          studyProgramCode,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const code: string | undefined = payload?.error?.code;
        if (code === "NIM_ALREADY_USED") {
          requestInvalidFocus();
          setFieldErrors((prev) => ({
            ...prev,
            nim: "NIM ini sudah digunakan oleh akun Mahasiswa lain.",
          }));
          setFormError(
            "NIM sudah terdaftar pada akun lain. Periksa kembali NIM Anda atau hubungi admin akademik."
          );
        } else if (code === "PROFILE_ALREADY_COMPLETED") {
          setProfileAlreadyCompleted(true);
          setFormError("Profil sudah dilengkapi di tab lain. Perubahan dari tab ini tidak disimpan.");
          setIsSubmitting(false);
          return;
        } else if (
          code === "VALIDATION_ERROR" &&
          Array.isArray(payload?.error?.fields)
        ) {
          const nextErrors: FieldErrors = {};
          for (const item of payload.error.fields) {
            if (item.field === "name") nextErrors.name = item.message;
            if (item.field === "nim") nextErrors.nim = item.message;
            if (item.field === "studyProgramCode") {
              nextErrors.studyProgramCode = item.message;
            }
          }
          requestInvalidFocus();
          setFieldErrors(nextErrors);
          setFormError(
            payload.error.message || "Data profil tidak valid. Periksa kembali."
          );
        } else if (response.status === 401) {
          clearAuth();
          router.replace("/sign-in");
          return;
        } else {
          setFormError(
            payload?.error?.message ||
              "Gagal menyimpan profil Mahasiswa. Silakan coba lagi."
          );
        }
        setIsSubmitting(false);
        return;
      }

      const updatedUser: CurrentUser | undefined = payload?.data;
      if (!updatedUser?.profileComplete) {
        setFormError("Penyimpanan profil belum dapat dikonfirmasi. Coba lagi.");
        setIsSubmitting(false);
        return;
      }
      const nextPath = updatedUser.nextPath || resolveSafeNextPath(updatedUser);
      setAuthenticatedUser({ ...updatedUser, nextPath });
      notify({ variant: "success", title: "Profil tersimpan." });
      router.replace(nextPath);
    } catch {
      setFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi."
      );
      setIsSubmitting(false);
    }
  }

  const locked = isSubmitting || profileAlreadyCompleted;
  const programChoices = studyPrograms.map(({ code, name }) => ({
    value: code,
    name,
    label: name === code ? code : `${name} (${code})`,
  }));

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-[1.75rem]/9 font-[650] tracking-[-0.02em]">Lengkapi profil Mahasiswa</h1>
        <p className="text-muted-foreground">Isi data akademik untuk mengakses Portal Mahasiswa.</p>
      </div>
      {formError && <AuthAlert variant={profileAlreadyCompleted ? "warning" : "error"} role="alert">{formError}</AuthAlert>}

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-4">
        <AuthField
          id="onboarding-name" name="name" label="Nama lengkap" autoComplete="name"
          value={name} disabled={locked} error={fieldErrors.name}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setFieldErrors((current) => ({ ...current, name: undefined }));
          }}
        />
        <div className="grid gap-2">
          <AuthField
            id="onboarding-nim" name="nim" label="Nomor Induk Mahasiswa (NIM)" className="font-mono"
            value={nim} disabled={locked} error={fieldErrors.nim}
            type="text" inputMode="numeric" spellCheck={false} aria-describedby="onboarding-nim-hint"
            onChange={(event) => {
              const digits = event.currentTarget.value.replace(/[^0-9]/g, "");
              if (digits === nim) return;
              setNim(digits);
              setFieldErrors((current) => ({ ...current, nim: undefined }));
            }}
          />
          <p id="onboarding-nim-hint" className="text-sm text-muted-foreground">Masukkan 10 digit NIM sesuai Program Studi Anda.</p>
        </div>
        <div className="grid gap-2">
          <Label id="onboarding-prodi-label" htmlFor="onboarding-prodi">Program Studi</Label>
          {isLoadingPrograms ? (
            <>
              <Skeleton aria-hidden className="h-11" />
              <p role="status" className="text-sm text-muted-foreground">Memuat daftar Program Studi…</p>
            </>
          ) : programsError ? (
            <>
              <AuthAlert variant="error">{programsError}</AuthAlert>
              <Button type="button" variant="outline" className="justify-self-start" onClick={() => {
                setIsLoadingPrograms(true);
                setProgramsError(null);
                setProgramAttempt((attempt) => attempt + 1);
              }}>Coba lagi</Button>
            </>
          ) : (
            <Select.Root<string>
              name="studyProgramCode" items={programChoices} value={studyProgramCode || null}
              required disabled={locked || !programChoices.length} modal={false}
              onValueChange={(value) => {
                setStudyProgramCode(value ?? "");
                setFieldErrors((current) => ({
                  ...current,
                  nim: current.nim === studentNimProgramError(nim, studyProgramCode) ? undefined : current.nim,
                  studyProgramCode: undefined,
                }));
              }}
            >
              <Select.Trigger
                id="onboarding-prodi"
                aria-labelledby="onboarding-prodi-label"
                aria-invalid={Boolean(fieldErrors.studyProgramCode)}
                aria-describedby={fieldErrors.studyProgramCode ? "onboarding-prodi-error" : undefined}
                className="control-focus flex min-h-(--control-min-height) w-full min-w-0 items-center justify-between gap-3 rounded-md border border-input bg-surface px-3 py-2 text-start text-base leading-6 text-foreground motion-safe:transition-colors hover:bg-background disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive"
              >
                <Select.Value placeholder="Pilih Program Studi" className="min-w-0 wrap-break-word data-placeholder:text-muted-foreground" />
                <Select.Icon render={<ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />} />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner alignItemWithTrigger={false} align="start" sideOffset={6} collisionPadding={12} className="z-50">
                  <Select.Popup
                    className="max-h-[min(20rem,var(--available-height))] w-(--anchor-width) overflow-y-auto [scrollbar-gutter:stable] overscroll-contain rounded-lg border bg-surface text-foreground shadow-sm"
                    transition={{ duration: 0.17, ease: "easeOut" }}
                    exitTransition={{ duration: 0.12, ease: "easeIn" }}
                  >
                    <Select.List aria-labelledby="onboarding-prodi-label" className="p-1">
                      {programChoices.map(({ value, name, label }) => (
                        <Select.Item
                          key={value} value={value} label={label} aria-label={label}
                          className="grid min-h-11 cursor-default grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-2 text-sm leading-5 outline-none data-highlighted:bg-selection-surface data-selected:font-semibold"
                        >
                          <Select.ItemIndicator className="col-start-1 row-start-1 text-primary" aria-hidden>
                            <Check className="size-4" />
                          </Select.ItemIndicator>
                          <Select.ItemText className="col-start-2 row-start-1 wrap-break-word">{name}</Select.ItemText>
                          {name !== value && <span aria-hidden className="col-start-3 row-start-1 rounded border px-1.5 font-mono text-xs text-muted-foreground">{value}</span>}
                        </Select.Item>
                      ))}
                    </Select.List>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          )}
          {fieldErrors.studyProgramCode && <p id="onboarding-prodi-error" className="text-sm text-destructive">{fieldErrors.studyProgramCode}</p>}
        </div>

        {profileAlreadyCompleted ? (
          <Button type="button" onClick={() => void refreshUser()}>Lanjutkan ke Portal</Button>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Profil hanya bisa disimpan sekali.</p>
            <Button type="submit" pending={isSubmitting || isLoadingPrograms} disabled={!studyPrograms.length}>
              {isSubmitting ? "Menyimpan profil…" : isLoadingPrograms ? "Memuat program studi…" : "Simpan & Lanjutkan ke Portal"}
            </Button>
          </>
        )}
      </form>

      <div className="flex items-center justify-end border-t pt-4">
        <LogoutButton onError={setFormError} />
      </div>
    </div>
  );
}
