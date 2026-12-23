// Rotas propostas (docs/api-contrato-proposta.md) simuladas com dados de exemplo. Só chamado por src/mocks/index.ts.
import type { DbUser, MockDb } from "../data";
import type { PreviewDb } from "./preview-data";
import { handleTicketsAndReview, suggestCategory } from "./preview-tickets";
import { handleReports, isClosed } from "./preview-reports";
import {
  type Answer, type PvCleaning, type RawTask, SHIFT_END_LABEL, SHIFT_ORDER, clearPreview, cleanersOf, dayClose, interdicted,
  iso, loadPreview, loadedPreview, opDate, photoSvg, savePreview, shiftAt, shiftWindow, tasksFor, canClean, photosUntil,
} from "./preview-data";
import { handleRatings } from "./preview-ratings";
import { handleImpediments } from "./preview-impediments";

export type Body = Record<string, unknown>;
export type Res = { status: number; body: unknown };
export const ok = (data: unknown, status = 200, meta: unknown = null): Res => ({ status, body: { data, meta } });
export const err = (status: number, code: string, message: string, fields: Record<string, string> = {}): Res =>
  ({ status, body: { error: { code, message, fields } } });

export function resetPreviewDb() { clearPreview(); }

const isCur = (r: { starts_on: string; ends_on: string | null }, on: string) => r.starts_on <= on && (r.ends_on === null || r.ends_on >= on);
export function scope(d: MockDb, me: DbUser): Set<number> {
  const day = iso(new Date());
  if (me.role === "admin") return new Set(d.contracts.map((c) => c.id));
  if (me.role === "gestor") return new Set(d.contracts.filter((c) => c.manager_id === me.id).map((c) => c.id));
  if (me.role === "fiscal") return new Set(d.fiscal_links.filter((l) => l.user_id === me.id && isCur(l, day)).map((l) => l.contract_id));
  const teams = d.members.filter((m) => m.user_id === me.id && isCur(m, day)).map((m) => m.team_id);
  return new Set(d.teams.filter((t) => teams.includes(t.id) && t.status === "active").map((t) => t.contract_id));
}
/** Contratos em que a pessoa pode limpar algum banheiro (equipe de limpeza ou responsável marcado). */
export function cleaningContracts(d: MockDb, me: DbUser) {
  const day = opDate(new Date());
  return new Set(d.contracts.filter((c) => c.rules.cleaning_access === "assigned"
    ? (d.bathroom_cleaners ?? []).some((x) => x.user_id === me.id && d.bathrooms.find((b) => b.id === x.bathroom_id)?.contract_id === c.id)
    : cleanersOf(d, c.id, day).includes(me.id)).map((c) => c.id));
}

// ---------- tarefas com status ----------
function taskView(d: MockDb, t: RawTask, cleanings: PvCleaning[], cancelled: string[], now: Date) {
  const done = cleanings.find((c) => c.task_id === t.id && c.status === "valid");
  const [, end] = shiftWindow(t.date, t.shift);
  const status = done ? "done" : cancelled.includes(t.id) || interdicted(d, t.bathroom.id, t.date) ? "cancelled" : now >= dayClose(t.date) ? "not_done" : "pending";
  const loc = d.locations.find((l) => l.id === t.bathroom.location_id)?.name;
  return {
    id: t.id, date: t.date, shift: t.shift, shift_end: t.shift, shift_ends_at: SHIFT_END_LABEL[t.shift], status,
    late: status === "pending" && now >= end,
    bathroom: { id: t.bathroom.id, name: t.bathroom.name }, location: loc,
    contract: { id: t.contract.id, code: t.contract.code, name: t.contract.name },
    done_at: done?.registered_at, cleaning_id: done?.id,
  };
}
type TaskView = ReturnType<typeof taskView>;
const sortTasks = (a: TaskView, b: TaskView) =>
  SHIFT_ORDER.indexOf(a.shift) - SHIFT_ORDER.indexOf(b.shift) || a.bathroom.name.localeCompare(b.bathroom.name, "pt-BR") || a.id.localeCompare(b.id);
