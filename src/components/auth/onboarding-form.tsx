"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon as ChevronDown,
  LoaderIcon as Loader2,
} from "@/components/auth/auth-icons";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { LogoutButton } from "@/components/auth/logout-button";
import { fetchStudyPrograms } from "@/lib/auth-client";
import type { StudyProgramOption } from "@/lib/study-programs";
import { resolveSafeNextPath, type CurrentUser } from "@/lib/auth-types";

interface OnboardingFormProps {
  initialName?: string;
}

interface FieldErrors {
  name?: string;
  nim?: string;
  studyProgramCode?: string;
}

export function OnboardingForm({ initialName = "" }: OnboardingFormProps) {
  const router = useRouter();
  const { user, setAuthenticatedUser, clearAuth, refreshUser } = useAuth();
  const [name, setName] = useState(initialName || user?.name || "");
  const [nim, setNim] = useState("");
  const [studyProgramCode, setStudyProgramCode] = useState("");
  const [studyPrograms, setStudyPrograms] = useState<StudyProgramOption[]>([]);
  const [isLoadingPrograms, setIsLoadingPrograms] = useState(true);
  const [programsError, setProgramsError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [profileAlreadyCompleted, setProfileAlreadyCompleted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadStudyPrograms = useCallback(async () => {
    setIsLoadingPrograms(true);
    setProgramsError(null);
    try {
      const options = await fetchStudyPrograms();
      setStudyPrograms(options);
    } catch (error) {
      setProgramsError(
        error instanceof Error
          ? error.message
          : "Gagal memuat daftar Program Studi."
      );
    } finally {
      setIsLoadingPrograms(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchStudyPrograms()
      .then((options) => {
        if (!active) return;
        setStudyPrograms(options);
        setProgramsError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setProgramsError(
          error instanceof Error
            ? error.message
            : "Gagal memuat daftar Program Studi."
        );
      })
      .finally(() => {
        if (active) setIsLoadingPrograms(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();
    const trimmedNim = nim.trim();

    if (!trimmedName) {
      errors.name = "Nama lengkap wajib diisi.";
    } else if (trimmedName.length > 120) {
      errors.name = "Nama lengkap maksimal 120 karakter.";
    }

    if (!trimmedNim) {
      errors.nim = "NIM wajib diisi.";
    } else if (!/^[0-9A-Za-z-]+$/.test(trimmedNim)) {
      errors.nim = "NIM hanya boleh berisi angka, huruf, atau tanda hubung.";
    } else if (trimmedNim.length > 64) {
      errors.nim = "NIM maksimal 64 karakter.";
    }

    if (!studyProgramCode) {
      errors.studyProgramCode = "Silakan pilih Program Studi Anda.";
    } else if (!studyPrograms.some((program) => program.code === studyProgramCode)) {
      errors.studyProgramCode = "Program Studi tidak lagi tersedia. Pilih kembali.";
    }

    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileAlreadyCompleted || isSubmitting) return;
    setFormError(null);
    setSuccessMessage(null);

    const errors = validate();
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
          nim: nim.trim(),
          studyProgramCode,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const code: string | undefined = payload?.error?.code;
        if (code === "NIM_ALREADY_USED") {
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
          setFieldErrors(nextErrors);
          setFormError(
            payload.error.message || "Data profil tidak valid. Periksa kembali."
          );
        } else if (response.status === 401) {
          clearAuth();
          router.replace("/sign-in");
          return;
        } else if (response.status === 404) {
          setFormError(
            "Endpoint onboarding belum aktif di server lokal. Tampilan form sudah siap dihubungkan dengan API."
          );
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
      const nextPath: string = updatedUser
        ? updatedUser.nextPath || resolveSafeNextPath(updatedUser)
        : "/dashboard/mahasiswa";
      if (updatedUser) {
        setAuthenticatedUser({ ...updatedUser, nextPath });
      }
      setSuccessMessage(
        "Profil Mahasiswa berhasil disimpan. Mengarahkan ke Portal Mahasiswa..."
      );
      router.push(nextPath);
      router.refresh();
    } catch {
      setFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-[22px]">
      {/* Header */}
      <div className="flex flex-col items-start gap-[8px]">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#FED7AA] bg-[#FFF7ED] px-[10px] py-[4px]">
          <span className="size-1.5 rounded-full bg-[#EA580C]" />
          <span className="text-[11px] font-bold leading-normal text-[#9A3412]">
            Onboarding Mahasiswa • Langkah 1 dari 1
          </span>
        </div>
        <h2 className="text-[24px] font-bold leading-tight text-[#18181B]">
          Lengkapi Profil Mahasiswa
        </h2>
        <p className="text-[13px] font-normal leading-relaxed text-[#475569]">
          Konfirmasi identitas akademik Anda untuk mengakses Portal Mahasiswa
          dan mengajukan berkas yudisium.
        </p>
      </div>

      {formError ? <AuthAlert variant="error">{formError}</AuthAlert> : null}

      {successMessage ? (
        <AuthAlert variant="success">{successMessage}</AuthAlert>
      ) : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-[18px]"
      >
        {/* Nama Lengkap */}
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="onboarding-name"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Nama Lengkap
          </label>
          <input
            id="onboarding-name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Sesuai KTM / ijazah"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
            }}
            disabled={isSubmitting || profileAlreadyCompleted}
            aria-invalid={Boolean(fieldErrors.name)}
            className={`h-[44px] w-full rounded-[8px] border bg-white px-[14px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${
              fieldErrors.name
                ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
            }`}
          />
          {fieldErrors.name ? (
            <p className="text-[12px] font-medium text-[#DC2626]">
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        {/* NIM */}
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="onboarding-nim"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Nomor Induk Mahasiswa (NIM)
          </label>
          <input
            id="onboarding-nim"
            name="nim"
            type="text"
            inputMode="numeric"
            placeholder="Contoh: 3012310001"
            value={nim}
            onChange={(e) => {
              setNim(e.target.value);
              if (fieldErrors.nim) {
                setFieldErrors((prev) => ({ ...prev, nim: undefined }));
              }
            }}
            disabled={isSubmitting || profileAlreadyCompleted}
            aria-invalid={Boolean(fieldErrors.nim)}
            aria-describedby="onboarding-nim-hint"
            className={`h-[44px] w-full rounded-[8px] border bg-white px-[14px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${
              fieldErrors.nim
                ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
            }`}
          />
          <p id="onboarding-nim-hint" className="text-[11px] text-[#64748B]">
            Masukkan NIM lengkap termasuk angka nol di depan jika ada.
          </p>
          {fieldErrors.nim ? (
            <p className="text-[12px] font-medium text-[#DC2626]">
              {fieldErrors.nim}
            </p>
          ) : null}
        </div>

        {/* Program Studi */}
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="onboarding-prodi"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Program Studi
          </label>
          <div className="relative">
            <select
              id="onboarding-prodi"
              name="studyProgramCode"
              value={studyProgramCode}
              onChange={(e) => {
                setStudyProgramCode(e.target.value);
                if (fieldErrors.studyProgramCode) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    studyProgramCode: undefined,
                  }));
                }
              }}
              disabled={isSubmitting || profileAlreadyCompleted || isLoadingPrograms || Boolean(programsError)}
              aria-invalid={Boolean(fieldErrors.studyProgramCode)}
              className={`h-[44px] w-full appearance-none rounded-[8px] border bg-white pl-[14px] pr-[40px] text-[13px] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${
                studyProgramCode ? "text-[#0F172A]" : "text-[#94A3B8]"
              } ${
                fieldErrors.studyProgramCode
                  ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                  : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
              }`}
            >
              <option value="" disabled>
                {isLoadingPrograms
                  ? "Memuat daftar Program Studi..."
                  : "Pilih Program Studi UISI"}
              </option>
              {studyPrograms.map((program) => (
                <option
                  key={program.code}
                  value={program.code}
                  className="text-[#0F172A]"
                >
                  {program.name !== program.code
                    ? `${program.name} (${program.code})`
                    : program.code}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
          </div>
          {programsError ? (
            <div className="flex items-center justify-between text-[12px] text-[#DC2626]">
              <span>{programsError}</span>
              <button
                type="button"
                onClick={() => void loadStudyPrograms()}
                className="font-semibold underline underline-offset-2 cursor-pointer"
              >
                Muat Ulang
              </button>
            </div>
          ) : null}
          {fieldErrors.studyProgramCode ? (
            <p className="text-[12px] font-medium text-[#DC2626]">
              {fieldErrors.studyProgramCode}
            </p>
          ) : null}
        </div>

        <button
          type={profileAlreadyCompleted ? "button" : "submit"}
          onClick={profileAlreadyCompleted ? () => void refreshUser() : undefined}
          disabled={isSubmitting || (!profileAlreadyCompleted && (isLoadingPrograms || Boolean(programsError) || studyPrograms.length === 0))}
          className="mt-1 flex h-[46px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#C8102E] px-[20px] text-[14px] font-bold text-white transition-colors hover:bg-[#A60D26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/35 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Menyimpan Profil...</span>
            </>
          ) : (
            <span>{profileAlreadyCompleted ? "Lanjutkan ke Portal" : "Simpan & Lanjutkan ke Portal"}</span>
          )}
        </button>
      </form>

      {/* Info Box */}
      <div className="rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED] px-[14px] py-[12px]">
        <p className="text-[11px] font-medium leading-relaxed text-[#9A3412]">
          Pastikan Nama, NIM, dan Program Studi sudah benar. Data profil hanya
          diisi satu kali dan digunakan untuk penugasan verifikasi ke Kaprodi
          terkait.
        </p>
      </div>

      <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-3">
        <span className="text-[12px] text-[#64748B]">
          Ingin masuk dengan akun lain?
        </span>
        <LogoutButton
          className="h-[34px] px-3 text-[12px]"
          onError={(msg) => setFormError(msg)}
        />
      </div>
    </div>
  );
}
