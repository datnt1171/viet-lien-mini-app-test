/** Types for the /api/zalo_bpm/* endpoints (snake_case = what Django sends and receives). */

export interface GridRowPayload {
    line: string;
    quantity?: number; // omitted when blank, 0 is a valid value
}

/** JSON body of POST /api/zalo_bpm/overtime */
export interface OvertimeSubmitPayload {
    client_request_id: string;
    /** Ids from the upload endpoint, or the files of the report being edited that should be kept. */
    attachment_ids?: number[];
    /** Set when editing: the submission this one replaces (a new process is created, the old one is aborted). */
    previous_id?: number;
    factory_id: string;
    weekday_overtime: boolean;
    workers_today: number;
    start_time_today: string;
    end_time_today: string;
    hanging_today: GridRowPayload[];
    pallet_today: GridRowPayload[];
    others_today: string;
    hanging_tomorrow: GridRowPayload[];
    pallet_tomorrow: GridRowPayload[];
    others_tomorrow: string;
    sunday_overtime: boolean;
    sunday_end_time: string;
    workers_sunday: number;
    hanging_sunday: GridRowPayload[];
    pallet_sunday: GridRowPayload[];
    other_sunday: string;
}

/** Body of a 400: field -> message(s). Grid errors come as "hanging_today[0]" or nested lists. */
export type ServerFieldErrors = Record<string, unknown>;

export interface BpmUserInfo {
    bpm_id: string;
    user_name: string;
}

export interface AuthRequest {
    access_token: string;
    phone_token?: string;
}

export type AuthResult =
    | { status: "phone_required" }
    | { status: "ok"; token: string; expires_in: number; user: BpmUserInfo };

/** `status` in the body of failed auth calls (401 / 403 / 400). */
export type AuthFailureStatus =
    | "not_found"
    | "ambiguous"
    | "already_linked"
    | "disabled"
    | "bpm_user_inactive"
    | "invalid_zalo_token"
    | "phone_unavailable";

export interface MeFactory {
    id: string;
    name: string;
    lines: string[];
}

export interface MeResponse extends BpmUserInfo {
    org_unit: string | null;
    /** Managers get the management report (Superset dashboard) entry. */
    can_view_reports: boolean;
    default_factory_id: string | null;
    factories: MeFactory[];
}

/** POST /api/superset/link: a single-use link (60 s) to the page that embeds the dashboard. */
export interface ReportLink {
    url: string;
}

export interface OvertimeOptions {
    start_times: string[];
    end_times: string[];
}

export type SubmissionState = "sending" | "submitted" | "failed" | "unknown";

/** Aborting a BPM process after it was replaced by an edit. */
export type AbortState = "none" | "pending" | "done" | "failed";

export interface Submission {
    id: number;
    client_request_id: string;
    factory_id: string;
    subject: string;
    serial_no: string;
    status: SubmissionState;
    message: string;
    created_at: string;
    revision: number; // 1 = original, 2 = first edit, ...
    previous_id: number | null;
    root_id: number | null;
    abort_state: AbortState;
    /** For an edit: was the replaced process aborted? null for originals. */
    previous_abort_state: AbortState | null;
    /** Submitted and the newest version of its report. */
    can_edit: boolean;
}

/** An uploaded image: the id goes into attachment_ids when the report is submitted. */
export interface AttachmentRef {
    id: number;
    name: string;
    size: number; // bytes
}

export interface UploadTicket {
    upload_url: string; // short-lived, single-user link the Zalo picker uploads to
    expires_in: number;
    max_bytes: number;
    max_count: number;
}

export interface SubmissionListParams {
    q?: string;
    limit?: number;
    offset?: number;
}

export interface SubmissionListResponse {
    count: number;
    next_offset: number | null;
    results: Submission[];
}

export interface SubmissionHistoryItem {
    id: number;
    revision: number;
    serial_no: string;
    status: SubmissionState;
    created_at: string;
    abort_state: AbortState;
}

export interface SubmissionDetail extends Submission {
    /** The JSON that was sent; prefills the edit form. */
    payload: Partial<OvertimeSubmitPayload>;
    attachments: AttachmentRef[];
    history: SubmissionHistoryItem[];
}

/** `status` in the 404/409 body of an edit. */
export type EditErrorStatus = "not_found" | "not_editable" | "already_edited" | "factory_changed";

export interface BpmActivity {
    name: string;
    state: string;
    performers: string[];
}

export interface SubmissionStatusResponse extends Submission {
    bpm_state?: string | null;
    activities?: BpmActivity[];
}