function nextTask(tasks: TaskView[], now: Date) {
  const pend = tasks.filter((t) => t.status === "pending");
  const current = shiftAt(now);
  return pend.find((t) => t.late) ?? pend.find((t) => t.shift === current) ?? pend[0] ?? null;
}

// ---------- limpezas ----------
export function cleaningView(d: MockDb, c: PvCleaning) {
  const b = d.bathrooms.find((x) => x.id === c.bathroom_id);
  const ct = d.contracts.find((x) => x.id === c.contract_id);
  const u = d.users.find((x) => x.id === c.user_id);
  const shift = c.task_id ? (tasksFor(d, c.task_id.split("-").slice(1, 4).join("-")).find((t) => t.id === c.task_id)?.shift ?? null) : null;
  const marks: string[] = [];
  if (c.offline) marks.push("offline");
  if (c.out_of_shift) marks.push("out_of_shift");
  return {
    id: c.id,
    bathroom: { id: c.bathroom_id, name: b?.name ?? "—" },
    location: d.locations.find((l) => l.id === b?.location_id)?.name,
    contract: { id: c.contract_id, code: ct?.code ?? "", name: ct?.name ?? "" },
    user: { id: c.user_id, name: u?.name ?? "—" },
    link: c.task_id ? { kind: "task", task_id: c.task_id, shift: shift ?? undefined } : { kind: "extra" },
    registered_at: c.registered_at, client_finished_at: c.client_finished_at,
    // dados de exemplo antigos não têm check-in: simula alguns minutos antes da conclusão
    started_at: c.started_at === undefined ? new Date(new Date(c.client_finished_at).getTime() - (5 + (c.id % 10)) * 60000).toISOString() : c.started_at,
    done_shift: shiftAt(new Date(c.client_finished_at)),
    marks, status: c.status, cancel_reason: c.cancel_reason ?? undefined,
    photo_before_url: c.photo_before && !c.photo_deleted_at ? photoSvg("Foto antes") : undefined,
    photo_after_url: c.photo_after && !c.photo_deleted_at ? photoSvg("Foto depois") : undefined,
    photo_deleted_at: c.photo_deleted_at ?? undefined,
    photos_available_until: c.photo_deleted_at ? undefined : photosUntil(c.registered_at),
    checklist: c.checklist, notes: c.notes ?? undefined,
    ticket_suggestions: c.checklist.filter((i) => i.open_ticket).map((i) => ({ item_id: i.item_id, label: i.label, category: suggestCategory(i.label), description: `Checklist: ${i.label} não OK` })),
    review: c.reviewed_by ? { by: { id: c.reviewed_by, name: d.users.find((x) => x.id === c.reviewed_by)?.name ?? "—" }, at: c.reviewed_at ?? "", outcome: c.review_outcome ?? "ok" } : undefined,
    cancel_effect: c.status === "valid" ? cancelEffect(c) : undefined,
    adjustments: (c.adjustments ?? []).map((a) => ({ by: { id: a.by, name: d.users.find((u) => u.id === a.by)?.name ?? "—" }, at: a.at, reason: a.reason, changes: a.changes })),
  };
}

export function fingerprint(v: unknown): string | null {
  if (typeof Blob !== "undefined" && v instanceof Blob) return v.size > 0 ? `${v.type}:${v.size}` : null;
  if (typeof v === "string" && v.length > 0) return `s:${v.length}:${v.slice(-40)}`;
  return null;
}
export const num = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export function bathroomForCleaning(d: MockDb, me: DbUser, id: number): Res | { b: MockDb["bathrooms"][number]; c: MockDb["contracts"][number] } {
  const b = d.bathrooms.find((x) => x.id === id);
  if (!b || !(scope(d, me).has(b.contract_id) || cleaningContracts(d, me).has(b.contract_id))) return err(404, "not_found", "Cadastro não encontrado.");
  const c = d.contracts.find((x) => x.id === b.contract_id)!;
  if (me.role === "limpeza" && c.rules.cleaning_access === "assigned" && !canClean(d, me.id, b, c))
    return err(403, "forbidden", "Você não está entre os responsáveis por este banheiro.");
  if (me.role !== "limpeza" || !cleaningContracts(d, me).has(b.contract_id))
    return err(403, "forbidden", "Só quem está numa equipe de limpeza deste contrato pode registrar a limpeza.");
  if (b.status !== "active" || c.status !== "active") return err(409, "conflict", "Este banheiro não está ativo. Fale com o seu gestor.");
  return { b, c };
}

