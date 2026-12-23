// Tipos que espelham docs/api-contract.md (fonte de verdade).
export type ISODate = string; // "AAAA-MM-DD"

export type Role = "admin" | "gestor" | "fiscal" | "limpeza" | "manutencao";
export type ContractStatus = "draft" | "active" | "suspended" | "ended";
export type PhotoRule = "required" | "optional";
export type CleaningAccess = "all" | "assigned";
export type Shift = "manha" | "tarde" | "noite";
export type TeamKind = "limpeza" | "manutencao";
export type BathroomKind = "masculino" | "feminino" | "unissex" | "pcd";
export type ActivationMissing = "manager" | "bathroom" | "cleaning_team" | "fiscal" | "company";

export type ApiErrorBody = {
  error: { code: string; message: string; fields: Record<string, string>; missing?: ActivationMissing[] | undefined; counts?: Record<string, number> | undefined };
};

export type LoginInput = { email: string; password: string };
export type Health = { db: string; disk_free_mb: number };

export type User = {
  id: number; name: string; email: string; phone?: string | undefined; role: Role;
  company_id?: number | undefined; status: string; must_change_password: boolean;
};
export type Membership = {
  id: number; team_id: number; team_name: string; kind: string;
  contract_id: number; contract_code: string; contract_name: string;
  starts_on: ISODate; ends_on?: ISODate | undefined; removal_reason?: string | undefined;
};
export type UserDetail = User & { memberships: Membership[] };
export type UserInput = { name: string; email: string; phone?: string | undefined; role: string; company_id?: number | undefined };

export type Company = {
  id: number; name: string; document?: string | undefined; contact_name?: string | undefined; contact_phone?: string | undefined;
  notes?: string | undefined; status: string; contracts_count: number; fiscals_count: number;
};
export type CompanyDetail = Company & {
  contracts: { id: number; code: string; name: string; status: string; starts_on: ISODate; ends_on?: ISODate | undefined }[];
  fiscals: { id: number; name: string; email: string; status: string }[];
};
export type CompanyInput = { name: string; document?: string | undefined; contact_name?: string | undefined; contact_phone?: string | undefined; notes?: string | undefined };

export type ContractRules = {
  photo_before: PhotoRule; photo_after: PhotoRule;
  default_cleanings_per_day: number;
  default_weekdays: number[]; // 1 = segunda ... 7 = domingo
  shifts: Shift[];
  monthly_goal: number | null;
  monthly_target: number; // % de 1 a 100
  cleaning_access: CleaningAccess;
};
export type Contract = {
  id: number; code: string; name: string;
  company: { id: number; name: string };
  manager?: { id: number; name: string } | undefined;
  starts_on: ISODate; ends_on?: ISODate | undefined; status: ContractStatus; timezone: string;
  rules: ContractRules;
  counts: { bathrooms: number; teams: number };
};
export type Activation = { ready: boolean; missing: ActivationMissing[] };
export type FiscalLink = { id: number; user_id: number; name: string; email: string; starts_on: ISODate; ends_on?: ISODate | undefined };
export type ChecklistItem = { id: number; label: string; position: number; active: boolean };
export type ContractDetail = Contract & { fiscals: FiscalLink[]; checklist: ChecklistItem[]; activation: Activation };
export type ContractInput = {
  company_id: number; code: string; name: string; starts_on: ISODate; ends_on?: ISODate | null | undefined;
  manager_id?: number | null | undefined; timezone: string;
} & ContractRules;

export type Location = { id: number; contract_id: number; name: string; status: string; bathrooms_count: number };

export type Bathroom = {
  id: number; contract_id: number;
  contract: { id: number; code: string; name: string };
  company: { id: number; name: string };
  location?: { id: number; name: string } | undefined;
  name: string; qr_token: string; kind: BathroomKind; floor?: string | undefined; notes?: string | undefined;
  cleanings_per_day?: number | undefined; weekdays?: number[] | undefined;
  effective_plan: { cleanings_per_day: number; weekdays: number[] };
  /** Meta do mês digitada (limpezas). null = calculada: 1 por dia de limpeza do mês. */
  monthly_goal?: number | null | undefined;
  status: string;
};
export type StatusPeriod = { id: number; bathroom_id: number; starts_on: ISODate; ends_on: ISODate; reason: string };
export type BathroomDetail = Bathroom & { status_periods: StatusPeriod[] };
export type BathroomInput = {
  name: string; location_id?: number | null | undefined; kind: string; floor?: string | undefined; notes?: string | undefined;
  cleanings_per_day?: number | null | undefined; weekdays?: number[] | null | undefined;
  monthly_goal?: number | null | undefined;
};
export type QrLookup = { bathroom_id: number; contract_id: number; name: string; status: string };
export type Label = { bathroom_id: number; name: string; location?: string | undefined; url: string };

export type Member = {
  id: number; team_id: number; user_id: number; name: string; role: string;
  starts_on: ISODate; ends_on?: ISODate | undefined; removal_reason?: string | undefined;
};
export type Team = { id: number; contract_id: number; kind: TeamKind; name: string; shift?: string | undefined; status: string; members: Member[] };

export type AuditEvent = {
  id: number; action: string; entity: string; entity_id: number;
  before?: Record<string, unknown> | undefined; after?: Record<string, unknown> | undefined;
  reason?: string | undefined; created_at: string; actor?: { id: number; name: string } | undefined;
};
export type UserHistory = { events: AuditEvent[]; memberships: Membership[] };

// ---------- Protótipo (docs/api-contrato-proposta.md) ----------
export type TaskStatus = "pending" | "done" | "not_done" | "cancelled";
export type Task = {
  id: string; date: ISODate; shift: Shift; shift_end: Shift; shift_ends_at: string; status: TaskStatus; late: boolean;
  bathroom: { id: number; name: string }; location?: string | undefined;
  contract: { id: number; code: string; name: string };
  done_at?: string | undefined; cleaning_id?: number | undefined;
};
export type MeToday = {
  date: ISODate; now: string; first_name: string;
  contracts: { id: number; code: string; name: string }[];
  summary: { done: number; total: number };
  next: Task | null; tasks: Task[];
  days_off?: { contract: { id: number; code: string; name: string }; reason: string }[] | undefined;
};
export type DayOff = { id: number; contract_id: number; date: ISODate; reason: string; created_by: { id: number; name: string }; created_at: string };
export type ChecklistAnswer = "ok" | "not_ok" | "na";
export type CleaningMark = "offline" | "out_of_shift";
export type Cleaning = {
  id: number;
  bathroom: { id: number; name: string }; location?: string | undefined;
  contract: { id: number; code: string; name: string };
  user: { id: number; name: string };
  link: { kind: "task"; task_id: string; shift?: Shift | undefined } | { kind: "extra" };
  registered_at: string; client_finished_at: string; done_shift: Shift;
  /** Check-in: momento em que a tela de registro foi aberta. */
  started_at?: string | null | undefined;
  marks: CleaningMark[]; status: "valid" | "cancelled"; cancel_reason?: string | undefined;
  photo_before_url?: string | undefined; photo_after_url?: string | undefined;
  /** Fotos guardadas por 60 dias: depois disso só a imagem é apagada. */
  photo_deleted_at?: string | undefined; photos_available_until?: ISODate | undefined;
  checklist: { item_id: number; label: string; answer: ChecklistAnswer; open_ticket: boolean }[];
  notes?: string | undefined;
  ticket_suggestions?: { item_id: number; label: string; category: TicketCategory; description: string }[] | undefined;
  review?: { by: { id: number; name: string }; at: string; outcome: "ok" | "cancelled" } | undefined;
  cancel_effect?: CancelEffect | undefined;
  /** Ajustes feitos pelo gestor/diretoria (sempre visíveis). */
  adjustments?: { by: { id: number; name: string }; at: string; reason: string; changes: string }[] | undefined;
  can_adjust?: boolean | undefined;
};
export type CleaningAdjustInput = {
  client_finished_at?: string | undefined; user_id?: number | undefined; status?: "valid" | "cancelled" | undefined;
  checklist?: { item_id: number; answer: ChecklistAnswer }[] | undefined; notes?: string | undefined; reason: string;
};
export type TicketAdjustInput = {
  category?: TicketCategory | undefined; priority?: TicketPriority | undefined; status?: TicketStatus | undefined;
  description?: string | undefined; assignee_id?: number | null | undefined; opened_at?: string | undefined;
  done_at?: string | undefined; done_note?: string | undefined; reason: string;
};
export type CleaningForm = {
  bathroom: { id: number; name: string; location?: string | undefined; status: string };
  contract: { id: number; code: string; name: string };
  rules: { photo_before: PhotoRule; photo_after: PhotoRule };
  checklist: { id: number; label: string }[];
  pending_task: Task | null;
};
export type CleaningInput = {
  bathroom_id: number;
  photo_before?: Blob | null | undefined; photo_after?: Blob | null | undefined;
  checklist: { item_id: number; answer: ChecklistAnswer; open_ticket?: boolean | undefined }[];
  notes?: string | undefined;
  client_started_at?: string | undefined;
  client_finished_at: string; idempotency_key: string; queued?: boolean | undefined;
};

