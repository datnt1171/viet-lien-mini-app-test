import { API, BASE_URL } from "@constants/common";
import type {
    AuthRequest,
    AuthResult,
    MeResponse,
    OvertimeOptions,
    OvertimeSubmitPayload,
    Submission,
    SubmissionDetail,
    SubmissionListParams,
    SubmissionListResponse,
    SubmissionStatusResponse,
} from "@dts/overtime";
import { ApiError } from "./api-error";

/**
 * Own fetch client for /api/zalo_bpm/*. The shared request() can't be used here:
 * it expects an {err, message, data} envelope, sends the Zalo token as Authorization
 * and throws away the HTTP status. Django answers with plain JSON and real status codes.
 */
const TIMEOUT_MS = 60_000;

async function bpmRequest<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    jwt?: string,
): Promise<T> {
    const url = new URL(path, BASE_URL);
    if (method === "GET" && body) {
        Object.entries(body as Record<string, unknown>).forEach(([k, v]) => {
            if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
        });
    }
    const headers = new Headers({ Accept: "application/json" });
    if (jwt) headers.set("Authorization", `Bearer ${jwt}`);

    const init: RequestInit = { method, headers };
    if (method === "POST") {
        headers.set("Content-Type", "application/json");
        init.body = JSON.stringify(body ?? {});
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
        res = await fetch(url.toString(), { ...init, signal: controller.signal });
    } catch {
        // No HTTP answer (offline, timeout). The request MAY have reached the server.
        throw new ApiError(0, null, "NETWORK_ERROR");
    } finally {
        clearTimeout(timer);
    }

    const text = await res.text();
    let parsed: unknown = null;
    try {
        parsed = text ? JSON.parse(text) : null;
    } catch {
        parsed = { detail: text.slice(0, 200) };
    }
    if (!res.ok) throw new ApiError(res.status, parsed);
    return parsed as T;
}

export const zaloAuth = (req: AuthRequest) =>
    bpmRequest<AuthResult>("POST", API.ZALO_BPM_AUTH, req);

export const getMe = async (jwt: string): Promise<MeResponse> => {
    const me = await bpmRequest<MeResponse>("GET", API.ZALO_BPM_ME, undefined, jwt);
    return {
        ...me,
        org_unit: me.org_unit ?? null,
        default_factory_id: me.default_factory_id ?? null,
        factories: (me.factories ?? []).map(f => ({ ...f, lines: f.lines ?? [] })),
    };
};

export const getOvertimeOptions = (jwt: string) =>
    bpmRequest<OvertimeOptions>("GET", API.ZALO_BPM_OPTIONS, undefined, jwt);

export const submitOvertime = (payload: OvertimeSubmitPayload, jwt: string) =>
    bpmRequest<Submission>("POST", API.ZALO_BPM_OVERTIME, payload, jwt);

export const getMySubmissions = (params: SubmissionListParams, jwt: string) =>
    bpmRequest<SubmissionListResponse>("GET", API.ZALO_BPM_OVERTIME, params, jwt);

export const getSubmissionDetail = (id: number, jwt: string) =>
    bpmRequest<SubmissionDetail>("GET", `${API.ZALO_BPM_OVERTIME}/${id}`, undefined, jwt);

export const getOvertimeStatus = (id: number, jwt: string) =>
    bpmRequest<SubmissionStatusResponse>("GET", `${API.ZALO_BPM_OVERTIME}/${id}/status`, undefined, jwt);