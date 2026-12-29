const wibDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

const wibDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });

export function formatWibDate(value: string | null) {
  return value ? wibDate.format(new Date(value)) : "-";
}

export function formatWib(value: string | null) {
  if (!value) return "-";
  return `${wibDateTime.format(new Date(value))} WIB`;
}