// ---------- Protótipo Parte 2: chamados e conferência ----------
export type TicketCategory = "hidraulica" | "eletrica" | "estrutura" | "abastecimento" | "outros";
export type TicketPriority = "baixa" | "normal" | "urgente";
export type TicketStatus = "open" | "in_progress" | "done" | "cancelled";
export type TicketEventKind = "opened" | "assigned" | "taken" | "started" | "done" | "cancelled" | "comment" | "priority" | "adjusted";
export type TicketPerson = { id: number; name: string; role: Role };
export type Ticket = {
  id: number; code: string;
  contract: { id: number; code: string; name: string }; company: { id: number; name: string };
  bathroom: { id: number; name: string }; location?: string | undefined;
  category: TicketCategory; priority: TicketPriority; status: TicketStatus; description: string;
  opened_by: TicketPerson; opened_at: string; assignee?: TicketPerson | undefined;
  started_at?: string | undefined; done_at?: string | undefined; done_note?: string | undefined;
  cancel_reason?: string | undefined; cleaning_id?: number | undefined;
  photo_open_url?: string | undefined; photo_done_url?: string | undefined;
  photo_deleted_at?: string | undefined;
  events: { id: number; kind: TicketEventKind; actor: TicketPerson; at: string; text?: string | undefined }[];
  can: { start: boolean; done: boolean; assign: boolean; cancel: boolean; priority: boolean; comment: boolean; adjust?: boolean | undefined };
  assignable?: { id: number; name: string }[] | undefined;
};
export type TicketSummary = { open: number; urgent: number; in_progress: number; done_7d: number; avg_resolution_minutes: number | null };
export type TicketFilters = {
  status?: "active" | TicketStatus | undefined; mine?: 1 | undefined; contract_id?: number | undefined; bathroom_id?: number | undefined;
  category?: TicketCategory | undefined; priority?: TicketPriority | undefined;
};
export type TicketInput = {
  bathroom_id: number; category: TicketCategory; priority?: TicketPriority | undefined; description: string;
  photo?: Blob | null | undefined; cleaning_id?: number | undefined; idempotency_key: string;
};
export type ReviewFlag = "offline" | "out_of_shift";
export type ReviewList = { rows: Cleaning[]; counts: { total: number; offline: number; out_of_shift: number } };
export type CancelEffect = { kind: "pending" | "not_done"; task_date: ISODate } | { kind: "extra" };

