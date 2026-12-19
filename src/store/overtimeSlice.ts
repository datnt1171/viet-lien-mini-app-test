import type {
    AttachmentRef,
    EditErrorStatus,
    OvertimeOptions,
    OvertimeSubmitPayload,
    ServerFieldErrors,
    Submission,
    SubmissionDetail,
    SubmissionStatusResponse,
} from "@dts/overtime";
import { ApiError } from "@service/api-error";
import {
    getMySubmissions,
    getOvertimeOptions,
    getOvertimeStatus,
    getSubmissionDetail,
    getSupersetLink,
    pickAndUploadAttachment,
    submitOvertime,
} from "@service/overtime";
import { openWebView } from "@service/zalo";
import { StateCreator } from "zustand";
import type { BpmAuthSlice } from "./bpmAuthSlice";

const PAGE_SIZE = 20;

const EDIT_MESSAGES: Record<EditErrorStatus, string> = {
    not_found: "Không tìm thấy báo cáo（找不到報告）",
    not_editable: "Báo cáo này hiện không thể sửa（此報告目前無法修改）",
    already_edited: "Báo cáo đã có bản mới hơn. Hãy mở lại từ danh sách.（此報告已有較新版本，請從清單重新開啟）",
    factory_changed: "Không thể đổi nhà máy khi sửa（修改時不可更換工廠）",
};

/** zmp-sdk rejects with plain objects like { code, message }, not Error instances. */
const describeError = (e: unknown): string => {
    if (e instanceof Error) return e.message;
    if (e && typeof e === "object") {
        const o = e as { code?: unknown; message?: unknown; error?: unknown };
        const parts = [
            o.code !== undefined ? `code ${String(o.code)}` : "",
            typeof o.message === "string" ? o.message : "",
            typeof o.error === "string" ? o.error : "",
        ].filter(Boolean);
        if (parts.length) return parts.join(": ");
        try {
            return JSON.stringify(e);
        } catch {
            return "unknown error";
        }
    }
    return String(e);
};

export interface OvertimeSlice {
    overtimeOptions?: OvertimeOptions;
    submittingOvertime: boolean;
    /** Set for submitted / sending / unknown. Not set for 400/403/409/502 (the form stays open). */
    overtimeResult?: Submission;
    overtimeFieldErrors: ServerFieldErrors | null;
    overtimeSubmitError: string | null;

    submissions: Submission[];
    submissionsTotal: number;
    submissionsNextOffset: number | null;
    submissionsQuery: string;
    submissionsLimit: number;
    loadingSubmissions: boolean;
    submissionsError: boolean;

    submissionDetail?: SubmissionDetail;
    loadingDetail: boolean;
    detailError?: "not_found" | "error";

    uploadingAttachment: boolean;
    attachmentError: string | null;

    openingReport: boolean;
    reportError: string | null;

    loadOvertimeOptions: () => Promise<void>;
    /** Throws on any failure after storing what the UI needs to show. */
    submitOvertime: (payload: OvertimeSubmitPayload) => Promise<Submission>;
    getOvertimeStatus: (id: number) => Promise<SubmissionStatusResponse>;
    /** First page (`limit` rows, default 20) for `q`, or with more=true the next page of the current query. */
    loadSubmissions: (opts?: { q?: string; more?: boolean; limit?: number }) => Promise<void>;
    loadSubmissionDetail: (id: number) => Promise<void>;
    /** Opens the photo picker and uploads one image. Resolves null when cancelled or failed (see attachmentError). */
    uploadAttachment: () => Promise<AttachmentRef | null>;
    /** Management report: asks Django for a single-use link and opens it in the Zalo in-app browser. */
    openReport: () => Promise<void>;
    resetOvertime: () => void;
}

// answers that arrive after a newer request was sent are ignored (typing in the search box)
let listSeq = 0;
let detailSeq = 0;

