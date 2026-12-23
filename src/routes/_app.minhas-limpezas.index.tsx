import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { CloudOff, ListChecks, Wrench } from "lucide-react";
import { listImpediments, listMyCleanings, listTickets } from "@/lib/endpoints";
import { meQuery } from "@/lib/auth";
import { isModuleOn } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { TicketStatusPill, CATEGORY, fmtAgo } from "@/components/tickets/kit";
import { isQueuedCleaning, isQueuedImpediment, useOutbox, type QueuedCleaning, type QueuedImpediment } from "@/lib/outbox";
import { fmtDate, todayIso } from "@/lib/format";
import type { Cleaning, Impediment } from "@/lib/types";
import { ImpedimentPill, ImpedimentSheet } from "@/components/field/ImpedimentDetail";
import { PageHeader, PageHelp } from "@/components/layout/PageHeader";
import { DataCard, EmptyState, ErrorState, Pill, SkeletonBlock } from "@/components/ui-kit";
import { CleaningPills, PreviewBanner, fmtTime, isoDay } from "@/components/field/kit";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_app/minhas-limpezas/")({
  validateSearch: (s: Record<string, unknown>): { aba?: "chamados" } => (s["aba"] === "chamados" ? { aba: "chamados" } : {}),
  head: () => ({
    meta: [
      { title: "Minhas limpezas · WCCheck 2.0" },
      { name: "description", content: "Histórico das limpezas que você registrou." },
      { property: "og:title", content: "Minhas limpezas · WCCheck 2.0" },
      { property: "og:description", content: "Histórico das limpezas que você registrou." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyCleaningsPage,
});

function dayTitle(day: string) {
  const t = todayIso();
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yIso = isoDay(y.toISOString());
  return day === t ? `Hoje · ${fmtDate(day)}` : day === yIso ? `Ontem · ${fmtDate(day)}` : fmtDate(day);
}

function MyCleaningsPage() {
  const { aba } = Route.useSearch();
  const navigate = useNavigate({ from: "/minhas-limpezas/" });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PreviewBanner />
      <PageHelp>Aqui ficam as limpezas que você registrou nos últimos dias e os chamados que você abriu. Toque numa limpeza para ver os detalhes. Os registros de "Não consegui limpar" aparecem aqui com o selo "Não realizada" e o motivo.</PageHelp>
      <PageHeader title="Minhas limpezas" subtitle="Suas últimas limpezas e seus chamados." />
      {isModuleOn("chamados") && <div role="tablist" aria-label="Ver" className="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
        {([[undefined, "Limpezas"], ["chamados", "Meus chamados"]] as const).map(([k, label]) => (
          <button key={label} role="tab" aria-selected={aba === k} onClick={() => void navigate({ search: k ? { aba: k } : {} })}
            className={cn("min-h-11 rounded-md text-sm font-semibold", aba === k ? "bg-card text-ink shadow-sm" : "text-muted-foreground")}>{label}</button>
        ))}
      </div>}
      {aba === "chamados" && isModuleOn("chamados") ? <MyTickets /> : <MyCleanings />}
    </div>
  );
}

function MyTickets() {
  const q = useQuery({ queryKey: ["tickets", "mine-opened"], queryFn: () => listTickets({}) });
  if (q.isPending) return <SkeletonBlock rows={4} />;
  if (q.isError) return <ErrorState message="Não foi possível carregar seus chamados." onRetry={() => void q.refetch()} />;
  if (q.data.length === 0) return <EmptyState icon={Wrench} title="Você ainda não abriu chamados." description="Use “Relatar problema” no banheiro quando algo estiver quebrado." />;
  return (
    <DataCard title="Chamados que você abriu" actions={<span className="text-sm tabular-nums text-muted-foreground">{q.data.length}</span>}>
      <ul className="divide-y">
        {q.data.map((t) => (
          <li key={t.id} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="font-bold text-ink">{t.bathroom.name}</span><span className="text-muted-foreground"> · {CATEGORY[t.category].label}</span>
              <span className="block text-xs text-muted-foreground">{t.description} · aberto {fmtAgo(t.opened_at)}</span>
            </span>
            <TicketStatusPill status={t.status} />
          </li>
        ))}
      </ul>
    </DataCard>
  );
}

type Row = { key: string; at: string; day: string; c?: Cleaning | undefined; imp?: Impediment | undefined };

function MyCleanings() {
  const { data: me } = useSuspenseQuery(meQuery);
  const q = useQuery({ queryKey: ["field", "mine"], queryFn: listMyCleanings });
  // Limpezas não realizadas (com motivo) dos últimos 30 dias.
  const since = new Date(); since.setDate(since.getDate() - 30);
  const impFilter = { user_id: me.id, from: isoDay(since.toISOString()), to: todayIso() };
  const imps = useQuery({ queryKey: ["impediments", impFilter], queryFn: () => listImpediments(impFilter) });
  const [open, setOpen] = useState<Impediment | null>(null);
  const queued = useOutbox().items.filter((x): x is QueuedCleaning | QueuedImpediment => isQueuedCleaning(x) || isQueuedImpediment(x));
  const rows: Row[] = [
    ...(q.data ?? []).map((c) => ({ key: `c-${c.id}`, at: c.registered_at, day: isoDay(c.registered_at), c })),
    ...(imps.data ?? []).map((imp) => ({ key: `i-${imp.id}`, at: imp.registered_at, day: imp.date, imp })),
  ].sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(r.day, [...(groups.get(r.day) ?? []), r]);
  const rowCls = "flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left text-sm hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
  return (
    <div className="space-y-4">
      {queued.length > 0 && (
        <DataCard title={<span className="flex items-center gap-2"><CloudOff className="h-4 w-4 text-pending" />Aguardando internet</span>}>
          <ul className="divide-y">
            {queued.map((x) => (
              <li key={x.idempotency_key} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                <span className="w-12 font-semibold tabular-nums text-muted-foreground">{fmtTime(isQueuedImpediment(x) ? x.client_at : x.client_finished_at)}</span>
                <span className="min-w-0 flex-1 font-bold text-ink">{x.bathroom_name}</span>
                <span className="flex flex-wrap gap-1.5">
                  {isQueuedImpediment(x) && <ImpedimentPill item={x} />}
                  <Pill tone="warning">{isQueuedImpediment(x) ? "Guardado no celular" : "Guardada no celular"}</Pill>
                </span>
              </li>
            ))}
          </ul>
        </DataCard>
      )}
      {imps.isError && <p className="text-sm text-muted-foreground">Não foi possível carregar os registros de limpeza não realizada. <button type="button" className="font-semibold text-primary underline" onClick={() => void imps.refetch()}>Tentar de novo</button></p>}
      {q.isPending ? <SkeletonBlock rows={6} /> : q.isError ? <ErrorState message="Não foi possível carregar suas limpezas." onRetry={() => void q.refetch()} /> :
        rows.length === 0 ? (
          <EmptyState icon={ListChecks} title="Você ainda não registrou limpezas." description="Quando registrar, elas aparecem aqui.">
            <Button asChild className="h-12"><Link to="/hoje">Ver o meu dia</Link></Button>
          </EmptyState>
        ) : [...groups.entries()].map(([day, list]) => (
          <DataCard key={day} title={dayTitle(day)} actions={<span className="text-sm tabular-nums text-muted-foreground">{list.length}</span>}>
            <ul className="divide-y">
              {list.map((r) => r.imp ? (
                <li key={r.key}>
                  <button type="button" onClick={() => setOpen(r.imp ?? null)} className={rowCls}>
                    <span className="w-12 font-semibold tabular-nums text-muted-foreground">{r.imp.time}</span>
                    <span className="min-w-0 flex-1"><span className="font-bold text-ink">{r.imp.bathroom.name}</span>{r.imp.bathroom.location && <span className="text-muted-foreground"> · {r.imp.bathroom.location}</span>}</span>
                    <span className="flex flex-wrap gap-1.5"><ImpedimentPill item={r.imp} /></span>
                  </button>
                </li>
              ) : r.c ? (
                <li key={r.key}>
                  <Link to="/minhas-limpezas/$id" params={{ id: String(r.c.id) }} className={rowCls}>
                    <span className="w-12 font-semibold tabular-nums text-muted-foreground">{fmtTime(r.c.registered_at)}</span>
                    <span className="min-w-0 flex-1"><span className="font-bold text-ink">{r.c.bathroom.name}</span>{r.c.location && <span className="text-muted-foreground"> · {r.c.location}</span>}</span>
                    <span className="flex flex-wrap gap-1.5"><CleaningPills c={r.c} /></span>
                  </Link>
                </li>
              ) : null)}
            </ul>
          </DataCard>
        ))}
      <ImpedimentSheet item={open} onClose={() => setOpen(null)} />
    </div>
  );
}
