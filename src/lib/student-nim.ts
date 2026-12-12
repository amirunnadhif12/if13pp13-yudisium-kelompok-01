import { isStudyProgramCode, type StudyProgramCode } from "./study-programs";

export const STUDENT_NIM_LENGTH = 10;
export const STUDENT_NIM_PATTERN = /^[0-9]{5}1[0-9]{4}$/;

const programPrefixes: Record<StudyProgramCode, string> = {
  MN: "101",
  AK: "102",
  ES: "103",
  MR: "201",
  TL: "202",
  TK: "203",
  TIP: "204",
  IF: "301",
  SI: "302",
  DKV: "303",
};

export function studentNimFormatError(nim: string): string | undefined {
  if (!nim) return "NIM wajib diisi.";
  if (nim.length !== STUDENT_NIM_LENGTH || /[^0-9]/.test(nim)) {
    return "Masukkan NIM yang terdiri dari 10 angka.";
  }
  if (!STUDENT_NIM_PATTERN.test(nim)) {
    return "Digit keenam NIM untuk jenjang S1 harus 1.";
  }
}

export function studentNimProgramError(nim: string, code: string): string | undefined {
  if (!isStudyProgramCode(code)) return;
  const prefix = programPrefixes[code];
  if (!nim.startsWith(prefix)) {
    return `NIM untuk Program Studi yang dipilih harus diawali ${prefix}.`;
  }
}
