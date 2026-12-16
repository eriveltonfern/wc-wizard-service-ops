// Relatórios → "Metas por banheiro". Todos os números vêm prontos de GET /goals; a tela só exibe.
import { Fragment, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Download, Keyboard, Loader2, Toilet } from "lucide-react";
import { toast } from "sonner";
import { exportGoals, getGoals } from "@/lib/endpoints";
import { downloadBlob } from "@/lib/download";
import { fmtDate, fmtShort, todayIso } from "@/lib/format";
import type { GoalBathroom, GoalsFilter } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DataCard, EmptyState, ErrorState, KpiCard, KpiGrid, Pill, SkeletonBlock } from "@/components/ui-kit";
import { NativeSelect } from "@/components/contracts/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type FilterSearch, useFilterOptions } from "./filters";
import { GOAL_STATUS, goalTone, pct } from "./kit";

export type GoalsSearch = FilterSearch & {
  /** Banheiros escolhidos: "1,2,3". */
  banheiros?: string | undefined; situacao?: "active" | "inactive" | undefined; limpezas?: "cancelled" | "all" | undefined;
};
const idRe = /^\d+(,\d+)*$/;
/** Lê da URL os filtros próprios desta aba. */
export function parseGoalsSearch(s: Record<string, unknown>): Pick<GoalsSearch, "banheiros" | "situacao" | "limpezas"> {
  const out: Pick<GoalsSearch, "banheiros" | "situacao" | "limpezas"> = {};
  const b = String(s["banheiros"] ?? "");
  if (idRe.test(b)) out.banheiros = b;
  if (s["situacao"] === "active" || s["situacao"] === "inactive") out.situacao = s["situacao"];
  if (s["limpezas"] === "cancelled" || s["limpezas"] === "all") out.limpezas = s["limpezas"];
  return out;
}
/** Primeiro e último dia do mês atual. */
export function currentMonthBounds() {
  const month = todayIso().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  return { month, from: `${month}-01`, to: `${month}-${String(new Date(y!, m!, 0).getDate()).padStart(2, "0")}` };
}
/** Filtros da tela → filtro do servidor. Sem datas escolhidas = mês atual inteiro. */
export function toGoalsFilter(s: GoalsSearch): GoalsFilter {
  const cur = currentMonthBounds();
  const base: GoalsFilter = { company_id: s.empresa, contract_id: s.contrato, bathroom_ids: s.banheiros, user_id: s.pessoa, bathroom_state: s.situacao, cleaning_status: s.limpezas };
  if (!s.de && !s.ate) return { ...base, month: cur.month };
  return { ...base, from: s.de ?? cur.from, to: s.ate ?? cur.to };
}
export function goalsPeriodText(s: GoalsSearch) {
  const cur = currentMonthBounds();
  return `${fmtDate(s.de ?? cur.from)} a ${fmtDate(s.ate ?? cur.to)}`;
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-xs font-semibold text-muted-foreground"><span className="block">{label}</span>{children}</label>;
}

