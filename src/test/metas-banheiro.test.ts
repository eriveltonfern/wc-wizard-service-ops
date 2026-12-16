import { expect, it } from "vitest";
import { handleMock, resetMockDb } from "@/mocks";
import { filenameFromDisposition } from "@/lib/api";
import { dayCell, daysBetween, parseGoalsSearch, toGoalsFilter } from "@/components/reports/GoalsTab";

const r = (m: string, p: string, b: unknown = null, id = 1) => handleMock(m, p, b, `mock-token-${id}`) as any;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const goalOf = (id: number) => r("GET", `/goals?bathroom_ids=${id}`).body.data.bathrooms[0];

it("meta ajustada = meta inicial − dias inativos; pendentes = meta ajustada − realizadas; % = realizadas ÷ meta ajustada", () => {
  resetMockDb();
  const g = r("GET", "/goals").body.data;
  expect(g.bathrooms.length).toBeGreaterThan(0);
  for (const b of g.bathrooms) {
    expect(b.adjusted_goal).toBe(Math.max(0, b.initial_goal - b.inactive_days));
    expect(b.pending).toBe(Math.max(0, b.adjusted_goal - b.done));
    expect(b.attainment).toBe(b.adjusted_goal ? b.done / b.adjusted_goal : null);
    expect(b.done).toBe(b.cleaning_dates.length);
  }
  const sum = (k: string) => g.bathrooms.reduce((n: number, b: any) => n + b[k], 0);
  expect(g.summary.adjusted_goal).toBe(sum("adjusted_goal"));
  expect(g.summary.done).toBe(sum("done"));
  expect(g.summary.met + g.summary.below).toBeLessThanOrEqual(g.summary.bathrooms);
});

it("meta digitada no banheiro substitui a calculada; vazio volta a calcular", () => {
  resetMockDb();
  const calc = goalOf(1);
  expect(calc.goal_source).toBe("calculated");
  expect(r("PATCH", "/bathrooms/1", { monthly_goal: 66 }).body.data.monthly_goal).toBe(66);
  const typed = goalOf(1);
  expect(typed.goal_source).toBe("typed");
  expect(typed.initial_goal).toBe(66);
  expect(r("PATCH", "/bathrooms/1", { monthly_goal: null }).body.data.monthly_goal).toBeNull();
  expect(goalOf(1).initial_goal).toBe(calc.initial_goal);
});

it("inativar por período tira os dias da meta e guarda o motivo", () => {
  resetMockDb();
  const before = goalOf(1);
  expect(r("POST", "/bathrooms/1/status-periods", { starts_on: today(), ends_on: today(), reason: "Reforma" }).status).toBe(201);
  const after = goalOf(1);
  expect(after.inactive_days).toBe(before.inactive_days + 1);
  expect(after.adjusted_goal).toBe(before.adjusted_goal - 1);
  expect(after.inactive_dates).toContainEqual({ date: today(), reason: "Reforma" });
  expect(after.state_today).toBe("inactive");
});

it("limpeza guarda o check-in e conta na meta do banheiro; equipe de campo não vê metas", () => {
  resetMockDb();
  const before = goalOf(1).done;
  const f = new FormData();
  const started = new Date(Date.now() - 4 * 60000).toISOString();
  f.set("bathroom_id", "1"); f.set("checklist", "[]"); f.set("photo_before", new Blob([new Uint8Array(1234)], { type: "image/jpeg" }));
  f.set("client_started_at", started); f.set("client_finished_at", new Date().toISOString()); f.set("idempotency_key", crypto.randomUUID());
  const res = r("POST", "/cleanings", f, 4);
  expect(res.status).toBe(201);
  expect(res.body.data.cleaning.started_at).toBe(started);
  expect(res.body.data.cleaning.checklist).toEqual([]);
  expect(goalOf(1).done).toBe(before + 1);
  expect(r("GET", "/goals", null, 4).status).toBe(403);
});

it("filtros da tela viram o filtro do servidor: sem datas = mês atual inteiro", () => {
  expect(toGoalsFilter({}).month).toBe(today().slice(0, 7));
  expect(toGoalsFilter({ de: "2026-01-05", ate: "2026-01-20", banheiros: "1,2", limpezas: "all" }))
    .toMatchObject({ from: "2026-01-05", to: "2026-01-20", bathroom_ids: "1,2", cleaning_status: "all" });
});

it("nome da planilha vem do cabeçalho do servidor", () => {
  expect(filenameFromDisposition('attachment; filename="metas-2026-12.xlsx"', "x.xlsx")).toBe("metas-2026-12.xlsx");
  expect(filenameFromDisposition("attachment; filename*=UTF-8''metas%20dezembro.xlsx", "x.xlsx")).toBe("metas dezembro.xlsx");
  expect(filenameFromDisposition(null, "limpezas-por-banheiro.xlsx")).toBe("limpezas-por-banheiro.xlsx");
});

// ---------- Acompanhamento operacional: sem meta e sem percentual ----------
const post = (bathroom: number) => {
  const f = new FormData();
  f.set("bathroom_id", String(bathroom)); f.set("checklist", "[]"); f.set("photo_before", new Blob([new Uint8Array(1234)], { type: "image/jpeg" }));
  f.set("client_finished_at", new Date().toISOString()); f.set("idempotency_key", crypto.randomUUID());
  return r("POST", "/cleanings", f, 4);
};