const overtimeSlice: StateCreator<OvertimeSlice & BpmAuthSlice, [], [], OvertimeSlice> = (set, get) => ({
    submittingOvertime: false,
    overtimeFieldErrors: null,
    overtimeSubmitError: null,
    submissions: [],
    submissionsTotal: 0,
    submissionsNextOffset: null,
    submissionsQuery: "",
    submissionsLimit: PAGE_SIZE,
    loadingSubmissions: false,
    submissionsError: false,
    loadingDetail: false,
    uploadingAttachment: false,
    attachmentError: null,
    openingReport: false,
    reportError: null,

    loadOvertimeOptions: async () => {
        const overtimeOptions = await get().callBpm(jwt => getOvertimeOptions(jwt));
        set({ overtimeOptions });
    },

    submitOvertime: async payload => {
        set({ submittingOvertime: true, overtimeFieldErrors: null, overtimeSubmitError: null });
        try {
            const sub = await get().callBpm(jwt => submitOvertime(payload, jwt));
            set({ overtimeResult: sub });
            return sub;
        } catch (e) {
            if (e instanceof ApiError) {
                const body = e.body as Record<string, unknown> & { detail?: string; status?: string };
                const editStatus = body?.status as EditErrorStatus | undefined;
                switch (e.status) {
                    case 0:
                        // no HTTP answer: the id is idempotent, so pressing send again cannot create a duplicate
                        set({
                            overtimeSubmitError:
                                "Mất kết nối. Bấm gửi lại, hệ thống không tạo báo cáo trùng.（連線中斷，可重新提交，不會重複建立）",
                        });
                        break;
                    case 400:
                        set({ overtimeFieldErrors: body });
                        break;
                    case 403:
                        set({ overtimeSubmitError: "Bạn không có quyền gửi báo cáo này（無權限提交）" });
                        break;
                    case 404:
                    case 409:
                        if (editStatus && EDIT_MESSAGES[editStatus]) {
                            set({ overtimeSubmitError: EDIT_MESSAGES[editStatus] });
                        } else {
                            set({
                                overtimeSubmitError: `Tài khoản chưa có đơn vị tổ chức chính, liên hệ quản trị viên（帳號尚無主要組織單位，請聯絡管理員）${
                                    body?.detail ? ` — ${body.detail}` : ""
                                }`,
                            });
                        }
                        break;
                    case 502:
                        set({
                            overtimeSubmitError:
                                "BPM từ chối, chưa có gì được tạo. Bạn có thể gửi lại.（BPM 拒絕，尚未建立任何流程，可重新提交）",
                        });
                        break;
                    case 504:
                        // A process MAY exist: show the result screen, never offer to resubmit
                        if (body?.status) {
                            set({ overtimeResult: body as unknown as Submission });
                        } else {
                            set({
                                overtimeSubmitError:
                                    "Chưa rõ kết quả, KHÔNG gửi lại, liên hệ quản trị viên（結果不明，請勿重複提交，請聯絡管理員）",
                            });
                        }
                        break;
                    default:
                        set({ overtimeSubmitError: "Không gửi được, vui lòng thử lại（提交失敗，請重試）" });
                }
            } else {
                set({ overtimeSubmitError: "Không gửi được, vui lòng thử lại（提交失敗，請重試）" });
            }
            throw e;
        } finally {
            set({ submittingOvertime: false });
        }
    },

    getOvertimeStatus: id => get().callBpm(jwt => getOvertimeStatus(id, jwt)),

    loadSubmissions: async opts => {
        const more = !!opts?.more;
        const q = more ? get().submissionsQuery : (opts?.q ?? "").trim();
        const limit = more ? get().submissionsLimit : (opts?.limit ?? PAGE_SIZE);
        const offset = more ? get().submissionsNextOffset : 0;
        if (offset === null) return;
        listSeq += 1;
        const mySeq = listSeq;
        set({ loadingSubmissions: true, submissionsError: false, submissionsQuery: q, submissionsLimit: limit });
        try {
            const res = await get().callBpm(jwt => getMySubmissions({ q, limit, offset }, jwt));
            if (mySeq !== listSeq) return;
            set(state => ({
                submissions: more ? [...state.submissions, ...res.results] : res.results,
                submissionsTotal: res.count,
                submissionsNextOffset: res.next_offset,
                loadingSubmissions: false,
            }));
        } catch {
            if (mySeq !== listSeq) return;
            set({ loadingSubmissions: false, submissionsError: true });
        }
    },

    loadSubmissionDetail: async id => {
        detailSeq += 1;
        const mySeq = detailSeq;
        set({ loadingDetail: true, detailError: undefined, submissionDetail: undefined });
        try {
            const submissionDetail = await get().callBpm(jwt => getSubmissionDetail(id, jwt));
            if (mySeq !== detailSeq) return;
            set({ submissionDetail, loadingDetail: false });
        } catch (e) {
            if (mySeq !== detailSeq) return;
            set({
                loadingDetail: false,
                detailError: e instanceof ApiError && e.status === 404 ? "not_found" : "error",
            });
        }
    },

    uploadAttachment: async () => {
        set({ uploadingAttachment: true, attachmentError: null });
        try {
            return await get().callBpm(jwt => pickAndUploadAttachment(jwt));
        } catch (e) {
            const msg = describeError(e);
            const code = (e as { code?: unknown } | null)?.code;
            // closing the picker is not an error (Zalo code -2003 "User cancel")
            if (code !== -2003 && !/cancel|close|back|dismiss/i.test(msg)) {
                const detail = msg && !/^(UPLOAD_FAILED|NETWORK_ERROR|HTTP \d+)$/.test(msg) ? ` (${msg})` : "";
                set({ attachmentError: `Không tải được ảnh（圖片上傳失敗）${detail}` });
            }
            return null;
        } finally {
            set({ uploadingAttachment: false });
        }
    },

    openReport: async () => {
        set({ openingReport: true, reportError: null });
        try {
            const { url } = await get().callBpm(jwt => getSupersetLink(jwt));
            await openWebView(url);
        } catch (e) {
            if (e instanceof ApiError && e.status === 403) {
                set({ reportError: "Bạn không có quyền xem báo cáo này（無權限查看此報表）" });
            } else {
                // webview refusals (an unregistered domain, for example) carry a code and message: show them
                const msg = describeError(e);
                const detail = msg && !/^(NETWORK_ERROR|HTTP \d+)$/.test(msg) ? ` (${msg})` : "";
                set({ reportError: `Không mở được báo cáo, vui lòng thử lại（無法開啟報表，請重試）${detail}` });
            }
        } finally {
            set({ openingReport: false });
        }
    },

    resetOvertime: () => set({ overtimeResult: undefined, overtimeFieldErrors: null, overtimeSubmitError: null }),
});

export default overtimeSlice;