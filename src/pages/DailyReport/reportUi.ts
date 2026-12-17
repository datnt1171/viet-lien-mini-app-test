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

/** "30/11/2026 15:43": day first, no seconds, Vietnam time. */
export const formatDateTime = (iso: string) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Ho_Chi_Minh",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).formatToParts(new Date(iso));
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
    const hour = get("hour") === "24" ? "00" : get("hour");
    return `${get("day")}/${get("month")}/${get("year")} ${hour}:${get("minute")}`;
};

/** 183204 -> "179 KB", 2400000 -> "2.3 MB" */
export const formatSize = (bytes: number) =>
    bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;