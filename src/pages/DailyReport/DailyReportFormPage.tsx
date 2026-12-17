import { Button } from "@components";
import PageLayout from "@components/layout/PageLayout";
import { draftStorage } from "@service/zalo";
import { useStore } from "@store";
import React, { useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Text } from "zmp-ui";
import BpmGate from "./BpmGate";
import CreateDailyReportForm from "./CreateDailyReportForm";
import DailyReportResult from "./DailyReportResult";

/**
 * Create: /create-daily-report/new
 * Edit:   /edit-daily-report/:id  (same form, prefilled; saving creates a new report that replaces the old one)
 */
const DailyReportFormPage: React.FC = () => {
    const { id } = useParams();
    const previousId = id ? Number(id) : undefined;
    const navigate = useNavigate();

    const me = useStore(s => s.me);
    const options = useStore(s => s.overtimeOptions);
    const loadOptions = useStore(s => s.loadOvertimeOptions);
    const submit = useStore(s => s.submitOvertime);
    const submitting = useStore(s => s.submittingOvertime);
    const result = useStore(s => s.overtimeResult);
    const fieldErrors = useStore(s => s.overtimeFieldErrors);
    const submitError = useStore(s => s.overtimeSubmitError);
    const resetOvertime = useStore(s => s.resetOvertime);
    const status = useStore(s => s.bpmAuthStatus);
    const detail = useStore(s => s.submissionDetail);
    const detailError = useStore(s => s.detailError);
    const loadDetail = useStore(s => s.loadSubmissionDetail);
    const uploadAttachment = useStore(s => s.uploadAttachment);
    const uploading = useStore(s => s.uploadingAttachment);
    const attachmentError = useStore(s => s.attachmentError);

    // a result left over from an earlier visit must not hide the form
    useEffect(() => {
        resetOvertime();
    }, [resetOvertime, previousId]);

    useEffect(() => {
        if (status === "ready" && !options) void loadOptions().catch(() => undefined);
    }, [status, options, loadOptions]);

    useEffect(() => {
        if (status === "ready" && previousId !== undefined) void loadDetail(previousId);
    }, [status, previousId, loadDetail]);

    const factories = useMemo(
        () => (me?.factories ?? []).map(f => ({ value: f.id, label: `${f.id} - ${f.name}`, lines: f.lines })),
        [me],
    );

    const message = (text: string) => (
        <Box p={4} className="bg-white">
            <Text size="small">{text}</Text>
            <div style={{ marginTop: 24 }}>
                <Button className="w-full" variant="secondary" onClick={() => navigate("/create-daily-report")}>
                Danh sách（清單）
            </Button>
            </div>
        </Box>
    );

    const renderBody = () => {
        if (result) return <DailyReportResult />;
        if (!me || !options) return <Box p={4}><Text size="small">Đang tải…（載入中）</Text></Box>;

        if (previousId !== undefined) {
            if (detailError === "not_found") return message("Không tìm thấy báo cáo（找不到報告）");
            if (detailError) return message("Không tải được báo cáo（無法載入報告）");
            if (!detail || detail.id !== previousId) return <Box p={4}><Text size="small">Đang tải…（載入中）</Text></Box>;
            if (!detail.can_edit) {
                return message(
                    "Báo cáo này không thể sửa (đã có bản mới hơn hoặc chưa rõ trạng thái).（此報告無法修改：已有較新版本或狀態不明）",
                );
            }
        }

        return (
            <CreateDailyReportForm
                // new form instance per report being edited
                key={previousId ?? "new"}
                factories={factories}
                defaultFactoryId={me.default_factory_id ?? undefined}
                endTimes={options.end_times}
                loading={submitting}
                draftKey={
                    previousId !== undefined
                        ? `daily-report-draft:${me.bpm_id}:edit:${previousId}`
                        : `daily-report-draft:${me.bpm_id}`
                }
                draftStorage={draftStorage}
                fieldErrors={fieldErrors}
                submitError={submitError}
                initialValues={previousId !== undefined ? detail?.payload : undefined}
                previousId={previousId}
                initialAttachments={previousId !== undefined ? detail?.attachments : undefined}
                onPickAttachment={uploadAttachment}
                uploadingAttachment={uploading}
                attachmentError={attachmentError}
                onSubmit={async payload => {
                    await submit(payload); // throws on failure; errors come back through the props above
                }}
            />
        );
    };

    return (
        <PageLayout title={previousId !== undefined ? "Sửa báo cáo（修改報告）" : "Báo cáo hằng ngày（每日報告）"}>
            <BpmGate>{renderBody()}</BpmGate>
        </PageLayout>
    );
};

export default DailyReportFormPage;