import type { MeFactory, MeResponse } from "@dts/overtime";

const REAL_FACTORIES: [string, string][] = [
    ["30023", "太平洋 RETURN GOLD"],
    ["30023.1", "太平洋3 RETURN GOLD 3"],
    ["30673", "大森 TIM BER"],
    ["30301", "凱勝 KAISER 1"],
    ["30301.1", "凱勝 KAISER 2"],
    ["31133", "VFR CO.,LTD"],
    ["30078", "強盛 CƯỜNG THỊNH"],
    ["30080", "盛越 THỊNH ViỆT"],
];

const REAL_LINES = [
    "COAR 2589 #10",
    "COAR 3099 #10",
    "COAR _#10_CR_MH4712",
    "RH-HOS-02-1",
    "RH-OAK-01-1 (TE-1)",
    "RH-OAK-02-1 (TE-1)",
    "RH-OAK-03-1 (TE-1)",
    "RH-OAK-06-1 (TE-1)",
    "RH-OAK-46-1 (TE-1)",
    "RH-OAK-47-1 (TE-1)",
    "RH-WAL-07-1 (TE-1)",
    "TE-WG09(xanh da tr i）",
    "TE-WG10 (vang)",
    "TE-WG11(xanh LA）",
    "TE-WJ12",
    "TE-WJ29",
    "TE-VD08 05.06.2026",
    "TE-VH12(từ màu VF08 sua lai mau)",
];

/** 8 real-looking factories + generated ones up to 40, about 10 lines each. */
const buildFactories = (): MeFactory[] => {
    const out: MeFactory[] = REAL_FACTORIES.map(([id, name], i) => ({
        id,
        name,
        lines: REAL_LINES.slice(i, i + 10),
    }));
    for (let n = out.length; n < 40; n += 1) {
        const id = String(32000 + n);
        out.push({
            id,
            name: `NHÀ MÁY MẪU ${n + 1}`,
            lines: Array.from({ length: 10 }, (_, k) => `${id}-L${String(k + 1).padStart(2, "0")}`),
        });
    }
    return out;
};

export const MOCK_ME: MeResponse = {
    bpm_id: "0829",
    user_name: "Nguyễn Văn A",
    org_unit: "台資KTW",
    can_view_reports: true,
    default_factory_id: "30023",
    factories: buildFactories(),
};

export const MOCK_START_TIMES = ["16:00", "16:30", "16:45", "17:00"];
export const MOCK_END_TIMES = Array.from({ length: 10 }, (_, i) => {
    const m = 17 * 60 + 30 + i * 30;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});