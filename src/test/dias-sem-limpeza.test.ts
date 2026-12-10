import { expect, it } from "vitest";
import { handleMock, resetMockDb } from "@/mocks";

const r = (m: string, p: string, b: unknown = null, id: number | null = 1) => handleMock(m, p, b, id === null ? null : `mock-token-${id}`) as any;

it("dia sem limpeza: repetido dá 422, some das tarefas de hoje e pode ser removido", () => {
  resetMockDb();
  const t = r("GET", "/me/today", null, 10).body.data;
  const cid = t.contracts[0].id;
  const date = t.date;
  expect(r("POST", `/contracts/${cid}/days-off`, { date, reason: "Feriado" }).status).toBe(201);
  expect(r("POST", `/contracts/${cid}/days-off`, { date }).body.error.fields.date).toBe("Este dia já está marcado.");
  const after = r("GET", "/me/today", null, 10).body.data;
  expect(after.days_off[0].reason).toBe("Feriado");
  expect(after.tasks.some((x: any) => x.contract.id === cid)).toBe(false);
  const row = r("GET", `/contracts/${cid}/days-off`).body.data[0];
  expect(r("DELETE", `/days-off/${row.id}`).status).toBe(204);
  expect(r("POST", "/days-off", { date: "2099-01-01", all: true }).body.data.created).toBeGreaterThan(1);
});
