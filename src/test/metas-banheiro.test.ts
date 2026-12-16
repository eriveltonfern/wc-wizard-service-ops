import { expect, it } from "vitest";
import { handleMock, resetMockDb } from "@/mocks";
import { filenameFromDisposition } from "@/lib/api";
import { toGoalsFilter } from "@/components/reports/GoalsTab";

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
  expect(filenameFromDisposition(null, "metas-por-banheiro.xlsx")).toBe("metas-por-banheiro.xlsx");
});
