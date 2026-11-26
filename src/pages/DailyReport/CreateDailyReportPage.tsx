import PageLayout from "@components/layout/PageLayout";
import { draftStorage } from "@service/zalo";
import { useStore } from "@store";
import React, { useEffect, useMemo } from "react";
import { Box, Spinner, Text } from "zmp-ui";
import AuthErrorScreen from "./AuthErrorScreen";
import CreateDailyReportForm from "./CreateDailyReportForm";
import DailyReportResult from "./DailyReportResult";
import PhoneRequiredScreen from "./PhoneRequiredScreen";

const CreateDailyReportPage: React.FC = () => {
    const status = useStore(s => s.bpmAuthStatus);
    const me = useStore(s => s.me);
    const bootstrap = useStore(s => s.bootstrapBpm);
    const options = useStore(s => s.overtimeOptions);
    const loadOptions = useStore(s => s.loadOvertimeOptions);
    const submit = useStore(s => s.submitOvertime);
    const submitting = useStore(s => s.submittingOvertime);
    const result = useStore(s => s.overtimeResult);
    const fieldErrors = useStore(s => s.overtimeFieldErrors);
    const submitError = useStore(s => s.overtimeSubmitError);

    useEffect(() => {
        if (status === "idle") void bootstrap();
    }, [status, bootstrap]);

    useEffect(() => {
        if (status === "ready" && !options) void loadOptions().catch(() => undefined);
    }, [status, options, loadOptions]);

    const factories = useMemo(
        () => (me?.factories ?? []).map(f => ({ value: f.id, label: `${f.id} - ${f.name}`, lines: f.lines })),
        [me],
    );

    const renderBody = () => {
        if (status === "idle" || status === "loading") {
            return (
                <Box p={4} flex justifyContent="center">
                    <Spinner visible />
                    <Text size="small">Đang tải…（載入中）</Text>
                </Box>
            );
        }
        if (status === "phone_required") return <PhoneRequiredScreen />;
        if (status !== "ready") return <AuthErrorScreen status={status} />;
        if (result) return <DailyReportResult />;
        if (!me || !options) {
            return (
                <Box p={4}>
                    <Text size="small">Đang tải…（載入中）</Text>
                </Box>
            );
        }
        return (
            <CreateDailyReportForm
                factories={factories}
                defaultFactoryId={me.default_factory_id ?? undefined}
                startTimes={options.start_times}
                endTimes={options.end_times}
                loading={submitting}
                draftKey={`daily-report-draft:${me.bpm_id}`}
                draftStorage={draftStorage}
                fieldErrors={fieldErrors}
                submitError={submitError}
                onSubmit={async payload => {
                    await submit(payload); // throws on failure; errors come back through the props above
                }}
            />
        );
    };

    return <PageLayout title="Báo cáo hằng ngày（每日報告）">{renderBody()}</PageLayout>;
};

export default CreateDailyReportPage;
