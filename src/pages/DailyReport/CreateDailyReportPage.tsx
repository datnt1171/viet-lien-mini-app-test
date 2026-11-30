import { Button, Input } from "@components";
import PageLayout from "@components/layout/PageLayout";
import { useStore } from "@store";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Text } from "zmp-ui";
import BpmGate from "./BpmGate";
import { STATUS_LABEL, formatTime } from "./reportUi";

const LATEST = 3; // shown when the search box is empty
const SEARCH_PAGE = 20;

const Hub: React.FC = () => {
    const navigate = useNavigate();
    const items = useStore(s => s.submissions);
    const total = useStore(s => s.submissionsTotal);
    const nextOffset = useStore(s => s.submissionsNextOffset);
    const loading = useStore(s => s.loadingSubmissions);
    const failed = useStore(s => s.submissionsError);
    const load = useStore(s => s.loadSubmissions);
    const [q, setQ] = useState("");
    const searching = q.trim() !== "";

    // reloads every time the page opens (so a report just created or edited shows up) and on each search
    useEffect(() => {
        const t = setTimeout(() => void load({ q, limit: q.trim() ? SEARCH_PAGE : LATEST }), q ? 300 : 0);
        return () => clearTimeout(t);
    }, [q, load]);

    return (
        <Box p={4} className="bg-white">
            <Button className="w-full" onClick={() => navigate("/create-daily-report/new")}>
                Tạo báo cáo mới（新增報告）
            </Button>

            <Box mt={4}>
                <Input
                    type="text"
                    placeholder="Tìm theo nhà máy, người tạo, số quy trình（搜尋）"
                    value={q}
                    onChange={e => setQ(e.target.value)}
                />
            </Box>

            <Text className="font-semibold mt-4">
                {searching
                    ? `Kết quả tìm kiếm（搜尋結果）${total ? ` · ${total}` : ""}`
                    : `${LATEST} báo cáo gần nhất（最近 ${LATEST} 份報告）`}
            </Text>

            {failed && (
                <Text size="small" className="mt-2" style={{ color: "#dc1f18" }}>
                    Không tải được danh sách（無法載入清單）
                </Text>
            )}
            {!loading && !failed && items.length === 0 && (
                <Text size="small" className="mt-2" style={{ color: "#6b7280" }}>
                    {searching ? "Không có kết quả（沒有符合的結果）" : "Chưa có báo cáo（尚無報告）"}
                </Text>
            )}

            {items.map(it => (
                <Box key={it.id} mt={3} p={3} className="rounded-lg border">
                    <Text className="font-medium">{it.subject}</Text>
                    <Text size="small" style={{ color: "#6b7280" }}>
                        {it.serial_no || "—"} · {formatTime(it.created_at)}
                    </Text>
                    <Text size="small" className="mt-1">
                        {STATUS_LABEL[it.status]}
                        {it.revision > 1 ? ` · Sửa lần ${it.revision - 1}（第${it.revision - 1}次修改）` : ""}
                    </Text>
                    <Box flex mt={2} className="gap-2">
                        <Button size="small" variant="secondary" onClick={() => navigate(`/reports/${it.id}`)}>
                            Xem（查看）
                        </Button>
                        {it.can_edit && (
                            <Button size="small" onClick={() => navigate(`/edit-daily-report/${it.id}`)}>
                                Sửa（修改）
                            </Button>
                        )}
                    </Box>
                </Box>
            ))}

            {loading && (
                <Text size="small" className="mt-3">
                    Đang tải…（載入中）
                </Text>
            )}
            {searching && nextOffset !== null && !loading && (
                <Button className="w-full mt-4" variant="secondary" onClick={() => void load({ more: true })}>
                    Tải thêm（載入更多）{total ? ` · ${items.length}/${total}` : ""}
                </Button>
            )}
            {!searching && !loading && total > LATEST && (
                <Text size="small" className="mt-3" style={{ color: "#6b7280" }}>
                    Dùng ô tìm kiếm để xem báo cáo cũ hơn（使用搜尋查看更早的報告）
                </Text>
            )}
        </Box>
    );
};

/** Landing page: create a report, search, and the 3 latest reports with an edit button. */
const CreateDailyReportPage: React.FC = () => (
    <PageLayout title="Báo cáo hằng ngày（每日報告）">
        <BpmGate>
            <Hub />
        </BpmGate>
    </PageLayout>
);

export default CreateDailyReportPage;