"use client";

import { useContext, useRef, useState, type FormEvent } from "react";
import { OTPInput, OTPInputContext, REGEXP_ONLY_DIGITS } from "@animate-ui/react/primitives/input-otp";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthSubmitButton } from "@/components/auth/auth-actions";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
        {slot?.char}
        {slot?.hasFakeCaret && <span className="pointer-events-none absolute h-5 w-px bg-foreground" />}
      </div>
    );
  });
}

export function EmailVerificationForm() {
  const router = useRouter();
  const { rememberRegistration } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<"verify" | "resend" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [expired, setExpired] = useState(false);

  async function submit(action: "verify" | "resend") {
    if (pending || expired) return;
    setPending(action);
    setError(null);
    setResent(false);
    try {
      const response = await fetch(`/api/auth/email/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "verify" ? { code } : {}),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const failure = result?.error?.code;
        setError(result?.error?.message ?? "Verifikasi email belum dapat diproses. Coba lagi.");
        if (failure === "EMAIL_VERIFICATION_SESSION_EXPIRED") setExpired(true);
        if (failure === "INVALID_EMAIL_CODE") setCode("");
        return;
      }
      if (action === "resend") {
        setCode("");
        setResent(true);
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
          {resent && <AuthAlert variant="success">Kode baru dikirim. Gunakan kode dari email terakhir.</AuthAlert>}
        </div>
        <AuthSubmitButton disabled={Boolean(pending) || expired}>{pending === "verify" ? "Memverifikasi…" : "Verifikasi email"}</AuthSubmitButton>
        <Button type="button" variant="outline" disabled={Boolean(pending) || expired} onClick={() => void submit("resend")}>
          {pending === "resend" ? "Mengirim kode…" : "Kirim ulang kode"}
        </Button>
      </form>
      <Link href="/sign-in" className="control-focus justify-self-start rounded-sm text-sm font-semibold text-primary underline underline-offset-4">
        Kembali ke halaman Masuk
      </Link>
    </div>
  );
}
