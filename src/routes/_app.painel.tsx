import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueries, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { meQuery } from "@/lib/auth";
import { CheckCircle2 } from "lucide-react";
import { getContractActivation, getGoals, listBathrooms, listCompanies, listContracts, listPendingTasks, listRatings, listTickets } from "@/lib/endpoints";
import type { ActivationMissing, Impediment } from "@/lib/types";
import { ImpedimentSheet } from "@/components/field/ImpedimentDetail";
import { PageHeader, PageHelp } from "@/components/layout/PageHeader";
import { AttentionList, AttentionRow, DataCard, ErrorState, KpiCard, KpiGrid, Pill, SkeletonBlock } from "@/components/ui-kit";
import { PreviewBanner, shiftWindowLabel } from "@/components/field/kit";
import { RATING_PROBLEM_LABEL, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isModuleOn } from "@/lib/modules";
import { listTeams } from "@/lib/endpoints";

export const Route = createFileRoute("/_app/painel")({
  head: () => ({
    meta: [
      { title: "Painel · WCCheck 2.0" },
      { name: "description", content: "Banheiros limpos e não limpos hoje, limpezas do mês por banheiro e o que precisa de atenção agora." },
      { property: "og:title", content: "Painel · WCCheck 2.0" },
      { property: "og:description", content: "Banheiros limpos e não limpos hoje, limpezas do mês por banheiro e o que precisa de atenção agora." },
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

function PainelPage() {
  const { data: me } = useSuspenseQuery(meQuery);
  const isAdmin = me.role === "admin";
  const readOnly = me.role === "fiscal";
  const [cat, setCat] = useState<"" | "chamados" | "avaliacoes" | "empresas" | "atrasadas" | "contratos">("");
  const [period, setPeriod] = useState<"hoje" | "mes">("hoje");
  const [imp, setImp] = useState<Impediment | null>(null);
  const today = todayIso();
  const month = today.slice(0, 7);
  const numeros = isModuleOn("numeros");
  const limpeza = isModuleOn("limpeza");
  const relatorios = isModuleOn("relatorios");
  // Limpezas por banheiro (/goals): "Hoje" pede só o dia de hoje; "Este mês", o mês atual.
  const goalsFilter = period === "hoje" ? { from: today, to: today } : { month };
  const goals = useQuery({ queryKey: ["goals", goalsFilter], queryFn: () => getGoals(goalsFilter), enabled: numeros });
  const companies = useQuery({ queryKey: ["companies"], queryFn: listCompanies, enabled: isAdmin });
  const noFiscal = (companies.data ?? []).filter((c) => c.status === "active" && c.fiscals_count === 0);
  const contracts = useQuery({ queryKey: ["contracts", { status: "" }], queryFn: () => listContracts() });
  const active = useQuery({ queryKey: ["bathrooms", "active-count"], queryFn: () => listBathrooms({ status: "active" }) });
  const urgent = useQuery({ queryKey: ["tickets", "urgent"], queryFn: () => listTickets({ status: "active", priority: "urgente" }), enabled: isModuleOn("chamados") });
  const urgentRows = urgent.data ?? [];
  const pendingToday = useQuery({ queryKey: ["pending-tasks", "painel", today], queryFn: () => listPendingTasks(), enabled: limpeza });
  const lateRows = (pendingToday.data ?? []).filter((t) => t.kind === "late" && t.date === today);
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

  const g = goals.data?.summary;
  const bathrooms = goals.data?.bathrooms ?? [];
  const notCleaned = bathrooms.filter((b) => b.expected_today && b.done_today === 0);
  const cleaned = bathrooms.filter((b) => b.done_today > 0);
  const byMissed = [...bathrooms].sort((a, b) => b.days_missed - a.days_missed || a.bathroom.name.localeCompare(b.bathroom.name, "pt-BR"));
  const gn = (v: ReactNode) => (goals.isPending ? "…" : goals.isError ? "—" : v ?? "—");
  const num = (loading: boolean, error: boolean, v: ReactNode) => (loading ? "…" : error ? "—" : v ?? "—");
  const LIMIT = 8;
  type Cat = "chamados" | "avaliacoes" | "empresas" | "atrasadas" | "contratos";
  type Row = { key: string; cat: Cat; node: ReactNode };
  const rows: Row[] = [
    ...urgentRows.map((tk) => ({ key: `tk-${tk.id}`, cat: "chamados" as Cat, node: (
      <AttentionRow key={`tk-${tk.id}`} to="/chamados" search={{ chamado: tk.id }} name={`Chamado urgente · ${tk.bathroom.name}`}
        detail={`${tk.description} · ${tk.company.name} · ${tk.contract.code}`}
        pills={<><Pill tone="danger">Urgente</Pill><Pill tone={tk.status === "open" ? "info" : "warning"}>{tk.status === "open" ? "Aberto" : "Em andamento"}</Pill></>} />) })),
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
  const cats = ([["chamados", "Chamados urgentes"], ["avaliacoes", "Avaliações ruins"], ["empresas", "Empresas"], ["atrasadas", "Atrasadas"], ["contratos", "Contratos"]] as const)
    .map(([k, label]) => ({ k, label, n: rows.filter((r) => r.cat === k).length })).filter((c) => c.n > 0);
  const shown = cat ? rows.filter((r) => r.cat === cat) : rows;

  return (
    <div className="space-y-6">
      <PreviewBanner />
      <PageHelp>
        {readOnly ? "Os números mostram os contratos que você acompanha. É só para leitura. " : ""}
        Obrigatório: pelo menos 1 limpeza por banheiro em cada dia de limpeza (dias da semana do contrato). Limpezas adicionais no mesmo dia também contam. Dia sem limpeza = dia de limpeza que passou sem nenhuma limpeza no banheiro. Dias inativos (inativação, feriado, folga) não contam como falta. Não há aprovação: a limpeza vale quando é enviada.
        <span className="mt-2 block">"Hoje" mostra quais banheiros já foram limpos e quais ainda não. "Este mês" mostra quantas limpezas cada banheiro teve e os dias sem limpeza. Quando o funcionário registra "Não consegui limpar", o motivo aparece no banheiro em "Não limpos hoje": clique para ver a foto, o horário e a observação. Em "Precisa de atenção" ficam só coisas de agora: limpezas atrasadas de hoje, chamados urgentes, avaliações com nota 1–2 das últimas 24 horas, empresas sem fiscal e contratos parados.</span>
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

      {numeros && period === "hoje" ? (
      <KpiGrid>
        <KpiCard label="Limpezas obrigatórias hoje" tone="info" value={gn(g?.today.required)} caption="1 por banheiro ativo" />
        <KpiCard label="Banheiros limpos" tone="success" value={gn(g?.today.cleaned)} caption={g ? `de ${g.today.required}` : " "} />
        <KpiCard label="Banheiros não limpos" tone={g?.today.not_cleaned ? "danger" : "success"} value={gn(g?.today.not_cleaned)} caption={g?.today.not_cleaned_with_reason ? `${g.today.not_cleaned_with_reason} com motivo informado` : "ainda sem limpeza hoje"} />
        <KpiCard label="Limpezas realizadas hoje" tone="info" value={gn(g?.today.cleanings)} caption="inclui as adicionais" />
      </KpiGrid>
      ) : numeros ? (
      <KpiGrid>
        <KpiCard label="Limpezas realizadas" tone="info" value={gn(g?.done)} caption="no mês, inclui as adicionais" />
        <KpiCard label="Banheiros ativos" tone="success" value={gn(g?.active_today)} caption="hoje" to="/banheiros" />
        <KpiCard label="Dias sem limpeza" tone={g?.days_missed ? "danger" : "success"} value={gn(g?.days_missed)} caption="soma de dias em que um banheiro ficou sem limpeza" />
        <KpiCard label="Banheiros com dia sem limpeza" tone={g?.bathrooms_with_missed ? "danger" : "success"} value={gn(g?.bathrooms_with_missed)} caption={g ? `de ${g.bathrooms} banheiro${g.bathrooms === 1 ? "" : "s"}` : " "}
          {...(relatorios ? { to: "/relatorios" } : {})} />
      </KpiGrid>
      ) : (
      <KpiGrid>
        <KpiCard label="Contratos ativos" tone="success" value={num(contracts.isLoading, contracts.isError, activeContracts.length)} caption="em andamento" to="/contratos" />
        <KpiCard label="Em rascunho" tone={drafts.length ? "info" : "neutral"} value={num(contracts.isLoading, contracts.isError, all.filter((c) => c.status === "draft").length)} caption="contratos ainda não ativados" to="/contratos" />
        <KpiCard label="Banheiros ativos" tone="neutral" value={num(active.isLoading, active.isError, active.data?.total)} caption="no seu escopo" to="/banheiros" />
        <KpiCard label="Equipes" tone="info" value={num(contracts.isLoading || teamsLoading, contracts.isError, teamsCount)} caption="equipes ativas nos contratos ativos" />
      </KpiGrid>
      )}

      {numeros && (goals.isPending ? <SkeletonBlock rows={4} label="Carregando as limpezas…" />
        : goals.isError ? <ErrorState message="Não foi possível carregar as limpezas." onRetry={() => void goals.refetch()} />
        : period === "hoje" ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <DataCard title="Não limpos hoje" actions={<span className={cn("text-sm font-semibold tabular-nums", notCleaned.length ? "text-danger" : "text-muted-foreground")}>{notCleaned.length}</span>}>
              {notCleaned.length === 0 ? <p className="flex items-center justify-center gap-2 px-4 py-8 text-sm font-semibold text-success"><CheckCircle2 className="h-5 w-5" />Todos os banheiros de hoje já foram limpos.</p> : (
                <ul className="max-h-96 divide-y overflow-y-auto">
                  {notCleaned.map((b) => b.impediment_today
                    ? <AttentionRow key={b.bathroom.id} onClick={() => setImp(b.impediment_today ?? null)} name={b.bathroom.name} detail={b.bathroom.location || b.contract.code} pills={<Pill tone="danger">{b.impediment_today.reason_label}</Pill>} />
                    : <AttentionRow key={b.bathroom.id} to="/banheiros/$id" params={{ id: String(b.bathroom.id) }} name={b.bathroom.name} detail={b.bathroom.location || b.contract.code} pills={<Pill tone="danger">Sem limpeza</Pill>} />)}
                </ul>
              )}
            </DataCard>
            <DataCard title="Limpos hoje" actions={<span className="text-sm font-semibold tabular-nums text-muted-foreground">{cleaned.length}</span>}>
              {cleaned.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum banheiro limpo hoje ainda.</p> : (
                <ul className="max-h-96 divide-y overflow-y-auto">
                  {cleaned.map((b) => <AttentionRow key={b.bathroom.id} to="/banheiros/$id" params={{ id: String(b.bathroom.id) }} name={b.bathroom.name} detail={b.bathroom.location || b.contract.code}
                    pills={<Pill tone="success">{b.done_today} limpeza{b.done_today === 1 ? "" : "s"}</Pill>} />)}
                </ul>
              )}
            </DataCard>
          </div>
        ) : (
          <DataCard title="Limpezas por banheiro no mês" actions={relatorios ? <Link to="/relatorios" className="text-sm font-semibold text-primary hover:underline">Ver relatório</Link> : undefined}>
            {byMissed.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum banheiro neste mês.</p> : (
              <div className="max-h-[28rem] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-secondary text-left text-xs uppercase text-muted-foreground">
                    <tr><th className="px-4 py-2">Banheiro</th><th className="px-4 py-2 text-right">Limpezas no mês</th><th className="px-4 py-2 text-right">Dias com limpeza</th><th className="px-4 py-2 text-right">Dias sem limpeza</th><th className="px-4 py-2 text-right">Não realizadas (motivo)</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {byMissed.map((b) => (
                      <tr key={b.bathroom.id}>
                        <td className="px-4 py-2.5"><Link to="/banheiros/$id" params={{ id: String(b.bathroom.id) }} className="font-bold text-ink hover:underline">{b.bathroom.name}</Link>
                          <span className="block text-xs text-muted-foreground">{[b.bathroom.location, b.contract.code].filter(Boolean).join(" · ")}</span></td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-ink">{b.done}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{b.days_cleaned}</td>
                        <td className={cn("px-4 py-2.5 text-right tabular-nums", b.days_missed > 0 && "font-bold text-danger")}>{b.days_missed}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{b.impediments?.length ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DataCard>
        ))}

      <div className="space-y-3">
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
          {contracts.isLoading || pendingToday.isLoading ? <SkeletonBlock label="Carregando…" />
            : contracts.isError || pendingToday.isError ? <ErrorState message="Não foi possível carregar o painel." onRetry={() => { void contracts.refetch(); void pendingToday.refetch(); }} />
            : (
              <AttentionList title="Precisa de atenção" count={shown.length}
                empty={<p className="flex items-center justify-center gap-2 text-sm font-semibold text-success"><CheckCircle2 className="h-5 w-5" />Tudo em dia.</p>}
                footer={shown.length > LIMIT ? (readOnly ? `Mais ${shown.length - LIMIT} itens.` : <>Mais {shown.length - LIMIT} em <Link to="/pendencias" className="font-semibold text-primary hover:underline">Pendências</Link></>) : undefined}>
                {shown.slice(0, LIMIT).map((r) => r.node)}
              </AttentionList>
            )}
      </div>
      <ImpedimentSheet item={imp} onClose={() => setImp(null)} />
    </div>
  );
}
