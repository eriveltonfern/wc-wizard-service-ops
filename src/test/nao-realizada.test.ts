import { expect, it } from "vitest";
import { handleMock, resetMockDb } from "@/mocks";
import { dayCell } from "@/components/reports/GoalsTab";
import { canAccess } from "@/lib/auth";

const r = (m: string, p: string, b: unknown = null, id = 1) => handleMock(m, p, b, `mock-token-${id}`) as any;
const photo = () => new Blob([new Uint8Array(900)], { type: "image/jpeg" });
function form(over: Record<string, string | Blob | null> = {}) {
  const f = new FormData();
  const base: Record<string, string | Blob | null> = { bathroom_id: "1", reason: "portao_fechado", client_at: new Date().toISOString(), idempotency_key: crypto.randomUUID(), photo: photo(), ...over };
  for (const [k, v] of Object.entries(base)) if (v !== null) f.set(k, v);
  return f;
}
const goalOf = (id: number) => r("GET", `/goals?bathroom_ids=${id}`).body.data;

it("motivos: 7 opções e só 'Outro' exige observação", () => {
  resetMockDb();
  const list = r("GET", "/impediment-reasons", null, 4).body.data;
  expect(list).toHaveLength(7);
  expect(list.filter((x: any) => x.notes_required).map((x: any) => x.code)).toEqual(["outro"]);
});

it("foto é obrigatória, motivo precisa ser da lista e 'Outro' exige observação", () => {
  resetMockDb();
  expect(r("POST", "/impediments", form({ photo: null }), 4).body.error.fields.photo).toBeTruthy();
  expect(r("POST", "/impediments", form({ reason: "preguica" }), 4).body.error.fields.reason).toBeTruthy();
  expect(r("POST", "/impediments", form({ reason: "outro" }), 4).body.error.fields.notes).toBeTruthy();
  expect(r("POST", "/impediments", form({ reason: "outro", notes: "Chuva forte" }), 4).status).toBe(201);
});

it("registro não conta como limpeza, aparece com o motivo e some de 'hoje' quando o banheiro é limpo depois", () => {
  resetMockDb();
  const before = goalOf(1);
  const f = form({ notes: "Portaria fechada" });
  const res = r("POST", "/impediments", f, 4);
  expect(res.status).toBe(201);
  const imp = res.body.data;
  expect(imp.reason_label).toBe("Portão fechado");
  expect(imp.photo_url).toBeTruthy();
  // mesmo envio de novo (fila sem internet) não duplica
  expect(r("POST", "/impediments", f, 4).body.data.id).toBe(imp.id);

  const after = goalOf(1);
  const b = after.bathrooms[0];
  expect(b.done).toBe(before.bathrooms[0].done);
  expect(after.summary.impediments).toBe(before.summary.impediments + 1);
  expect(b.impediments.map((x: any) => x.id)).toContain(imp.id);
  expect(b.impediment_today?.id ?? null).toBe(b.done_today === 0 ? imp.id : null);
  expect(r("GET", "/impediments?bathroom_id=1").body.data.map((x: any) => x.id)).toContain(imp.id);
  // a limpeza só vê os próprios registros
  expect(r("GET", "/impediments", null, 4).body.data.every((x: any) => x.user.id === 4)).toBe(true);

  const c = new FormData();
  c.set("bathroom_id", "1"); c.set("checklist", "[]"); c.set("photo_before", photo()); c.set("photo_after", photo());
  c.set("client_finished_at", new Date().toISOString()); c.set("idempotency_key", crypto.randomUUID());
  expect(r("POST", "/cleanings", c, 4).status).toBe(201);
  const cleaned = goalOf(1).bathrooms[0];
  expect(cleaned.impediment_today).toBeNull();
  expect(cleaned.impediments.map((x: any) => x.id)).toContain(imp.id);
});

it("grade Por dia: dia sem limpeza com motivo mostra 'não real.'; sem motivo continua 0", () => {
  const b = { counts_by_day: {}, inactive_dates: [], missed_dates: ["2026-12-01", "2026-12-02"], missed_reasons: { "2026-12-01": "Portão fechado" } };
  expect(dayCell(b, "2026-12-01")).toEqual({ text: "não real.", kind: "reason", reason: "Portão fechado" });
  expect(dayCell(b, "2026-12-02")).toEqual({ text: "0", kind: "missed" });
});

it("só a limpeza abre a tela 'Não consegui limpar'", () => {
  expect(canAccess("limpeza", "/nao-realizada/1")).toBe(true);
  expect(canAccess("manutencao", "/nao-realizada/1")).toBe(false);
  expect(canAccess("gestor", "/nao-realizada/1")).toBe(false);
});
