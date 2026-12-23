// "Limpeza não realizada": selo, foto que abre grande e painel com os dados do registro. Só exibe o que a API devolve.
import { useState } from "react";
import { fmtDate } from "@/lib/format";
import type { Impediment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Pill } from "@/components/ui-kit";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";

export const impedimentText = (i: Pick<Impediment, "reason_label">) => `Não realizada · ${i.reason_label}`;
export function ImpedimentPill({ item }: { item: Pick<Impediment, "reason_label"> }) {
  return <Pill tone="danger">{impedimentText(item)}</Pill>;
}

/** Foto do registro: toque para abrir grande. */
export function ImpedimentPhoto({ src, className }: { src?: string | null | undefined; className?: string | undefined }) {
  const [open, setOpen] = useState(false);
  if (!src) return <div className={cn("flex items-center justify-center rounded-md bg-secondary text-xs text-muted-foreground", className)}>Sem foto</div>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Abrir a foto grande"
        className={cn("block overflow-hidden rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
        <img src={src} alt="Foto do motivo" loading="lazy" className="h-full w-full object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl p-2">
          <DialogTitle className="sr-only">Foto do motivo</DialogTitle>
          <DialogDescription className="sr-only">Foto enviada pelo funcionário.</DialogDescription>
          <img src={src} alt="Foto do motivo" className="max-h-[80vh] w-full rounded-md object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ImpedimentDetail({ item }: { item: Impediment }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-ink">{item.bathroom.name}</h2>
        <p className="text-sm text-muted-foreground">{[item.bathroom.location, `${item.contract.code} – ${item.contract.name}`].filter(Boolean).join(" · ")}</p>
        <div className="mt-2"><ImpedimentPill item={item} /></div>
      </div>
      <ImpedimentPhoto src={item.photo_url} className="aspect-[4/3] w-full" />
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Data e hora</dt><dd className="tabular-nums text-ink">{fmtDate(item.date)} às {item.time}</dd></div>
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Funcionário</dt><dd className="text-ink">{item.user.name}</dd></div>
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Motivo</dt><dd className="text-ink">{item.reason_label}</dd></div>
        <div className="sm:col-span-2"><dt className="text-xs font-semibold uppercase text-muted-foreground">Observação</dt><dd className="whitespace-pre-wrap text-ink">{item.notes || <span className="text-muted-foreground">Sem observação.</span>}</dd></div>
      </dl>
      <p className="text-xs text-muted-foreground">O dia continua sem limpeza. Se o banheiro for limpo depois no mesmo dia, o dia conta como limpo e este registro fica no histórico.</p>
    </div>
  );
}

/** Painel lateral com o registro. */
export function ImpedimentSheet({ item, onClose }: { item: Impediment | null | undefined; onClose: () => void }) {
  return (
    <Sheet open={!!item} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetTitle className="sr-only">Limpeza não realizada</SheetTitle>
        <SheetDescription className="sr-only">Foto, horário, funcionário e observação.</SheetDescription>
        {item && <ImpedimentDetail item={item} />}
      </SheetContent>
    </Sheet>
  );
}
