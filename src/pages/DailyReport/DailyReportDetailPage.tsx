import { Button } from "@components";
import PageLayout from "@components/layout/PageLayout";
import type { GridRowPayload, SubmissionState, SubmissionStatusResponse } from "@dts/overtime";
import { useStore } from "@store";
import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Text } from "zmp-ui";
import BpmGate from "./BpmGate";
import ReportTime from "./ReportTime";
import { STATUS_LABEL, formatDateTime, formatSize } from "./reportUi";

/* Inline styles on purpose: class-name margins are unreliable next to zaui.css. */
const C = {
    primary: "#0068ff",
    primaryBg: "#e8f1ff",
    text: "#111827",
    muted: "#6b7280",
    border: "#e5e7eb",
    page: "#f3f4f6",
    ok: "#15803d",
    okBg: "#dcfce7",
    warn: "#b45309",
    warnBg: "#fef3c7",
    bad: "#b91c1c",
    badBg: "#fee2e2",
    grey: "#4b5563",
    greyBg: "#f3f4f6",
};

type Tone = { color: string; bg: string };

const STATUS_TONE: Record<SubmissionState, Tone> = {
    submitted: { color: C.ok, bg: C.okBg },
    sending: { color: C.warn, bg: C.warnBg },
    unknown: { color: C.bad, bg: C.badBg },
    failed: { color: C.bad, bg: C.badBg },
};

/** BPM state strings look like "open.running.not_performed" or "closed.completed". */
const bpmTone = (state?: string | null): { tone: Tone; label: string } => {
    const s = (state ?? "").toLowerCase();
    if (s.includes("abort") || s.includes("terminat")) {
        return { tone: { color: C.grey, bg: C.greyBg }, label: "Đã hủy（已取消）" };
    }
    if (s.includes("completed")) return { tone: { color: C.ok, bg: C.okBg }, label: "Hoàn tất（已完成）" };
    if (s.includes("running") || s.startsWith("open")) {
        return { tone: { color: C.primary, bg: C.primaryBg }, label: "Đang xử lý（處理中）" };
    }
    return { tone: { color: C.grey, bg: C.greyBg }, label: state ?? "—" };
};

const Pill: React.FC<{ tone: Tone; children: React.ReactNode }> = ({ tone, children }) => (
    <span
        style={{
            display: "inline-block",
            padding: "2px 10px",
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            color: tone.color,
            background: tone.bg,
            whiteSpace: "nowrap",
        }}
    >
        {children}
    </span>
);

const Card: React.FC<{ title?: string; children: React.ReactNode }> = ({ title, children }) => (
    <div
        style={{
            background: "#fff",
            border: `1px solid ${C.border}`,
            borderRadius: 12,
            marginBottom: 12,
            overflow: "hidden",
        }}
    >
        {title && (
            <div
                style={{
                    padding: "10px 14px",
                    fontWeight: 700,
                    fontSize: 15,
                    color: C.primary,
                    background: C.primaryBg,
                }}
            >
                {title}
            </div>
        )}
        <div style={{ padding: 14 }}>{children}</div>
    </div>
);

const Chips: React.FC<{ items: string[] }> = ({ items }) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {items.map(t => (
            <span
                key={t}
                style={{ padding: "4px 10px", borderRadius: 8, background: C.greyBg, fontSize: 13, fontWeight: 600 }}
            >
                {t}
            </span>
        ))}
    </div>
);

/** Line name on the left, quantity on the right. Blank quantity shows "—", 0 shows 0. */
const LineTable: React.FC<{ title: string; rows?: GridRowPayload[] }> = ({ title, rows }) => (
    <div style={{ marginTop: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 2 }}>{title}</div>
        {rows && rows.length ? (
            rows.map((r, i) => (
                <div
                    // eslint-disable-next-line react/no-array-index-key
                    key={i}
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: 12,
                        padding: "8px 0",
                        borderBottom: i === rows.length - 1 ? "none" : `1px solid ${C.border}`,
                        fontSize: 14,
                    }}
                >
                    <span style={{ wordBreak: "break-word" }}>{r.line}</span>
                    <span
                        style={{
                            fontWeight: 700,
                            minWidth: 48,
                            textAlign: "right",
                            color: r.quantity === undefined || r.quantity === null ? C.muted : C.text,
                        }}
                    >
                        {r.quantity === undefined || r.quantity === null ? "—" : r.quantity}
                    </span>
                </div>
            ))
        ) : (
            <div style={{ padding: "8px 0", fontSize: 13, color: C.muted }}>Không có（無）</div>
        )}
    </div>
);

