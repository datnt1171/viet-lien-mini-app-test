import { Button, Divider, Input, TextArea } from "@components";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    Controller,
    useFieldArray,
    useForm,
    type FieldErrors,
    type UseFormRegister,
} from "react-hook-form";
import styled from "styled-components";
import tw from "twin.macro";
import { Box, Icon, Switch, Text } from "zmp-ui";

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export interface LineRow {
    line: string;
    quantity: string; // blank allowed
}

export interface OvertimeFormValues {
    factoryId: string;

    // weekday overtime: the switch only controls workers + start + end of "today"
    weekdayOvertime: boolean;
    numberOfOvertimeWorkersToday: string;
    overtimeStartTimeToday: string;
    overtimeEndTimeToday: string;

    // always visible
    gHangingLineToday: LineRow[];
    gPalletLineToday: LineRow[];
    othersTaskToday: string;
    gHangingLineTomorrow: LineRow[];
    gPalletLineTomorrow: LineRow[];
    othersTaskTomorrow: string;

    // sunday
    sundayOvertime: boolean;
    sundayOvertimeEndTime: string;
    numberOfOvertimeWorkersSunday: string;
    gHangingLineSunday: LineRow[];
    gPalletLineSunday: LineRow[];
    otherTaskSunday: string;
}

type GridName =
    | "gHangingLineToday"
    | "gPalletLineToday"
    | "gHangingLineTomorrow"
    | "gPalletLineTomorrow"
    | "gHangingLineSunday"
    | "gPalletLineSunday";

export interface Option {
    value: string;
    label: string;
}

export interface FactoryOption extends Option {
    /** Production lines of this factory (FinishingSheet.color_code) */
    lines: string[];
}

/** JSON body of POST /api/zalo_bpm/overtime (snake_case, matches the Django serializer). */
export interface GridRowPayload {
    line: string;
    quantity?: number; // omitted when blank
}

export interface OvertimeSubmitPayload {
    client_request_id: string;
    factory_id: string;
    weekday_overtime: boolean;
    workers_today: number;
    start_time_today: string;
    end_time_today: string;
    hanging_today: GridRowPayload[];
    pallet_today: GridRowPayload[];
    others_today: string;
    hanging_tomorrow: GridRowPayload[];
    pallet_tomorrow: GridRowPayload[];
    others_tomorrow: string;
    sunday_overtime: boolean;
    sunday_end_time: string;
    workers_sunday: number;
    hanging_sunday: GridRowPayload[];
    pallet_sunday: GridRowPayload[];
    other_sunday: string;
}

export interface CreateDailyReportFormProps {
    /** All factories the user can report for, each with its production lines */
    factories: FactoryOption[];
    /** Factory preselected from the user's MonthlyAssignment */
    defaultFactoryId?: string;
    startTimes?: string[];
    endTimes?: string[];
    onSubmit: (payload: OvertimeSubmitPayload) => Promise<void>;
    loading?: boolean;
    successCallback?: (status?: boolean) => void;
    /** Storage key for the autosaved draft (use one key per user). Default "daily-report-draft". */
    draftKey?: string;
    /** Draft storage. Defaults to localStorage; pass a zmp-sdk nativeStorage wrapper if you prefer. */
    draftStorage?: DraftStorage;
}

/* -------------------------------------------------------------------------- */
/*  Styles                                                                    */
/* -------------------------------------------------------------------------- */

const Container = styled(Box)`
    ${tw`bg-white`}
`;

const SendButton = styled(Button)`
    ${tw`w-full mt-6`}
`;

const SectionTitle = styled(Text)`
    ${tw`font-semibold text-base mb-2`}
`;

const RowWrap = styled.div`
    ${tw`flex items-end gap-2 mb-2`}
`;

const GrowCol = styled.div`
    ${tw`flex-1`}
`;

const QtyCol = styled.div`
    width: 96px;
`;

const AddRowButton = styled(Button)`
    ${tw`mt-1`}
`;

const CopyButton = styled(Button)`
    ${tw`w-full mt-3`}
`;

/* -------------------------------------------------------------------------- */
/*  Defaults + helpers                                                        */
/* -------------------------------------------------------------------------- */

