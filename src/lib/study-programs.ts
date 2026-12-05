export interface StudyProgramOption {
  code: string;
  name: string;
}

export const STUDY_PROGRAM_NAMES: Readonly<Record<string, string>> = Object.freeze({
  IF: "Informatika",
  SI: "Sistem Informasi",
  DKV: "Desain Komunikasi Visual",
  MN: "Manajemen",
  AK: "Akuntansi",
  ES: "Ekonomi Syariah",
  TK: "Teknik Kimia",
  TL: "Teknik Logistik",
  TIP: "Teknologi Industri Pertanian",
  MR: "Manajemen Rekayasa",
});

export const studyProgramCodes = Object.freeze(Object.keys(STUDY_PROGRAM_NAMES));

export function isStudyProgramCode(code: string): boolean {
  return Object.hasOwn(STUDY_PROGRAM_NAMES, code);
}

export function mapStudyProgramCodes(codes: string[]): StudyProgramOption[] {
  return codes.map((code) => ({
    code,
    name: isStudyProgramCode(code) ? STUDY_PROGRAM_NAMES[code] : code,
  }));
}
