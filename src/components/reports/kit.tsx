// Peças dos relatórios e do fechamento do mês. Os números vêm prontos do servidor; aqui só contagens (sem meta e sem percentual).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Printer } from "lucide-react";
import { closeMonth, listClosings, reopenMonth } from "@/lib/endpoints";
import type { Closing } from "@/lib/types";
import { realizedSummary } from "@/lib/format";
import { DataCard, ErrorState, Pill, SkeletonBlock } from "@/components/ui-kit";
import { ConfirmDialog, ReasonDialog, useAction } from "@/components/contracts/kit";
import { fmtDateTime } from "@/components/tickets/kit";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthLabel = (m: string) => { const [y, mo] = m.split("-").map(Number); return `${MONTHS[mo! - 1]} de ${y}`; };

export function PrintButton() {
  return <Button variant="outline" className="min-h-10 print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir / PDF</Button>;
}

/** Fechamento do mês de um contrato (aba Relatório do contrato e seção em Relatórios). */
export function ClosingPanel({ contractId }: { contractId: number }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["closings", contractId], queryFn: () => listClosings(contractId) });
  if (q.isPending) return <SkeletonBlock rows={3} label="Carregando fechamento…" />;
  if (q.isError) return <ErrorState message="Não foi possível carregar o fechamento." onRetry={() => void q.refetch()} />;
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["closings", contractId] }); void qc.invalidateQueries({ queryKey: ["stats"] }); };
  return <div className="space-y-4">{q.data.map((c) => <ClosingCard key={c.month} c={c} onChange={refresh} />)}</div>;
}

function ClosingCard({ c, onChange }: { c: Closing; onChange: () => void }) {
  const [closeOpen, setCloseOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const close = useAction(() => closeMonth(c.contract_id, c.month), { success: "Mês fechado.", onSuccess: () => { setCloseOpen(false); onChange(); } });
  const reopen = useAction((reason: string) => reopenMonth(c.id!, reason), { success: "Mês reaberto.", onSuccess: () => { setReopenOpen(false); onChange(); } });
  const t = c.totals;
  const realized = realizedSummary(t);
  return (
    <DataCard
      title={monthLabel(c.month).replace(/^./, (x) => x.toUpperCase())}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {c.status === "closed" && c.closed_at && c.closed_by
            ? <Pill tone="neutral"><Lock className="h-3 w-3" />Fechado em {fmtDateTime(c.closed_at).slice(0, 5)} por {c.closed_by.name}</Pill>
            : <Pill tone="info">{c.ended ? "Aberto" : "Em andamento"}</Pill>}
          {c.can.close && <Button className="min-h-10 print:hidden" onClick={() => setCloseOpen(true)}>Fechar mês</Button>}
          {c.can.reopen && <Button variant="outline" className="min-h-10 print:hidden" onClick={() => setReopenOpen(true)}>Reabrir</Button>}
        </div>
      }>
      <dl className="grid grid-cols-2 gap-4 p-4 text-sm">
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Limpezas realizadas</dt><dd className="text-xl font-extrabold tabular-nums text-ink">{realized.value}</dd><p className="text-xs text-muted-foreground">{realized.caption}</p></div>
        <div><dt className="text-xs font-semibold uppercase text-muted-foreground">Dias sem limpeza</dt><dd className={cn("text-xl font-extrabold tabular-nums", t.not_done > 0 ? "text-danger" : "text-ink")}>{t.not_done}</dd><p className="text-xs text-muted-foreground">dias de limpeza que passaram sem limpeza no banheiro</p></div>
      </dl>
      {!c.ended && c.status === "open" && <p className="border-t px-4 py-2 text-xs text-muted-foreground">O mês ainda não terminou. Os números mudam até o último dia.</p>}
      {c.status === "closed" && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Totais congelados no fechamento.</p>}
      {c.reopenings.map((r) => (
        <p key={r.at} className="border-t px-4 py-2 text-xs text-muted-foreground">Reaberto em {fmtDateTime(r.at)} por {r.by.name}: {r.reason}</p>
      ))}
      <ConfirmDialog open={closeOpen} onOpenChange={(o) => { setCloseOpen(o); if (!o) close.reset(); }} title={`Fechar ${monthLabel(c.month)}?`}
        description="Depois de fechado, não dá para cancelar nem lançar limpezas deste mês. Os totais ficam congelados."
        submitLabel="Fechar mês" pending={close.pending} error={close.error} onConfirm={() => void close.run()} />
      <ReasonDialog open={reopenOpen} onOpenChange={(o) => { setReopenOpen(o); if (!o) reopen.reset(); }} title={`Reabrir ${monthLabel(c.month)}`}
        description="O mês volta a aceitar cancelamentos e lançamentos. Informe o motivo." submitLabel="Reabrir"
        error={reopen.error} onConfirm={(r) => reopen.run(r)} />
    </DataCard>
  );
}
