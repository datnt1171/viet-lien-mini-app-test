import { Button, Divider, Input, TextArea } from "@components";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    Controller,
    useFieldArray,
    useForm,
    type FieldErrors,
    type UseFormSetError,
} from "react-hook-form";
import styled from "styled-components";
import tw from "twin.macro";
import { Box, Icon, Switch, Text } from "zmp-ui";
import type { AttachmentRef, GridRowPayload, OvertimeSubmitPayload } from "@dts/overtime";
import { formatSize } from "./reportUi";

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
    attachments: AttachmentRef[];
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

export interface CreateDailyReportFormProps {
    /** All factories the user can report for, each with its production lines */
    factories: FactoryOption[];
    /** Factory preselected from the user's MonthlyAssignment */
    defaultFactoryId?: string;
    endTimes?: string[];
    onSubmit: (payload: OvertimeSubmitPayload) => Promise<void>;
    loading?: boolean;
    successCallback?: (status?: boolean) => void;
    /** Storage key for the autosaved draft (use one key per user). Default "daily-report-draft". */
    draftKey?: string;
    /** Draft storage. Pass draftStorage from services/zalo (nativeStorage); defaults to memory only. */
    draftStorage?: DraftStorage;
    /** General error shown above the send button (403, 409, 502...). */
    submitError?: string | null;
    /** Field errors from a 400 response, applied to the matching inputs. */
    fieldErrors?: Record<string, unknown> | null;
    /** Edit mode: data of the report being edited. Saving creates a NEW report that replaces it. */
    initialValues?: Partial<OvertimeSubmitPayload>;
    /** Edit mode: id of the submission being replaced (sent as previous_id). The factory is locked. */
    previousId?: number;
    /** Edit mode: the images of the report being edited (kept unless removed). */
    initialAttachments?: AttachmentRef[];
    /** Opens the picker and uploads one image; null when cancelled or failed. Without it the field is hidden. */
    onPickAttachment?: () => Promise<AttachmentRef | null>;
    uploadingAttachment?: boolean;
    attachmentError?: string | null;
    maxAttachments?: number;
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

const DEFAULT_END_TIMES = buildTimes(17 * 60 + 30, 22 * 60, 30);

const toOptions = (values: string[]): Option[] => values.map(v => ({ value: v, label: v }));

const SUNDAY_END_TIMES = ["12:00", "16:00", "16:30", "17:00"];
const SUNDAY_END_OPTIONS: Option[] = toOptions(SUNDAY_END_TIMES);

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

// Zalo Mini Apps have no localStorage: without a draftStorage prop the draft lives in memory only
const memoryDraft = new Map<string, string>();
const memoryDraftStorage: DraftStorage = {
    get: k => memoryDraft.get(k) ?? null,
    set: (k, v) => {
        memoryDraft.set(k, v);
    },
    remove: k => {
        memoryDraft.delete(k);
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

const GRID_KEYS: Record<string, GridName> = {
    hanging_today: "gHangingLineToday",
    pallet_today: "gPalletLineToday",
    hanging_tomorrow: "gHangingLineTomorrow",
    pallet_tomorrow: "gPalletLineTomorrow",
    hanging_sunday: "gHangingLineSunday",
    pallet_sunday: "gPalletLineSunday",
};

const FIELD_KEYS: Record<string, keyof OvertimeFormValues> = {
    factory_id: "factoryId",
    workers_today: "numberOfOvertimeWorkersToday",
    end_time_today: "overtimeEndTimeToday",
    others_today: "othersTaskToday",
    others_tomorrow: "othersTaskTomorrow",
    sunday_end_time: "sundayOvertimeEndTime",
    workers_sunday: "numberOfOvertimeWorkersSunday",
    other_sunday: "otherTaskSunday",
};

const firstMessage = (v: unknown): string => {
    if (typeof v === "string") return v;
    if (Array.isArray(v)) return v.map(firstMessage).find(Boolean) ?? "";
    if (v && typeof v === "object") return Object.values(v).map(firstMessage).find(Boolean) ?? "";
    return "";
};

/** Puts server field errors on the inputs and returns the messages that match no input. */
const applyFieldErrors = (
    errs: Record<string, unknown>,
    setError: UseFormSetError<OvertimeFormValues>,
    idxMap: Record<string, number[]>,
): string[] => {
    const general: string[] = [];
    const orig = (grid: string, i: number) => idxMap[grid]?.[i] ?? i;
    Object.entries(errs).forEach(([key, value]) => {
        const indexed = key.match(/^(\w+)\[(\d+)\](?:\.(line|quantity))?$/); // "hanging_today[0]" or "hanging_today[0].quantity"
        if (indexed && GRID_KEYS[indexed[1]]) {
            const path = `${GRID_KEYS[indexed[1]]}.${orig(indexed[1], Number(indexed[2]))}.${indexed[3] ?? "line"}`;
            setError(path as `${GridName}.${number}.line`, { type: "server", message: firstMessage(value) });
        } else if (GRID_KEYS[key] && Array.isArray(value)) {
            // serializer errors: [{}, {"quantity": ["..."]}]
            value.forEach((item, i) => {
                if (item && typeof item === "object") {
                    Object.entries(item).forEach(([sub, msg]) => {
                        if (sub === "line" || sub === "quantity") {
                            const path = `${GRID_KEYS[key]}.${orig(key, i)}.${sub}`;
                            setError(path as `${GridName}.${number}.line`, { type: "server", message: firstMessage(msg) });
                        }
                    });
                }
            });
        } else if (FIELD_KEYS[key]) {
            setError(FIELD_KEYS[key], { type: "server", message: firstMessage(value) });
        } else {
            general.push(
                key === "attachment_ids"
                    ? `Ảnh đính kèm（附件圖片）: ${firstMessage(value)}`
                    : `${key}: ${firstMessage(value)}`,
            );
        }
    });
    return general;
};

const rowsToForm = (rows?: GridRowPayload[]): LineRow[] =>
    rows && rows.length
        ? rows.map(r => ({
              line: r.line,
              quantity: r.quantity === undefined || r.quantity === null ? "" : String(r.quantity),
          }))
        : [{ line: "", quantity: "" }];

/** The JSON that was sent -> form values (edit mode). */
const payloadToValues = (p: Partial<OvertimeSubmitPayload>): OvertimeFormValues => ({
    factoryId: p.factory_id ?? "",
    weekdayOvertime: p.weekday_overtime ?? true,
    numberOfOvertimeWorkersToday: p.workers_today !== undefined ? String(p.workers_today) : "0",
    overtimeEndTimeToday: p.end_time_today ?? "",
    gHangingLineToday: rowsToForm(p.hanging_today),
    gPalletLineToday: rowsToForm(p.pallet_today),
    othersTaskToday: p.others_today ?? "",
    gHangingLineTomorrow: rowsToForm(p.hanging_tomorrow),
    gPalletLineTomorrow: rowsToForm(p.pallet_tomorrow),
    othersTaskTomorrow: p.others_tomorrow ?? "",
    sundayOvertime: p.sunday_overtime ?? false,
    sundayOvertimeEndTime: SUNDAY_END_TIMES.includes(p.sunday_end_time ?? "") ? (p.sunday_end_time as string) : "",
    numberOfOvertimeWorkersSunday: p.workers_sunday ? String(p.workers_sunday) : "",
    gHangingLineSunday: rowsToForm(p.hanging_sunday),
    gPalletLineSunday: rowsToForm(p.pallet_sunday),
    otherTaskSunday: p.other_sunday ?? "",
    attachments: [],
});

/** A line that is no longer in the factory's list would be invisible in the select but still sent: blank it. */
const blankUnknownLines = (values: OvertimeFormValues, factory?: FactoryOption): OvertimeFormValues => {
    const next = { ...values };
    GRID_NAMES.forEach(name => {
        next[name] = next[name].map(r =>
            factory?.lines.includes(r.line) ? r : { line: "", quantity: r.quantity },
        );
    });
    return next;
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
        if (!SUNDAY_END_TIMES.includes(values.sundayOvertimeEndTime)) values.sundayOvertimeEndTime = "";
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
    &:disabled {
        background: #f3f4f6;
        color: #6b7280;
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
    disabled?: boolean;
}

const SearchableSelect: React.FC<SearchableSelectProps> = ({
    options,
    value,
    onChange,
    label,
    placeholder = "Chọn hoặc tìm kiếm（選擇或搜尋）",
    emptyText = "Không có kết quả（沒有符合的結果）",
    error,
    disabled,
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
                disabled={disabled}
                value={open ? query : selected?.label ?? ""}
                placeholder={open && selected ? selected.label : placeholder}
                onFocus={() => !disabled && setOpen(true)}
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

interface AttachmentFieldProps {
    value: AttachmentRef[];
    onChange: (v: AttachmentRef[]) => void;
    max: number;
    uploading: boolean;
    error?: string;
    onPick: () => Promise<AttachmentRef | null>;
}

/** The report's images: what is attached so far, a remove button each, and an add button until `max` is reached. */
const AttachmentField: React.FC<AttachmentFieldProps> = ({ value, onChange, max, uploading, error, onPick }) => {
    const add = async () => {
        const file = await onPick();
        if (file) onChange([...value, file]);
    };
    return (
        <div>
            <SelectLabel>Ảnh đính kèm（附件圖片）</SelectLabel>
            {value.map(a => (
                <div
                    key={a.id}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "8px 10px",
                        border: "1px solid #e5e7eb",
                        borderRadius: 8,
                        marginBottom: 8,
                    }}
                >
                    <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, wordBreak: "break-word" }}>{a.name}</div>
                        <div style={{ fontSize: 12, color: "#6b7280" }}>{formatSize(a.size)}</div>
                    </div>
                    <Button
                        size="small"
                        variant="tertiary"
                        icon={<Icon icon="zi-delete" />}
                        disabled={uploading}
                        onClick={() => onChange(value.filter(x => x.id !== a.id))}
                    />
                </div>
            ))}
            {value.length < max && (
                <Button
                    size="small"
                    variant="secondary"
                    loading={uploading}
                    disabled={uploading}
                    prefixIcon={<Icon icon="zi-plus" />}
                    onClick={add}
                >
                    Thêm ảnh（新增圖片）
                </Button>
            )}
            {error && <FieldError>{error}</FieldError>}
        </div>
    );
};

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
                                error={errors[name]?.[i]?.line?.message}
                            />
                        )}
                    />
                </GrowCol>
                <QtyCol>
                    <Controller
                        name={`${name}.${i}.quantity` as const}
                        control={control}
                        rules={{
                            // blank and 0 are both valid; only reject negatives and decimals
                            min: { value: 0, message: "≥ 0" },
                            validate: v =>
                                v === "" || v == null || Number.isInteger(Number(v)) || "Số nguyên（整數）",
                        }}
                        render={({ field, fieldState }) => (
                            <Input
                                type="number"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                placeholder="SL（數量）"
                                name={field.name}
                                value={field.value ?? ""}
                                onChange={e => field.onChange(e.target.value)}
                                onBlur={field.onBlur}
                                errorText={fieldState.error?.message}
                                status={fieldState.error ? "error" : "default"}
                            />
                        )}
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
    endTimes = DEFAULT_END_TIMES,
    onSubmit,
    loading,
    successCallback,
    draftKey = "daily-report-draft",
    draftStorage,
    submitError,
    fieldErrors,
    initialValues,
    previousId,
    initialAttachments,
    onPickAttachment,
    uploadingAttachment,
    attachmentError,
    maxAttachments = 1,
    onDiscardDraft,
}) => {
    const storage = draftStorage ?? memoryDraftStorage;
    const skipSave = useRef(false);
    // submitted row index -> original row index, per grid (blank rows are dropped on submit)
    const idxMapRef = useRef<Record<string, number[]>>({});

    // Edit mode: the form starts from the report being edited
    const [initial] = useState<OvertimeFormValues | null>(() => {
        if (!initialValues) return null;
        const values = blankUnknownLines(
            payloadToValues(initialValues),
            factories.find(f => f.value === initialValues.factory_id),
        );
        return { ...values, attachments: initialAttachments ?? [] };
    });

    // Today's unsent draft, read once when the form opens
    const [draft] = useState(() =>
        loadDraft(storage, draftKey, factories, initialValues?.factory_id ?? defaultFactoryId),
    );

    // Generated when the form opens; a restored draft keeps its id, so reopening
    // after a timeout returns the stored result instead of creating a duplicate.
    const [clientRequestId] = useState(() => draft?.clientRequestId ?? newUuid());

    const {
        register,
        handleSubmit,
        control,
        watch,
        getValues,
        setError,
        formState: { errors },
    } = useForm<OvertimeFormValues>({
        mode: "onChange",
        defaultValues: {
            factoryId: defaultFactoryId ?? "",
            weekdayOvertime: true,
            numberOfOvertimeWorkersToday: "0",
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
            attachments: [],
            ...(initial ?? {}),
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

    const factoryOptions: Option[] = useMemo(
        () => factories.map(f => ({ value: f.value, label: f.label })),
        [factories],
    );

    // Lines depend on the selected factory
    const lineOptions: Option[] = useMemo(
        () => toOptions(factories.find(f => f.value === factoryId)?.lines ?? []),
        [factories, factoryId],
    );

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

    // Server (400) errors -> inputs; messages that match no input go to the banner
    const [generalErrors, setGeneralErrors] = useState<string[]>([]);
    useEffect(() => {
        setGeneralErrors(fieldErrors ? applyFieldErrors(fieldErrors, setError, idxMapRef.current) : []);
    }, [fieldErrors, setError]);

    const discardDraft = () => {
        skipSave.current = true; // don't let the unmount flush rewrite it
        storage.remove(draftKey);
        onDiscardDraft();
    };

    const submit = async (v: OvertimeFormValues) => {
        idxMapRef.current = {};
        const grid = (key: string, rows: LineRow[]) => {
            idxMapRef.current[key] = rows.flatMap((r, i) => (r.line.trim() !== "" ? [i] : []));
            return toGrid(rows);
        };
        const payload: OvertimeSubmitPayload = {
            client_request_id: clientRequestId,
            factory_id: v.factoryId,
            ...(previousId !== undefined ? { previous_id: previousId } : {}),
            attachment_ids: v.attachments.map(a => a.id),

            weekday_overtime: v.weekdayOvertime,
            workers_today: v.weekdayOvertime ? Number(v.numberOfOvertimeWorkersToday) || 0 : 0,
            start_time_today: "", // hidden in the app; BPM gets an empty start time
            end_time_today: v.weekdayOvertime ? v.overtimeEndTimeToday : "",

            hanging_today: grid("hanging_today", v.gHangingLineToday),
            pallet_today: grid("pallet_today", v.gPalletLineToday),
            others_today: v.othersTaskToday.trim(),
            hanging_tomorrow: grid("hanging_tomorrow", v.gHangingLineTomorrow),
            pallet_tomorrow: grid("pallet_tomorrow", v.gPalletLineTomorrow),
            others_tomorrow: v.othersTaskTomorrow.trim(),

            sunday_overtime: v.sundayOvertime,
            sunday_end_time: v.sundayOvertime ? v.sundayOvertimeEndTime.trim() : "",
            workers_sunday: v.sundayOvertime ? Number(v.numberOfOvertimeWorkersSunday) || 0 : 0,
            hanging_sunday: v.sundayOvertime ? grid("hanging_sunday", v.gHangingLineSunday) : [],
            pallet_sunday: v.sundayOvertime ? grid("pallet_sunday", v.gPalletLineSunday) : [],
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

    const gridProps = { control, errors, lineOptions, hasFactory: !!factoryId };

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

                {previousId !== undefined && (
                    <Box mb={4}>
                        <Text size="small" style={{ color: "#6b7280" }}>
                            Lưu sẽ tạo quy trình mới và hủy quy trình cũ trong BPM.
                            {"\n"}儲存後會建立新流程，並取消 BPM 中的舊流程。
                        </Text>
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
                            disabled={previousId !== undefined}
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
                            <Controller
                                name="numberOfOvertimeWorkersToday"
                                control={control}
                                rules={{
                                    ...required("Số người tăng ca（加班人數）"),
                                    min: { value: 0, message: "Không hợp lệ（無效）" },
                                }}
                                render={({ field, fieldState }) => (
                                    <Input
                                        type="number"
                                        label="Số người tăng ca hôm nay*（今日加班人數）"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        name={field.name}
                                        value={field.value ?? ""}
                                        onChange={e => field.onChange(e.target.value)}
                                        onBlur={field.onBlur}
                                        errorText={fieldState.error?.message}
                                        status={fieldState.error ? "error" : "default"}
                                    />
                                )}
                            />
                        </Box>
                        <RowWrap>
                            <GrowCol>
                                <Controller
                                    name="overtimeEndTimeToday"
                                    control={control}
                                    rules={required("Giờ kết thúc（結束時間）")}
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
                            <Controller
                                name="sundayOvertimeEndTime"
                                control={control}
                                rules={required("Giờ kết thúc（結束時間）")}
                                render={({ field }) => (
                                    <SearchableSelect
                                        label="Giờ kết thúc Chủ nhật*（星期日結束時間）"
                                        placeholder="Chọn giờ（選擇時間）"
                                        options={SUNDAY_END_OPTIONS}
                                        value={field.value}
                                        onChange={field.onChange}
                                        error={errors.sundayOvertimeEndTime?.message}
                                    />
                                )}
                            />
                        </Box>
                        <Box mt={4}>
                            <Controller
                                name="numberOfOvertimeWorkersSunday"
                                control={control}
                                rules={{
                                    ...required("Số người tăng ca（加班人數）"),
                                    min: { value: 1, message: "Không hợp lệ（無效）" },
                                }}
                                render={({ field, fieldState }) => (
                                    <Input
                                        type="number"
                                        label="Số người tăng ca Chủ nhật*（星期日加班人數）"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        name={field.name}
                                        value={field.value ?? ""}
                                        onChange={e => field.onChange(e.target.value)}
                                        onBlur={field.onBlur}
                                        errorText={fieldState.error?.message}
                                        status={fieldState.error ? "error" : "default"}
                                    />
                                )}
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

                {onPickAttachment && (
                    <>
                        <Box my={4}>
                            <Divider />
                        </Box>
                        <Controller
                            name="attachments"
                            control={control}
                            render={({ field }) => (
                                <AttachmentField
                                    value={field.value ?? []}
                                    onChange={field.onChange}
                                    max={maxAttachments}
                                    uploading={!!uploadingAttachment}
                                    error={attachmentError ?? undefined}
                                    onPick={onPickAttachment}
                                />
                            )}
                        />
                    </>
                )}

                {(submitError || generalErrors.length > 0) && (
                    <Box mt={4}>
                        {submitError && <FieldError>{submitError}</FieldError>}
                        {generalErrors.map(m => (
                            <FieldError key={m}>{m}</FieldError>
                        ))}
                    </Box>
                )}

                <SendButton
                    loading={loading}
                    htmlType="submit"
                    suffixIcon={<Icon icon="zi-chevron-right" />}
                >
                    {previousId !== undefined ? "Lưu bản sửa（儲存修改）" : "Gửi báo cáo（提交報告）"}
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