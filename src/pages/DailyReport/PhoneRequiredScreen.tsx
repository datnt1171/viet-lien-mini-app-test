import { Button } from "@components";
import { useStore } from "@store";
import React, { useState } from "react";
import { Box, Text } from "zmp-ui";

const PhoneRequiredScreen: React.FC = () => {
    const share = useStore(s => s.sharePhoneAndLogin);
    const [busy, setBusy] = useState(false);
    const [declined, setDeclined] = useState(false);

    const onShare = async () => {
        setBusy(true);
        setDeclined(false);
        try {
            await share();
        } catch {
            setDeclined(true); // user closed the permission dialog
        } finally {
            setBusy(false);
        }
    };

    return (
        <Box p={4} className="bg-white">
            <Text className="font-semibold text-base mb-2">
                Liên kết tài khoản（連結帳號）
            </Text>
            <Text size="small">
                Chia sẻ số điện thoại Zalo để liên kết với tài khoản BPM của bạn. Chỉ cần làm một lần.
                {"\n"}請分享 Zalo 手機號碼以連結 BPM 帳號，只需設定一次。
            </Text>
            {declined && (
                <Text size="small" className="mt-2" style={{ color: "#dc1f18" }}>
                    Bạn chưa cho phép chia sẻ số điện thoại（尚未允許分享手機號碼）
                </Text>
            )}
            <div style={{ marginTop: 24 }}>
                <Button className="w-full" loading={busy} onClick={onShare}>
                Chia sẻ số điện thoại（分享手機號碼）
            </Button>
            </div>
        </Box>
    );
};

export default PhoneRequiredScreen;