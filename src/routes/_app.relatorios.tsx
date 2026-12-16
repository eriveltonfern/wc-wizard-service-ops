import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, ChevronRight, History } from "lucide-react";
import { getStats } from "@/lib/endpoints";
import { cn } from "@/lib/utils";
import { isModuleOn } from "@/lib/modules";
import { PageHeader, PageHelp } from "@/components/layout/PageHeader";
import { DataCard, EmptyState, ErrorState, Pill, SkeletonBlock } from "@/components/ui-kit";
import { PreviewBanner } from "@/components/field/kit";
import { ClosingPanel, PrintButton } from "@/components/reports/kit";
import { FilterBar, type FilterSearch, filterKeys, parseFilters, periodText, toStatsFilter, useFilterOptions } from "@/components/reports/filters";
import { ExportGoalsButton, GoalsTab, type GoalsSearch, goalsPeriodText, parseGoalsSearch, toGoalsFilter } from "@/components/reports/GoalsTab";
import { Button } from "@/components/ui/button";

type Tab = "limpezas" | "pessoas" | "fechamento";
type Search = GoalsSearch & { aba?: Tab | undefined };
const TABS: [Tab, string][] = ([["limpezas", "Limpezas por banheiro"], ["pessoas", "Funcionários"], ["fechamento", "Fechamento do mês"]] as [Tab, string][]).filter(([k]) => k !== "fechamento" || isModuleOn("fechamento"));

export const Route = createFileRoute("/_app/relatorios")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = { ...parseFilters(s), ...parseGoalsSearch(s) };
    if (TABS.some(([k]) => k === s["aba"])) out.aba = s["aba"] as Tab;
    return out;
  },
  head: () => ({
    meta: [
      { title: "Relatórios · WCCheck 2.0" },
      { name: "description", content: "Limpezas por banheiro e por dia, por funcionário e fechamento do mês, com filtros combinados e planilha Excel." },
      { property: "og:title", content: "Relatórios · WCCheck 2.0" },
      { property: "og:description", content: "Limpezas por banheiro e por dia, por funcionário e fechamento do mês." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RelatoriosPage,
});

function RelatoriosPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/relatorios" });
  const set = (p: Partial<Search>) => void navigate({ search: { ...search, ...p }, replace: true });
  const tab = search.aba ?? "limpezas";
  const filter = toStatsFilter(search);
  const q = useQuery({ queryKey: ["stats", filter], queryFn: () => getStats(filter), enabled: tab === "pessoas" });
  const o = useFilterOptions(search);
  const scopeText = [o.companies.find((c) => c.id === search.empresa)?.name, o.allContracts.find((c) => c.id === search.contrato)?.code].filter(Boolean).join(" · ") || "Todas as empresas";

  return (
    <div className="space-y-5">
      <div className="print:hidden"><PreviewBanner /></div>
      <div className="print:hidden">
        <PageHelp>
          Obrigatório: pelo menos 1 limpeza por banheiro em cada dia de limpeza (dias da semana do contrato). Limpezas adicionais no mesmo dia também contam. Dia sem limpeza = dia de limpeza que passou sem nenhuma limpeza no banheiro. Dias inativos (inativação, feriado, folga) não contam como falta. Não há aprovação: a limpeza vale quando é enviada.
          <span className="mt-2 block">Em "Limpezas por banheiro", escolha os filtros e clique num banheiro para ver os dias com limpeza, os dias sem limpeza, os dias inativos e cada limpeza. "Por dia" mostra a grade banheiro × dia. "Exportar Excel" baixa a planilha com os mesmos filtros (abas Resumo, Por dia e Detalhamento). "Funcionários" e "Fechamento do mês" mostram só quantidades.</span>
        </PageHelp>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title="Relatórios" subtitle={`${tab === "limpezas" ? goalsPeriodText(search) : periodText(search)} · ${scopeText}`} />
        <div className="flex flex-wrap gap-2 print:hidden">
          {isModuleOn("historico") && <Button asChild variant="outline" className="min-h-10">
            <Link to="/historico" search={{ ...filterKeys(search), periodo: search.periodo ?? "30d" }}><History className="h-4 w-4" />Ver no histórico</Link>
          </Button>}
          {tab === "limpezas" && <ExportGoalsButton filter={toGoalsFilter(search)} />}
          <PrintButton />
        </div>
      </div>

      <div role="tablist" aria-label="Visão do relatório" className="flex gap-1 overflow-x-auto rounded-lg bg-secondary p-1 print:hidden">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => set({ aba: k })}
            className={cn("min-h-10 shrink-0 rounded-md px-4 text-sm font-semibold", tab === k ? "bg-card text-ink shadow-sm" : "text-muted-foreground hover:text-ink")}>{label}</button>
        ))}
      </div>

      {tab !== "limpezas" && <FilterBar search={search} onChange={set} />}

      {tab === "limpezas" ? <GoalsTab search={search} onChange={set} /> : tab === "fechamento" ? (
        search.contrato ? <ClosingPanel contractId={search.contrato} />
          : <DataCard title="Escolha o contrato para fechar o mês">
              <ul className="divide-y">
                {o.contracts.filter((c) => c.status === "active" || c.status === "suspended").map((c) => (
                  <DrillRow key={c.id} onClick={() => set({ contrato: c.id })} title={`${c.code} · ${c.name}`} detail={c.company.name} />
                ))}
              </ul>
            </DataCard>
      ) : q.isPending ? <SkeletonBlock rows={6} /> : q.isError ? <ErrorState message={q.error.message || "Não foi possível carregar o relatório."} onRetry={() => void q.refetch()} />
        : <PeopleTable rows={q.data.by_person} onPick={(id) => set({ pessoa: id })} selected={search.pessoa} historySearch={{ ...filterKeys(search), periodo: search.periodo ?? "30d" }} />}
    </div>
  );
}

