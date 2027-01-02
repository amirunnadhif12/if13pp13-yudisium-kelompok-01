const ordinals = ["pertama", "kedua", "ketiga", "keempat", "kelima", "keenam", "ketujuh", "kedelapan", "kesembilan", "kesepuluh"];

/** The name of a replaced file, in words a person would use instead of "v1". */
export function fileVersionLabel(version: number, olderFiles: number) {
  if (olderFiles === 1) return "Berkas lama";
  return `Unggahan ${ordinals[version - 1] ?? `ke-${version}`}`;
}

export function reuploadLabel(times: number) {
  return times === 1 ? "Diunggah ulang" : `Diunggah ulang ${times} kali`;
}
