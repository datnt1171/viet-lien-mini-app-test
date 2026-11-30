import { Button, Input } from "@components";
import PageLayout from "@components/layout/PageLayout";
import type { SubmissionState } from "@dts/overtime";
import { useStore } from "@store";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Text } from "zmp-ui";
import BpmGate from "./BpmGate";

const STATUS_LABEL: Record<SubmissionState, string> = {
    submitted: "Đã gửi（已提交）",
    sending: "Đang gửi（傳送中）",
    unknown: "Chưa rõ（結果不明）",
    failed: "Lỗi（失敗）",
};

const formatTime = (iso: string) =>
    new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });

const List: React.FC = () => {
    const navigate = useNavigate();
    const items = useStore(s => s.submissions);
    const total = useStore(s => s.submissionsTotal);
    const nextOffset = useStore(s => s.submissionsNextOffset);
    const loading = useStore(s => s.loadingSubmissions);
    const failed = useStore(s => s.submissionsError);
    const load = useStore(s => s.loadSubmissions);
    const [q, setQ] = useState("");

    // first load and every search (debounced); the list always reloads when the page opens
    useEffect(() => {
        const t = setTimeout(() => void load({ q }), q ? 300 : 0);
        return () => clearTimeout(t);
    }, [q, load]);

    return (
        <Box p={4} className="bg-white">
            <Button className="w-full mb-4" onClick={() => navigate("/create-daily-report")}>
                Tạo báo cáo mới（新增報告）
            </Button>
            <Input
                type="text"
                placeholder="Tìm theo nhà máy, người tạo, số quy trình（搜尋）"
                value={q}
                onChange={e => setQ(e.target.value)}
            />

            {failed && (
                <Text size="small" className="mt-3" style={{ color: "#dc1f18" }}>
                    Không tải được danh sách（無法載入清單）
                </Text>
            )}
            {!loading && !failed && items.length === 0 && (
                <Text size="small" className="mt-3" style={{ color: "#6b7280" }}>
                    {q ? "Không có kết quả（沒有符合的結果）" : "Chưa có báo cáo（尚無報告）"}
                </Text>
            )}

            {items.map(it => (
                <Box
                    key={it.id}
                    mt={3}
                    p={3}
                    className="rounded-lg border cursor-pointer"
                    onClick={() => navigate(`/reports/${it.id}`)}
                >
                    <Text className="font-medium">{it.subject}</Text>
                    <Text size="small" style={{ color: "#6b7280" }}>
                        {it.serial_no || "—"} · {formatTime(it.created_at)}
                    </Text>
                    <Text size="small" className="mt-1">
                        {STATUS_LABEL[it.status]}
                        {it.revision > 1 ? ` · Sửa lần ${it.revision - 1}（第${it.revision - 1}次修改）` : ""}
                    </Text>
                </Box>
            ))}

            {loading && (
                <Text size="small" className="mt-3">
                    Đang tải…（載入中）
                </Text>
            )}
            {nextOffset !== null && !loading && (
                <Button className="w-full mt-4" variant="secondary" onClick={() => void load({ more: true })}>
                    Tải thêm（載入更多）{total ? ` · ${items.length}/${total}` : ""}
                </Button>
            )}
        </Box>
    );
};

const DailyReportListPage: React.FC = () => (
    <PageLayout title="Báo cáo của tôi（我的報告）">
        <BpmGate>
            <List />
        </BpmGate>
    </PageLayout>
);

export default DailyReportListPage;