import { API, BASE_URL } from "@constants/common";
import { openMediaPicker } from "zmp-sdk";
import type {
    AuthRequest,
    AttachmentRef,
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
    UploadTicket,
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
        can_view_reports: Boolean(me.can_view_reports),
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

/* ---- attachments -------------------------------------------------------------------------------- */

export const createUploadTicket = (jwt: string) =>
    bpmRequest<UploadTicket>("POST", API.ZALO_BPM_UPLOAD_TICKET, {}, jwt);

/** What the upload endpoint answered (the picker hands it over as a string, possibly in an array). */
const parseUploadBody = (raw: unknown): AttachmentRef => {
    const first = Array.isArray(raw) ? raw[0] : raw;
    const body = typeof first === "string" ? JSON.parse(first) : first;
    if (typeof body?.error === "number" && body.error !== 0) throw new Error(String(body.message ?? "UPLOAD_FAILED"));
    const data = body?.data ?? body;
    if (data?.detail) throw new Error(String(data.detail)); // e.g. "Only JPG or PNG images are accepted"
    if (!data || typeof data.id !== "number") throw new Error("UPLOAD_FAILED");
    return { id: data.id, name: String(data.name ?? ""), size: Number(data.size ?? 0) };
};

/** Desktop browser only (VITE_BROWSER_UPLOAD=true): there is no Zalo picker outside the Zalo app. */
const pickFromBrowser = (): Promise<File> =>
    new Promise((resolve, reject) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/jpeg,image/png";
        input.onchange = () => (input.files?.[0] ? resolve(input.files[0]) : reject(new Error("cancel")));
        input.addEventListener("cancel", () => reject(new Error("cancel")));
        input.click();
    });

/**
 * Optional: VITE_PHOTO_COMPRESS=1..3 (1 light, 2 medium, 3 heavy and grainy). Off by default: with compressLevel the
 * picker failed before it even contacted the server (Zalo error -2004), so it is only passed when asked for.
 */
const PHOTO_COMPRESS_LEVEL = Number(import.meta.env.VITE_PHOTO_COMPRESS ?? 0) || 0;

/** Asks for an upload link, lets the user pick one image, and returns the uploaded file. */
export const pickAndUploadAttachment = async (jwt: string): Promise<AttachmentRef> => {
    const ticket = await createUploadTicket(jwt);

    if (import.meta.env.VITE_BROWSER_UPLOAD === "true") {
        const file = await pickFromBrowser();
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(ticket.upload_url, { method: "POST", body: form });
        return parseUploadBody(await res.text());
    }

    // The Zalo app uploads the picked photo itself, straight to the (signed) link.
    const picked = await openMediaPicker({
        type: "photo",
        maxSelectItem: 1,
        maxItemSize: ticket.max_bytes,
        ...(PHOTO_COMPRESS_LEVEL > 0 ? { compressLevel: PHOTO_COMPRESS_LEVEL } : {}),
        serverUploadUrl: ticket.upload_url,
    });
    return parseUploadBody((picked as { data?: unknown }).data);
};

/** Management report: Django answers with a single-use link (60 s) to the page that embeds the dashboard. */
export const getSupersetLink = (jwt: string) => bpmRequest<ReportLink>("POST", API.SUPERSET_LINK, {}, jwt);