import { ZxcvbnFactory } from "@zxcvbn-ts/core";
import { adjacencyGraphs, dictionary as common } from "@zxcvbn-ts/language-common";
import { dictionary as english, translations } from "@zxcvbn-ts/language-en";

const meter = new ZxcvbnFactory({
  dictionary: { ...common, ...english },
  graphs: adjacencyGraphs,
  translations,
});

export function estimatePasswordStrength(password: string, name?: string, email?: string) {
  const terms = [name, email?.split("@")[0]].flatMap((value) => value?.toLowerCase().split(/[^\p{L}\p{N}]+/u) ?? []);
  const { score, sequence } = meter.check(password, ["siyudisium", "uisi", "wisuda", "yudisium", ...terms.filter((term) => term.length >= 3)]);
  const level = score < 2 ? 1 : score < 4 ? 2 : 3;
  if (level !== 1) return { level };

  const predictable = sequence.some(({ pattern }) => ["repeat", "sequence", "spatial", "date", "dictionary"].includes(pattern));
  return {
    level,
    tip: predictable
      ? "Hindari nama, kata umum, dan pola yang mudah ditebak."
      : "Coba gabungkan beberapa kata yang tidak berkaitan.",
  };
}