// ---------- Protótipo Partes 3/4: cálculo único, pendências, histórico, relatórios, fechamento ----------
export type StatTotals = {
  expected: number; done: number; not_done: number; pending: number; late_pending: number; cancelled: number;
  extras: number; on_time: number; late_done: number; compliance: number | null;
  goal: number | null; goal_attained: number | null;
  /** Meta do contrato (0–1). Com vários contratos: média ponderada pelo previsto. */
  target: number;
};
type Ref = { id: number; code: string; name: string };
export type Stats = {
  from: ISODate; to: ISODate; totals: StatTotals;
  by_company: (StatTotals & { company: { id: number; name: string } })[];
  by_contract: (StatTotals & { contract: Ref })[];
  by_bathroom: (StatTotals & { bathroom: { id: number; name: string }; location?: string | undefined; contract: Ref; company: { id: number; name: string } })[];
  by_day: { date: ISODate; expected: number; done: number; not_done: number; extras: number }[];
  /** cleanings = todas as limpezas da pessoa (done + extras, adicionais incluídas). */
  by_person: { user: { id: number; name: string }; teams: string[]; done: number; on_time: number; extras: number; cleanings: number }[];
};
export type StatsFilter = { from?: ISODate | undefined; to?: ISODate | undefined; month?: string | undefined; company_id?: number | undefined; contract_id?: number | undefined; bathroom_id?: number | undefined; user_id?: number | undefined };
export type PendingTask = {
  id: string; date: ISODate; shift: Shift; shift_end: Shift; shift_ends_at: string; kind: "pending" | "late" | "not_done"; overdue_since: string | null;
  bathroom: { id: number; name: string }; location?: string | undefined; contract: Ref;
};
/** done = realizada (1ª do dia) · extra = adicional · cancelled = cancelada. A API ainda aceita on_time e late, que a tela não usa mais. */
export type HistorySituation = "done" | "on_time" | "late" | "extra" | "cancelled";
export type CleaningHistory = { totals: StatTotals; rows: Cleaning[]; total: number; limit: number };
export type AuditEntry = AuditEvent & { entity_label: string; entity_name?: string | undefined };
export type Closing = {
  id: number | null; contract_id: number; month: string; status: "open" | "closed"; ended: boolean; totals: StatTotals;
  closed_at?: string | undefined; closed_by?: { id: number; name: string } | undefined;
  reopenings: { at: string; by: { id: number; name: string }; reason: string }[];
  can: { close: boolean; reopen: boolean };
};

// ---------- Banheiros: transferência e responsáveis ----------
export type BathroomTransferInput = { bathroom_ids: number[]; to_contract_id: number; location_id?: number | undefined; date: ISODate; reason: string };
export type Cleaner = { id: number; name: string };
export type CleanerTransferInput = { from_user_id: number; to_user_id: number; bathroom_ids: number[]; reason: string };
export type UserBathroom = { id: number; name: string; location?: string | undefined; contract: { id: number; code: string; name: string } };

// ---------- Avaliações do cliente (QR público) ----------
export type RatingProblem = "sujo" | "sem_papel" | "sem_sabonete" | "mau_cheiro" | "lixo_cheio" | "vazamento" | "outro";
export type PublicQr = { bathroom_name: string; location?: string | undefined };
export type RatingInput = { score: number; problems: RatingProblem[]; comment?: string | undefined; device_key: string };
export type Rating = {
  id: number; score: number; problems: RatingProblem[]; comment?: string | undefined; created_at: string;
  bathroom: { id: number; name: string }; location?: string | undefined;
  contract: { id: number; code: string; name: string }; company: { id: number; name: string };
};
export type RatingSummary = {
  average: number | null; count: number; negative_share: number | null; top_problem: RatingProblem | null;
  worst: { bathroom: { id: number; name: string }; company: { id: number; name: string }; average: number; count: number }[];
};
export type RatingList = { rows: Rating[]; summary: RatingSummary };

