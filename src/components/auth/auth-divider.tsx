import { Separator } from "@/components/ui/separator";

export function AuthDivider() {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <Separator className="min-w-0 flex-1" />
      <span>atau</span>
      <Separator className="min-w-0 flex-1" />
    </div>
  );
}
