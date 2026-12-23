// "Limpeza não realizada": o funcionário registra por que não conseguiu limpar (motivo + foto + observação). Só chamado por preview-handlers.ts.
import type { DbUser, MockDb } from "../data";
import { type PvImpediment, loadPreview, opDate, photoSvg, savePreview } from "./preview-data";
import { type Body, type Res, bathroomForCleaning, err, fingerprint, num, ok, scope } from "./preview-handlers";

export const IMPEDIMENT_REASONS = [
  { code: "portao_fechado", label: "Portão fechado", notes_required: false },
  { code: "acesso_bloqueado", label: "Acesso bloqueado", notes_required: false },
  { code: "banheiro_ocupado", label: "Banheiro em uso / ocupado", notes_required: false },
  { code: "banheiro_interditado", label: "Banheiro interditado / em manutenção", notes_required: false },
  { code: "falta_material", label: "Falta de material", notes_required: false },
  { code: "area_insegura", label: "Condição insegura", notes_required: false },
  { code: "outro", label: "Outro", notes_required: true },
];

export const impedimentDate = (x: PvImpediment) => opDate(new Date(x.client_at));
const hm = (isoStr: string) => { const t = new Date(isoStr); return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`; };

export function impedimentView(d: MockDb, x: PvImpediment) {
  const b = d.bathrooms.find((y) => y.id === x.bathroom_id);
  const c = d.contracts.find((y) => y.id === x.contract_id);
  return {
    id: x.id,
    bathroom: { id: x.bathroom_id, name: b?.name ?? "—", location: d.locations.find((l) => l.id === b?.location_id)?.name ?? null },
    contract: { id: x.contract_id, code: c?.code ?? "", name: c?.name ?? "" },
    user: { id: x.user_id, name: d.users.find((u) => u.id === x.user_id)?.name ?? "—" },
    date: impedimentDate(x), time: hm(x.client_at), registered_at: x.registered_at,
    reason: x.reason, reason_label: IMPEDIMENT_REASONS.find((r) => r.code === x.reason)?.label ?? x.reason,
    notes: x.notes, photo_url: x.photo ? photoSvg("Foto do motivo") : null,
  };
}

export function handleImpediments(method: string, path: string, q: URLSearchParams, body: Body, me: DbUser, d: MockDb): Res | null {
  if (method === "GET" && path === "/impediment-reasons") return ok(IMPEDIMENT_REASONS);

  if (method === "POST" && path === "/impediments") {
    const p = loadPreview(d); p.impediments ??= [];
    const key = typeof body["idempotency_key"] === "string" ? body["idempotency_key"] : null;
    if (key) {
      const dup = p.impediments.find((x) => x.idempotency_key === key);
      if (dup) return ok(impedimentView(d, dup));
    }
    const bid = num(body["bathroom_id"]);
    if (bid === null) return err(422, "validation_failed", "Confira os campos destacados.", { bathroom_id: "Campo obrigatório." });
    const r = bathroomForCleaning(d, me, bid);
    if ("status" in r) return r;
    const reason = IMPEDIMENT_REASONS.find((x) => x.code === body["reason"]);
    const notes = typeof body["notes"] === "string" ? body["notes"].trim() : "";
    const photo = fingerprint(body["photo"]);
    const fields: Record<string, string> = {};
    if (!reason) fields["reason"] = "Escolha o motivo.";
    if (!photo) fields["photo"] = "A foto é obrigatória.";
    if (notes.length > 1000) fields["notes"] = "A observação pode ter até 1000 letras.";
    else if (reason?.notes_required && !notes) fields["notes"] = "Explique o motivo na observação.";
    if (!reason || Object.keys(fields).length) return err(422, "validation_failed", "Confira os campos destacados.", fields);
    const now = new Date();
    const raw = typeof body["client_at"] === "string" ? new Date(body["client_at"]) : null;
    const client = raw && !Number.isNaN(raw.getTime()) && raw <= now && now.getTime() - raw.getTime() < 24 * 3600000 ? raw : now;
    const row: PvImpediment = {
      id: p.impediments.reduce((m, x) => Math.max(m, x.id), 0) + 1, bathroom_id: r.b.id, contract_id: r.c.id, user_id: me.id,
      registered_at: now.toISOString(), client_at: client.toISOString(), reason: reason.code, notes: notes || null, photo, idempotency_key: key,
    };
    p.impediments.push(row);
    savePreview();
    return ok(impedimentView(d, row), 201);
  }

  if (method === "GET" && path === "/impediments") {
    if (me.role === "manutencao") return err(403, "forbidden", "Você não tem permissão para esta tela.");
    const ids = scope(d, me);
    const from = q.get("from") ?? "", to = q.get("to") ?? "";
    const cid = num(q.get("contract_id")), coid = num(q.get("company_id")), bid = num(q.get("bathroom_id")), uid = num(q.get("user_id"));
    const rows = (loadPreview(d).impediments ?? []).filter((x) => {
      const date = impedimentDate(x);
      // a limpeza só vê os próprios registros
      if (me.role === "limpeza" ? x.user_id !== me.id : !ids.has(x.contract_id)) return false;
      return (!from || date >= from) && (!to || date <= to) && (!cid || x.contract_id === cid) && (!bid || x.bathroom_id === bid) && (!uid || x.user_id === uid)
        && (!coid || d.contracts.find((c) => c.id === x.contract_id)?.company_id === coid);
    }).sort((a, b) => b.client_at.localeCompare(a.client_at));
    return ok(rows.map((x) => impedimentView(d, x)), 200, { total: rows.length });
  }
  return null;
}
