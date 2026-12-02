import { Button } from "@components";
import PageLayout from "@components/layout/PageLayout";
import type { GridRowPayload, SubmissionStatusResponse } from "@dts/overtime";
import { useStore } from "@store";
import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Text } from "zmp-ui";
import BpmGate from "./BpmGate";
import ReportTime from "./ReportTime";
import { STATUS_LABEL, formatTime } from "./reportUi";

const Rows: React.FC<{ title: string; rows?: GridRowPayload[] }> = ({ title, rows }) => (
    <Box mt={2}>
        <Text size="small" className="font-medium">
            {title}
        </Text>
        {rows && rows.length ? (
            rows.map((r, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <Text key={i} size="small">
                    {r.line}: {r.quantity === undefined || r.quantity === null ? "—" : r.quantity}
                </Text>
            ))
        ) : (
            <Text size="small" style={{ color: "#6b7280" }}>
                —
            </Text>
        )}
    </Box>
);

const Detail: React.FC = () => {
    const { id } = useParams();
    const reportId = Number(id);
    const navigate = useNavigate();
    const detail = useStore(s => s.submissionDetail);
    const loading = useStore(s => s.loadingDetail);
    const error = useStore(s => s.detailError);
    const loadDetail = useStore(s => s.loadSubmissionDetail);
    const getStatus = useStore(s => s.getOvertimeStatus);
    const [live, setLive] = useState<SubmissionStatusResponse | null>(null);

    useEffect(() => {
        setLive(null);
        void loadDetail(reportId);
    }, [reportId, loadDetail]);

    // one look at the live BPM state (no polling here)
    const serial = detail?.id === reportId ? detail.serial_no : "";
    useEffect(() => {
        if (!serial) return;
        getStatus(reportId)
            .then(setLive)
            .catch(() => undefined);
    }, [serial, reportId, getStatus]);

    if (error) {
        return (
            <Box p={4} className="bg-white">
                <Text size="small">
                    {error === "not_found" ? "Không tìm thấy báo cáo（找不到報告）" : "Không tải được báo cáo（無法載入報告）"}
                </Text>
            </Box>
        );
    }
    if (loading || !detail || detail.id !== reportId) {
        return (
            <Box p={4}>
                <Text size="small">Đang tải…（載入中）</Text>
            </Box>
        );
    }

    const p = detail.payload;
    return (
        <Box p={4} className="bg-white">
            <Text className="font-semibold">{detail.subject}</Text>
            <Text size="small" style={{ color: "#6b7280" }}>
                <ReportTime iso={detail.created_at} />
                {detail.serial_no || "—"}
            </Text>
            <Text size="small" className="mt-1">
                {STATUS_LABEL[detail.status]}
                {live?.bpm_state ? ` · BPM: ${live.bpm_state}` : ""}
            </Text>
            {live?.activities?.map(a => (
                <Text key={a.name} size="small">
                    {a.name}: {a.state} {a.performers.length ? `(${a.performers.join(", ")})` : ""}
                </Text>
            ))}

            {detail.can_edit ? (
                <div style={{ marginTop: 16 }}>
                    <Button className="w-full" onClick={() => navigate(`/edit-daily-report/${detail.id}`)}>
                    Sửa báo cáo（修改報告）
                </Button>
                </div>
            ) : (
                <Text size="small" className="mt-3" style={{ color: "#6b7280" }}>
                    {detail.status === "unknown"
                        ? "Chưa rõ trạng thái, liên hệ quản trị viên（狀態不明，請聯絡管理員）"
                        : "Không thể sửa báo cáo này（此報告無法修改）"}
                </Text>
            )}

            <Box mt={4}>
                <Text className="font-medium">Hôm nay（今天）</Text>
                {p.weekday_overtime ? (
                    <Text size="small">
                        {p.workers_today} người（人）·{" "}
                        {p.start_time_today ? `${p.start_time_today} – ${p.end_time_today}` : `đến（至） ${p.end_time_today}`}
                    </Text>
                ) : (
                    <Text size="small" style={{ color: "#6b7280" }}>
                        Không tăng ca ngày thường（無平日加班）
                    </Text>
                )}
                <Rows title="Chuyền treo（吊掛線）" rows={p.hanging_today} />
                <Rows title="Chuyền pallet（棧板線）" rows={p.pallet_today} />
                {p.others_today ? <Text size="small">{p.others_today}</Text> : null}
            </Box>

            <Box mt={4}>
                <Text className="font-medium">Ngày mai（明天）</Text>
                <Rows title="Chuyền treo（吊掛線）" rows={p.hanging_tomorrow} />
                <Rows title="Chuyền pallet（棧板線）" rows={p.pallet_tomorrow} />
                {p.others_tomorrow ? <Text size="small">{p.others_tomorrow}</Text> : null}
            </Box>

            {p.sunday_overtime && (
                <Box mt={4}>
                    <Text className="font-medium">Chủ nhật（星期日）</Text>
                    <Text size="small">
                        {p.workers_sunday} người（人）· đến（至） {p.sunday_end_time}
                    </Text>
                    <Rows title="Chuyền treo（吊掛線）" rows={p.hanging_sunday} />
                    <Rows title="Chuyền pallet（棧板線）" rows={p.pallet_sunday} />
                    {p.other_sunday ? <Text size="small">{p.other_sunday}</Text> : null}
                </Box>
            )}

            {detail.history.length > 1 && (
                <Box mt={4}>
                    <Text className="font-medium">Lịch sử（歷史）</Text>
                    {detail.history.map(h => (
                        <Text key={h.id} size="small">
                            {h.revision === 1 ? "Bản gốc（原始）" : `Sửa lần ${h.revision - 1}（第${h.revision - 1}次修改）`} ·{" "}
                            {h.serial_no || "—"} · {formatTime(h.created_at)}
                            {h.id === detail.id ? " ←" : ""}
                            {h.abort_state === "failed" ? " · chưa hủy được（未取消）" : ""}
                        </Text>
                    ))}
                </Box>
            )}
        </Box>
    );
};

const DailyReportDetailPage: React.FC = () => (
    <PageLayout title="Chi tiết báo cáo（報告詳情）">
        <BpmGate>
            <Detail />
        </BpmGate>
    </PageLayout>
);

export default DailyReportDetailPage;