function BathroomsPicker({ value, options, onChange }: { value: number[]; options: { id: number; name: string; sub: string }[]; onChange: (ids: number[]) => void }) {
  const label = value.length === 0 ? "Todos os banheiros" : value.length === 1 ? (options.find((o) => o.id === value[0])?.name ?? "1 banheiro") : `${value.length} banheiros`;
  return (
    <div className="space-y-1 text-xs font-semibold text-muted-foreground">
      <span className="block" id="gf-banheiros">Banheiros</span>
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" aria-labelledby="gf-banheiros" className="h-10 w-full justify-between font-normal text-foreground">
            <span className="truncate">{label}</span><ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <div className="flex items-center justify-between border-b px-3 py-2 text-sm">
            <span className="font-semibold text-ink">{value.length ? `${value.length} escolhido${value.length === 1 ? "" : "s"}` : "Todos"}</span>
            {value.length > 0 && <Button variant="ghost" size="sm" className="h-8" onClick={() => onChange([])}>Limpar</Button>}
          </div>
          {options.length === 0 ? <p className="px-3 py-4 text-sm text-muted-foreground">Nenhum banheiro neste filtro.</p> : (
            <ul className="max-h-64 overflow-y-auto py-1">
              {options.map((o) => {
                const on = value.includes(o.id);
                return (
                  <li key={o.id}>
                    <label className="flex min-h-10 cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-secondary/60">
                      <Checkbox checked={on} onCheckedChange={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])} />
                      <span className="min-w-0"><span className="block truncate text-ink">{o.name}</span>{o.sub && <span className="block truncate text-xs text-muted-foreground">{o.sub}</span>}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

function GoalsFilters({ search, onChange }: { search: GoalsSearch; onChange: (p: Partial<GoalsSearch>) => void }) {
  const o = useFilterOptions(search);
  const cur = currentMonthBounds();
  const picked = (search.banheiros ?? "").split(",").map(Number).filter((n) => n > 0);
  const hasAny = !!(search.empresa || search.contrato || search.banheiros || search.pessoa || search.de || search.ate || search.situacao || search.limpezas);
  return (
    <section aria-label="Filtros" className="space-y-3 rounded-[10px] border bg-card p-4 print:hidden">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Labeled label="Empresa">
          <NativeSelect value={search.empresa ?? ""} onChange={(e) => onChange({ empresa: e.target.value ? Number(e.target.value) : undefined, contrato: undefined, banheiros: undefined })}>
            <option value="">Todas as empresas</option>
            {o.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </Labeled>
        <Labeled label="Contrato">
          <NativeSelect value={search.contrato ?? ""} onChange={(e) => onChange({ contrato: e.target.value ? Number(e.target.value) : undefined, banheiros: undefined })}>
            <option value="">Todos os contratos</option>
            {o.contracts.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
          </NativeSelect>
        </Labeled>
        <BathroomsPicker value={picked} onChange={(ids) => onChange({ banheiros: ids.length ? ids.join(",") : undefined })}
          options={o.bathrooms.map((b) => ({ id: b.id, name: b.name, sub: [b.location?.name, search.contrato ? undefined : b.contract.code].filter(Boolean).join(" · ") }))} />
        <Labeled label="Colaborador">
          <NativeSelect value={search.pessoa ?? ""} onChange={(e) => onChange({ pessoa: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">Todos os colaboradores</option>
            {o.people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </NativeSelect>
        </Labeled>
        <Labeled label="Data inicial"><Input type="date" className="h-10" value={search.de ?? cur.from} max={search.ate ?? cur.to} onChange={(e) => onChange({ de: e.target.value || undefined })} /></Labeled>
        <Labeled label="Data final"><Input type="date" className="h-10" value={search.ate ?? cur.to} min={search.de ?? cur.from} onChange={(e) => onChange({ ate: e.target.value || undefined })} /></Labeled>
        <Labeled label="Situação do banheiro">
          <NativeSelect value={search.situacao ?? ""} onChange={(e) => onChange({ situacao: (e.target.value || undefined) as GoalsSearch["situacao"] })}>
            <option value="">Todos</option><option value="active">Ativo</option><option value="inactive">Inativo</option>
          </NativeSelect>
        </Labeled>
        <Labeled label="Status da limpeza">
          <NativeSelect value={search.limpezas ?? ""} onChange={(e) => onChange({ limpezas: (e.target.value || undefined) as GoalsSearch["limpezas"] })}>
            <option value="">Válidas</option><option value="cancelled">Canceladas</option><option value="all">Todas</option>
          </NativeSelect>
        </Labeled>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Mostrando <strong className="text-ink">{goalsPeriodText(search)}</strong></span>
        {hasAny && <Button variant="ghost" size="sm" className="h-8" onClick={() => onChange({ empresa: undefined, contrato: undefined, banheiros: undefined, pessoa: undefined, de: undefined, ate: undefined, situacao: undefined, limpezas: undefined })}>Limpar filtros</Button>}
      </div>
    </section>
  );
}

/** Baixa a planilha com os mesmos filtros da tela. */
export function ExportGoalsButton({ filter }: { filter: GoalsFilter }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const { blob, filename } = await exportGoals(filter);
      downloadBlob(blob, filename);
      toast.success("Planilha baixada.");
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Não foi possível baixar a planilha. Tente de novo.");
    } finally { setBusy(false); }
  }
  return (
    <Button variant="outline" className="min-h-10" disabled={busy} onClick={() => void run()}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Exportar Excel
    </Button>
  );
}

const dateList = (dates: string[]) => {
  const count = new Map<string, number>();
  for (const d of dates) count.set(d, (count.get(d) ?? 0) + 1);
  return [...count].sort(([a], [b]) => a.localeCompare(b)).map(([d, n]) => (n > 1 ? `${fmtShort(d)} (${n})` : fmtShort(d))).join(", ");
};

function DetailBlock({ title, empty, children }: { title: string; empty: boolean; children: ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <div className="mt-1 text-sm text-ink">{empty ? <span className="text-muted-foreground">Nenhum.</span> : children}</div>
    </div>
  );
}

function RowDetail({ b, filter }: { b: GoalBathroom; filter: GoalsFilter }) {
  // As limpezas uma a uma só são pedidas ao abrir a linha (detail=1).
  const f: GoalsFilter = { ...filter, bathroom_ids: String(b.bathroom.id), detail: 1 };
  const q = useQuery({ queryKey: ["goals", f], queryFn: () => getGoals(f) });
  const cleanings = q.data?.bathrooms[0]?.cleanings ?? [];
  return (
    <div className="space-y-4 bg-secondary/40 px-4 py-4">
      <div className="grid gap-4 md:grid-cols-3">
        <DetailBlock title={`Datas das limpezas (${b.cleaning_dates.length})`} empty={b.cleaning_dates.length === 0}>{dateList(b.cleaning_dates)}</DetailBlock>
        <DetailBlock title={`Dias sem limpeza (${b.missed_dates.length})`} empty={b.missed_dates.length === 0}><span className="text-danger">{dateList(b.missed_dates)}</span></DetailBlock>
        <DetailBlock title={`Dias inativos (${b.inactive_dates.length})`} empty={b.inactive_dates.length === 0}>
          <ul className="space-y-0.5">{b.inactive_dates.map((d) => <li key={d.date}><span className="tabular-nums">{fmtDate(d.date)}</span><span className="text-muted-foreground"> · {d.reason}</span></li>)}</ul>
        </DetailBlock>
      </div>
      {q.isPending ? <p className="text-sm text-muted-foreground">Carregando limpezas…</p> : q.isError ? <p className="text-sm text-danger">Não foi possível carregar as limpezas. <button type="button" className="font-semibold underline" onClick={() => void q.refetch()}>Tentar de novo</button></p>
        : cleanings.length > 0 && (
          <div className="overflow-x-auto rounded-md border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase text-muted-foreground">
                <tr><th className="px-3 py-2">Data</th><th className="px-3 py-2">Check-in</th><th className="px-3 py-2">Conclusão</th><th className="px-3 py-2">Colaborador</th><th className="px-3 py-2">Checklist</th><th className="px-3 py-2">Situação</th></tr>
              </thead>
              <tbody className="divide-y">
                {cleanings.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 tabular-nums">{fmtDate(c.date)}</td>
                    <td className="px-3 py-2 tabular-nums">{c.started_time ?? "—"}</td>
                    <td className="px-3 py-2 tabular-nums">{c.finished_time ?? "—"}</td>
                    <td className="px-3 py-2">{typeof c.user === "string" ? c.user : c.user?.name ?? "—"}</td>
                    <td className="px-3 py-2 tabular-nums">{c.checklist.answered} de {c.checklist.total}</td>
                    <td className="px-3 py-2">{c.status === "cancelled" ? <Pill tone="neutral">Cancelada{c.cancel_reason ? `: ${c.cancel_reason}` : ""}</Pill> : <Pill tone="success">Válida</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

export function GoalsTab({ search, onChange }: { search: GoalsSearch; onChange: (p: Partial<GoalsSearch>) => void }) {
  const filter = toGoalsFilter(search);
  const q = useQuery({ queryKey: ["goals", filter], queryFn: () => getGoals(filter) });
  const [open, setOpen] = useState<number | null>(null);
  const s = q.data?.summary;
  const ended = q.data?.period.ended ?? false;
  const n = (v: ReactNode) => (q.isPending ? "…" : q.isError ? "—" : v);
  return (
    <>
      <GoalsFilters search={search} onChange={onChange} />
      <KpiGrid>
        <KpiCard label="Meta inicial" tone="neutral" value={n(s?.initial_goal)} caption="1 por dia de limpeza ou a meta digitada" />
        <KpiCard label="Dias inativos" tone={s?.inactive_days ? "warning" : "neutral"} value={n(s?.inactive_days)} caption="inativações, feriados e folgas" />
        <KpiCard label="Meta ajustada" tone="info" value={n(s?.adjusted_goal)} caption="meta inicial − dias inativos" />
        <KpiCard label="Realizadas" tone="info" value={n(s?.done)} caption="todas as limpezas contam" />
        <KpiCard label="Pendentes" tone={s?.pending ? "warning" : "success"} value={n(s?.pending)} caption="meta ajustada − realizadas" />
        <KpiCard label="% de cumprimento" tone={goalTone(s?.attainment, ended)} value={n(pct(s?.attainment))} caption={s ? `${s.done} de ${s.adjusted_goal}` : " "} />
        <KpiCard label="Banheiros com meta cumprida" tone="success" value={n(s?.met)} caption={s ? `de ${s.bathrooms} banheiro${s.bathrooms === 1 ? "" : "s"}` : " "} />
        <KpiCard label="Abaixo da meta" tone={s?.below ? "danger" : "success"} value={n(s?.below)} caption="banheiros que ainda não cumpriram" />
      </KpiGrid>
      {q.isPending ? <SkeletonBlock rows={6} /> : q.isError ? <ErrorState message={q.error.message || "Não foi possível carregar as metas."} onRetry={() => void q.refetch()} />
        : q.data.bathrooms.length === 0 ? (
          <EmptyState icon={Toilet} title="Nenhum banheiro com estes filtros." description="Mude o período ou tire algum filtro." />
        ) : (
          <DataCard title="Metas por banheiro" actions={<span className="text-sm tabular-nums text-muted-foreground">{q.data.bathrooms.length}</span>}>
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="w-10 print:hidden" /><th className="px-4 py-2">Banheiro</th><th className="px-4 py-2 text-right">Meta inicial</th><th className="px-4 py-2 text-right">Dias inativos</th>
                  <th className="px-4 py-2 text-right">Meta ajustada</th><th className="px-4 py-2 text-right">Realizadas</th><th className="px-4 py-2 text-right">Pendentes</th><th className="px-4 py-2 text-right">%</th><th className="px-4 py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {q.data.bathrooms.map((b) => {
                  const isOpen = open === b.bathroom.id;
                  const st = GOAL_STATUS[b.status] ?? GOAL_STATUS.no_goal;
                  return (
                    <Fragment key={b.bathroom.id}>
                      <tr className={cn("cursor-pointer hover:bg-secondary/60", isOpen && "bg-secondary/40")} onClick={() => setOpen(isOpen ? null : b.bathroom.id)}>
                        <td className="pl-2 print:hidden">
                          <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Fechar" : "Ver"} detalhes de ${b.bathroom.name}`} onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : b.bathroom.id); }}
                            className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </button>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="font-bold text-ink">{b.bathroom.name}</span>
                          <span className="block text-xs text-muted-foreground">{[b.bathroom.location, b.company.name, b.contract.code].filter(Boolean).join(" · ")}{b.state_today === "inactive" ? " · inativo hoje" : ""}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {b.initial_goal}
                          {b.goal_source === "typed" && <span className="ml-1.5 inline-flex items-center gap-1 align-middle text-xs font-semibold text-info" title="Meta digitada no banheiro"><Keyboard className="h-3.5 w-3.5" aria-hidden />digitada</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{b.inactive_days}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-ink">{b.adjusted_goal}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{b.done}</td>
                        <td className={cn("px-4 py-2.5 text-right tabular-nums", b.pending > 0 && "font-semibold text-pending")}>{b.pending}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{pct(b.attainment)}</td>
                        <td className="px-4 py-2.5"><Pill tone={st.tone}>{st.label}</Pill></td>
                      </tr>
                      {isOpen && <tr><td colSpan={9} className="p-0"><RowDetail b={b} filter={filter} /></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">Clique num banheiro para ver as datas das limpezas, os dias sem limpeza e os dias inativos.</p>
          </DataCard>
        )}
    </>
  );
}