it("todas as limpezas contam: 3 no mesmo dia = 3", () => {
  resetMockDb();
  const before = goalOf(1);
  for (let i = 0; i < 3; i++) expect(post(1).status).toBe(201);
  const after = goalOf(1);
  expect(after.done).toBe(before.done + 3);
  expect(after.done_today).toBe(before.done_today + 3);
  expect(after.counts_by_day[today()]).toBe((before.counts_by_day[today()] ?? 0) + 3);
  expect(after.days_cleaned - before.days_cleaned).toBeLessThanOrEqual(1);
});

it("dia sem limpeza = dia de limpeza que passou sem nenhuma limpeza; dia inativo não é falta", () => {
  resetMockDb();
  const g = r("GET", "/goals").body.data;
  for (const b of g.bathrooms) {
    expect(b.days_missed).toBe(b.missed_dates.length);
    expect(b.days_cleaned).toBe(Object.keys(b.counts_by_day).length);
    expect(Object.values(b.counts_by_day).reduce((n: number, v) => n + (v as number), 0)).toBe(b.done);
    for (const d of b.missed_dates) {
      expect(d < g.period.today).toBe(true);
      expect(b.planned_dates).toContain(d);
      expect(b.counts_by_day[d]).toBeUndefined();
      expect(b.inactive_dates.some((x: any) => x.date === d)).toBe(false);
    }
  }
  expect(g.summary.days_missed).toBe(g.bathrooms.reduce((n: number, b: any) => n + b.days_missed, 0));
  expect(g.summary.bathrooms_with_missed).toBe(g.bathrooms.filter((b: any) => b.days_missed > 0).length);
});

it("hoje: obrigatórias = limpos + não limpos; banheiro inativo hoje não é obrigatório", () => {
  resetMockDb();
  const t = r("GET", `/goals?from=${today()}&to=${today()}`).body.data;
  expect(t.summary.today.required).toBe(t.summary.today.cleaned + t.summary.today.not_cleaned);
  expect(t.summary.today.required).toBe(t.bathrooms.filter((b: any) => b.expected_today).length);
  expect(t.summary.today.cleanings).toBe(t.bathrooms.reduce((n: number, b: any) => n + b.done_today, 0));
  expect(r("POST", "/bathrooms/1/status-periods", { starts_on: today(), ends_on: today(), reason: "Reforma" }).status).toBe(201);
  expect(goalOf(1).expected_today).toBe(false);
});

it("grade por dia: quantidade, inat., 0 para dia sem limpeza e vazio para o resto", () => {
  const b = { counts_by_day: { "2026-12-07": 2 }, inactive_dates: [{ date: "2026-12-08", reason: "Feriado" }], missed_dates: ["2026-12-09"] };
  expect(dayCell(b, "2026-12-07")).toEqual({ text: "2", kind: "count" });
  expect(dayCell(b, "2026-12-08")).toEqual({ text: "inat.", kind: "inactive" });
  expect(dayCell(b, "2026-12-09")).toEqual({ text: "0", kind: "missed" });
  expect(dayCell(b, "2026-12-10")).toEqual({ text: "", kind: "empty" });
  expect(daysBetween("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  expect(parseGoalsSearch({ visao: "dia" }).visao).toBe("dia");
  expect(parseGoalsSearch({ visao: "x" }).visao).toBeUndefined();
});

it("regras do contrato salvam sem meta e sem percentual", () => {
  resetMockDb();
  const before = r("GET", "/contracts/1").body.data.rules;
  const { monthly_goal: _g, monthly_target: _t, ...rules } = before;
  const res = r("PATCH", "/contracts/1", { ...rules, default_cleanings_per_day: 2 });
  expect(res.status).toBe(200);
  expect(res.body.data.rules.default_cleanings_per_day).toBe(2);
});

it("Funcionários: limpezas realizadas = todas as limpezas da pessoa, adicionais incluídas", () => {
  resetMockDb();
  for (let i = 0; i < 2; i++) expect(post(1).status).toBe(201);
  const people = r("GET", `/stats?from=${today()}&to=${today()}`).body.data.by_person;
  expect(people.length).toBeGreaterThan(0);
  for (const p of people) expect(p.cleanings).toBe(p.done + p.extras);
  const me = people.find((p: any) => p.user.id === 4);
  expect(me.cleanings).toBeGreaterThanOrEqual(2);
  expect(me.extras).toBeGreaterThanOrEqual(1);
});

it("Histórico: Realizada, Adicional e Cancelada não se misturam", () => {
  resetMockDb();
  for (let i = 0; i < 2; i++) expect(post(1).status).toBe(201);
  const rows = (sit: string) => r("GET", `/history/cleanings?from=${today()}&to=${today()}&situation=${sit}`).body.data.rows;
  expect(rows("extra").length).toBeGreaterThan(0);
  expect(rows("done").every((c: any) => c.status === "valid" && c.link.kind === "task")).toBe(true);
  expect(rows("extra").every((c: any) => c.status === "valid" && c.link.kind === "extra")).toBe(true);
  expect(rows("cancelled").every((c: any) => c.status === "cancelled")).toBe(true);
});
