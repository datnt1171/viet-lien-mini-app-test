import { Button } from "@components";
import { useStore } from "@store";
import type { BpmAuthStatus } from "@store/bpmAuthSlice";
import React from "react";
import { Box, Text } from "zmp-ui";

const MESSAGES: Partial<Record<BpmAuthStatus, { vi: string; zh: string; retry: boolean }>> = {
    not_found: {
        vi: "Số điện thoại này chưa có trong BPM. Liên hệ quản trị viên để cập nhật.",
        zh: "BPM 查無此手機號碼，請聯絡管理員更新。",
        retry: false,
    },
    ambiguous: {
        vi: "Số điện thoại trùng với nhiều tài khoản BPM. Liên hệ quản trị viên.",
        zh: "此手機號碼對應多個 BPM 帳號，請聯絡管理員。",
        retry: false,
    },
    already_linked: {
        vi: "Tài khoản BPM này đã liên kết với một Zalo khác. Liên hệ quản trị viên.",
        zh: "此 BPM 帳號已連結其他 Zalo，請聯絡管理員。",
        retry: false,
    },
    disabled: {
        vi: "Tài khoản Zalo này đã bị vô hiệu hóa.",
        zh: "此 Zalo 帳號已被停用。",
        retry: false,
    },
    bpm_user_inactive: {
        vi: "Tài khoản BPM đã ngừng hoạt động.",
        zh: "BPM 帳號已停用。",
        retry: false,
    },
    invalid_zalo_token: {
        vi: "Phiên Zalo không hợp lệ. Hãy mở lại mini app.",
        zh: "Zalo 登入無效，請重新開啟小程式。",
        retry: true,
    },
    phone_unavailable: {
        vi: "Không lấy được số điện thoại từ Zalo. Hãy thử lại.",
        zh: "無法從 Zalo 取得手機號碼，請重試。",
        retry: true,
    },
    error: {
        vi: "Không kết nối được máy chủ. Hãy thử lại.",
        zh: "無法連線伺服器，請重試。",
        retry: true,
    },
};

const AuthErrorScreen: React.FC<{ status: BpmAuthStatus }> = ({ status }) => {
    const retry = useStore(s => s.bootstrapBpm);
    const detail = useStore(s => s.bpmAuthError);
    const m = MESSAGES[status] ?? MESSAGES.error!;

    return (
        <Box p={4} className="bg-white">
            <Text className="font-semibold text-base mb-2">Không thể đăng nhập（無法登入）</Text>
            <Text size="small">{m.vi}</Text>
            <Text size="small" className="mt-1">
                {m.zh}
            </Text>
            {status === "error" && detail && (
                <Text size="xSmall" className="mt-2" style={{ color: "#6b7280" }}>
                    {detail}
                </Text>
            )}
            {m.retry && (
                <div style={{ marginTop: 24 }}>
                    <Button className="w-full" variant="secondary" onClick={() => retry()}>
                    Thử lại（重試）
                </Button>
                </div>
            )}
        </Box>
    );
};

export default AuthErrorScreen;