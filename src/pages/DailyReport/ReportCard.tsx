import { Button } from "@components";
import { useStore } from "@store";
import React from "react";

/** Entry to the management report (Superset). Only managers get it: `can_view_reports` comes from /me. */
const ReportCard: React.FC = () => {
    const allowed = useStore(s => s.me?.can_view_reports);
    const opening = useStore(s => s.openingReport);
    const error = useStore(s => s.reportError);
    const open = useStore(s => s.openReport);

    if (!allowed) return null;

    return (
        <div
            style={{
                marginTop: 12,
                padding: 14,
                border: "1px solid #e5e7eb",
                borderRadius: 12,
                background: "#f9fafb",
            }}
        >
            <div style={{ fontSize: 15, fontWeight: 700 }}>Báo cáo quản lý（管理報表）</div>
            <div style={{ fontSize: 13, color: "#6b7280", marginTop: 2 }}>
                Xem bảng số liệu trực tiếp（即時查看數據報表）
            </div>
            <div style={{ marginTop: 10 }}>
                <Button size="small" variant="secondary" loading={opening} disabled={opening} onClick={() => void open()}>
                    Mở báo cáo（開啟報表）
                </Button>
            </div>
            {error && <div style={{ marginTop: 8, fontSize: 12, color: "#dc1f18" }}>{error}</div>}
        </div>
    );
};

export default ReportCard;