function DrillRow({ title, detail, onClick }: { title: string; detail?: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold text-ink">{title}</span>
          {detail && <span className="block truncate text-muted-foreground">{detail}</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  );
}

function PeopleTable({ rows, onPick, selected, historySearch }: {
  rows: { user: { id: number; name: string }; teams: string[]; cleanings: number }[]; onPick: (id: number) => void; selected?: number | undefined; historySearch: FilterSearch;
}) {
  const max = Math.max(1, ...rows.map((r) => r.cleanings));
  if (rows.length === 0) return <EmptyState icon={BarChart3} title="Nenhuma limpeza de funcionário com estes filtros." />;
  return (
    <DataCard title="Funcionários" actions={<span className="text-sm tabular-nums text-muted-foreground">{rows.length}</span>}>
      <ul className="divide-y">
        {rows.map((p) => (
          <li key={p.user.id} className={cn("flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center", selected === p.user.id && "bg-info-soft")}>
            <button type="button" onClick={() => onPick(p.user.id)} className="min-w-0 flex-1 text-left">
              <span className="block font-bold text-ink hover:underline">{p.user.name}</span>
              <span className="block text-muted-foreground">{p.teams.join(", ") || "—"}</span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-primary" style={{ width: `${(p.cleanings / max) * 100}%` }} /></span>
            </button>
            <span className="flex flex-wrap items-center gap-2">
              <Pill tone="info">{p.cleanings} limpeza{p.cleanings === 1 ? "" : "s"} realizada{p.cleanings === 1 ? "" : "s"}</Pill>
              <Button asChild variant="outline" size="sm" className="print:hidden"><Link to="/historico" search={{ ...historySearch, pessoa: p.user.id }}>Limpezas</Link></Button>
            </span>
          </li>
        ))}
      </ul>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">Limpezas realizadas por cada funcionário no período, com as adicionais. Clique no nome para filtrar por esse funcionário.</p>
    </DataCard>
  );
}
