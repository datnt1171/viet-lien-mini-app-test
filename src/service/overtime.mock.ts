/* eslint-disable @typescript-eslint/no-unused-vars */
import type {
    AbortState,
    AttachmentRef,
    AuthFailureStatus,
    AuthRequest,
    AuthResult,
    MeResponse,
    OvertimeOptions,
    OvertimeSubmitPayload,
    ReportLink,
    Submission,
    SubmissionDetail,
    SubmissionListParams,
    SubmissionListResponse,
    SubmissionStatusResponse,
} from "@dts/overtime";
import { MOCK_END_TIMES, MOCK_ME, MOCK_START_TIMES } from "@mock/overtime";
import { ApiError } from "./api-error";

export type MockAuth = "ok" | "phone_required" | AuthFailureStatus;
export type MockSubmit = "201" | "202" | "400" | "403" | "409" | "502" | "504";

/**
 * Scenario switches. Set from env (VITE_MOCK_AUTH / VITE_MOCK_SUBMIT / VITE_MOCK_ABORT) or at runtime
 * in the browser console: window.__mock.submit = "504"
 */
export const mockControl = {
    auth: ((import.meta.env.VITE_MOCK_AUTH as string) || "ok") as MockAuth,
    submit: ((import.meta.env.VITE_MOCK_SUBMIT as string) || "201") as MockSubmit,
    /** result of aborting the replaced process when an edit succeeds */
    abort: ((import.meta.env.VITE_MOCK_ABORT as string) || "done") as "done" | "failed",
    /** what the photo picker does: ok | fail (the server refuses the file) | cancel (user closes it) */
    upload: ((import.meta.env.VITE_MOCK_UPLOAD as string) || "ok") as "ok" | "fail" | "cancel",
    /** the management report link: ok | forbidden (not a manager) | fail */
    report: ((import.meta.env.VITE_MOCK_REPORT as string) || "ok") as "ok" | "forbidden" | "fail",
    latencyMs: 400,
    /** true = the next authenticated call answers 401 once (tests silent re-login) */
    forceExpired: false,
};
if (typeof window !== "undefined" && import.meta.env.VITE_USE_MOCK === "true") {
    (window as unknown as { __mock?: typeof mockControl }).__mock = mockControl;
}

const sleep = (ms = mockControl.latencyMs) => new Promise<void>(r => setTimeout(r, ms));

let linked = false;
let seq = 0;

interface Rec extends Omit<Submission, "can_edit"> {
    payload: OvertimeSubmitPayload;
    attachments: AttachmentRef[];
}

const files = new Map<number, AttachmentRef>(); // uploaded images by id
let fileSeq = 0;
const newFile = (name: string, size: number): AttachmentRef => {
    fileSeq += 1;
    const f = { id: fileSeq, name, size };
    files.set(f.id, f);
    return f;
};
const records: Rec[] = [];

const assertAuth = (jwt?: string) => {
    if (!jwt || mockControl.forceExpired) {
        mockControl.forceExpired = false;
        throw new ApiError(401, { detail: "Token expired" });
    }
};

const LINK_FAILURES: MockAuth[] = ["not_found", "ambiguous", "already_linked"];

export const zaloAuth = async (req: AuthRequest): Promise<AuthResult> => {
    await sleep();
    const m = mockControl.auth;
    if (m === "invalid_zalo_token") throw new ApiError(401, { status: m });
    if (m === "disabled" || m === "bpm_user_inactive") throw new ApiError(403, { status: m });
    if (!linked && m !== "ok") {
        if (!req.phone_token) return { status: "phone_required" };
        if (m === "phone_unavailable") throw new ApiError(400, { status: m });
        if (LINK_FAILURES.includes(m)) throw new ApiError(403, { status: m });
    }
    linked = true;
    return {
        status: "ok",
        token: `mock-jwt-${Date.now()}`,
        expires_in: 3600,
        user: { bpm_id: MOCK_ME.bpm_id, user_name: MOCK_ME.user_name },
    };
};

