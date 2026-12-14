"use client";

import { format } from "date-fns";
import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { id as indonesian } from "react-day-picker/locale";
import { WorkspaceField } from "@/components/dashboard/workspace-controls";
import { Calendar as CalendarIcon } from "@/components/animate-ui/icons/calendar";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TimePicker, TimePickerColumns, TimePickerContent, TimePickerInput, type TimePickerI18nOverrides } from "@/components/ui/time-picker";
import { normalizePeriodTime, YUDISIUM_TIME_ZONE } from "@/lib/yudisium-periods";

const shortDate = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" });
const fullDate = new Intl.DateTimeFormat("id-ID", { dateStyle: "full" });
const controlClass = "h-10 min-h-0 rounded-md bg-control-surface text-sm";
const timePickerI18n: TimePickerI18nOverrides = {
  labels: { hour: "Jam", minute: "Menit", openPicker: "Pilih jam", panelLabel: "Pemilih jam", placeholder: "HH:mm" },
};
const jakartaDateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: YUDISIUM_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function wibDateTime(iso: string | null | undefined) {
  if (!iso) return "";
  const { year, month, day, hour, minute } = Object.fromEntries(jakartaDateTime.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return `${year.padStart(4, "0")}-${month}-${day}T${hour}:${minute}`;
}

export function YudisiumPeriodDateTime({ field, label, value, disabled, error, onChange }: {
  field: "startsAt" | "endsAt";
  label: string;
  value?: string | null;
  disabled: boolean;
  error?: { target: "date" | "time"; message: string };
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const calendarRef = useRef<HTMLDivElement>(null);
  const [defaultDate, defaultTime] = wibDateTime(value).split("T");
  const [date, setDate] = useState(defaultDate);
  const selected = date ? new Date(`${date}T12:00:00`) : undefined;
  const today = open ? new Date(`${wibDateTime(new Date().toISOString()).slice(0, 10)}T12:00:00`) : undefined;
  const year = today?.getFullYear();
  const selectedYear = selected?.getFullYear();
  const startMonth = year === undefined ? undefined : new Date(Math.min(year - 100, (selectedYear ?? year) - 1), 0);
  const endMonth = year === undefined ? undefined : new Date(Math.max(year + 100, (selectedYear ?? year) + 1), 11);
  const dateId = `period-${field}-date`;
  const timeId = `period-${field}-time`;
  const errorId = `period-${field}-error`;

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(6.75rem,2fr)] gap-2 sm:gap-3 max-[310px]:grid-cols-1">
        <WorkspaceField label="Tanggal" htmlFor={dateId}>
          <input type="hidden" name={`${field}Date`} value={date} />
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              id={dateId}
              type="button"
              aria-label={`Tanggal ${label.toLowerCase()}`}
              aria-describedby={`${dateId}-value${error?.target === "date" ? ` ${errorId}` : ""}`}
              aria-invalid={error?.target === "date" || undefined}
              disabled={disabled}
              data-empty={!selected}
              render={<Button variant="outline" className={`${controlClass} w-full justify-start gap-1 px-2.5 text-left font-normal whitespace-nowrap data-[empty=true]:text-muted-foreground sm:gap-1.5 sm:px-3`} />}
            >
              <CalendarIcon aria-hidden className="size-4 text-muted-foreground" />
              <span id={`${dateId}-value`}>{selected ? shortDate.format(selected) : "Pilih tanggal"}</span>
              <ChevronDown aria-hidden className="ms-auto size-3.5 text-muted-foreground" />
            </PopoverTrigger>
            <PopoverContent align="start" aria-label={`Kalender ${label.toLowerCase()}`}
              collisionAvoidance={{ side: "shift", align: "shift" }} collisionPadding={8} className="w-auto p-0"
              initialFocus={() => calendarRef.current?.querySelector<HTMLButtonElement>('button[data-day][tabindex="0"]') ?? true}>
              <div ref={calendarRef}>
                <Calendar mode="single" required autoFocus locale={indonesian} weekStartsOn={1} selected={selected} today={today}
                  captionLayout="dropdown" navLayout="around" startMonth={startMonth} endMonth={endMonth}
                  defaultMonth={selected ?? today} className="[--cell-size:2.25rem] sm:[--cell-size:2rem] [@media(max-height:650px)]:[&_.rdp-week]:mt-0"
                  labels={{
                    labelNav: () => "Navigasi kalender",
                    labelPrevious: () => "Bulan sebelumnya",
                    labelNext: () => "Bulan berikutnya",
                    labelMonthDropdown: () => "Bulan",
                    labelYearDropdown: () => "Tahun",
                    labelDayButton: (day, modifiers) => `${fullDate.format(day)}${modifiers.today ? ", hari ini" : ""}${modifiers.selected ? ", dipilih" : ""}`,
                  }}
                  onSelect={(day) => { setDate(format(day, "yyyy-MM-dd")); onChange(); setOpen(false); }} />
              </div>
            </PopoverContent>
          </Popover>
        </WorkspaceField>
        <WorkspaceField label="Jam (WIB)" htmlFor={timeId}>
          <TimePicker id={timeId} hourCycle={24} granularity="minute" minuteStep={1} defaultValue={defaultTime || null}
            i18n={timePickerI18n} fade={false} disabled={disabled} invalid={error?.target === "time"}
            aria-describedby={error?.target === "time" ? errorId : undefined} onValueChange={onChange}
            onOpenChange={(visible) => { if (visible && error?.target === "time") onChange(); }}>
            <TimePickerInput name={`${field}Time`} inputMode="numeric" maxLength={5} aria-required placeholder="HH:mm"
              parseInput={normalizePeriodTime} onChange={onChange} className={`${controlClass} dark:bg-control-surface`}
              inputClassName="h-full min-h-0 px-1 py-0 text-sm focus-visible:outline-none" />
            <TimePickerContent align="end" aria-label={`Jam ${label.toLowerCase()}`} collisionPadding={8}
              className="[&_[data-slot=time-picker-column-list]]:max-h-[max(2rem,calc(var(--available-height)-2.25rem))]">
              <TimePickerColumns />
            </TimePickerContent>
          </TimePicker>
        </WorkspaceField>
      </div>
      {error && <p id={errorId} role="alert" className="mt-1.5 text-xs text-destructive">{error.message}</p>}
    </fieldset>
  );
}
