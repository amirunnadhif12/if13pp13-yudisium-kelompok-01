"use client";

import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { OTPInput, OTPInputContext, REGEXP_ONLY_DIGITS } from "input-otp";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthSubmitButton } from "@/components/auth/auth-actions";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const codeLength = 6;

function CodeSlots({ invalid }: { invalid: boolean }) {
  const { slots } = useContext(OTPInputContext);
  return Array.from({ length: codeLength }, (_, index) => {
    const slot = slots[index];
    return (
      <div
        key={index}
        aria-hidden
        data-slot="input-otp-slot"
        data-active={slot?.isActive}
        className={cn(
          "relative grid min-h-11 place-items-center rounded-md border border-input bg-surface font-mono text-lg text-foreground",
          "data-[active=true]:ring-2 data-[active=true]:ring-ring data-[active=true]:ring-offset-2 data-[active=true]:ring-offset-surface",
          invalid && "border-destructive",
        )}
      >
        {slot?.char && (
          <span key={slot.char} className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
            {slot.char}
          </span>
        )}
        {slot?.hasFakeCaret && <span className="pointer-events-none absolute h-5 w-px bg-foreground" />}
      </div>
    );
  });
}

export function EmailVerificationForm() {
  const router = useRouter();
  const { rememberRegistration } = useAuth();
  const notify = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<"verify" | "resend" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [resendWait, setResendWait] = useState<{ until: number; minutes: number } | null>(null);

  useEffect(() => {
    if (!resendWait) return;
    const timer = window.setTimeout(() => setResendWait(null), Math.max(0, resendWait.until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [resendWait]);

  function waitToResend(seconds: number) {
    setResendWait({ until: Date.now() + seconds * 1000, minutes: Math.ceil(seconds / 60) });
  }

  async function submit(action: "verify" | "resend") {
    if (pending || expired || (action === "resend" && resendWait)) return;
    setPending(action);
    setError(null);
    try {
      const response = await fetch(`/api/auth/email/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "verify" ? { code } : {}),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const failure = result?.error?.code;
        if (action === "resend" && response.status === 429) {
          waitToResend(Number(response.headers.get("Retry-After")) || 120);
          return;
        }
        setError(result?.error?.message ?? "Verifikasi email belum dapat diproses. Coba lagi.");
        if (failure === "EMAIL_VERIFICATION_SESSION_EXPIRED") setExpired(true);
        if (failure === "INVALID_EMAIL_CODE") setCode("");
        return;
      }
      if (action === "resend") {
        setCode("");
        waitToResend(Number(response.headers.get("Retry-After")) || 120);
        notify({ variant: "success", title: "Kode baru dikirim", description: "Gunakan kode dari email terakhir." });
        return;
      }
      if (typeof result?.data?.email !== "string") throw new Error("Missing verification result");
      setCode("");
      rememberRegistration(result.data.email);
      router.replace("/sign-in");
    } catch {
      setError("Verifikasi email belum dapat diproses. Coba lagi.");
    } finally {
      setPending(null);
    }
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length !== codeLength) {
      setError("Masukkan keenam digit kode verifikasi.");
      input.current?.focus();
      return;
    }
    void submit("verify");
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-[1.75rem]/9 font-[650] tracking-[-0.02em]">Verifikasi email</h1>
        <p id="email-code-hint" className="text-muted-foreground">Masukkan kode 6 digit dari email pendaftaran. Kode berlaku 5 menit.</p>
      </div>
      <form onSubmit={verify} noValidate className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="email-verification-code">Kode verifikasi</Label>
          <OTPInput
            id="email-verification-code"
            ref={input}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern={REGEXP_ONLY_DIGITS}
            maxLength={codeLength}
            value={code}
            onChange={(value) => { setCode(value); setError(null); }}
            disabled={Boolean(pending) || expired}
            aria-invalid={Boolean(error) && !expired}
            aria-describedby={error ? "email-code-hint email-code-error" : "email-code-hint"}
            containerClassName="grid max-w-xs grid-cols-6 gap-1.5"
          >
            <CodeSlots invalid={Boolean(error) && !expired} />
          </OTPInput>
          {error && <p id="email-code-error" role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <AuthSubmitButton pending={pending === "verify"} disabled={Boolean(pending) || expired}>{pending === "verify" ? "Memverifikasi…" : "Verifikasi email"}</AuthSubmitButton>
        <Button type="button" variant="outline" pending={pending === "resend"} disabled={Boolean(pending) || expired || Boolean(resendWait)} onClick={() => void submit("resend")}>
          {pending === "resend" ? "Mengirim kode…" : "Kirim ulang kode"}
        </Button>
        {resendWait && (
          <p role="status" className="text-sm text-muted-foreground">
            {resendWait.minutes >= 60
              ? `Coba minta kode lagi dalam sekitar ${Math.ceil(resendWait.minutes / 60)} jam.`
              : `Coba minta kode lagi dalam sekitar ${resendWait.minutes} menit.`}
          </p>
        )}
      </form>
      <Link href="/sign-in" className="control-focus justify-self-start rounded-sm text-sm font-semibold text-primary underline underline-offset-4">
        Kembali ke halaman Masuk
      </Link>
    </div>
  );
}