export function handlePreview(method: string, path: string, query: URLSearchParams, body: Body, me: DbUser, d: MockDb): Res | null {
  const now = new Date();
  const pv = () => loadPreview(d);

  if (method === "GET" && path === "/me/today") {
    const p = pv();
    const date = opDate(now);
    const ids = me.role === "limpeza" ? cleaningContracts(d, me) : scope(d, me);
    let tasks = tasksFor(d, date, ids).filter((t) => me.role !== "limpeza" || canClean(d, me.id, t.bathroom, t.contract)).map((t) => taskView(d, t, p.cleanings, p.cancelled_tasks, now)).sort(sortTasks);
    const offs = (p.days_off ?? []).filter((o) => o.date === date && ids.has(o.contract_id));
    const offIds = new Set(offs.map((o) => o.contract_id));
    const days_off = offs.map((o) => { const c = d.contracts.find((x) => x.id === o.contract_id)!; return { contract: { id: c.id, code: c.code, name: c.name }, reason: o.reason }; });
    tasks = tasks.filter((t) => !offIds.has(t.contract.id));
    const counted = tasks.filter((t) => t.status !== "cancelled");
    return ok({
      date, now: now.toISOString(), first_name: me.name.split(" ")[0],
      contracts: d.contracts.filter((c) => ids.has(c.id) && c.status === "active").map((c) => ({ id: c.id, code: c.code, name: c.name })),
      summary: { done: counted.filter((t) => t.status === "done").length, total: counted.length },
      next: nextTask(tasks, now), tasks, days_off,
    });
  }

  const doc = path.match(/^\/contracts\/(\d+)\/days-off$/);
  if (doc) {
    const cid = Number(doc[1]);
    if (!scope(d, me).has(cid)) return err(404, "not_found", "Cadastro não encontrado.");
    const p = pv(); p.days_off ??= [];
    if (method === "GET") return ok(p.days_off.filter((o) => o.contract_id === cid).sort((a, b) => a.date.localeCompare(b.date)));
    if (method === "POST") {
      if (me.role !== "admin" && me.role !== "gestor") return err(403, "forbidden", "Você não tem permissão para isso.");
      const date = String((body as any)?.date ?? "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err(422, "validation_failed", "Confira os campos destacados.", { date: "Data inválida." });
      if (p.days_off.some((o) => o.contract_id === cid && o.date === date)) return err(422, "validation_failed", "Confira os campos destacados.", { date: "Este dia já está marcado." });
      const row = addOff(p, cid, date, (body as any)?.reason, me, now);
      savePreviewSafe(); return ok(row, 201);
    }
  }
  if (method === "POST" && path === "/days-off") {
    if (me.role !== "admin" && me.role !== "gestor") return err(403, "forbidden", "Você não tem permissão para isso.");
    const date = String((body as any)?.date ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err(422, "validation_failed", "Confira os campos destacados.", { date: "Data inválida." });
    const p = pv(); p.days_off ??= [];
    let created = 0;
    for (const cid of scope(d, me)) {
      if (p.days_off.some((o) => o.contract_id === cid && o.date === date)) continue;
      addOff(p, cid, date, (body as any)?.reason, me, now); created++;
    }
    savePreviewSafe(); return ok({ created, date });
  }
  const dod = path.match(/^\/days-off\/(\d+)$/);
  if (method === "DELETE" && dod) {
    const p = pv(); p.days_off ??= [];
    const o = p.days_off.find((x) => x.id === Number(dod[1]));
    if (!o || !scope(d, me).has(o.contract_id) || (me.role !== "admin" && me.role !== "gestor")) return err(404, "not_found", "Cadastro não encontrado.");
    p.days_off = p.days_off.filter((x) => x !== o);
    savePreviewSafe(); return { status: 204, body: null } as Res;
  }

  if (method === "GET" && path === "/tasks") {
    const p = pv();
    const date = query.get("date") || opDate(now);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err(422, "validation_failed", "Confira os campos destacados.", { date: "Data inválida." });
    const ids = scope(d, me);
    const cid = num(query.get("contract_id"));
    if (cid !== null) { if (!ids.has(cid)) return err(404, "not_found", "Cadastro não encontrado."); ids.clear(); ids.add(cid); }
    const rows = tasksFor(d, date, ids).map((t) => taskView(d, t, p.cleanings, p.cancelled_tasks, now)).sort(sortTasks);
    return ok(rows, 200, { total: rows.length });
  }

  const form = path.match(/^\/bathrooms\/(\d+)\/cleaning-form$/);
  if (method === "GET" && form) {
    const r = bathroomForCleaning(d, me, Number(form[1]));
    if ("status" in r) return r;
    const { b, c } = r;
    const p = pv();
    const tasks = tasksFor(d, opDate(now), new Set([c.id])).filter((t) => t.bathroom.id === b.id)
      .map((t) => taskView(d, t, p.cleanings, p.cancelled_tasks, now)).sort(sortTasks);
    const current = shiftAt(now);
    const pending = tasks.find((t) => t.status === "pending" && (t.late || t.shift === current)) ?? null;
    return ok({
      bathroom: { id: b.id, name: b.name, location: d.locations.find((l) => l.id === b.location_id)?.name, status: b.status },
      contract: { id: c.id, code: c.code, name: c.name },
      rules: { photo_before: c.rules.photo_before, photo_after: c.rules.photo_after },
      checklist: d.checklist.filter((i) => i.contract_id === c.id && i.active).sort((a, z) => a.position - z.position).map((i) => ({ id: i.id, label: i.label })),
      pending_task: pending,
    });
  }

  if (method === "POST" && path === "/cleanings") {
    const p = pv();
    const key = typeof body["idempotency_key"] === "string" ? body["idempotency_key"] : null;
    if (key) {
      const dup = p.cleanings.find((c) => c.idempotency_key === key);
      if (dup) return ok({ cleaning: cleaningView(d, dup), next: null });
    }
    const bid = num(body["bathroom_id"]);
    if (bid === null) return err(422, "validation_failed", "Confira os campos destacados.", { bathroom_id: "Campo obrigatório." });
    const r = bathroomForCleaning(d, me, bid);
    if ("status" in r) return r;
    const { b, c } = r;
    const fields: Record<string, string> = {};
    const before = fingerprint(body["photo_before"]);
    const after = fingerprint(body["photo_after"]);
    if (c.rules.photo_before === "required" && !before) fields["photo_before"] = "Tire a foto antes da limpeza. Neste contrato ela é obrigatória.";
    if (c.rules.photo_after === "required" && !after) fields["photo_after"] = "Tire a foto depois da limpeza. Neste contrato ela é obrigatória.";
    const items = d.checklist.filter((i) => i.contract_id === c.id && i.active);
    let answers: { item_id: number; answer: Answer; open_ticket?: boolean }[] = [];
    try {
      const raw = typeof body["checklist"] === "string" ? JSON.parse(body["checklist"]) : body["checklist"];
      if (Array.isArray(raw)) answers = raw as typeof answers;
    } catch { /* inválido = vazio */ }
    const valid = (a: unknown) => a === "ok" || a === "not_ok" || a === "na";
    if (Object.keys(fields).length) return err(422, "validation_failed", "Confira os campos destacados.", fields);

    // hora oficial = servidor; o vínculo usa a hora em que a pessoa terminou (se for plausível)
    const clientRaw = typeof body["client_finished_at"] === "string" ? new Date(body["client_finished_at"]) : null;
    const client = clientRaw && !Number.isNaN(clientRaw.getTime()) && clientRaw <= now && now.getTime() - clientRaw.getTime() < 24 * 3600000 ? clientRaw : now;
    const startRaw = typeof body["client_started_at"] === "string" ? new Date(body["client_started_at"]) : null;
    const started = startRaw && !Number.isNaN(startRaw.getTime()) && startRaw <= client ? startRaw.toISOString() : null;
    const offline = body["queued"] === "1" || body["queued"] === true || now.getTime() - client.getTime() > 5 * 60000;
    const date = opDate(client);
    if (isClosed(p, c.id, date)) return err(409, "conflict", "O mês desta limpeza já foi fechado. Não dá para lançar limpezas nele.");
    const shiftNow = shiftAt(client);
    const pending = tasksFor(d, date, new Set([c.id])).filter((t) => t.bathroom.id === b.id)
      .map((t) => taskView(d, t, p.cleanings, p.cancelled_tasks, client))
      .filter((t) => t.status === "pending" && (t.shift === shiftNow || t.late)).sort(sortTasks);
    const task = pending.find((t) => t.shift === shiftNow) ?? pending[0] ?? null;
    const row: PvCleaning = {
      id: p.cleanings.reduce((m, x) => Math.max(m, x.id), 0) + 1, bathroom_id: b.id, contract_id: c.id, user_id: me.id,
      task_id: task?.id ?? null, registered_at: now.toISOString(), client_finished_at: client.toISOString(), started_at: started,
      offline, out_of_shift: !!task && task.shift !== shiftNow,
      photo_before: before, photo_after: after,
      // o checklist pode vir incompleto: só os itens respondidos ficam gravados
      checklist: items.sort((a, z) => a.position - z.position).flatMap((i) => {
        const a = answers.find((x) => x.item_id === i.id && valid(x.answer));
        return a ? [{ item_id: i.id, label: i.label, answer: a.answer, open_ticket: a.answer === "not_ok" && !!a.open_ticket }] : [];
      }),
      notes: typeof body["notes"] === "string" && body["notes"].trim() ? body["notes"].trim() : null,
      status: "valid", cancel_reason: null, idempotency_key: key, reviewed_by: null, reviewed_at: null, review_outcome: null,
    };
    p.cleanings.push(row);
    savePreview();
    const ids = cleaningContracts(d, me);
    const today = tasksFor(d, opDate(now), ids).filter((t) => canClean(d, me.id, t.bathroom, t.contract)).map((t) => taskView(d, t, p.cleanings, p.cancelled_tasks, now)).sort(sortTasks);
    return ok({ cleaning: cleaningView(d, row), next: nextTask(today, now) }, 201);
  }

  if (method === "GET" && path === "/me/cleanings") {
    const p = pv();
    const rows = p.cleanings.filter((c) => c.user_id === me.id).sort((a, b) => b.registered_at.localeCompare(a.registered_at)).slice(0, 100);
    return ok(rows.map((c) => cleaningView(d, c)), 200, { total: rows.length });
  }

  const one = path.match(/^\/cleanings\/(\d+)$/);
  if (method === "GET" && one) {
    const c = pv().cleanings.find((x) => x.id === Number(one[1]));
    const visible = c && (me.role === "limpeza" ? c.user_id === me.id || cleaningContracts(d, me).has(c.contract_id) : scope(d, me).has(c.contract_id));
    if (!c || !visible) return err(404, "not_found", "Cadastro não encontrado.");
    return ok({ ...cleaningView(d, c), can_adjust: (me.role === "admin" || me.role === "gestor") && scope(d, me).has(c.contract_id) });
  }
  if (method === "PATCH" && one) {
    const p = pv();
    const c = p.cleanings.find((x) => x.id === Number(one[1]));
    if (!c || !scope(d, me).has(c.contract_id)) return err(404, "not_found", "Cadastro não encontrado.");
    if (me.role !== "admin" && me.role !== "gestor") return err(403, "forbidden", "Só o gestor ou a diretoria podem ajustar.");
    if (isClosed(p, c.contract_id, opDate(new Date(c.client_finished_at)))) return err(409, "conflict", "O mês desta limpeza já foi fechado. Reabra o fechamento para ajustar.");
    const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const reason = s(body["reason"]);
    const fields: Record<string, string> = {};
    if (!reason) fields["reason"] = "Informe o motivo do ajuste.";
    const changes: string[] = [];
    const when = s(body["client_finished_at"]);
    if (when && isNaN(new Date(when).getTime())) fields["client_finished_at"] = "Data e hora inválidas.";
    else if (when && new Date(when).getTime() > Date.now()) fields["client_finished_at"] = "A data não pode ser no futuro.";
    const uid = body["user_id"] === undefined ? null : Number(body["user_id"]);
    if (uid !== null && !d.users.some((u) => u.id === uid && u.role === "limpeza")) fields["user_id"] = "Escolha uma pessoa da limpeza.";
    const st = s(body["status"]);
    if (st && st !== "valid" && st !== "cancelled") fields["status"] = "Escolha a situação.";
    if (Object.keys(fields).length) return err(422, "validation_failed", "Confira os campos destacados.", fields);
    const before = { client_finished_at: c.client_finished_at, user_id: c.user_id, status: c.status, notes: c.notes };
    if (when && new Date(when).toISOString() !== c.client_finished_at) { c.client_finished_at = new Date(when).toISOString(); changes.push("data e hora"); }
    if (uid !== null && uid !== c.user_id) { c.user_id = uid; changes.push(`quem fez: ${d.users.find((u) => u.id === uid)?.name}`); }
    if (st && st !== c.status) { c.status = st as PvCleaning["status"]; c.cancel_reason = st === "cancelled" ? reason : null; changes.push(st === "cancelled" ? "marcada como não válida" : "marcada como feita"); }
    if (Array.isArray(body["checklist"])) {
      let n = 0;
      for (const a of body["checklist"] as { item_id: number; answer: Answer }[]) {
        const i = c.checklist.find((x) => x.item_id === a.item_id);
        if (i && ["ok", "not_ok", "na"].includes(a.answer) && i.answer !== a.answer) { i.answer = a.answer; n++; }
      }
      if (n) changes.push(`checklist (${n} ${n === 1 ? "item" : "itens"})`);
    }
    if (typeof body["notes"] === "string" && (s(body["notes"]) || null) !== c.notes) { c.notes = s(body["notes"]) || null; changes.push("observação"); }
    if (!changes.length) return err(422, "validation_failed", "Nada foi alterado.", {});
    const at = new Date().toISOString();
    (c.adjustments ??= []).push({ by: me.id, at, reason, changes: changes.join(", ") });
    d.audit.push({ id: d.audit.reduce((m, a) => Math.max(m, a.id), 0) + 1, action: "cleaning.adjusted", entity: "cleaning", entity_id: c.id,
      before: before as Body, after: { client_finished_at: c.client_finished_at, user_id: c.user_id, status: c.status, notes: c.notes } as Body, reason, created_at: at, actor_id: me.id });
    savePreview();
    return ok({ ...cleaningView(d, c), can_adjust: true });
  }
  return handleImpediments(method, path, query, body, me, d) ?? handleTicketsAndReview(method, path, query, body, me, d) ?? handleReports(method, path, query, body, me, d) ?? handleRatings(method, path, query, me, d);
}

/** O que acontece com a tarefa se a limpeza for cancelada. */
function cancelEffect(c: PvCleaning) {
  if (!c.task_id) return { kind: "extra" as const };
  const date = c.task_id.split("-").slice(1, 4).join("-");
  return { kind: new Date() >= dayClose(date) ? ("not_done" as const) : ("pending" as const), task_date: date };
}

function addOff(p: PreviewDb, cid: number, date: string, reason: unknown, me: DbUser, now: Date) {
  const list = p.days_off!;
  const row = { id: list.reduce((m, o) => Math.max(m, o.id), 0) + 1, contract_id: cid, date, reason: String(reason ?? "").trim() || "Feriado", created_by: { id: me.id, name: me.name }, created_at: now.toISOString() };
  list.push(row); return row;
}
function savePreviewSafe() { /* o mock grava após mutações */ }
