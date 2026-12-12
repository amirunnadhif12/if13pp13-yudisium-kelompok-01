import nodemailer from "nodemailer";

export type SendVerificationCode = (email: string, code: string) => Promise<void>;
export type SendPasswordReset = (email: string, url: URL, minutes: number) => Promise<void>;

type MailMessage = { subject: string; text: string; html: string };

function verificationMessage(code: string) {
  if (!/^[0-9]{6}$/.test(code)) throw new Error("Invalid verification code format");

  const heading = "Verifikasi email Anda";
  const instruction = "Salin kode berikut dan tempel di halaman verifikasi email SIYudisium.";
  const expiry = "Kode berlaku selama 5 menit.";
  const ignore = "Abaikan email ini jika Anda tidak mendaftar di SIYudisium.";

  const action = `<div style="padding:14px 8px;text-align:center;background-color:#F7F5F1;border:1px solid #E1DBD3;border-radius:6px;color:#B52237">
    <code style="font-family:'Courier New',monospace;font-size:34px;line-height:1.2;font-weight:bold;letter-spacing:0.08em;white-space:nowrap;user-select:all">${code}</code>
  </div>`;
  return {
    subject: "Kode verifikasi email SIYudisium",
    text: [heading, instruction, code, expiry, ignore].join("\n\n"),
    html: emailLayout(heading, instruction, action, expiry, ignore),
  };
}

function emailLayout(heading: string, instruction: string, action: string, expiry: string, ignore: string) {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading}</title>
</head>
<body style="margin:0;background-color:#F7F5F1">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F7F5F1">
    <tr><td align="center" style="padding:32px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
        style="max-width:520px;background-color:#FFFEFB;border:1px solid #E1DBD3;border-radius:12px;font-family:Arial,sans-serif;color:#231F1C">
        <tr><td style="padding:16px 24px;border-bottom:1px solid #E1DBD3;font-size:16px;font-weight:bold;color:#B52237">
          SIYudisium UISI
        </td></tr>
        <tr><td style="padding:24px">
          <h1 style="margin:0 0 8px;font-size:26px;line-height:1.25">${heading}</h1>
          <p style="margin:0 0 20px;font-size:16px;line-height:1.5">${instruction}</p>
          ${action}
          <p style="margin:12px 0 0;font-size:14px;line-height:1.5;color:#5D554D">${expiry}</p>
        </td></tr>
        <tr><td style="padding:16px 24px;border-top:1px solid #E1DBD3;font-size:14px;line-height:1.5;color:#5D554D">${ignore}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function createVerificationSender(env: NodeJS.ProcessEnv): SendVerificationCode | undefined {
  const send = createSmtpSender(env);
  return send && ((email, code) => send(email, verificationMessage(code)));
}

export function createPasswordResetSender(env: NodeJS.ProcessEnv): SendPasswordReset | undefined {
  const send = createSmtpSender(env);
  return send && ((email, url, minutes) => {
    const heading = "Atur ulang kata sandi";
    const instruction = "Buka tautan di bawah untuk membuat kata sandi baru bagi akun SIYudisium Anda.";
    const expiry = `Tautan berlaku selama ${minutes} menit dan hanya dapat digunakan sekali.`;
    const ignore = "Jika Anda tidak meminta pengaturan ulang kata sandi, abaikan email ini.";
    const href = url.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const action = `<a href="${href}" style="display:inline-block;padding:12px 18px;background-color:#B52237;color:#FFFFFF;border-radius:6px;font-weight:bold;text-decoration:none">${heading}</a>`;
    return send(email, {
      subject: "Atur ulang kata sandi SIYudisium",
      text: [heading, instruction, url.href, expiry, ignore].join("\n\n"),
      html: emailLayout(heading, instruction, action, expiry, ignore),
    });
  });
}

function createSmtpSender(env: NodeJS.ProcessEnv) {
  const smtpUrl = env.AUTH_SMTP_URL;
  const from = env.AUTH_SMTP_FROM;
  if (!smtpUrl || !from) return undefined;

  return async (email: string, message: MailMessage) => {
    const url = new URL(smtpUrl);
    if (!["smtp:", "smtps:"].includes(url.protocol) || !url.hostname || url.search || url.hash || !["", "/"].includes(url.pathname)) {
      throw new Error("Invalid SMTP configuration");
    }
    const secure = url.protocol === "smtps:";
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const transport = nodemailer.createTransport({
      host,
      port: url.port ? Number(url.port) : secure ? 465 : 587,
      secure,
      requireTLS: !secure && !["localhost", "127.0.0.1", "::1"].includes(host),
      auth: url.username ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) } : undefined,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 8_000,
    });
    await transport.sendMail({
      from: { name: "SIYudisium UISI", address: from },
      to: { name: "", address: email },
      ...message,
    });
  };
}
