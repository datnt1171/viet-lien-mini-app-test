import { Button } from "@components";
import type { SubmissionStatusResponse } from "@dts/overtime";
import { useStore } from "@store";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Text } from "zmp-ui";

const POLL_MS = 5000;
const MAX_POLLS = 12;

const DailyReportResult: React.FC = () => {
    const result = useStore(s => s.overtimeResult);
    const getStatus = useStore(s => s.getOvertimeStatus);
    const reset = useStore(s => s.resetOvertime);
    const navigate = useNavigate();
    const [live, setLive] = useState<SubmissionStatusResponse | null>(null);

    const id = result?.id;
    const submitted = result?.status === "submitted";

    useEffect(() => {
        if (!submitted || id === undefined) return undefined;
        let stopped = false;
        let tries = 0;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const tick = async () => {
            try {
                const s = await getStatus(id);
                if (stopped) return;
                setLive(s);
                if (s.bpm_state === "completed") return;
            } catch {
                /* keep the last known state */
            }
            tries += 1;
            if (!stopped && tries < MAX_POLLS) timer = setTimeout(tick, POLL_MS);
        };
        timer = setTimeout(tick, 0);
        return () => {
            stopped = true;
            if (timer) clearTimeout(timer);
        };
    }, [submitted, id, getStatus]);

    if (!result) return null;

    if (result.status === "unknown") {
        return (
            <Box p={4} className="bg-white">
                <Text className="font-semibold text-base mb-2" style={{ color: "#dc1f18" }}>
                    Chưa rõ kết quả（結果不明）
                </Text>
                <Text size="small">
                    Không nhận được phản hồi từ BPM. KHÔNG gửi lại. Hãy liên hệ quản trị viên để kiểm tra trong BPM.
                </Text>
                <Text size="small" className="mt-1">
                    BPM 沒有回應，請勿重複提交，請聯絡管理員到 BPM 確認。
                </Text>
                <div style={{ marginTop: 24 }}>
                    <Button className="w-full" variant="secondary" onClick={() => navigate("/create-daily-report")}>
                        Về trang chính（回主頁）
                    </Button>
                </div>
            </Box>
        );
    }

    if (result.status === "sending") {
        return (
            <Box p={4} className="bg-white">
                <Text className="font-semibold text-base mb-2">Đang gửi…（傳送中）</Text>
                <Text size="small">Yêu cầu đang được gửi. Đừng gửi lại.（請勿重複提交）</Text>
            </Box>
        );
    }

    const isEdit = result.revision > 1;
    const state = live?.bpm_state ?? "running";
    return (
        <Box p={4} className="bg-white">
            <Text className="font-semibold text-base mb-1">
                {isEdit ? "Đã lưu bản sửa（已儲存修改）" : "Đã gửi báo cáo（已提交）"}
            </Text>
            <Text size="small">Mã quy trình（流程序號）</Text>
            <Text className="font-medium mb-2">{result.serial_no}</Text>
            <Text size="small" style={{ color: "#6b7280" }}>
                {result.subject}
            </Text>

            {isEdit && result.previous_abort_state === "done" && (
                <Text size="small" className="mt-3">
                    Quy trình cũ đã được hủy（舊流程已取消）
                </Text>
            )}
            {isEdit && result.previous_abort_state && result.previous_abort_state !== "done" && (
                <Text size="small" className="mt-3" style={{ color: "#dc1f18" }}>
                    Đã tạo bản sửa nhưng chưa hủy được quy trình cũ trong BPM. Hãy liên hệ quản trị viên.
                    {"\n"}新流程已建立，但舊流程尚未取消，請聯絡管理員。
                </Text>
            )}

            <Text size="small" className="mt-3">
                Trạng thái（狀態）: {state === "completed" ? "Hoàn tất（已完成）" : "Đang xử lý（處理中）"}
            </Text>
            {live?.activities?.map(a => (
                <Text key={a.name} size="small" className="mt-1">
                    {a.name}: {a.state} {a.performers.length ? `(${a.performers.join(", ")})` : ""}
                </Text>
            ))}

            <div style={{ marginTop: 24 }}>
                <Button className="w-full" onClick={() => navigate("/create-daily-report")}>
                    Về trang chính（回主頁）
                </Button>
            </div>
            <div style={{ marginTop: 8 }}>
                <Button
                    className="w-full"
                    variant="secondary"
                    onClick={() => {
                        reset();
                        navigate("/create-daily-report/new", { replace: true });
                    }}
                >
                    Tạo báo cáo mới（新增報告）
                </Button>
            </div>
        </Box>
    );
};

export default DailyReportResult;