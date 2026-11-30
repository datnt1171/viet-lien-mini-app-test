import type { SubmissionState } from "@dts/overtime";

export const STATUS_LABEL: Record<SubmissionState, string> = {
    submitted: "Đã gửi（已提交）",
    sending: "Đang gửi（傳送中）",
    unknown: "Chưa rõ（結果不明）",
    failed: "Lỗi（失敗）",
};

/** Always shown in Vietnam time. */
export const formatTime = (iso: string) =>
    new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });
