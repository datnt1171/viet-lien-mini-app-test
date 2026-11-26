/* eslint-disable @typescript-eslint/no-unused-vars */
import type {
    AuthFailureStatus,
    AuthRequest,
    AuthResult,
    MeResponse,
    OvertimeOptions,
    OvertimeSubmitPayload,
    Submission,
    SubmissionStatusResponse,
} from "@dts/overtime";
import { MOCK_END_TIMES, MOCK_ME, MOCK_START_TIMES } from "@mock/overtime";
import { ApiError } from "./api-error";

export type MockAuth = "ok" | "phone_required" | AuthFailureStatus;
export type MockSubmit = "201" | "202" | "400" | "403" | "409" | "502" | "504";

/**
 * Scenario switches. Set from env (VITE_MOCK_AUTH / VITE_MOCK_SUBMIT) or at runtime
 * in the browser console: window.__mock.submit = "504"
 */
export const mockControl = {
    auth: ((import.meta.env.VITE_MOCK_AUTH as string) || "ok") as MockAuth,
    submit: ((import.meta.env.VITE_MOCK_SUBMIT as string) || "201") as MockSubmit,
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
const submissions = new Map<string, Submission>();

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

const respond = (sub: Submission): Submission => {
    if (sub.status === "unknown") throw new ApiError(504, sub);
    return sub; // submitted -> 201, sending -> 202
};

export const submitOvertime = async (
    payload: OvertimeSubmitPayload,
    jwt?: string,
): Promise<Submission> => {
    await sleep();
    assertAuth(jwt);

    // Idempotency: the same client_request_id returns the stored result
    const existing = submissions.get(payload.client_request_id);
    if (existing) return respond(existing);

    const m = mockControl.submit;
    if (m === "400") {
        throw new ApiError(400, {
            "hanging_today[0]": "not a line of this factory",
            end_time_today: "end must be after start",
            pallet_tomorrow: [{ quantity: ["A valid integer is required."] }],
        });
    }
    if (m === "403") throw new ApiError(403, { detail: "factory not allowed" });
    if (m === "409") {
        throw new ApiError(409, { detail: "No single main organisation unit found for this user" });
    }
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
        } as Submission);
    }

    seq += 1;
    const now = new Date();
    const factory = MOCK_ME.factories.find(f => f.id === payload.factory_id);
    const status = m === "504" ? "unknown" : m === "202" ? "sending" : "submitted";
    const sub: Submission = {
        id: seq,
        client_request_id: payload.client_request_id,
        factory_id: payload.factory_id,
        subject: `${payload.factory_id}_${factory?.name ?? ""} ${formatCreatedAt(now)} ${MOCK_ME.user_name}`,
        serial_no: status === "submitted" ? `PKG17937600964371${String(seq).padStart(8, "0")}` : "",
        status,
        message:
            status === "unknown"
                ? "No answer from BPM. Do not submit again; ask an admin to check BPM."
                : status === "sending"
                  ? "Still being sent."
                  : "",
        created_at: now.toISOString(),
    };
    submissions.set(payload.client_request_id, sub);
    return respond(sub);
};

export const getMySubmissions = async (jwt?: string): Promise<Submission[]> => {
    await sleep(200);
    assertAuth(jwt);
    return [...submissions.values()].sort((a, b) => b.id - a.id);
};

/** Mimics the live BPM state: running (step 1) -> running (step 2) -> completed. */
export const getOvertimeStatus = async (
    id: number,
    jwt?: string,
): Promise<SubmissionStatusResponse> => {
    await sleep(200);
    assertAuth(jwt);
    const sub = [...submissions.values()].find(s => s.id === id);
    if (!sub) throw new ApiError(404, { detail: "Not found" });
    if (!sub.serial_no) return sub;
    const age = Date.now() - new Date(sub.created_at).getTime();
    if (age < 6000) {
        return {
            ...sub,
            bpm_state: "running",
            activities: [{ name: "Trưởng bộ phận（部門主管）", state: "running", performers: ["1193"] }],
        };
    }
    if (age < 12000) {
        return {
            ...sub,
            bpm_state: "running",
            activities: [
                { name: "Trưởng bộ phận（部門主管）", state: "completed", performers: ["1193"] },
                { name: "Quản lý（經理）", state: "running", performers: ["0457"] },
            ],
        };
    }
    return {
        ...sub,
        bpm_state: "completed",
        activities: [
            { name: "Trưởng bộ phận（部門主管）", state: "completed", performers: ["1193"] },
            { name: "Quản lý（經理）", state: "completed", performers: ["0457"] },
        ],
    };
};