const Note: React.FC<{ text?: string }> = ({ text }) =>
    text ? (
        <div style={{ marginTop: 14, padding: "8px 10px", background: "#f9fafb", borderRadius: 8, fontSize: 13 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 2 }}>
                Công việc khác（其他工作）
            </div>
            <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{text}</div>
        </div>
    ) : null;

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
    const bpm = live?.bpm_state ? bpmTone(live.bpm_state) : null;
    const weekdayChips = p.weekday_overtime
        ? [
              `${p.workers_today ?? 0} người（人）`,
              p.start_time_today
                  ? `${p.start_time_today} – ${p.end_time_today}`
                  : `đến（至） ${p.end_time_today}`,
          ]
        : [];

    return (
        <div style={{ background: C.page, padding: 12, minHeight: "100%" }}>
            {/* header */}
            <Card>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div>
                        <ReportTime iso={detail.created_at} />
                    </div>
                    <Pill tone={STATUS_TONE[detail.status]}>{STATUS_LABEL[detail.status]}</Pill>
                </div>
                <div style={{ marginTop: 12, fontSize: 12, color: C.muted }}>Mã quy trình（流程序號）</div>
                <div style={{ fontSize: 16, fontWeight: 700, wordBreak: "break-all" }}>{detail.serial_no || "—"}</div>
                <div style={{ marginTop: 6, fontSize: 13, color: C.muted, wordBreak: "break-word" }}>
                    {detail.subject}
                </div>
                {detail.revision > 1 && (
                    <div style={{ marginTop: 8 }}>
                        <Pill tone={{ color: C.primary, bg: C.primaryBg }}>
                            Sửa lần {detail.revision - 1}（第{detail.revision - 1}次修改）
                        </Pill>
                    </div>
                )}
                {bpm && (
                    <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: C.muted }}>BPM</span>
                            <Pill tone={bpm.tone}>{bpm.label}</Pill>
                        </div>
                        {live?.activities?.map(a => {
                            const t = bpmTone(a.state);
                            return (
                                <div
                                    key={a.name}
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                        gap: 8,
                                        marginTop: 8,
                                        fontSize: 13,
                                    }}
                                >
                                    <span style={{ wordBreak: "break-word" }}>
                                        {a.name}
                                        {a.performers.length ? (
                                            <span style={{ color: C.muted }}> · {a.performers.join(", ")}</span>
                                        ) : null}
                                    </span>
                                    <Pill tone={t.tone}>{t.label}</Pill>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>

            {/* edit */}
            {detail.can_edit ? (
                <div style={{ marginBottom: 12 }}>
                    <Button className="w-full" onClick={() => navigate(`/edit-daily-report/${detail.id}`)}>
                        Sửa báo cáo（修改報告）
                    </Button>
                </div>
            ) : (
                <div style={{ marginBottom: 12, fontSize: 13, color: C.muted, textAlign: "center" }}>
                    {detail.status === "unknown"
                        ? "Chưa rõ trạng thái, liên hệ quản trị viên（狀態不明，請聯絡管理員）"
                        : "Không thể sửa báo cáo này（此報告無法修改）"}
                </div>
            )}

            {/* today */}
            <Card title="Hôm nay（今天）">
                {p.weekday_overtime ? (
                    <Chips items={weekdayChips} />
                ) : (
                    <div style={{ fontSize: 13, color: C.muted }}>Không tăng ca ngày thường（無平日加班）</div>
                )}
                <LineTable title="Chuyền treo（吊掛線）" rows={p.hanging_today} />
                <LineTable title="Chuyền pallet（棧板線）" rows={p.pallet_today} />
                <Note text={p.others_today} />
            </Card>

            {/* tomorrow */}
            <Card title="Ngày mai（明天）">
                <LineTable title="Chuyền treo（吊掛線）" rows={p.hanging_tomorrow} />
                <LineTable title="Chuyền pallet（棧板線）" rows={p.pallet_tomorrow} />
                <Note text={p.others_tomorrow} />
            </Card>

            {/* sunday */}
            {p.sunday_overtime && (
                <Card title="Chủ nhật（星期日）">
                    <Chips items={[`${p.workers_sunday ?? 0} người（人）`, `đến（至） ${p.sunday_end_time}`]} />
                    <LineTable title="Chuyền treo（吊掛線）" rows={p.hanging_sunday} />
                    <LineTable title="Chuyền pallet（棧板線）" rows={p.pallet_sunday} />
                    <Note text={p.other_sunday} />
                </Card>
            )}

            {/* attachments */}
            {(detail.attachments ?? []).length > 0 && (
                <Card title="Ảnh đính kèm（附件圖片）">
                    {detail.attachments.map(a => (
                        <div
                            key={a.id}
                            style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14, padding: "4px 0" }}
                        >
                            <span style={{ wordBreak: "break-word" }}>{a.name}</span>
                            <span style={{ color: C.muted, whiteSpace: "nowrap" }}>{formatSize(a.size)}</span>
                        </div>
                    ))}
                </Card>
            )}

            {/* history */}
            {detail.history.length > 1 && (
                <Card title="Lịch sử（歷史）">
                    {detail.history.map(h => {
                        const current = h.id === detail.id;
                        return (
                            <div key={h.id} style={{ display: "flex", gap: 10, padding: "8px 0" }}>
                                <div
                                    style={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: 999,
                                        marginTop: 5,
                                        flexShrink: 0,
                                        background: current ? C.primary : "#d1d5db",
                                    }}
                                />
                                <div style={{ flex: 1, fontSize: 13 }}>
                                    <div style={{ fontWeight: current ? 700 : 500 }}>
                                        {h.revision === 1
                                            ? "Bản gốc（原始）"
                                            : `Sửa lần ${h.revision - 1}（第${h.revision - 1}次修改）`}
                                        {current && (
                                            <span style={{ marginLeft: 8 }}>
                                                <Pill tone={{ color: C.primary, bg: C.primaryBg }}>Hiện tại（目前）</Pill>
                                            </span>
                                        )}
                                    </div>
                                    <div style={{ color: C.muted, wordBreak: "break-all" }}>
                                        {formatDateTime(h.created_at)} · {h.serial_no || "—"}
                                    </div>
                                    {h.abort_state === "failed" && (
                                        <div style={{ color: C.bad }}>
                                            Chưa hủy được quy trình này（此流程尚未取消）
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </Card>
            )}
        </div>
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