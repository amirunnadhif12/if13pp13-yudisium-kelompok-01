import assert from "node:assert/strict";
import test from "node:test";
import { resultMessage } from "../../src/server/auth/email-delivery";
import { canReceiveEmail } from "../../src/server/yudisium/result-email";

const url = new URL("https://yudisium.test/dashboard/mahasiswa/perbaikan#perbaikan-a1-keuangan");

test("A rejection email names the unit and reason, links to the repair, and escapes what the verifier typed", () => {
  const message = resultMessage({ kind: "rejected", unit: "keuangan", reason: "Bukti <b>buram</b> & \"terpotong\"", periodName: "Ganjil <2026>", url });
  assert.equal(message.subject, "Berkas unit Keuangan perlu diperbaiki");
  assert.ok(message.text.includes("Bukti <b>buram</b> & \"terpotong\""));
  assert.ok(message.text.includes(url.href));
  assert.ok(message.html.includes("Bukti &lt;b&gt;buram&lt;/b&gt; &amp; &quot;terpotong&quot;"));
  assert.ok(message.html.includes("Ganjil &lt;2026&gt;"));
  assert.ok(message.html.includes(`href="${url.href}"`));
  assert.ok(!message.html.includes("<b>"));
});

test("The completion email never says the student has graduated", () => {
  const message = resultMessage({ kind: "completed", periodName: "Ganjil 2026/2027", url });
  for (const body of [message.text, message.html]) {
    assert.ok(body.includes("belum berarti Anda dinyatakan lulus"));
    assert.equal(body.match(/lulus/gi)?.length, 1);
  }
});

test("The emails about stopping and activating again say what changed, and keep the reason as typed", () => {
  const stopped = resultMessage({ kind: "stopped", reason: "Baris satu\n<b>\"baris dua\"</b>", periodName: "Ganjil <2026>", url });
  assert.equal(stopped.subject, "Pengajuan yudisium Anda dihentikan");
  assert.ok(stopped.text.includes("Baris satu\n<b>\"baris dua\"</b>"));
  assert.ok(stopped.html.includes("Baris satu\n&lt;b&gt;&quot;baris dua&quot;&lt;/b&gt;"));
  assert.ok(stopped.html.includes("Ganjil &lt;2026&gt;"));
  assert.ok(!stopped.html.includes("<b>"));

  const reactivated = resultMessage({ kind: "reactivated", periodName: "Ganjil 2026/2027", url });
  assert.equal(reactivated.subject, "Pengajuan yudisium Anda diaktifkan lagi");
  for (const message of [stopped, reactivated]) assert.ok(message.text.includes(url.href) && message.html.includes(`href="${url.href}"`));
});

test("Reserved test domains are skipped, real ones are not", () => {
  for (const email of ["a@demo.uisi.test", "a@example.test", "a@example.com", "a@mail.example.org", "a@x.invalid"]) assert.equal(canReceiveEmail(email), false, email);
  for (const email of ["a@gmail.com", "a@student.uisi.ac.id", "a@contest.com", "a@myexample.com"]) assert.equal(canReceiveEmail(email), true, email);
});