const buildTimes = (fromMin: number, toMin: number, step: number) => {
    const out: string[] = [];
    for (let m = fromMin; m <= toMin; m += step) {
        out.push(
            `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
        );
    }
    return out;
};

const DEFAULT_START_TIMES = ["16:00", "16:30", "16:45", "17:00"];
const DEFAULT_END_TIMES = buildTimes(17 * 60 + 30, 22 * 60, 30);

const toOptions = (values: string[]): Option[] => values.map(v => ({ value: v, label: v }));

const emptyRow: LineRow = { line: "", quantity: "" };

const newUuid = (): string => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
};

// blank rows are dropped, blank quantity is omitted
const toGrid = (rows: LineRow[]): GridRowPayload[] =>
    rows
        .filter(r => r.line.trim() !== "")
        .map(r => {
            const out: GridRowPayload = { line: r.line.trim() };
            if (r.quantity !== "" && r.quantity != null) out.quantity = Number(r.quantity);
            return out;
        });

// case-insensitive + accent-insensitive ("thinh viet" matches "THỊNH ViỆT")
const normalize = (s: string) =>
    s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/gi, "d")
        .toLowerCase();

/* -------------------------------------------------------------------------- */
/*  Draft autosave                                                            */
/* -------------------------------------------------------------------------- */

export interface DraftStorage {
    get: (key: string) => string | null;
    set: (key: string, value: string) => void;
    remove: (key: string) => void;
}

const localDraftStorage: DraftStorage = {
    get: k => {
        try {
            return window.localStorage.getItem(k);
        } catch {
            return null;
        }
    },
    set: (k, v) => {
        try {
            window.localStorage.setItem(k, v);
        } catch {
            /* storage full or unavailable: the draft is best effort */
        }
    },
    remove: k => {
        try {
            window.localStorage.removeItem(k);
        } catch {
            /* ignore */
        }
    },
};

interface Draft {
    day: string; // device-local date the draft was saved; older drafts are dropped
    clientRequestId: string;
    values: OvertimeFormValues;
}

const GRID_NAMES: GridName[] = [
    "gHangingLineToday",
    "gPalletLineToday",
    "gHangingLineTomorrow",
    "gPalletLineTomorrow",
    "gHangingLineSunday",
    "gPalletLineSunday",
];

const localDay = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate(),
    ).padStart(2, "0")}`;
};

/** Reads today's draft, or null. Lines that no longer belong to the factory are blanked. */
const loadDraft = (
    storage: DraftStorage,
    key: string,
    factories: FactoryOption[],
    fallbackFactoryId: string | undefined,
): Draft | null => {
    try {
        const raw = storage.get(key);
        if (!raw) return null;
        const d = JSON.parse(raw) as Draft;
        if (d.day !== localDay() || !d.values || !d.clientRequestId) {
            storage.remove(key);
            return null;
        }
        const factory =
            factories.find(f => f.value === d.values.factoryId) ??
            factories.find(f => f.value === fallbackFactoryId);
        const values = { ...d.values, factoryId: factory?.value ?? "" };
        GRID_NAMES.forEach(name => {
            const rows = (values[name] ?? []).map(r =>
                factory?.lines.includes(r.line) ? r : { line: "", quantity: r.quantity ?? "" },
            );
            values[name] = rows.length ? rows : [{ line: "", quantity: "" }];
        });
        return { ...d, values };
    } catch {
        return null;
    }
};

/* -------------------------------------------------------------------------- */
/*  Searchable select                                                         */
/* -------------------------------------------------------------------------- */

const SelectWrap = styled.div`
    ${tw`relative w-full`}
`;

const SelectLabel = styled.label`
    ${tw`block text-sm mb-1`}
`;

const SelectInput = styled.input<{ $error?: boolean }>`
    ${tw`w-full rounded-lg border px-3 py-2 text-base outline-none bg-white`}
    border-color: ${p => (p.$error ? "#dc1f18" : "#d6d9dc")};
    &:focus {
        border-color: ${p => (p.$error ? "#dc1f18" : "#0068ff")};
    }
`;

const Dropdown = styled.ul`
    ${tw`absolute z-50 left-0 right-0 mt-1 bg-white rounded-lg shadow-lg overflow-y-auto`}
    max-height: 220px;
    border: 1px solid #e5e7eb;
`;

const DropdownItem = styled.li<{ $active?: boolean }>`
    ${tw`px-3 py-2 text-sm cursor-pointer`}
    background: ${p => (p.$active ? "#e8f1ff" : "transparent")};
`;

const EmptyItem = styled.li`
    ${tw`px-3 py-2 text-sm text-gray-400`}
`;

const FieldError = styled.div`
    ${tw`text-xs mt-1`}
    color: #dc1f18;
`;

interface SearchableSelectProps {
    options: Option[];
    value?: string;
    onChange: (value: string) => void;
    label?: string;
    placeholder?: string;
    emptyText?: string;
    error?: string;
}

const SearchableSelect: React.FC<SearchableSelectProps> = ({
    options,
    value,
    onChange,
    label,
    placeholder = "Chọn hoặc tìm kiếm（選擇或搜尋）",
    emptyText = "Không có kết quả（沒有符合的結果）",
    error,
}) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");

    const selected = options.find(o => o.value === value);

    const filtered = useMemo(() => {
        const q = normalize(query.trim());
        if (!q) return options;
        return options.filter(o => normalize(`${o.value} ${o.label}`).includes(q));
    }, [options, query]);

    const pick = (v: string) => {
        onChange(v);
        setOpen(false);
        setQuery("");
    };

    return (
        <SelectWrap>
            {label && <SelectLabel>{label}</SelectLabel>}
            <SelectInput
                $error={!!error}
                value={open ? query : selected?.label ?? ""}
                placeholder={open && selected ? selected.label : placeholder}
                onFocus={() => setOpen(true)}
                onChange={e => {
                    setQuery(e.target.value);
                    setOpen(true);
                }}
                onBlur={() => {
                    setOpen(false);
                    setQuery("");
                }}
                onKeyDown={e => {
                    if (e.key === "Enter") {
                        e.preventDefault(); // don't submit the form
                        if (open && filtered[0]) pick(filtered[0].value);
                    }
                }}
                autoComplete="off"
            />
            {open && (
                <Dropdown>
                    {filtered.length === 0 && <EmptyItem>{emptyText}</EmptyItem>}
                    {filtered.map(o => (
                        <DropdownItem
                            key={o.value}
                            $active={o.value === value}
                            // mouseDown fires before the input's blur closes the list
                            onMouseDown={e => {
                                e.preventDefault();
                                pick(o.value);
                            }}
                        >
                            {o.label}
                        </DropdownItem>
                    ))}
                </Dropdown>
            )}
            {error && <FieldError>{error}</FieldError>}
        </SelectWrap>
    );
};

/* -------------------------------------------------------------------------- */
/*  Line / quantity grid (field array is owned by the parent)                 */
/* -------------------------------------------------------------------------- */

interface LineGridProps {
    name: GridName;
    title: string;
    lineLabel: string;
    lineOptions: Option[];
    hasFactory: boolean;
    fields: { id: string }[];
    append: (row: LineRow) => void;
    remove: (index: number) => void;
    control: React.ComponentProps<typeof Controller<OvertimeFormValues>>["control"];
    register: UseFormRegister<OvertimeFormValues>;
    errors: FieldErrors<OvertimeFormValues>;
}

const LineGrid: React.FC<LineGridProps> = ({
    name,
    title,
    lineLabel,
    lineOptions,
    hasFactory,
    fields,
    append,
    remove,
    control,
    register,
    errors,
}) => (
    <Box mt={4}>
        <Text size="small" className="font-medium mb-1">
            {title}
        </Text>
        {fields.map((f, i) => (
            <RowWrap key={f.id}>
                <GrowCol>
                    <Controller
                        name={`${name}.${i}.line` as const}
                        control={control}
                        render={({ field }) => (
                            <SearchableSelect
                                options={lineOptions}
                                placeholder={
                                    hasFactory
                                        ? lineLabel
                                        : "Chọn nhà máy trước（請先選擇工廠）"
                                }
                                emptyText={
                                    hasFactory
                                        ? "Nhà máy chưa có chuyền（此工廠尚無產線）"
                                        : "Chọn nhà máy trước（請先選擇工廠）"
                                }
                                value={field.value}
                                onChange={field.onChange}
                            />
                        )}
                    />
                </GrowCol>
                <QtyCol>
                    <Input
                        type="number"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="SL（數量）"
                        errorText={errors[name]?.[i]?.quantity?.message}
                        status={errors[name]?.[i]?.quantity ? "error" : "default"}
                        {...register(`${name}.${i}.quantity` as const, {
                            // blank and 0 are both valid; only reject negatives and decimals
                            min: { value: 0, message: "≥ 0" },
                            validate: v =>
                                v === "" || v == null || Number.isInteger(Number(v)) || "Số nguyên（整數）",
                        })}
                    />
                </QtyCol>
                {fields.length > 1 && (
                    <Button
                        size="small"
                        variant="tertiary"
                        icon={<Icon icon="zi-delete" />}
                        onClick={() => remove(i)}
                    />
                )}
            </RowWrap>
        ))}
        <AddRowButton
            size="small"
            variant="secondary"
            prefixIcon={<Icon icon="zi-plus" />}
            onClick={() => append({ ...emptyRow })}
        >
            Thêm dòng（新增一列）
        </AddRowButton>
    </Box>
);

/* -------------------------------------------------------------------------- */
/*  Form                                                                      */
/* -------------------------------------------------------------------------- */

const DailyReportFormInner: React.FC<
    CreateDailyReportFormProps & { onDiscardDraft: () => void }
> = ({
    factories,
    defaultFactoryId,
    startTimes = DEFAULT_START_TIMES,
    endTimes = DEFAULT_END_TIMES,
    onSubmit,
    loading,
    successCallback,
    draftKey = "daily-report-draft",
    draftStorage,
    onDiscardDraft,
}) => {
    const storage = draftStorage ?? localDraftStorage;
    const skipSave = useRef(false);

    // Today's unsent draft, read once when the form opens
    const [draft] = useState(() => loadDraft(storage, draftKey, factories, defaultFactoryId));

    // Generated when the form opens; a restored draft keeps its id, so reopening
    // after a timeout returns the stored result instead of creating a duplicate.
    const [clientRequestId] = useState(() => draft?.clientRequestId ?? newUuid());

    const {
        register,
        handleSubmit,
        control,
        watch,
        getValues,
        formState: { errors },
    } = useForm<OvertimeFormValues>({
        mode: "onChange",
        defaultValues: {
            factoryId: defaultFactoryId ?? "",
            weekdayOvertime: true,
            numberOfOvertimeWorkersToday: "0",
            overtimeStartTimeToday: "",
            overtimeEndTimeToday: "",
            gHangingLineToday: [{ ...emptyRow }],
            gPalletLineToday: [{ ...emptyRow }],
            othersTaskToday: "",
            gHangingLineTomorrow: [{ ...emptyRow }],
            gPalletLineTomorrow: [{ ...emptyRow }],
            othersTaskTomorrow: "",
            sundayOvertime: false,
            sundayOvertimeEndTime: "",
            numberOfOvertimeWorkersSunday: "",
            gHangingLineSunday: [{ ...emptyRow }],
            gPalletLineSunday: [{ ...emptyRow }],
            otherTaskSunday: "",
            ...(draft?.values ?? {}),
        },
    });

    const hangingToday = useFieldArray({ control, name: "gHangingLineToday" });
    const palletToday = useFieldArray({ control, name: "gPalletLineToday" });
    const hangingTomorrow = useFieldArray({ control, name: "gHangingLineTomorrow" });
    const palletTomorrow = useFieldArray({ control, name: "gPalletLineTomorrow" });
    const hangingSunday = useFieldArray({ control, name: "gHangingLineSunday" });
    const palletSunday = useFieldArray({ control, name: "gPalletLineSunday" });

    const weekday = watch("weekdayOvertime");
    const sunday = watch("sundayOvertime");
    const factoryId = watch("factoryId");
    const startToday = watch("overtimeStartTimeToday");

    const factoryOptions: Option[] = useMemo(
        () => factories.map(f => ({ value: f.value, label: f.label })),
        [factories],
    );

    // Lines depend on the selected factory
    const lineOptions: Option[] = useMemo(
        () => toOptions(factories.find(f => f.value === factoryId)?.lines ?? []),
        [factories, factoryId],
    );

    const startOptions = useMemo(() => toOptions(startTimes), [startTimes]);
    const endOptions = useMemo(() => toOptions(endTimes), [endTimes]);

    const resetGrids = () => {
        [hangingToday, palletToday, hangingTomorrow, palletTomorrow, hangingSunday, palletSunday].forEach(
            g => g.replace([{ ...emptyRow }]),
        );
    };

    // Copy the lines (not the quantities) of today to tomorrow
    const copyTodayToTomorrow = () => {
        const linesOnly = (rows: LineRow[]): LineRow[] => {
            const picked = rows.filter(r => r.line).map(r => ({ line: r.line, quantity: "" }));
            return picked.length ? picked : [{ ...emptyRow }];
        };
        hangingTomorrow.replace(linesOnly(getValues("gHangingLineToday")));
        palletTomorrow.replace(linesOnly(getValues("gPalletLineToday")));
    };

    const todayHasLines =
        (watch("gHangingLineToday") ?? []).some(r => r.line) ||
        (watch("gPalletLineToday") ?? []).some(r => r.line);

    const required = (label: string) => ({
        required: `${label} không được để trống（不可空白）`,
    });

    // Autosave: debounced write on every change, flushed when the form closes
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const save = () => {
            if (skipSave.current) return;
            const d: Draft = { day: localDay(), clientRequestId, values: getValues() };
            storage.set(draftKey, JSON.stringify(d));
        };
        const sub = watch(() => {
            if (timer !== undefined) clearTimeout(timer);
            timer = setTimeout(save, 500);
        });
        return () => {
            sub.unsubscribe();
            if (timer !== undefined) {
                clearTimeout(timer);
                save();
            }
        };
    }, [watch, getValues, storage, draftKey, clientRequestId]);

    const discardDraft = () => {
        skipSave.current = true; // don't let the unmount flush rewrite it
        storage.remove(draftKey);
        onDiscardDraft();
    };

    const submit = async (v: OvertimeFormValues) => {
        const payload: OvertimeSubmitPayload = {
            client_request_id: clientRequestId,
            factory_id: v.factoryId,

            weekday_overtime: v.weekdayOvertime,
            workers_today: v.weekdayOvertime ? Number(v.numberOfOvertimeWorkersToday) || 0 : 0,
            start_time_today: v.weekdayOvertime ? v.overtimeStartTimeToday : "",
            end_time_today: v.weekdayOvertime ? v.overtimeEndTimeToday : "",

            hanging_today: toGrid(v.gHangingLineToday),
            pallet_today: toGrid(v.gPalletLineToday),
            others_today: v.othersTaskToday.trim(),
            hanging_tomorrow: toGrid(v.gHangingLineTomorrow),
            pallet_tomorrow: toGrid(v.gPalletLineTomorrow),
            others_tomorrow: v.othersTaskTomorrow.trim(),

            sunday_overtime: v.sundayOvertime,
            sunday_end_time: v.sundayOvertime ? v.sundayOvertimeEndTime.trim() : "",
            workers_sunday: v.sundayOvertime ? Number(v.numberOfOvertimeWorkersSunday) || 0 : 0,
            hanging_sunday: v.sundayOvertime ? toGrid(v.gHangingLineSunday) : [],
            pallet_sunday: v.sundayOvertime ? toGrid(v.gPalletLineSunday) : [],
            other_sunday: v.sundayOvertime ? v.otherTaskSunday.trim() : "",
        };

        try {
            await onSubmit(payload);
            skipSave.current = true;
            storage.remove(draftKey);
            successCallback?.(true);
        } catch {
            successCallback?.(false);
        }
    };

    const gridProps = { control, register, errors, lineOptions, hasFactory: !!factoryId };

    return (
        <Container p={4} m={0}>
            <form onSubmit={handleSubmit(submit)}>
                {draft && (
                    <Box flex justifyContent="space-between" alignItems="center" mb={4}>
                        <Text size="small">Đã khôi phục bản nháp hôm nay（已還原今日草稿）</Text>
                        <Button size="small" variant="tertiary" onClick={discardDraft}>
                            Xóa nháp（清除草稿）
                        </Button>
                    </Box>
                )}

                {/* Factory */}
                <Controller
                    name="factoryId"
                    control={control}
                    rules={required("Nhà máy（工廠）")}
                    render={({ field }) => (
                        <SearchableSelect
                            label="Nhà máy*（工廠）"
                            placeholder="Chọn nhà máy（選擇工廠）"
                            options={factoryOptions}
                            value={field.value}
                            onChange={v => {
                                if (v !== field.value) resetGrids(); // old lines don't belong to the new factory
                                field.onChange(v);
                            }}
                            error={errors.factoryId?.message}
                        />
                    )}
                />

                <Box my={4}>
                    <Divider />
                </Box>

                {/* Weekday overtime: switch only controls workers + start/end of today */}
                <Box flex justifyContent="space-between" alignItems="center">
                    <SectionTitle>Tăng ca ngày thường（平日加班）</SectionTitle>
                    <Controller
                        name="weekdayOvertime"
                        control={control}
                        render={({ field }) => (
                            <Switch
                                checked={field.value}
                                onChange={e => field.onChange(e.target.checked)}
                            />
                        )}
                    />
                </Box>

                {weekday && (
                    <>
                        <Box mt={2}>
                            <Input
                                type="number"
                                label="Số người tăng ca hôm nay*（今日加班人數）"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                errorText={errors.numberOfOvertimeWorkersToday?.message}
                                status={errors.numberOfOvertimeWorkersToday ? "error" : "default"}
                                {...register("numberOfOvertimeWorkersToday", {
                                    ...required("Số người tăng ca（加班人數）"),
                                    min: { value: 0, message: "Không hợp lệ（無效）" },
                                })}
                            />
                        </Box>
                        <RowWrap>
                            <GrowCol>
                                <Controller
                                    name="overtimeStartTimeToday"
                                    control={control}
                                    rules={required("Giờ bắt đầu（開始時間）")}
                                    render={({ field }) => (
                                        <SearchableSelect
                                            label="Giờ bắt đầu*（開始時間）"
                                            placeholder="Chọn giờ（選擇時間）"
                                            options={startOptions}
                                            value={field.value}
                                            onChange={field.onChange}
                                            error={errors.overtimeStartTimeToday?.message}
                                        />
                                    )}
                                />
                            </GrowCol>
                            <GrowCol>
                                <Controller
                                    name="overtimeEndTimeToday"
                                    control={control}
                                    rules={{
                                        ...required("Giờ kết thúc（結束時間）"),
                                        validate: v =>
                                            !startToday ||
                                            !v ||
                                            v > startToday ||
                                            "Phải sau giờ bắt đầu（須晚於開始時間）",
                                    }}
                                    render={({ field }) => (
                                        <SearchableSelect
                                            label="Giờ kết thúc*（結束時間）"
                                            placeholder="Chọn giờ（選擇時間）"
                                            options={endOptions}
                                            value={field.value}
                                            onChange={field.onChange}
                                            error={errors.overtimeEndTimeToday?.message}
                                        />
                                    )}
                                />
                            </GrowCol>
                        </RowWrap>
                    </>
                )}

                {/* Today (always visible) */}
                <Text className="font-medium mt-4">Hôm nay（今天）</Text>
                <LineGrid
                    name="gHangingLineToday"
                    title="Chuyền treo hôm nay（今日吊掛線）"
                    lineLabel="Tên chuyền treo（吊掛線名稱）"
                    fields={hangingToday.fields}
                    append={hangingToday.append}
                    remove={hangingToday.remove}
                    {...gridProps}
                />
                <LineGrid
                    name="gPalletLineToday"
                    title="Chuyền pallet hôm nay（今日棧板線）"
                    lineLabel="Tên chuyền pallet（棧板線名稱）"
                    fields={palletToday.fields}
                    append={palletToday.append}
                    remove={palletToday.remove}
                    {...gridProps}
                />
                <Box mt={4}>
                    <TextArea
                        label="Công việc khác hôm nay（今日其他工作）"
                        placeholder="Nhập nội dung（請輸入內容）"
                        {...register("othersTaskToday")}
                    />
                </Box>

                <Box my={4}>
                    <Divider />
                </Box>

                {/* Tomorrow (always visible) */}
                <Text className="font-medium">Ngày mai（明天）</Text>
                <CopyButton
                    size="small"
                    variant="secondary"
                    disabled={!todayHasLines}
                    prefixIcon={<Icon icon="zi-copy" />}
                    onClick={copyTodayToTomorrow}
                >
                    Sao chép chuyền từ hôm nay（複製今日產線）
                </CopyButton>
                <LineGrid
                    name="gHangingLineTomorrow"
                    title="Chuyền treo ngày mai（明日吊掛線）"
                    lineLabel="Tên chuyền treo（吊掛線名稱）"
                    fields={hangingTomorrow.fields}
                    append={hangingTomorrow.append}
                    remove={hangingTomorrow.remove}
                    {...gridProps}
                />
                <LineGrid
                    name="gPalletLineTomorrow"
                    title="Chuyền pallet ngày mai（明日棧板線）"
                    lineLabel="Tên chuyền pallet（棧板線名稱）"
                    fields={palletTomorrow.fields}
                    append={palletTomorrow.append}
                    remove={palletTomorrow.remove}
                    {...gridProps}
                />
                <Box mt={4}>
                    <TextArea
                        label="Công việc khác ngày mai（明日其他工作）"
                        placeholder="Nhập nội dung（請輸入內容）"
                        {...register("othersTaskTomorrow")}
                    />
                </Box>

                <Box my={4}>
                    <Divider />
                </Box>

                {/* Sunday overtime */}
                <Box flex justifyContent="space-between" alignItems="center">
                    <SectionTitle>Tăng ca Chủ nhật（星期日加班）</SectionTitle>
                    <Controller
                        name="sundayOvertime"
                        control={control}
                        render={({ field }) => (
                            <Switch
                                checked={field.value}
                                onChange={e => field.onChange(e.target.checked)}
                            />
                        )}
                    />
                </Box>

                {sunday && (
                    <>
                        <Box mt={2}>
                            <Input
                                type="text"
                                label="Giờ kết thúc Chủ nhật*（星期日結束時間）"
                                placeholder="HH:mm"
                                errorText={errors.sundayOvertimeEndTime?.message}
                                status={errors.sundayOvertimeEndTime ? "error" : "default"}
                                {...register("sundayOvertimeEndTime", {
                                    ...required("Giờ kết thúc（結束時間）"),
                                    pattern: {
                                        value: /^([01]\d|2[0-3]):[0-5]\d$/,
                                        message: "Định dạng HH:mm（格式 HH:mm）",
                                    },
                                })}
                            />
                        </Box>
                        <Box mt={4}>
                            <Input
                                type="number"
                                label="Số người tăng ca Chủ nhật*（星期日加班人數）"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                errorText={errors.numberOfOvertimeWorkersSunday?.message}
                                status={errors.numberOfOvertimeWorkersSunday ? "error" : "default"}
                                {...register("numberOfOvertimeWorkersSunday", {
                                    ...required("Số người tăng ca（加班人數）"),
                                    min: { value: 1, message: "Không hợp lệ（無效）" },
                                })}
                            />
                        </Box>
                        <LineGrid
                            name="gHangingLineSunday"
                            title="Chuyền treo Chủ nhật（星期日吊掛線）"
                            lineLabel="Tên chuyền treo（吊掛線名稱）"
                            fields={hangingSunday.fields}
                            append={hangingSunday.append}
                            remove={hangingSunday.remove}
                            {...gridProps}
                        />
                        <LineGrid
                            name="gPalletLineSunday"
                            title="Chuyền pallet Chủ nhật（星期日棧板線）"
                            lineLabel="Tên chuyền pallet（棧板線名稱）"
                            fields={palletSunday.fields}
                            append={palletSunday.append}
                            remove={palletSunday.remove}
                            {...gridProps}
                        />
                        <Box mt={4}>
                            <TextArea
                                label="Công việc khác Chủ nhật（星期日其他工作）"
                                placeholder="Nhập nội dung（請輸入內容）"
                                {...register("otherTaskSunday")}
                            />
                        </Box>
                    </>
                )}

                <SendButton
                    loading={loading}
                    htmlType="submit"
                    suffixIcon={<Icon icon="zi-chevron-right" />}
                >
                    Gửi báo cáo（提交報告）
                </SendButton>
            </form>
        </Container>
    );
};

const CreateDailyReportForm: React.FC<CreateDailyReportFormProps> = props => {
    // Bumping the key remounts the form: empty fields and a new client_request_id.
    const [formKey, setFormKey] = useState(0);
    return (
        <DailyReportFormInner
            key={formKey}
            {...props}
            onDiscardDraft={() => setFormKey(k => k + 1)}
        />
    );
};

export default CreateDailyReportForm;