export const getMe = async (jwt?: string): Promise<MeResponse> => {
    await sleep();
    assertAuth(jwt);
    return MOCK_ME;
};

export const getOvertimeOptions = async (jwt?: string): Promise<OvertimeOptions> => {
    await sleep(150);
    assertAuth(jwt);
    return { start_times: MOCK_START_TIMES, end_times: MOCK_END_TIMES };
};

const pad = (n: number) => String(n).padStart(2, "0");
const formatCreatedAt = (d: Date) =>
    `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

const subjectFor = (p: OvertimeSubmitPayload, now: Date, revision: number, replaces: string) => {
    const factory = MOCK_ME.factories.find(f => f.id === p.factory_id);
    let subject = `${p.factory_id}_${factory?.name ?? ""} ${formatCreatedAt(now)} ${MOCK_ME.user_name}`;
    if (revision > 1) {
        subject += ` - Sửa lần ${revision - 1}（第${revision - 1}次修改）`;
        if (replaces) subject += `, thay thế ${replaces}`;
    }
    return subject;
};

const toSub = (rec: Rec): Submission => {
    const { payload, attachments, ...rest } = rec;
    return {
        ...rest,
        can_edit: rec.status === "submitted" && !hasLiveEdit(rec) && Object.keys(payload).length > 0,
    };
};

// stored records are never "failed" (nothing was created), so any record pointing at r is a live edit
const hasLiveEdit = (r: Rec) => records.some(x => x.previous_id === r.id);

const respond = (rec: Rec): Submission => {
    if (rec.status === "unknown") throw new ApiError(504, toSub(rec));
    return toSub(rec); // submitted -> 201, sending -> 202
};

const makePayload = (factoryId: string, over: Partial<OvertimeSubmitPayload> = {}): OvertimeSubmitPayload => ({
    client_request_id: "",
    factory_id: factoryId,
    weekday_overtime: true,
    workers_today: 12,
    start_time_today: "16:30",
    end_time_today: "19:00",
    hanging_today: [{ line: MOCK_ME.factories[0].lines[0], quantity: 120 }, { line: MOCK_ME.factories[0].lines[1] }],
    pallet_today: [{ line: MOCK_ME.factories[0].lines[2], quantity: 0 }],
    others_today: "",
    hanging_tomorrow: [{ line: MOCK_ME.factories[0].lines[0], quantity: 100 }],
    pallet_tomorrow: [],
    others_tomorrow: "Vệ sinh máy（清潔機台）",
    sunday_overtime: false,
    sunday_end_time: "",
    workers_sunday: 0,
    hanging_sunday: [],
    pallet_sunday: [],
    other_sunday: "",
    ...over,
});

/** Three finished reports so the list, search and detail screens have something to show. */
const seed = () => {
    if (records.length) return;
    const base = Date.now();
    [
        { f: "30023", hoursAgo: 50 },
        { f: "30673", hoursAgo: 26 },
        { f: "30301", hoursAgo: 3 },
    ].forEach(({ f, hoursAgo }) => {
        seq += 1;
        const when = new Date(base - hoursAgo * 3600_000);
        const payload = makePayload(f, {
            hanging_today: [{ line: MOCK_ME.factories.find(x => x.id === f)!.lines[0], quantity: 80 }],
            pallet_today: [],
        });
        records.push({
            id: seq,
            client_request_id: `seed-${seq}`,
            factory_id: f,
            subject: subjectFor(payload, when, 1, ""),
            serial_no: `PKG17937600964371${String(seq).padStart(8, "0")}`,
            status: "submitted",
            message: "",
            created_at: when.toISOString(),
            revision: 1,
            previous_id: null,
            root_id: null,
            abort_state: "none",
            previous_abort_state: null,
            payload,
            attachments: f === "30301" ? [newFile("so-do-chuyen.jpg", 183_204)] : [],
        });
    });
};

export const submitOvertime = async (payload: OvertimeSubmitPayload, jwt?: string): Promise<Submission> => {
    await sleep();
    assertAuth(jwt);
    seed();

    // Idempotency: the same client_request_id returns the stored result
    const existing = records.find(r => r.client_request_id === payload.client_request_id);
    if (existing) return respond(existing);

    // Editing: only the newest submitted version of a report, same factory
    const prev = payload.previous_id != null ? records.find(r => r.id === payload.previous_id) : undefined;
    if (payload.previous_id != null) {
        if (!prev) throw new ApiError(404, { status: "not_found", detail: "Report not found" });
        if (prev.status !== "submitted") {
            throw new ApiError(409, { status: "not_editable", detail: "Only a submitted report can be edited" });
        }
        if (hasLiveEdit(prev)) {
            throw new ApiError(409, { status: "already_edited", detail: "This report was already edited" });
        }
        if (prev.factory_id !== payload.factory_id) {
            throw new ApiError(409, { status: "factory_changed", detail: "The factory cannot be changed when editing" });
        }
    }

    const m = mockControl.submit;
    if (m === "400") {
        throw new ApiError(400, {
            "hanging_today[0].line": "not a line of this factory",
            end_time_today: "end must be after start",
            "pallet_tomorrow[0].quantity": "must be 0 or a positive integer",
        });
    }
    if (m === "403") throw new ApiError(403, { detail: "forbidden" });
    if (m === "409") throw new ApiError(409, { detail: "No single main organisation unit found for this user" });
    if (m === "502") {
        // BPM fault: nothing created. Not stored, so a retry with the same id is allowed.
        throw new ApiError(502, {
            id: 0,
            client_request_id: payload.client_request_id,
            factory_id: payload.factory_id,
            subject: "",
            serial_no: "",
            status: "failed",
            message: "BPM rejected the request. Nothing was created.",
            created_at: new Date().toISOString(),
            revision: 1,
            previous_id: null,
            root_id: null,
            abort_state: "none",
            previous_abort_state: null,
            can_edit: false,
        } as Submission);
    }

    const ids = [...new Set(payload.attachment_ids ?? [])];
    if (ids.length > 1) throw new ApiError(400, { attachment_ids: "At most 1 attachment(s) per report" });
    const attachments = ids.map(id => files.get(id)).filter((f): f is AttachmentRef => !!f);
    if (attachments.length !== ids.length) {
        throw new ApiError(400, { attachment_ids: "Attachment was not found or was already used" });
    }

    seq += 1;
    const now = new Date();
    const status = m === "504" ? "unknown" : m === "202" ? "sending" : "submitted";
    const revision = prev ? prev.revision + 1 : 1;
    const rec: Rec = {
        id: seq,
        client_request_id: payload.client_request_id,
        factory_id: payload.factory_id,
        subject: subjectFor(payload, now, revision, prev?.serial_no ?? ""),
        serial_no: status === "submitted" ? `PKG17937600964371${String(seq).padStart(8, "0")}` : "",
        status,
        message:
            status === "unknown"
                ? "No answer from BPM. Do not submit again; ask an admin to check BPM."
                : status === "sending"
                  ? "Still being sent."
                  : "",
        created_at: now.toISOString(),
        revision,
        previous_id: prev?.id ?? null,
        root_id: prev ? prev.root_id ?? prev.id : null,
        abort_state: "none",
        previous_abort_state: null,
        attachments,
        payload: { ...payload, client_request_id: "", previous_id: undefined, attachment_ids: undefined },
    };
    records.push(rec);
    if (prev && status === "submitted") {
        const state: AbortState = mockControl.abort === "failed" ? "failed" : "done";
        prev.abort_state = state;
        rec.previous_abort_state = state;
    }
    return respond(rec);
};

const normalize = (s: string) =>
    s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/gi, "d")
        .toLowerCase();

export const getMySubmissions = async (
    params: SubmissionListParams,
    jwt?: string,
): Promise<SubmissionListResponse> => {
    await sleep(250);
    assertAuth(jwt);
    seed();
    const q = normalize((params.q ?? "").trim());
    const current = records
        .filter(r => ["submitted", "sending", "unknown"].includes(r.status) && !hasLiveEdit(r))
        .filter(r => !q || normalize(`${r.subject} ${r.serial_no}`).includes(q))
        .sort((a, b) => b.id - a.id);
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 50);
    const offset = Math.max(params.offset ?? 0, 0);
    return {
        count: current.length,
        next_offset: offset + limit < current.length ? offset + limit : null,
        results: current.slice(offset, offset + limit).map(toSub),
    };
};

export const getSubmissionDetail = async (id: number, jwt?: string): Promise<SubmissionDetail> => {
    await sleep(250);
    assertAuth(jwt);
    seed();
    const rec = records.find(r => r.id === id);
    if (!rec) throw new ApiError(404, { detail: "Not found" });
    const root = rec.root_id ?? rec.id;
    return {
        ...toSub(rec),
        payload: rec.payload,
        attachments: rec.attachments,
        history: records
            .filter(r => (r.id === root || r.root_id === root) && r.status !== "failed")
            .sort((a, b) => a.revision - b.revision)
            .map(r => ({
                id: r.id,
                revision: r.revision,
                serial_no: r.serial_no,
                status: r.status,
                created_at: r.created_at,
                abort_state: r.abort_state,
            })),
    };
};

/** Mimics the live BPM state: running (step 1) -> running (step 2) -> completed. */
export const getOvertimeStatus = async (id: number, jwt?: string): Promise<SubmissionStatusResponse> => {
    await sleep(200);
    assertAuth(jwt);
    seed();
    const rec = records.find(r => r.id === id);
    if (!rec) throw new ApiError(404, { detail: "Not found" });
    const sub = toSub(rec);
    if (!sub.serial_no) return sub;
    const age = Date.now() - new Date(sub.created_at).getTime();
    const names = ["Trưởng bộ phận（部門主管）", "Quản lý（經理）"];
    if (rec.abort_state === "done") {
        return { ...sub, bpm_state: "aborted", activities: [{ name: names[0], state: "aborted", performers: ["1193"] }] };
    }
    if (age < 6000) {
        return { ...sub, bpm_state: "running", activities: [{ name: names[0], state: "running", performers: ["1193"] }] };
    }
    if (age < 12000) {
        return {
            ...sub,
            bpm_state: "running",
            activities: [
                { name: names[0], state: "completed", performers: ["1193"] },
                { name: names[1], state: "running", performers: ["0457"] },
            ],
        };
    }
    return {
        ...sub,
        bpm_state: "completed",
        activities: [
            { name: names[0], state: "completed", performers: ["1193"] },
            { name: names[1], state: "completed", performers: ["0457"] },
        ],
    };
};

/** Pretends to open the photo picker and upload one image. */
export const pickAndUploadAttachment = async (jwt?: string): Promise<AttachmentRef> => {
    await sleep(100);
    assertAuth(jwt);
    await sleep(700);
    if (mockControl.upload === "cancel") throw new Error("user cancel");
    if (mockControl.upload === "fail") throw new Error("Only JPG or PNG images are accepted");
    return newFile(`IMG_${String(fileSeq + 1).padStart(4, "0")}.jpg`, 245_000 + fileSeq * 1_000);
};

/** A link to the (pretend) management report page. */
export const getSupersetLink = async (jwt?: string): Promise<ReportLink> => {
    await sleep();
    assertAuth(jwt);
    if (mockControl.report === "forbidden") throw new ApiError(403, { detail: "You do not have permission" });
    if (mockControl.report === "fail") throw new ApiError(500, null);
    return { url: "https://example.com/mock-management-report" };
};