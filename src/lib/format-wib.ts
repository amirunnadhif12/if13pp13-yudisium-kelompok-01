const wibDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

export function formatWib(value: string | null) {
  if (!value) return "-";
  return `${wibDateTime.format(new Date(value))} WIB`;
}
