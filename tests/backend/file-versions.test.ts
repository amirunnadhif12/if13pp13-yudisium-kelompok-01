import assert from "node:assert/strict";
import { test } from "node:test";
import { fileVersionLabel, reuploadLabel } from "../../src/lib/file-versions";

test("replaced files are named in words instead of version codes", () => {
  assert.equal(fileVersionLabel(1, 1), "Berkas lama");
  assert.equal(fileVersionLabel(1, 2), "Unggahan pertama");
  assert.equal(fileVersionLabel(2, 2), "Unggahan kedua");
  assert.equal(fileVersionLabel(11, 11), "Unggahan ke-11");
});

test("the number of new uploads is mentioned from the second one", () => {
  assert.equal(reuploadLabel(1), "Diunggah ulang");
  assert.equal(reuploadLabel(3), "Diunggah ulang 3 kali");
});
