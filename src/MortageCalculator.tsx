// Australian Home Loan Calculator with Offset (ANZ-style)
// - Daily interest (actual/365)
// - Offset account with monthly + lump sums
// - Offset pays minimum repayments
// - Loan ends when offset >= loan (funds swept)
// - Performance-optimised (memoised, decimated charts)

import React, { useMemo, useState } from "react";
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
    Legend,
    ResponsiveContainer,
    BarChart,
    Bar,
    ComposedChart,
    CartesianGrid
} from "recharts";

// -----------------------------
// Utilities
// -----------------------------
const roundANZ = (v: number): number => Math.round(v * 100) / 100;

function daysInMonth(y: number, m: number): number {
    return new Date(y, m + 1, 0).getDate();
}

function addDays(d: Date, n: number): Date {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
}

function monthKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function fmtMonth(dateStr: string): string {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-NZ", { month: "short", year: "numeric" });
}

function fmtCurrency(v: number): string {
    return `$${Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

// -----------------------------
// Types
// -----------------------------
type LumpSum = { date: string; amount: number };
type Offset = { initialBalance: number; monthlyContribution: number; lumpSums: LumpSum[] };
type InterestRate = { from: string; rate: number };
type Config = {
    startDate: string;
    initialLoan: number;
    monthlyFee: number;
    minimumRepayment: number;
    interestRates: InterestRate[];
    offset: Offset;
};

type ScheduleEntry = { date: string; loan: number; offset: number; cumulativeInterest: number };
type MonthlyInterest = { month: string; interest: number };
type SimulationResult = {
    schedule: ScheduleEntry[];
    monthlyInterest: MonthlyInterest[];
    totalInterest: number;
    cumulativeInterest: number;
    years: number;
    finalOffset: number;
};

// -----------------------------
// Core simulation
// -----------------------------
function simulateLoan(cfg: Config, disableOffset = false): SimulationResult {
    let loan = cfg.initialLoan;
    let offset = disableOffset ? 0 : cfg.offset.initialBalance;
    let date = new Date(cfg.startDate);

    let totalInterest = 0;
    let cumulativeInterest = 0;
    let maxOffsetAtPayoff = offset;

    const schedule = [];
    const monthlyInterest = new Map();

    const lumpMap = new Map<string, number>(cfg.offset.lumpSums.map((l: LumpSum) => [l.date, l.amount]));

    while (loan > 0 && schedule.length < 365 * 100) {
            const rate = cfg.interestRates
                .filter((r: InterestRate) => new Date(r.from) <= date)
                .slice(-1)[0].rate;

        const interestToday = roundANZ(Math.max(loan - offset, 0) * rate / 365);
        loan = roundANZ(loan + interestToday);

        totalInterest = roundANZ(totalInterest + interestToday);
        cumulativeInterest = roundANZ(cumulativeInterest + interestToday);

        const mKey = monthKey(date);
        monthlyInterest.set(mKey, roundANZ((monthlyInterest.get(mKey) || 0) + interestToday));

        const key = date.toISOString().slice(0, 10);
        if (!disableOffset && lumpMap.has(key)) offset = roundANZ(offset + (lumpMap.get(key) || 0));

        const y = date.getFullYear();
        const m = date.getMonth();
        if (date.getDate() === daysInMonth(y, m)) {
            if (!disableOffset) offset = roundANZ(offset + cfg.offset.monthlyContribution);
            loan = roundANZ(loan + cfg.monthlyFee);

            const repay = cfg.minimumRepayment;
            const used = disableOffset ? repay : Math.min(offset, repay);
            if (!disableOffset) offset = roundANZ(offset - used);
            loan = roundANZ(loan - used);
        }

        if (!disableOffset && offset >= loan && loan > 0) {
            maxOffsetAtPayoff = offset;
            loan = 0;
        }

        if (loan > 0) {
            schedule.push({
                date: key,
                loan,
                offset: disableOffset ? 0 : offset,
                cumulativeInterest
            });
        }

        date = addDays(date, 1);
    }

    const monthlyInterestArr = Array.from(monthlyInterest.entries()).map(
        ([month, interest]) => ({ month, interest })
    );

    return {
        schedule,
        monthlyInterest: monthlyInterestArr,
        totalInterest,
        cumulativeInterest,
        years: roundANZ(schedule.length / 365),
        finalOffset: maxOffsetAtPayoff
    };
}

// -----------------------------
// React UI
// -----------------------------
export default function MortgageCalculator() {
    const [config, setConfig] = useState<Config>({
        startDate: "2025-10-31",
        initialLoan: 2516546,
        monthlyFee: 10,
        minimumRepayment: 14077.27,
        interestRates: [{ from: "2025-10-31", rate: 0.0535 }],
        offset: {
            initialBalance: 241141.06,
            monthlyContribution: 18000,
            lumpSums: []
        }
    } as Config);

    const [newLumpDate, setNewLumpDate] = useState("");
    const [newLumpAmount, setNewLumpAmount] = useState("");

    function addLumpSum(): void {
        if (!newLumpDate || !newLumpAmount) return;
        const lump: LumpSum = { date: newLumpDate, amount: +newLumpAmount };
        setConfig({
            ...config,
            offset: { ...config.offset, lumpSums: [...config.offset.lumpSums, lump] }
        });
        setNewLumpDate("");
        setNewLumpAmount("");
    }

    function removeLumpSum(index: number): void {
        setConfig({
            ...config,
            offset: { ...config.offset, lumpSums: config.offset.lumpSums.filter((_, i) => i !== index) }
        });
    }

    const withOffset = useMemo(() => simulateLoan(config, false), [config]);
    const noOffset = useMemo(() => simulateLoan(config, true), [config]);

    const monthlySavedData = useMemo(() => {
        const withMap = new Map((withOffset.monthlyInterest || []).map(m => [m.month, m.interest]));
        const noMap = new Map((noOffset.monthlyInterest || []).map(m => [m.month, m.interest]));
        const months = Array.from(new Set([...withMap.keys(), ...noMap.keys()])).sort();
        return months.reduce((acc: { month: string; monthlySaved: number; cumulativeSaved: number }[], month) => {
            const w = withMap.get(month) || 0;
            const n = noMap.get(month) || 0;
            const saved = roundANZ(n - w);
            const prev = acc.length ? acc[acc.length - 1].cumulativeSaved : 0;
            const cumulativeSaved = roundANZ(prev + saved);
            acc.push({ month, monthlySaved: saved, cumulativeSaved });
            return acc;
        }, []);
    }, [withOffset.monthlyInterest, noOffset.monthlyInterest]);

    const chartData = useMemo(
        () => withOffset.schedule.filter(s => {
            const d = new Date(s.date);
            return d.getDate() === daysInMonth(d.getFullYear(), d.getMonth());
        }),
        [withOffset.schedule]
    );

    return (
        <div className="min-h-screen bg-slate-100 p-8">
            <div className="max-w-7xl mx-auto space-y-8">

                {/* Inputs */}
                <div className="bg-white rounded-2xl shadow p-6 grid md:grid-cols-4 gap-4">
                    <Input label="Start Date" type="date" value={config.startDate}
                        onChange={(v: string) => setConfig({ ...config, startDate: v })} />
                    <Input label="Initial Loan" value={config.initialLoan}
                        onChange={(v: string) => setConfig({ ...config, initialLoan: +v })} currency />
                    <Input label="Minimum Repayment" value={config.minimumRepayment}
                        onChange={(v: string) => setConfig({ ...config, minimumRepayment: +v })} currency />
                    <Input label="Monthly Offset Contribution" value={config.offset.monthlyContribution}
                        onChange={(v: string) => setConfig({
                            ...config,
                            offset: { ...config.offset, monthlyContribution: +v }
                        })} currency />
                </div>

                {/* Lump sums UI */}
                <Section title="Lump Sums">
                    <div className="grid md:grid-cols-3 gap-4 items-end">
                        <Input label="Date" type="date" value={newLumpDate} onChange={(v: string) => setNewLumpDate(v)} />
                        <Input label="Amount" value={newLumpAmount} onChange={(v: string) => setNewLumpAmount(v)} currency />
                        <div>
                            <button
                                className="bg-blue-600 text-white rounded-lg px-4 py-2"
                                onClick={addLumpSum}
                            >
                                Add Lump Sum
                            </button>
                        </div>
                    </div>

                    <div className="mt-4">
                        {config.offset.lumpSums.length === 0 ? (
                            <div className="text-sm text-slate-500">No lump sums added.</div>
                        ) : (
                            <ul className="space-y-2">
                                {config.offset.lumpSums.map((l, i) => (
                                    <li key={i} className="flex justify-between bg-slate-50 p-2 rounded-lg items-center">
                                        <div className="text-sm">{l.date}</div>
                                        <div className="flex items-center gap-4">
                                            <div className="text-sm font-medium">{fmtCurrency(l.amount)}</div>
                                            <button
                                                className="text-sm text-red-600 hover:underline"
                                                onClick={() => removeLumpSum(i)}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </Section>


                {/* Summary */}
                <Section>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <Card label="Years to Pay Off" value={withOffset.years} />
                        <Card label="Total Interest (with offset)" value={fmtCurrency(withOffset.totalInterest)} />
                        <Card label="Total Interest (no offset)" value={fmtCurrency(noOffset.totalInterest)} />
                        <Card label="Final Offset at Payoff" value={fmtCurrency(withOffset.finalOffset)} />
                    </div>
                </Section>

                {/* Primary chart */}
                <Section title="Loan vs Offset">
                    <ResponsiveContainer width="100%" height={420}>
                        <LineChart data={chartData} margin={{ left: 32, right: 12, top: 12, bottom: 12 }}>
                            <XAxis dataKey="date" tickFormatter={fmtMonth} />
                            <YAxis tickFormatter={fmtCurrency} />
                            <Tooltip labelFormatter={fmtMonth} formatter={(v?: number) => fmtCurrency(Number(v ?? 0))} />
                            <Legend />
                            <Line dataKey="loan" name="Loan" stroke="#1f77b4" strokeWidth={2} />
                            <Line dataKey="offset" name="Offset" stroke="#ff7f0e" strokeWidth={2} />
                        </LineChart>
                    </ResponsiveContainer>
                </Section>

                {/* Secondary charts */}
                <div className="grid md:grid-cols-2 gap-6">

                    <Section title="Monthly Interest Accumulation">
                        <ResponsiveContainer width="100%" height={300}>
                            <BarChart data={withOffset.monthlyInterest} margin={{ left: 32, right: 12, top: 12, bottom: 12 }}>
                                <XAxis dataKey="month" />
                                <YAxis tickFormatter={fmtCurrency} />
                                <Tooltip formatter={(v?: number) => fmtCurrency(Number(v ?? 0))} />
                                <Bar dataKey="interest" name="Monthly Interest" />
                            </BarChart>
                        </ResponsiveContainer>
                    </Section>

                    <Section title="Cumulative Interest">
                        <ResponsiveContainer width="100%" height={300}>
                            <LineChart data={chartData} margin={{ left: 32, right: 12, top: 12, bottom: 12 }}>
                                <XAxis dataKey="date" tickFormatter={fmtMonth} />
                                <YAxis tickFormatter={fmtCurrency} />
                                <Tooltip labelFormatter={fmtMonth} formatter={(v?: number) => fmtCurrency(Number(v ?? 0))} />
                                <Line dataKey="cumulativeInterest" name="Cumulative Interest" />
                            </LineChart>
                        </ResponsiveContainer>
                    </Section>

                    <Section title="Offset Effectiveness (Loan Balance)">
                        <ResponsiveContainer width="100%" height={300}>
                            <LineChart margin={{ left: 32, right: 12, top: 12, bottom: 12 }}>
                                <XAxis dataKey="date" tickFormatter={fmtMonth} />
                                <YAxis tickFormatter={fmtCurrency} />
                                <Tooltip labelFormatter={fmtMonth} formatter={(v?: number) => fmtCurrency(Number(v ?? 0))} />
                                <Legend />
                                <Line data={withOffset.schedule} dataKey="loan" name="With Offset" stroke="#1f77b4" strokeWidth={2} dot={false} />
                                <Line data={noOffset.schedule} dataKey="loan" name="No Offset" stroke="#8884d8" strokeWidth={2} dot={false} />
                            </LineChart>
                        </ResponsiveContainer>
                    </Section>
                    <Section title="Monthly Interest Saved">
                        <ResponsiveContainer width="100%" height={300}>
                            <ComposedChart data={monthlySavedData} margin={{ left: 48, right: 12, top: 12, bottom: 12 }}>
                                <XAxis dataKey="month" />
                                <YAxis tickFormatter={fmtCurrency} />
                                <Tooltip formatter={(v?: number) => fmtCurrency(Number(v ?? 0))} />
                                <CartesianGrid strokeDasharray="3 3" />
                                <Bar dataKey="monthlySaved" name="Monthly Saved" fill="#82ca9d" />
                                <Line type="monotone" dataKey="cumulativeSaved" name="Cumulative Saved" stroke="#2ca02c" />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </Section>

                </div>
            </div>
        </div>
    );
}

// -----------------------------
// Components
// -----------------------------
function Card({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className="bg-white rounded-xl shadow p-4">
            <div className="text-sm text-slate-500">{label}</div>
            <div className="text-xl font-semibold">{value}</div>
        </div>
    );
}

function Input({ label, value, onChange, type = "number", currency = false }:
    { label: string; value: string | number; onChange: (v: string) => void; type?: string; currency?: boolean }) {
    const inputType = currency ? "text" : type;
    const raw = value === undefined || value === null ? "" : String(value);

    function formatDisplay(v: string): string {
        if (!currency) return raw;
        const digits = String(v).replace(/[^0-9.-]/g, "");
        if (digits === "") return "";
        return `$${Number(digits).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
    }

    return (
        <label className="text-sm">
            <div className="text-slate-500 mb-1">{label}</div>
            <input
                type={inputType}
                value={formatDisplay(raw)}
                onChange={e => {
                    let v = e.target.value;
                    if (currency) v = v.replace(/[^0-9.-]/g, "");
                    onChange(v);
                }}
                className="w-full border rounded-lg px-3 py-2 text-center"
            />
        </label>
    );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
    return (
        <div className="bg-white rounded-2xl shadow p-6">
            {
                title && <h2 className="font-semibold mb-4">{title}</h2>
            }
            {children}
        </div>
    );
}
