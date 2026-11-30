import { useStore } from "@store";
import React, { useEffect } from "react";
import { Box, Spinner, Text } from "zmp-ui";
import AuthErrorScreen from "./AuthErrorScreen";
import PhoneRequiredScreen from "./PhoneRequiredScreen";

/** Renders its children once the user is logged in to the BPM API; otherwise the matching login screen. */
const BpmGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const status = useStore(s => s.bpmAuthStatus);
    const bootstrap = useStore(s => s.bootstrapBpm);

    useEffect(() => {
        if (status === "idle") void bootstrap();
    }, [status, bootstrap]);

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
    return <>{children}</>;
};

export default BpmGate;