// ---------- Limpezas por banheiro (GET /goals) ----------
export type GoalStatus = "met" | "in_progress" | "not_met" | "no_goal";
export type GoalCleaning = {
  id: number; date: ISODate; started_time: string | null; finished_time: string | null;
  user: { id: number; name: string } | string | null; checklist: { answered: number; total: number };
  status: "valid" | "cancelled"; cancel_reason?: string | null | undefined; day_state?: string | null | undefined; notes?: string | null | undefined;
};
export type GoalBathroom = {
  bathroom: { id: number; name: string; location?: string | null | undefined };
  company: { id: number; name: string }; contract: { id: number; code: string; name: string };
  state_today: "active" | "inactive"; cleanings_per_day: number;
  inactive_days: number; inactive_dates: { date: ISODate; reason: string }[];
  /** Todas as limpezas do período (3 no mesmo dia = 3). */
  done: number; cleaning_dates: ISODate[]; missed_dates: ISODate[];
  /** Quantidade de limpezas em cada dia que teve limpeza. */
  counts_by_day: Record<ISODate, number>;
  /** Dias de limpeza do período (dias da semana do contrato). */
  planned_dates: ISODate[];
  days_cleaned: number; days_missed: number; expected_today: boolean; done_today: number;
  cleanings?: GoalCleaning[] | undefined;
  /** Limpezas não realizadas (com motivo) do período. */
  impediments?: Impediment[] | undefined;
  /** Dias sem limpeza que têm motivo informado: data → motivo. */
  missed_reasons?: Record<ISODate, string> | undefined;
  /** Só quando o banheiro ainda não foi limpo hoje. */
  impediment_today?: Impediment | null | undefined;
  // Legado (meta por banheiro): a API ainda pode mandar, as telas não usam.
  goal_source?: "typed" | "calculated" | undefined; initial_goal?: number | undefined; adjusted_goal?: number | undefined;
  pending?: number | undefined; attainment?: number | null | undefined; status?: GoalStatus | undefined;
};
export type GoalsSummary = {
  bathrooms: number; active_today: number; inactive_today: number; inactive_days: number; done: number;
  /** Hoje: banheiros que precisam de limpeza, quantos já foram limpos, quantos faltam e o total de limpezas. */
  today: { required: number; cleaned: number; not_cleaned: number; cleanings: number; not_cleaned_with_reason?: number | undefined };
  /** Total de limpezas não realizadas (com motivo) no período. */
  impediments?: number | undefined;
  /** Soma dos dias em que um banheiro ficou sem limpeza. */
  days_missed: number; bathrooms_with_missed: number;
  // Legado (meta por banheiro): a API ainda pode mandar, as telas não usam.
  initial_goal?: number | undefined; adjusted_goal?: number | undefined; pending?: number | undefined;
  met?: number | undefined; below?: number | undefined; attainment?: number | null | undefined;
};
export type Goals = { period: { from: ISODate; to: ISODate; today: ISODate; ended: boolean }; summary: GoalsSummary; bathrooms: GoalBathroom[] };
export type GoalsFilter = {
  month?: string | undefined; from?: ISODate | undefined; to?: ISODate | undefined; company_id?: number | undefined; contract_id?: number | undefined;
  /** Lista separada por vírgula: "1,2,3". */
  bathroom_ids?: string | undefined; user_id?: number | undefined; bathroom_state?: "active" | "inactive" | undefined;
  cleaning_status?: "valid" | "cancelled" | "all" | undefined; detail?: 1 | undefined;
};

// ---------- Limpeza não realizada (motivo + foto + observação) ----------
export type ImpedimentReason = { code: string; label: string; notes_required: boolean };
export type Impediment = {
  id: number; bathroom: { id: number; name: string; location?: string | null | undefined };
  contract: { id: number; code: string; name: string }; user: { id: number; name: string };
  date: ISODate; time: string; registered_at: string; reason: string; reason_label: string;
  notes?: string | null | undefined; photo_url?: string | null | undefined;
};
export type ImpedimentInput = { bathroom_id: number; reason: string; notes?: string | undefined; client_at: string; photo: Blob | null; idempotency_key: string };
export type ImpedimentFilter = {
  from?: ISODate | undefined; to?: ISODate | undefined; company_id?: number | undefined; contract_id?: number | undefined;
  bathroom_id?: number | undefined; user_id?: number | undefined;
};
