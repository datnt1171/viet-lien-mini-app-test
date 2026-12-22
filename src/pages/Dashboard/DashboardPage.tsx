import { Button } from "@components";
import PageLayout from "@components/layout/PageLayout";
import { useStore } from "@store";
import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import BpmGate from "../DailyReport/BpmGate"; // adjust if BpmGate lives in another folder in your project

/** Management report (Superset). Tapping the "dashboard" tile opens it right away; this page stays behind for a retry. */
const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    const allowed = useStore(s => s.me?.can_view_reports);
    const opening = useStore(s => s.openingReport);
    const error = useStore(s => s.reportError);
    const open = useStore(s => s.openReport);
    const started = useRef(false);

    useEffect(() => {
        if (allowed && !started.current) {
            started.current = true; // once per visit, not on every re-render
            void open();
        }
    }, [allowed, open]);

    if (!allowed) {
        return (
            <div style={{ padding: 16 }}>
                <div style={{ fontSize: 14 }}>
                    Bạn không có quyền xem báo cáo này.
                    <br />
                    無權限查看此報表。
                </div>
                <div style={{ marginTop: 16 }}>
                    <Button className="w-full" variant="secondary" onClick={() => navigate(-1)}>
                        Quay lại（返回）
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div style={{ padding: 16 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Báo cáo quản lý（管理報表）</div>
            <div style={{ fontSize: 13, color: "#6b7280", marginTop: 4 }}>
                {opening
                    ? "Đang mở báo cáo…（開啟中）"
                    : "Báo cáo mở trong cửa sổ riêng. Bấm nút bên dưới để mở lại.（報表會在獨立視窗開啟，可按下方按鈕重新開啟）"}
            </div>
            {error && <div style={{ marginTop: 10, fontSize: 13, color: "#dc1f18" }}>{error}</div>}
            <div style={{ marginTop: 16 }}>
                <Button className="w-full" loading={opening} disabled={opening} onClick={() => void open()}>
                    Mở báo cáo（開啟報表）
                </Button>
            </div>
        </div>
    );
};

const DashboardPage: React.FC = () => (
    <PageLayout title="Báo cáo（報告）">
        <BpmGate>
            <Dashboard />
        </BpmGate>
    </PageLayout>
);

export default DashboardPage;
