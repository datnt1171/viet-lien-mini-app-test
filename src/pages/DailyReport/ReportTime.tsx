import React from "react";
import { formatDateTime } from "./reportUi";

/** The report's created time, highlighted so it is the first thing read on a line. */
const ReportTime: React.FC<{ iso: string }> = ({ iso }) => (
    <span
        style={{
            fontWeight: 700,
            color: "#0068ff",
            background: "#e8f1ff",
            borderRadius: 4,
            padding: "1px 6px",
            marginRight: 8,
            whiteSpace: "nowrap",
        }}
    >
        {formatDateTime(iso)}
    </span>
);

export default ReportTime;