import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueries, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { meQuery } from "@/lib/auth";
import { CheckCircle2 } from "lucide-react";
import { getContractActivation, getStats, listBathrooms, listCompanies, listContracts, listPendingTasks, listRatings, listTickets } from "@/lib/endpoints";
import type { ActivationMissing, Cleaning } from "@/lib/types";
import { PageHeader, PageHelp } from "@/components/layout/PageHeader";
import { AttentionList, AttentionRow, DataCard, ErrorState, KpiCard, KpiGrid, Pill, SkeletonBlock } from "@/components/ui-kit";
import { PreviewBanner, shiftWindowLabel } from "@/components/field/kit";
import { complianceTone, metGoal, pct } from "@/components/reports/kit";
import { RATING_PROBLEM_LABEL, goalSummary, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isModuleOn } from "@/lib/modules";
import { listTeams, listReview } from "@/lib/endpoints";
import { CleaningDetail, MarkPills, timeLine } from "@/components/field/CleaningDetail";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useQueryClient } from "@tanstack/react-query";

export const Route = createFileRoute("/_app/painel")({
  head: () => ({
    meta: [
      { title: "Painel · WCCheck 2.0" },
      { name: "description", content: "Cumprimento das limpezas, pendências, banheiros abaixo da meta e o que precisa de atenção agora." },
      { property: "og:title", content: "Painel · WCCheck 2.0" },
      { property: "og:description", content: "Cumprimento das limpezas, pendências, banheiros abaixo da meta e o que precisa de atenção agora." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PainelPage,
});

const missingPill: Partial<Record<ActivationMissing, string>> = {
  manager: "sem gestor",
  bathroom: "sem banheiro",
  cleaning_team: "sem equipe de limpeza",
  fiscal: "sem fiscal",
  company: "empresa inativa",
};

function reviewDetail(c: Cleaning) {
  const reasons = [
    ...(c.marks.includes("out_of_shift") ? ["Feita depois do prazo do turno"] : []),
    ...(c.marks.includes("offline") ? ["Registrada sem internet e enviada depois"] : []),
  ];
  return [...reasons, timeLine(c), c.user.name].join(" · ");
}

function PainelPage() {
  const { data: me } = useSuspenseQuery(meQuery);
  const isAdmin = me.role === "admin";
  const readOnly = me.role === "fiscal";
  const [cat, setCat] = useState<"" | "chamados" | "conferir" | "avaliacoes" | "empresas" | "atrasadas" | "contratos">("");
  const [period, setPeriod] = useState<"hoje" | "mes">("mes");
  const today = todayIso();
  const filter = period === "hoje" ? { from: today, to: today } : { month: today.slice(0, 7) };
  const numeros = isModuleOn("numeros");
  const limpeza = isModuleOn("limpeza");
  const stats = useQuery({ queryKey: ["stats", filter], queryFn: () => getStats(filter), enabled: numeros });
  const todayStats = useQuery({ queryKey: ["stats", { from: today, to: today }], queryFn: () => getStats({ from: today, to: today }), enabled: numeros });
  const companies = useQuery({ queryKey: ["companies"], queryFn: listCompanies, enabled: isAdmin });
  const noFiscal = (companies.data ?? []).filter((c) => c.status === "active" && c.fiscals_count === 0);
  const contracts = useQuery({ queryKey: ["contracts", { status: "" }], queryFn: () => listContracts() });
  const active = useQuery({ queryKey: ["bathrooms", "active-count"], queryFn: () => listBathrooms({ status: "active" }) });
  const urgent = useQuery({ queryKey: ["tickets", "urgent"], queryFn: () => listTickets({ status: "active", priority: "urgente" }), enabled: isModuleOn("chamados") });
  const urgentRows = urgent.data ?? [];
  const pendingToday = useQuery({ queryKey: ["pending-tasks", "painel", today], queryFn: () => listPendingTasks(), enabled: limpeza });
  const lateRows = (pendingToday.data ?? []).filter((t) => t.kind === "late" && t.date === today);
  const qc = useQueryClient();
  const [openCleaning, setOpenCleaning] = useState<number | null>(null);
  const review = useQuery({ queryKey: ["review", "painel"], queryFn: () => listReview(), enabled: !readOnly && isModuleOn("conferencia") });
  const reviewRows = (review.data?.rows ?? []).filter((c) => !c.review);
  const yesterday = new Date(Date.now() - 86400000);
  const ratings = useQuery({ queryKey: ["ratings", "negative-24h", today], queryFn: () => listRatings({ from: `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`, to: today }), enabled: isModuleOn("avaliacoes") });
  const badRatings = (ratings.data?.rows ?? []).filter((r) => r.score <= 2 && Date.now() - new Date(r.created_at).getTime() < 86400000);
  const all = contracts.data ?? [];
  const drafts = readOnly ? [] : all.filter((c) => c.status === "draft");
  const suspended = readOnly ? [] : all.filter((c) => c.status === "suspended");
  const activations = useQueries({
    queries: drafts.map((c) => ({ queryKey: ["contract", c.id, "activation"], queryFn: () => getContractActivation(c.id) })),
  });
  // Sem o módulo "numeros": cartões só com rotas de cadastro.
  const activeContracts = all.filter((c) => c.status === "active");
  const teams = useQueries({
    queries: (numeros ? [] : activeContracts).map((c) => ({ queryKey: ["contract", c.id, "teams"], queryFn: () => listTeams(c.id) })),
  });
  const teamsCount = teams.reduce((n, q) => n + (q.data?.filter((t) => t.status === "active").length ?? 0), 0);
  const teamsLoading = teams.some((q) => q.isLoading);

  const t = stats.data?.totals;
  const attained = t ? goalSummary(t).attained : null;
  const td = todayStats.data?.totals;
  const below = (stats.data?.by_bathroom ?? []).filter((b) => b.expected > 0 && !metGoal(b.compliance, b.target));
  const num = (loading: boolean, error: boolean, v: ReactNode) => (loading ? "…" : error ? "—" : v ?? "—");
  const LIMIT = 8;
  type Cat = "chamados" | "conferir" | "avaliacoes" | "empresas" | "atrasadas" | "contratos";
  type Row = { key: string; cat: Cat; node: ReactNode };
  const rows: Row[] = [
    ...urgentRows.map((tk) => ({ key: `tk-${tk.id}`, cat: "chamados" as Cat, node: (
      <AttentionRow key={`tk-${tk.id}`} to="/chamados" search={{ chamado: tk.id }} name={`Chamado urgente · ${tk.bathroom.name}`}
        detail={`${tk.description} · ${tk.company.name} · ${tk.contract.code}`}
        pills={<><Pill tone="danger">Urgente</Pill><Pill tone={tk.status === "open" ? "info" : "warning"}>{tk.status === "open" ? "Aberto" : "Em andamento"}</Pill></>} />) })),
    ...reviewRows.map((c) => ({ key: `rv-${c.id}`, cat: "conferir" as Cat, node: (
      <AttentionRow key={`rv-${c.id}`} onClick={() => setOpenCleaning(c.id)} name={`Conferir limpeza · ${c.bathroom.name} · ${all.find((k) => k.id === c.contract.id)?.company.name ?? c.contract.code}`}
        detail={reviewDetail(c)} pills={<MarkPills c={c} />} />) })),
    ...badRatings.map((r) => ({ key: `r-${r.id}`, cat: "avaliacoes" as Cat, node: (
      <AttentionRow key={`r-${r.id}`} to="/avaliacoes" search={{ dias: 7, banheiro: r.bathroom.id }} name={`Avaliação ruim · ${r.bathroom.name}`}
        detail={`${r.problems.map((p) => RATING_PROBLEM_LABEL[p]).join(", ") || "Sem problema marcado"}${r.comment ? ` · “${r.comment}”` : ""} · ${r.company.name}`}
        pills={<Pill tone="danger">Nota {r.score}</Pill>} />) })),
    ...noFiscal.map((co) => ({ key: `co-${co.id}`, cat: "empresas" as Cat, node: (
      <AttentionRow key={`co-${co.id}`} to="/empresas/$id" params={{ id: String(co.id) }} name={co.name}
        detail={`Empresa · ${co.contracts_count} contrato${co.contracts_count === 1 ? "" : "s"}`} pills={<Pill tone="danger">Sem fiscal</Pill>} />) })),
    ...lateRows.map((t) => ({ key: `late-${t.id}`, cat: "atrasadas" as Cat, node: (
      <AttentionRow key={`late-${t.id}`} {...(readOnly ? {} : { to: "/pendencias" })} name={`Limpeza atrasada · ${t.bathroom.name}`}
        detail={`${shiftWindowLabel(t.shift, t.shift_end)} · prazo era ${t.shift_ends_at} · ${t.contract.code}`}
        pills={<Pill tone="danger">Atrasada</Pill>} />) })),
    ...drafts.map((c, i) => ({ key: `c-${c.id}`, cat: "contratos" as Cat, node: (
      <AttentionRow key={c.id} to="/contratos/$id" params={{ id: String(c.id) }} name={c.name} detail={`${c.code} · ${c.company.name}`}
        pills={<><Pill tone="info">Rascunho</Pill>{activations[i]?.data?.missing.map((m) => missingPill[m] && <Pill key={m} tone="warning">{missingPill[m]}</Pill>)}</>} />) })),
    ...suspended.map((c) => ({ key: `s-${c.id}`, cat: "contratos" as Cat, node: (
      <AttentionRow key={c.id} to="/contratos/$id" params={{ id: String(c.id) }} name={c.name} detail={`${c.code} · ${c.company.name}`} pills={<Pill tone="warning">Suspenso</Pill>} />) })),
  ];
  const cats = ([["chamados", "Chamados urgentes"], ["conferir", "Conferir"], ["avaliacoes", "Avaliações ruins"], ["empresas", "Empresas"], ["atrasadas", "Atrasadas"], ["contratos", "Contratos"]] as const)
    .map(([k, label]) => ({ k, label, n: rows.filter((r) => r.cat === k).length })).filter((c) => c.n > 0);
  const shown = cat ? rows.filter((r) => r.cat === cat) : rows;
  const periodLabel = period === "hoje" ? "de hoje" : "do mês";

  return (
    <div className="space-y-6">
      <PreviewBanner />
      <Sheet open={openCleaning !== null} onOpenChange={(o) => { if (!o) setOpenCleaning(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetTitle className="sr-only">Conferir limpeza</SheetTitle>
          <SheetDescription className="sr-only">Fotos, checklist e ações.</SheetDescription>
          {openCleaning !== null && <CleaningDetail id={openCleaning} onClose={() => { setOpenCleaning(null); void qc.invalidateQueries({ queryKey: ["review"] }); }} />}
        </SheetContent>
      </Sheet>
      <PageHelp>
        {readOnly ? "Os números mostram a meta atingida dos contratos que você acompanha. É só para leitura." : "Os números do topo mostram a meta atingida das limpezas."}{" "}
        % atingido = executadas ÷ meta. Extras aparecem à parte e não entram na meta. Use "Hoje" ou "Este mês" para trocar o período.
        A meta do mês pode ser digitada no contrato (Regras → Meta do mês). Se ficar em branco, o sistema calcula: banheiros × dias de limpeza × limpezas por dia.
        Em "Precisa de atenção" ficam só coisas de agora: limpezas atrasadas de hoje, chamados urgentes, limpezas marcadas para conferir (com o motivo), avaliações com nota 1–2 das últimas 24 horas, empresas sem fiscal e contratos parados. Números do mês ficam nos cartões do topo e em Relatórios.
      </PageHelp>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader title={readOnly ? "Painel do contrato" : "Painel"} subtitle="O que precisa da sua atenção agora." />
        {numeros && <div role="tablist" aria-label="Período" className="inline-grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
          {([["hoje", "Hoje"], ["mes", "Este mês"]] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={period === k} onClick={() => setPeriod(k)}
              className={cn("min-h-10 rounded-md px-4 text-sm font-semibold", period === k ? "bg-card text-ink shadow-sm" : "text-muted-foreground")}>{label}</button>
          ))}
        </div>}
      </div>

      {numeros ? (
      <KpiGrid>
        <KpiCard label="Meta atingida" tone={complianceTone(attained, t?.target)} value={num(stats.isLoading, stats.isError, pct(attained))}
          caption={t ? t.goal != null ? `${t.done} de ${t.goal} limpezas (meta do mês)` : `${t.done} de ${t.expected} limpezas da meta ${periodLabel}` : " "} />
        <KpiCard label="Limpezas pendentes" tone={td?.late_pending ? "warning" : "info"} value={num(todayStats.isLoading, todayStats.isError, td?.pending)}
          caption={td ? `hoje · ${td.late_pending} atrasada${td.late_pending === 1 ? "" : "s"}` : " "} {...(readOnly || !limpeza ? {} : { to: "/pendencias" })} />
        <KpiCard label="Abaixo da meta" tone={below.length ? "danger" : "success"} value={num(stats.isLoading, stats.isError, below.length)}
          caption={`banheiros abaixo da meta do contrato ${periodLabel}`} />
        <KpiCard label="Banheiros ativos" tone="neutral" value={num(active.isLoading, active.isError, active.data?.total)} caption="no seu escopo" to="/banheiros" />
      </KpiGrid>
      ) : (
      <KpiGrid>
        <KpiCard label="Contratos ativos" tone="success" value={num(contracts.isLoading, contracts.isError, activeContracts.length)} caption="em andamento" to="/contratos" />
        <KpiCard label="Em rascunho" tone={drafts.length ? "info" : "neutral"} value={num(contracts.isLoading, contracts.isError, all.filter((c) => c.status === "draft").length)} caption="contratos ainda não ativados" to="/contratos" />
        <KpiCard label="Banheiros ativos" tone="neutral" value={num(active.isLoading, active.isError, active.data?.total)} caption="no seu escopo" to="/banheiros" />
        <KpiCard label="Equipes" tone="info" value={num(contracts.isLoading || teamsLoading, contracts.isError, teamsCount)} caption="equipes ativas nos contratos ativos" />
      </KpiGrid>
      )}

      <div className={cn("grid gap-6", numeros && "lg:grid-cols-3")}>
        <div className={cn("space-y-3", numeros && "lg:col-span-2")}>
          {cats.length > 1 && (
            <div role="group" aria-label="Filtrar o que precisa de atenção" className="flex flex-wrap gap-2">
              {[{ k: "" as const, label: "Tudo", n: rows.length }, ...cats].map((c) => (
                <button key={c.k || "all"} type="button" aria-pressed={cat === c.k} onClick={() => setCat(c.k)}
                  className={cn("inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm font-semibold",
                    cat === c.k ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-ink")}>
                  {c.label}<span className="tabular-nums opacity-80">{c.n}</span>
                </button>
              ))}
            </div>
          )}
          {stats.isLoading || contracts.isLoading || pendingToday.isLoading ? <SkeletonBlock label="Carregando…" />
            : stats.isError || contracts.isError || pendingToday.isError ? <ErrorState message="Não foi possível carregar o painel." onRetry={() => { void stats.refetch(); void contracts.refetch(); void pendingToday.refetch(); }} />
            : (
              <AttentionList title="Precisa de atenção" count={shown.length}
                empty={<p className="flex items-center justify-center gap-2 text-sm font-semibold text-success"><CheckCircle2 className="h-5 w-5" />Tudo em dia.</p>}
                footer={shown.length > LIMIT ? (readOnly ? `Mais ${shown.length - LIMIT} itens.` : <>Mais {shown.length - LIMIT} em <Link to="/pendencias" className="font-semibold text-primary hover:underline">Pendências</Link></>) : undefined}>
                {shown.slice(0, LIMIT).map((r) => r.node)}
              </AttentionList>
            )}
        </div>

        {numeros && <div>
          {stats.isLoading ? <SkeletonBlock rows={4} /> : stats.data && (
            <DataCard title="Meta atingida por contrato" actions={<span className="text-sm text-muted-foreground">{period === "hoje" ? "Hoje" : "Este mês"}</span>}>
              {stats.data.by_contract.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum contrato ativo com limpezas no período.</p> : (
                <ul className="divide-y">
                  {[...stats.data.by_contract].sort((a, b) => (goalSummary(a).attained ?? 1) - (goalSummary(b).attained ?? 1)).map((c) => (
                    <AttentionRow key={c.contract.id} to="/contratos/$id" params={{ id: String(c.contract.id) }} name={c.contract.name}
                      detail={`${c.contract.code} · ${c.done} de ${goalSummary(c).value}${c.goal != null ? " limpezas (meta do mês)" : ""}${c.extras ? ` · ${c.extras} extra${c.extras === 1 ? "" : "s"}` : ""}`}
                      progress={{ value: (goalSummary(c).attained ?? 0) * 100, tone: complianceTone(goalSummary(c).attained, c.target) }}
                      pills={<Pill tone={complianceTone(goalSummary(c).attained, c.target)}>{pct(goalSummary(c).attained)}</Pill>} />
                  ))}
                </ul>
              )}
            </DataCard>
          )}
        </div>}
      </div>
    </div>
  );
}
