import type {
    OvertimeOptions,
    OvertimeSubmitPayload,
    ServerFieldErrors,
    Submission,
    SubmissionStatusResponse,
} from "@dts/overtime";
import { ApiError } from "@service/api-error";
import { getOvertimeOptions, getOvertimeStatus, submitOvertime } from "@service/overtime";
import { StateCreator } from "zustand";
import type { BpmAuthSlice } from "./bpmAuthSlice";

export interface OvertimeSlice {
    overtimeOptions?: OvertimeOptions;
    submittingOvertime: boolean;
    /** Set for submitted / sending / unknown. Not set for 400/403/409/502 (the form stays open). */
    overtimeResult?: Submission;
    overtimeFieldErrors: ServerFieldErrors | null;
    overtimeSubmitError: string | null;
    loadOvertimeOptions: () => Promise<void>;
    /** Throws on any failure after storing what the UI needs to show. */
    submitOvertime: (payload: OvertimeSubmitPayload) => Promise<Submission>;
    getOvertimeStatus: (id: number) => Promise<SubmissionStatusResponse>;
    resetOvertime: () => void;
}

const overtimeSlice: StateCreator<OvertimeSlice & BpmAuthSlice, [], [], OvertimeSlice> = (set, get) => ({
    submittingOvertime: false,
    overtimeFieldErrors: null,
    overtimeSubmitError: null,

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
                const body = e.body as Record<string, unknown> & { detail?: string };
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
                        set({ overtimeSubmitError: "Bạn không có quyền báo cáo cho nhà máy này（無權限為此工廠提交）" });
                        break;
                    case 409:
                        set({
                            overtimeSubmitError: `Tài khoản chưa có đơn vị tổ chức chính, liên hệ quản trị viên（帳號尚無主要組織單位，請聯絡管理員）${
                                body?.detail ? ` — ${body.detail}` : ""
                            }`,
                        });
                        break;
                    case 502:
                        set({
                            overtimeSubmitError:
                                "BPM từ chối, chưa có gì được tạo. Bạn có thể gửi lại.（BPM 拒絕，尚未建立任何流程，可重新提交）",
                        });
                        break;
                    case 504:
                        if ((body as { status?: string })?.status) set({ overtimeResult: body as unknown as Submission });
                        else set({ overtimeSubmitError: "Chưa rõ kết quả, KHÔNG gửi lại, liên hệ quản trị viên（結果不明，請勿重複提交，請聯絡管理員）" });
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

    resetOvertime: () => set({ overtimeResult: undefined, overtimeFieldErrors: null, overtimeSubmitError: null }),
});

export default overtimeSlice;
