"use client";

import type { ApexStats } from "@/lib/apex";
import type { BfStats } from "@/lib/battlefield";
import { clientDb } from "@/lib/firebase-client";
import type { OsuStats } from "@/lib/osu";
import type { R6Stats } from "@/lib/r6";
import type {
	AchievementStat,
	CS2Stats,
	DeadlockStats,
	Dota2Stats,
	GarrysMod,
	L4D2Stats,
	Payday2Stats,
	PUBGStats,
	RustStats,
	SteamPlayerView,
	TF2Stats,
} from "@/lib/steam";
import { doc, onSnapshot } from "firebase/firestore";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

type PeriodKey = "day" | "week" | "month";

const PERIODS: { key: PeriodKey; label: string }[] = [
	{ key: "day", label: "Сегодня" },
	{ key: "week", label: "7 дней" },
	{ key: "month", label: "30 дней" },
];

const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number | null) => (n == null ? "—" : n.toFixed(2));
const pct = (n: number | null) => (n == null ? "—" : `${n}%`);
const int = (n: number) => Math.round(n).toLocaleString("ru-RU");
const hrs = (sec: number) => `${f1(sec / 3600)} ч`;

function ago(ts: string | null, now: number) {
	if (!ts) return "неизвестно";
	const m = Math.max(0, Math.round((now - Date.parse(ts)) / 60000));
	if (m < 1) return "только что";
	if (m < 60) return `${m} мин назад`;
	const h = Math.floor(m / 60);
	if (h < 24) return `${h} ч назад`;
	return `${Math.floor(h / 24)} д назад`;
}

function fmtDate(s: string | null) {
	if (!s) return "—";
	return new Date(s).toLocaleDateString("ru-RU");
}

function Dot({ online }: { online: boolean }) {
	return (
		<span
			className={`inline-block size-2 shrink-0 rounded-full ${online ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" : "bg-zinc-700"}`}
		/>
	);
}

function Tabs<T extends string>({
	items,
	active,
	onChange,
}: {
	items: { key: T; label: string }[];
	active: T;
	onChange: (k: T) => void;
}) {
	return (
		<div className="inline-flex max-w-full flex-wrap rounded-md border border-white/[0.07] bg-white/[0.02] p-0.5 text-xs">
			{items.map((it) => (
				<button
					type="button"
					key={it.key}
					onClick={() => onChange(it.key)}
					className={`rounded px-3 py-1 transition-colors ${it.key === active ? "bg-white/10 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}
				>
					{it.label}
				</button>
			))}
		</div>
	);
}

function Kpi({
	label,
	value,
	sub,
}: {
	label: string;
	value: string;
	sub?: string;
}) {
	return (
		<div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
			<p className="text-xs text-zinc-500">{label}</p>
			<p className="mt-1.5 text-2xl font-medium tabular-nums tracking-tight">
				{value}
			</p>
			{sub && <p className="mt-0.5 text-xs text-zinc-600">{sub}</p>}
		</div>
	);
}

function Mini({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className="text-[11px] text-zinc-500">{label}</p>
			<p className="mt-0.5 text-sm tabular-nums">{value}</p>
		</div>
	);
}

function Grid({ children }: { children: ReactNode }) {
	return <div className="grid grid-cols-3 gap-x-4 gap-y-3">{children}</div>;
}

function Section({
	title,
	open,
	children,
}: {
	title: string;
	open?: boolean;
	children: ReactNode;
}) {
	return (
		<details open={open} className="group mt-2 border-t border-white/[0.05]">
			<summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-xs text-zinc-400 hover:text-zinc-200">
				{title}
				<span className="text-zinc-600 transition-transform group-open:rotate-90">
					›
				</span>
			</summary>
			<div className="pb-1">{children}</div>
		</details>
	);
}

function BarList({
	items,
}: {
	items: { label: string; value: number; icon?: string }[];
}) {
	const rows = items
		.filter((i) => i.value > 0)
		.sort((a, b) => b.value - a.value);
	const max = Math.max(1, ...rows.map((r) => r.value));
	if (!rows.length) return <p className="text-xs text-zinc-600">Нет данных</p>;
	return (
		<div className="space-y-1.5">
			{rows.map((r) => (
				<div key={r.label} className="flex items-center gap-2 text-xs">
					{r.icon && (
						<img
							src={r.icon}
							alt=""
							className="size-4 shrink-0 rounded"
							onError={(e) =>
								((e.currentTarget as HTMLImageElement).style.display = "none")
							}
						/>
					)}
					<span className="w-28 shrink-0 truncate text-zinc-400">
						{r.label}
					</span>
					<div className="h-1.5 flex-1 rounded-full bg-white/[0.05]">
						<div
							className="h-full rounded-full bg-[#5e6ad2]"
							style={{ width: `${(r.value / max) * 100}%` }}
						/>
					</div>
					<span className="w-14 shrink-0 text-right tabular-nums text-zinc-300">
						{r.value >= 60 ? `${f1(r.value / 60)} ч` : `${r.value} мин`}
					</span>
				</div>
			))}
		</div>
	);
}

function AchBar({ items }: { items: AchievementStat[] }) {
	if (!items.length) return <p className="text-xs text-zinc-600">Нет данных</p>;
	return (
		<div className="space-y-2">
			{items.map((a) => (
				<div key={a.appid}>
					<div className="mb-1 flex items-center justify-between text-xs">
						<span className="truncate text-zinc-400">{a.name}</span>
						<span className="ml-2 shrink-0 tabular-nums text-zinc-500">
							{a.unlocked}/{a.total} · {a.pct}%
						</span>
					</div>
					<div className="h-1.5 w-full rounded-full bg-white/[0.05]">
						<div
							className="h-full rounded-full bg-emerald-500/70"
							style={{ width: `${a.pct}%` }}
						/>
					</div>
				</div>
			))}
		</div>
	);
}

function CS2Card({ s }: { s: CS2Stats }) {
	return (
		<Grid>
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="Смертей" value={int(s.deaths)} />
			<Mini label="K/D" value={f2(s.kd)} />
			<Mini label="Побед" value={int(s.wins)} />
			<Mini label="Матчей" value={int(s.matches)} />
			<Mini
				label="Винрейт"
				value={pct(s.winrate !== null ? Math.round(s.winrate * 100) : null)}
			/>
			<Mini label="MVP" value={int(s.mvps)} />
			<Mini label="Хедшоты" value={int(s.headshots)} />
			<Mini label="HS%" value={pct(s.hsPct)} />
			<Mini
				label="Точность"
				value={s.accuracy !== null ? `${s.accuracy}%` : "—"}
			/>
			<Mini label="Раундов" value={int(s.roundsPlayed)} />
			<Mini label="Время" value={hrs(s.timePlayed)} />
		</Grid>
	);
}

function Dota2Card({ s }: { s: Dota2Stats }) {
	return (
		<Grid>
			<Mini label="Побед" value={int(s.wins)} />
			<Mini label="Поражений" value={int(s.losses)} />
			<Mini
				label="Винрейт"
				value={pct(s.winrate !== null ? Math.round(s.winrate * 100) : null)}
			/>
		</Grid>
	);
}

function DeadlockCard({ s }: { s: DeadlockStats }) {
	return (
		<Grid>
			<Mini label="Побед" value={int(s.wins)} />
			<Mini label="Поражений" value={int(s.losses)} />
			<Mini label="Матчей" value={int(s.matches)} />
			<Mini
				label="Винрейт"
				value={pct(s.winrate !== null ? Math.round(s.winrate * 100) : null)}
			/>
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="Смертей" value={int(s.deaths)} />
			<Mini label="Помощи" value={int(s.assists)} />
			<Mini label="K/D" value={f2(s.kd)} />
		</Grid>
	);
}

function RustCard({ s }: { s: RustStats }) {
	return (
		<Grid>
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="Смертей" value={int(s.deaths)} />
			<Mini label="K/D" value={f2(s.kd)} />
			<Mini label="Хедшоты" value={int(s.headshots)} />
			<Mini label="Выстрелов" value={int(s.shotsFired)} />
			<Mini
				label="Точность"
				value={s.accuracy !== null ? `${s.accuracy}%` : "—"}
			/>
			<Mini label="Дерево (удары)" value={int(s.woodGathered)} />
			<Mini label="Руда (удары)" value={int(s.stoneGathered)} />
			<Mini label="Нокнуто" value={int(s.oreGathered)} />
			<Mini label="Время" value={hrs(s.timePlayed)} />
		</Grid>
	);
}

function TF2Card({ s }: { s: TF2Stats }) {
	return (
		<Grid>
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="Смертей" value={int(s.deaths)} />
			<Mini label="K/D" value={f2(s.kd)} />
			<Mini label="Помощи" value={int(s.assists)} />
			<Mini label="Побед" value={int(s.wins)} />
			<Mini label="Поражений" value={int(s.losses)} />
			<Mini
				label="Винрейт"
				value={pct(s.winrate !== null ? Math.round(s.winrate * 100) : null)}
			/>
			<Mini label="Хедшоты (снайпер)" value={int(s.headshots)} />
			<Mini label="Бекстабы (шпион)" value={int(s.backstabs)} />
			<Mini label="Время" value={hrs(s.playtimeSeconds)} />
		</Grid>
	);
}

function L4D2Card({ s }: { s: L4D2Stats }) {
	return (
		<Grid>
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="Хедшоты" value={int(s.headshotsCommon)} />
			<Mini label="Выстрелов" value={int(s.shotsFired)} />
			<Mini label="Кампаний" value={int(s.campaignsCompleted)} />
			<Mini label="Игр выжившим" value={int(s.survivorGamesPlayed)} />
		</Grid>
	);
}

function PUBGCard({ s }: { s: PUBGStats }) {
	return (
		<Grid>
			<Mini label="Побед" value={int(s.wins)} />
			<Mini label="Топ-10" value={int(s.top10s)} />
			<Mini label="Раундов" value={int(s.roundsPlayed)} />
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="K/D" value={f2(s.kd)} />
			<Mini label="Хедшоты" value={int(s.headshots)} />
			<Mini label="Дальний выстрел" value={`${s.longestKill} м`} />
		</Grid>
	);
}

function Payday2Card({ s }: { s: Payday2Stats }) {
	return (
		<Grid>
			<Mini label="Ограблений" value={int(s.heistsCompleted)} />
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="Выстрелов" value={int(s.shotsFired)} />
			<Mini label="Попаданий" value={int(s.bulletsHit)} />
			<Mini
				label="Точность"
				value={s.accuracy !== null ? `${s.accuracy}%` : "—"}
			/>
			<Mini label="Время" value={hrs(s.timePlayed)} />
		</Grid>
	);
}

function GModCard({ s }: { s: GarrysMod }) {
	return (
		<Grid>
			<Mini label="Время" value={hrs(s.timePlayed)} />
			<Mini label="Побед" value={int(s.wins)} />
			<Mini label="Поражений" value={int(s.losses)} />
			<Mini label="Убийств" value={int(s.kills)} />
			<Mini label="Смертей" value={int(s.deaths)} />
		</Grid>
	);
}

function ApexCard({ s }: { s: ApexStats }) {
	const topLegends = [...s.legends]
		.sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0))
		.slice(0, 5);
	const maxKills = Math.max(1, ...topLegends.map((l) => l.kills ?? 0));
	return (
		<>
			<Grid>
				<Mini label="Уровень" value={int(s.level)} />
				<Mini label="Убийств" value={s.kills != null ? int(s.kills) : "—"} />
				<Mini label="K/D" value={s.kd != null ? s.kd.toFixed(2) : "—"} />
				{s.rank && (
					<>
						<Mini
							label="Ранг"
							value={`${s.rank.rankName}${s.rank.rankDiv ? ` ${s.rank.rankDiv}` : ""}`}
						/>
						<Mini label="RP" value={int(s.rank.rankScore)} />
					</>
				)}
				{s.selectedLegend && <Mini label="Легенда" value={s.selectedLegend} />}
				{s.wins != null && <Mini label="Побед" value={int(s.wins)} />}
				{s.damage != null && <Mini label="Урон" value={int(s.damage)} />}
			</Grid>
			{topLegends.length > 0 && (
				<div className="mt-3">
					<p className="mb-1.5 text-[11px] text-zinc-500">
						Топ легенды · убийства
					</p>
					<div className="space-y-1.5">
						{topLegends.map((l) => (
							<div key={l.name} className="flex items-center gap-2 text-xs">
								<span className="w-24 shrink-0 truncate text-zinc-400">
									{l.name}
								</span>
								<div className="h-1.5 flex-1 rounded-full bg-white/[0.05]">
									<div
										className="h-full rounded-full bg-orange-500/70"
										style={{ width: `${((l.kills ?? 0) / maxKills) * 100}%` }}
									/>
								</div>
								<span className="w-12 shrink-0 text-right tabular-nums text-zinc-300">
									{l.kills != null ? int(l.kills) : "—"}
								</span>
							</div>
						))}
					</div>
				</div>
			)}
		</>
	);
}

function R6Card({ s }: { s: R6Stats }) {
	const seasons = [...s.rankedRecords].reverse().slice(0, 4);
	return (
		<>
			<Grid>
				<Mini label="Уровень" value={int(s.level)} />
				<Mini
					label="K/D"
					value={s.allTimeKd != null ? s.allTimeKd.toFixed(2) : "—"}
				/>
				<Mini label="HS%" value={`${s.hsPercent.toFixed(1)}%`} />
				<Mini label="Убийств" value={int(s.allTimeKills)} />
				<Mini label="Матчей" value={int(s.allTimeMatches)} />
				<Mini
					label="Винрейт"
					value={
						s.allTimeWr != null ? `${Math.round(s.allTimeWr * 100)}%` : "—"
					}
				/>
				{s.currentRank && (
					<>
						<Mini label="Ранг" value={s.currentRank.rank.replace(/-/g, " ")} />
						<Mini label="RP" value={int(s.currentRank.rankPoints)} />
					</>
				)}
				{s.currentSeasonRanked && (
					<>
						<Mini
							label="Матчей (сезон)"
							value={int(s.currentSeasonRanked.matches)}
						/>
						<Mini
							label="KD (сезон)"
							value={s.currentSeasonRanked.kd.toFixed(2)}
						/>
					</>
				)}
			</Grid>
			{seasons.length > 1 && (
				<div className="mt-3">
					<p className="mb-1.5 text-[11px] text-zinc-500">Ранги по сезонам</p>
					<div className="space-y-1 text-xs">
						{seasons.map((r) => (
							<div
								key={r.season}
								className="flex items-center justify-between gap-2"
							>
								<span className="text-zinc-500">
									{r.season.replace(/-/g, " ")}
								</span>
								<span className="tabular-nums text-zinc-300">
									{r.rank.replace(/-/g, " ")} · {int(r.rankPoints)} RP
								</span>
							</div>
						))}
					</div>
				</div>
			)}
		</>
	);
}

function OsuCard({ s }: { s: OsuStats }) {
	return (
		<Grid>
			<Mini
				label="Глобальный ранк"
				value={s.globalRank != null ? `#${int(s.globalRank)}` : "—"}
			/>
			<Mini
				label="Страновой ранк"
				value={s.countryRank != null ? `#${int(s.countryRank)}` : "—"}
			/>
			<Mini label="PP" value={s.pp != null ? `${int(s.pp)}pp` : "—"} />
			<Mini
				label="Точность"
				value={s.accuracy != null ? `${s.accuracy.toFixed(2)}%` : "—"}
			/>
			<Mini label="Уровень" value={int(s.level)} />
			<Mini label="Сыграно карт" value={int(s.playCount)} />
			<Mini
				label="Часов"
				value={s.playTime ? `${f1(s.playTime / 3600)} ч` : "—"}
			/>
			<Mini
				label="Макс. комбо"
				value={s.maxCombo != null ? int(s.maxCombo) : "—"}
			/>
			<Mini label="SS" value={int(s.rankSs + s.rankSsh)} />
			<Mini label="S" value={int(s.rankS + s.rankSh)} />
			<Mini label="A" value={int(s.rankA)} />
			<Mini label="Хитов всего" value={int(s.hitCount)} />
		</Grid>
	);
}

function BfCard({ stats }: { stats: BfStats[] }) {
	const BF_LABEL: Record<string, string> = {
		bf1: "Battlefield 1",
		bf4: "Battlefield 4",
		bfv: "Battlefield V",
		bf2042: "Battlefield 2042",
		bf6: "Battlefield 6",
	};
	return (
		<>
			{stats.map((s) => (
				<div key={s.game} className="mt-3 first:mt-0">
					<p className="mb-1.5 text-[11px] text-zinc-500">
						{BF_LABEL[s.game] ?? s.game}
					</p>
					<Grid>
						<Mini label="Убийств" value={int(s.kills)} />
						<Mini label="Смертей" value={int(s.deaths)} />
						<Mini label="K/D" value={f2(s.kd)} />
						<Mini label="Побед" value={int(s.wins)} />
						<Mini label="Поражений" value={int(s.losses)} />
						<Mini
							label="Винрейт"
							value={s.winPercent != null ? `${f1(s.winPercent)}%` : "—"}
						/>
						<Mini
							label="Часов"
							value={s.secondsPlayed ? `${f1(s.secondsPlayed / 3600)} ч` : "—"}
						/>
						<Mini
							label="Точность"
							value={s.accuracy != null ? `${f1(s.accuracy)}%` : "—"}
						/>
						<Mini
							label="HS%"
							value={s.headshotPct != null ? `${f1(s.headshotPct)}%` : "—"}
						/>
						<Mini label="Ранг" value={s.rankName || String(s.rank)} />
						<Mini label="Серия" value={int(s.highestKillStreak)} />
						<Mini label="Раундов" value={int(s.roundsPlayed)} />
					</Grid>
				</div>
			))}
		</>
	);
}

function Bone({ className }: { className: string }) {
	return (
		<div className={`animate-pulse rounded bg-white/[0.06] ${className}`} />
	);
}

function Skeleton() {
	return (
		<>
			<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
				<Bone className="h-7 w-48 rounded-md" />
				<Bone className="h-3 w-32" />
			</div>

			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{[0, 1, 2, 3].map((i) => (
					<div
						key={i}
						className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4"
					>
						<Bone className="h-3 w-20" />
						<Bone className="mt-3 h-7 w-24" />
						<Bone className="mt-2 h-3 w-28" />
					</div>
				))}
			</div>

			<Bone className="mt-8 h-10 w-full rounded-lg" />

			<div className="mb-3 mt-8 flex items-center justify-between">
				<Bone className="h-4 w-20" />
			</div>
			<div className="overflow-hidden rounded-lg border border-white/[0.07]">
				<div className="bg-white/[0.02] px-4 py-3">
					<Bone className="h-3 w-full" />
				</div>
				{[0, 1, 2, 3, 4].map((i) => (
					<div key={i} className="border-t border-white/[0.05] px-4 py-3">
						<div className="flex items-center gap-3">
							<Bone className="size-6 rounded-full" />
							<Bone className="h-4 flex-1" />
							<Bone className="h-4 w-16" />
							<Bone className="h-4 w-12" />
						</div>
					</div>
				))}
			</div>

			<Bone className="mb-3 mt-8 h-4 w-20" />
			<div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
				{[0, 1, 2, 3, 4, 5].map((i) => (
					<div
						key={i}
						className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4"
					>
						<div className="flex items-center gap-2">
							<Bone className="size-8 rounded-full" />
							<div className="flex-1 space-y-1.5">
								<Bone className="h-4 w-32" />
								<Bone className="h-3 w-20" />
							</div>
						</div>
						<div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
							{[0, 1, 2, 3, 4, 5].map((j) => (
								<div key={j}>
									<Bone className="h-3 w-12" />
									<Bone className="mt-1 h-4 w-16" />
								</div>
							))}
						</div>
						<div className="mt-4 flex h-8 items-end gap-1">
							{[70, 40, 90, 55, 80, 30, 65].map((h, j) => (
								<div
									key={j}
									className="flex-1 animate-pulse rounded bg-white/[0.06]"
									style={{ height: `${h}%` }}
								/>
							))}
						</div>
						<Bone className="mt-3 h-6 w-full rounded" />
					</div>
				))}
			</div>
		</>
	);
}

type LeaderDef = {
	label: string;
	get: (p: SteamPlayerView) => number | null;
	fmt: (n: number) => string;
	asc?: boolean;
};

const fHours = (n: number) => `${f1(n)} ч`;
const fInt = (n: number) => int(n);
const fPct = (n: number) => `${n}%`;
const fF2 = (n: number) => f2(n);

const gs = (p: SteamPlayerView): NonNullable<SteamPlayerView["gameStats"]> =>
	(p.gameStats ?? {
		cs2: null,
		dota2: null,
		deadlock: null,
		rust: null,
		tf2: null,
		l4d2: null,
		pubg: null,
		payday2: null,
		gmod: null,
		apex: null,
		r6: null,
	}) as NonNullable<SteamPlayerView["gameStats"]>;

const bfStat = (
	p: SteamPlayerView,
	game: string,
	get: (s: BfStats) => number | null | undefined,
): number | null => {
	const cache = p.bfCache as
		Record<string, BfStats> | BfStats[] | null | undefined;
	if (!cache) return null;
	const s = Array.isArray(cache)
		? cache.find((x) => x.game === game)
		: cache[game];
	if (!s) return null;
	return get(s) ?? null;
};

const LEADER_GROUPS: { title: string; items: LeaderDef[] }[] = [
	{
		title: "Активность",
		items: [
			{ label: "Часов всего", get: (p) => p.totalHours || null, fmt: fHours },
			{ label: "Игр в библиотеке", get: (p) => p.gameCount || null, fmt: fInt },
			{ label: "Уровень Steam", get: (p) => p.steamLevel, fmt: fInt },
			{ label: "Значков", get: (p) => p.badgeCount, fmt: fInt },
			{ label: "XP", get: (p) => p.totalXp, fmt: fInt },
			{
				label: "Часов за 2 нед.",
				get: (p) =>
					(p.recentGames ?? []).reduce((s, g) => s + g.hours, 0) || null,
				fmt: fHours,
			},
			{
				label: "Топ игра (ч)",
				get: (p) => (p.topGames ?? [])[0]?.hours || null,
				fmt: fHours,
			},
			{
				label: "Меньше всего часов",
				get: (p) => p.totalHours || null,
				fmt: fHours,
				asc: true,
			},
		],
	},
	{
		title: "CS2",
		items: [
			{ label: "K/D", get: (p) => gs(p).cs2?.kd ?? null, fmt: fF2 },
			{ label: "Убийств", get: (p) => gs(p).cs2?.kills ?? null, fmt: fInt },
			{ label: "Матчей", get: (p) => gs(p).cs2?.matches ?? null, fmt: fInt },
			{ label: "Побед", get: (p) => gs(p).cs2?.wins ?? null, fmt: fInt },
			{
				label: "Винрейт",
				get: (p) =>
					gs(p).cs2?.winrate != null
						? Math.round(gs(p).cs2!.winrate! * 100)
						: null,
				fmt: fPct,
			},
			{ label: "MVP", get: (p) => gs(p).cs2?.mvps ?? null, fmt: fInt },
			{ label: "HS%", get: (p) => gs(p).cs2?.hsPct ?? null, fmt: fPct },
			{
				label: "Точность",
				get: (p) => gs(p).cs2?.accuracy ?? null,
				fmt: (n) => `${n}%`,
			},
			{
				label: "Часов в CS2",
				get: (p) =>
					gs(p).cs2?.timePlayed ? gs(p).cs2!.timePlayed / 3600 : null,
				fmt: fHours,
			},
		],
	},
	{
		title: "Dota 2",
		items: [
			{ label: "Побед", get: (p) => gs(p).dota2?.wins ?? null, fmt: fInt },
			{
				label: "Поражений",
				get: (p) => gs(p).dota2?.losses ?? null,
				fmt: fInt,
			},
			{
				label: "Винрейт",
				get: (p) =>
					gs(p).dota2?.winrate != null
						? Math.round(gs(p).dota2!.winrate! * 100)
						: null,
				fmt: fPct,
			},
		],
	},
	{
		title: "Deadlock",
		items: [
			{ label: "K/D", get: (p) => gs(p).deadlock?.kd ?? null, fmt: fF2 },
			{
				label: "Убийств",
				get: (p) => gs(p).deadlock?.kills ?? null,
				fmt: fInt,
			},
			{
				label: "Матчей",
				get: (p) => gs(p).deadlock?.matches ?? null,
				fmt: fInt,
			},
			{
				label: "Винрейт",
				get: (p) =>
					gs(p).deadlock?.winrate != null
						? Math.round(gs(p).deadlock!.winrate! * 100)
						: null,
				fmt: fPct,
			},
		],
	},
	{
		title: "Rust",
		items: [
			{ label: "K/D", get: (p) => gs(p).rust?.kd ?? null, fmt: fF2 },
			{ label: "Убийств", get: (p) => gs(p).rust?.kills ?? null, fmt: fInt },
			{
				label: "Точность",
				get: (p) => gs(p).rust?.accuracy ?? null,
				fmt: (n) => `${n}%`,
			},
		],
	},
	{
		title: "TF2",
		items: [
			{ label: "K/D", get: (p) => gs(p).tf2?.kd ?? null, fmt: fF2 },
			{ label: "Убийств", get: (p) => gs(p).tf2?.kills ?? null, fmt: fInt },
			{
				label: "Винрейт",
				get: (p) =>
					gs(p).tf2?.winrate != null
						? Math.round(gs(p).tf2!.winrate! * 100)
						: null,
				fmt: fPct,
			},
		],
	},
	{
		title: "PUBG",
		items: [
			{ label: "Побед", get: (p) => gs(p).pubg?.wins ?? null, fmt: fInt },
			{ label: "K/D", get: (p) => gs(p).pubg?.kd ?? null, fmt: fF2 },
			{
				label: "Дальний выстрел",
				get: (p) => gs(p).pubg?.longestKill ?? null,
				fmt: (n) => `${n} м`,
			},
		],
	},
	{
		title: "Apex Legends",
		items: [
			{ label: "Убийств", get: (p) => gs(p).apex?.kills ?? null, fmt: fInt },
			{ label: "K/D", get: (p) => gs(p).apex?.kd ?? null, fmt: fF2 },
			{ label: "Побед", get: (p) => gs(p).apex?.wins ?? null, fmt: fInt },
			{ label: "Урон", get: (p) => gs(p).apex?.damage ?? null, fmt: fInt },
			{ label: "Уровень", get: (p) => gs(p).apex?.level ?? null, fmt: fInt },
			{
				label: "Ранг (RP)",
				get: (p) => gs(p).apex?.rank?.rankScore ?? null,
				fmt: fInt,
			},
		],
	},
	{
		title: "Rainbow Six Siege",
		items: [
			{ label: "K/D", get: (p) => gs(p).r6?.allTimeKd ?? null, fmt: fF2 },
			{
				label: "Убийств",
				get: (p) => gs(p).r6?.allTimeKills ?? null,
				fmt: fInt,
			},
			{
				label: "Матчей",
				get: (p) => gs(p).r6?.allTimeMatches ?? null,
				fmt: fInt,
			},
			{ label: "Уровень", get: (p) => gs(p).r6?.level ?? null, fmt: fInt },
			{
				label: "HS%",
				get: (p) => gs(p).r6?.hsPercent ?? null,
				fmt: (n) => `${n.toFixed(1)}%`,
			},
			{
				label: "Ранг (RP)",
				get: (p) => gs(p).r6?.currentRank?.rankPoints ?? null,
				fmt: fInt,
			},
			{
				label: "Винрейт",
				get: (p) =>
					gs(p).r6?.allTimeWr != null
						? Math.round(gs(p).r6!.allTimeWr! * 100)
						: null,
				fmt: fPct,
			},
		],
	},
	{
		title: "osu!",
		items: [
			{
				label: "PP",
				get: (p) => (p.osuCache as OsuStats | null)?.pp ?? null,
				fmt: (n) => `${int(n)}pp`,
			},
			{
				label: "Глобальный ранк",
				get: (p) => (p.osuCache as OsuStats | null)?.globalRank ?? null,
				fmt: (n) => `#${int(n)}`,
				asc: true,
			},
			{
				label: "Точность",
				get: (p) => (p.osuCache as OsuStats | null)?.accuracy ?? null,
				fmt: (n) => `${n.toFixed(2)}%`,
			},
			{
				label: "Сыграно карт",
				get: (p) => (p.osuCache as OsuStats | null)?.playCount ?? null,
				fmt: fInt,
			},
			{
				label: "Уровень",
				get: (p) => (p.osuCache as OsuStats | null)?.level ?? null,
				fmt: fInt,
			},
			{
				label: "SS",
				get: (p) => {
					const o = p.osuCache as OsuStats | null;
					return o ? o.rankSs + o.rankSsh : null;
				},
				fmt: fInt,
			},
		],
	},
	{
		title: "Battlefield",
		items: [
			{
				label: "BF1 · K/D",
				get: (p) => bfStat(p, "bf1", (s) => s.kd),
				fmt: fF2,
			},
			{
				label: "BF1 · Убийств",
				get: (p) => bfStat(p, "bf1", (s) => s.kills || null),
				fmt: fInt,
			},
			{
				label: "BF1 · Часов",
				get: (p) =>
					bfStat(p, "bf1", (s) =>
						s.secondsPlayed ? s.secondsPlayed / 3600 : null,
					),
				fmt: fHours,
			},
			{
				label: "BF1 · Винрейт",
				get: (p) => bfStat(p, "bf1", (s) => s.winPercent),
				fmt: (n) => `${f1(n)}%`,
			},
			{
				label: "BF4 · K/D",
				get: (p) => bfStat(p, "bf4", (s) => s.kd),
				fmt: fF2,
			},
			{
				label: "BF4 · Убийств",
				get: (p) => bfStat(p, "bf4", (s) => s.kills || null),
				fmt: fInt,
			},
			{
				label: "BF4 · Часов",
				get: (p) =>
					bfStat(p, "bf4", (s) =>
						s.secondsPlayed ? s.secondsPlayed / 3600 : null,
					),
				fmt: fHours,
			},
			{
				label: "BF4 · Винрейт",
				get: (p) => bfStat(p, "bf4", (s) => s.winPercent),
				fmt: (n) => `${f1(n)}%`,
			},
			{
				label: "BFV · K/D",
				get: (p) => bfStat(p, "bfv", (s) => s.kd),
				fmt: fF2,
			},
			{
				label: "BFV · Убийств",
				get: (p) => bfStat(p, "bfv", (s) => s.kills || null),
				fmt: fInt,
			},
			{
				label: "BF2042 · K/D",
				get: (p) => bfStat(p, "bf2042", (s) => s.kd),
				fmt: fF2,
			},
			{
				label: "BF2042 · Убийств",
				get: (p) => bfStat(p, "bf2042", (s) => s.kills || null),
				fmt: fInt,
			},
			{
				label: "BF6 · K/D",
				get: (p) => bfStat(p, "bf6", (s) => s.kd),
				fmt: fF2,
			},
			{
				label: "BF6 · Убийств",
				get: (p) => bfStat(p, "bf6", (s) => s.kills || null),
				fmt: fInt,
			},
			{
				label: "BF6 · Часов",
				get: (p) =>
					bfStat(p, "bf6", (s) =>
						s.secondsPlayed ? s.secondsPlayed / 3600 : null,
					),
				fmt: fHours,
			},
			{
				label: "BF6 · Винрейт",
				get: (p) => bfStat(p, "bf6", (s) => s.winPercent),
				fmt: (n) => `${f1(n)}%`,
			},
		],
	},
];

function Leaders({ players }: { players: SteamPlayerView[] }) {
	return (
		<div className="space-y-2">
			{LEADER_GROUPS.map((g) => (
				<details
					key={g.title}
					className="group rounded-xl border border-white/[0.07] bg-white/[0.01]"
				>
					<summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm text-zinc-300 [&::-webkit-details-marker]:hidden">
						<span>
							{g.title}
							<span className="ml-2 text-xs text-zinc-600">
								{g.items.length}
							</span>
						</span>
						<span className="text-xs text-zinc-600 transition-transform group-open:rotate-180">
							▾
						</span>
					</summary>
					<div className="grid grid-cols-2 gap-3 px-4 pb-4 pt-1 md:grid-cols-4">
						{g.items.map((l) => {
							const top = players
								.map((p) => ({ name: p.name, avatar: p.avatar, v: l.get(p) }))
								.filter(
									(x): x is { name: string; avatar: string; v: number } =>
										x.v != null,
								)
								.sort((a, b) => (l.asc ? a.v - b.v : b.v - a.v))
								.slice(0, 3);
							return (
								<div
									key={l.label}
									className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3"
								>
									<p className="text-[11px] text-zinc-500">{l.label}</p>
									{!top.length ? (
										<p className="mt-1 text-sm text-zinc-600">—</p>
									) : (
										top.map((x, i) => (
											<div
												key={x.name}
												className="mt-1 flex items-center justify-between gap-2 text-xs"
											>
												<div className="flex min-w-0 items-center gap-1.5">
													<img
														src={x.avatar}
														alt=""
														className="size-4 shrink-0 rounded-full"
														onError={(e) =>
															((
																e.currentTarget as HTMLImageElement
															).style.display = "none")
														}
													/>
													<span
														className={`truncate ${i === 0 ? "text-zinc-100" : "text-zinc-500"}`}
													>
														{i + 1}. {x.name}
													</span>
												</div>
												<span
													className={`shrink-0 tabular-nums ${i === 0 ? "text-zinc-300" : "text-zinc-600"}`}
												>
													{l.fmt(x.v)}
												</span>
											</div>
										))
									)}
								</div>
							);
						})}
					</div>
				</details>
			))}
		</div>
	);
}

function PlayerCard({
	p,
	period,
	now,
}: {
	p: SteamPlayerView;
	period: PeriodKey;
	now: number;
}) {
	const periods = p.periods ?? { day: 0, week: 0, month: 0 };
	const maxSnap = Math.max(1, ...(p.snapshots ?? []).map((s) => s.hours));
	const topGame = (p.topGames ?? [])[0];
	const recentTop = (p.recentGames ?? [])[0];
	const gs = p.gameStats ?? {};

	return (
		<section className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
			<div className="flex items-center justify-between gap-3">
				<div className="flex min-w-0 items-center gap-2">
					<div className="relative shrink-0">
						<img
							src={p.avatar}
							alt={p.name}
							className="size-8 rounded-full bg-white/[0.05]"
							onError={(e) =>
								((e.currentTarget as HTMLImageElement).style.display = "none")
							}
						/>
						<span className="absolute -bottom-0.5 -right-0.5">
							<Dot online={p.online} />
						</span>
					</div>
					<div className="min-w-0">
						<div className="flex items-center gap-1.5">
							<a
								href={p.profileUrl}
								target="_blank"
								rel="noopener noreferrer"
								className="truncate text-sm font-medium hover:text-zinc-300"
							>
								{p.name}
							</a>
							{p.steamLevel != null && (
								<span className="shrink-0 rounded bg-white/[0.06] px-1 py-0.5 text-[10px] text-zinc-500">
									Lv {p.steamLevel}
								</span>
							)}
							{(() => {
								const b = p.bans as import("@/lib/steam").SteamBans | null;
								if (!b || (!b.vacBanned && !b.gameBanned)) return null;
								return (
									<span className="shrink-0 rounded bg-red-500/20 px-1 py-0.5 text-[10px] text-red-400">
										VAC
									</span>
								);
							})()}
							<a
								href={`/steam/${p.steamid}`}
								className="shrink-0 text-[10px] text-zinc-600 hover:text-zinc-400"
							>
								профиль →
							</a>
						</div>
						{p.currentGame ? (
							<p className="truncate text-xs text-zinc-500"> {p.currentGame}</p>
						) : (
							<p className="text-xs text-zinc-600">
								{p.online ? "В сети" : ago(p.lastSeen, now)}
							</p>
						)}
					</div>
				</div>
				<span className="shrink-0 text-xs text-zinc-500">
					{p.online ? "активен" : ""}
				</span>
			</div>

			<div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
				<Mini label="Часов всего" value={`${int(p.totalHours)} ч`} />
				<Mini
					label={`Часов (${PERIODS.find((x) => x.key === period)?.label})`}
					value={`${f1(periods[period])} ч`}
				/>
				<Mini label="Игр в библиотеке" value={int(p.gameCount)} />
				<Mini label="Регистрация" value={fmtDate(p.accountAge)} />
				{p.badgeCount != null && (
					<Mini label="Значков" value={int(p.badgeCount)} />
				)}
				{p.totalXp != null && <Mini label="XP" value={int(p.totalXp)} />}
				{topGame && <Mini label="Топ игра" value={topGame.name} />}
				{topGame && (
					<Mini label="Топ игра, ч" value={`${f1(topGame.hours)} ч`} />
				)}
				{recentTop && <Mini label="За 2 нед." value={recentTop.name} />}
				{recentTop && (
					<Mini label="За 2 нед., ч" value={`${f1(recentTop.hours)} ч`} />
				)}
			</div>

			{(p.snapshots ?? []).length > 0 && (
				<>
					<div className="mt-4 flex h-8 items-end gap-1">
						{(p.snapshots ?? []).map((s) => (
							<div
								key={s.date}
								title={`${s.date}: ${s.hours} ч`}
								className="flex-1 rounded-[2px] bg-[#5e6ad2]"
								style={{
									height: `${Math.max(6, (s.hours / maxSnap) * 100)}%`,
									opacity: s.hours > 0 ? 1 : 0.15,
								}}
							/>
						))}
					</div>
					<div className="mt-1 flex gap-1">
						{(p.snapshots ?? []).map((s) => (
							<span
								key={s.date}
								className="flex-1 text-center text-[10px] text-zinc-600"
							>
								{s.date.slice(8)}
							</span>
						))}
					</div>
				</>
			)}

			<details className="group mt-3 border-t border-white/[0.05]">
				<summary className="flex cursor-pointer list-none items-center justify-between py-2 text-xs text-zinc-500 hover:text-zinc-300">
					Подробнее
					<span className="transition-transform group-open:rotate-90">›</span>
				</summary>

				<Section title="По периодам">
					<Grid>
						<Mini label="Сегодня" value={`${f1(periods.day)} ч`} />
						<Mini label="7 дней" value={`${f1(periods.week)} ч`} />
						<Mini label="30 дней" value={`${f1(periods.month)} ч`} />
					</Grid>
				</Section>

				{gs.cs2 && (
					<Section title="CS2 · статистика">
						<CS2Card s={gs.cs2} />
					</Section>
				)}
				{gs.dota2 && (
					<Section title="Dota 2 · статистика">
						<Dota2Card s={gs.dota2} />
					</Section>
				)}
				{gs.deadlock && (
					<Section title="Deadlock · статистика">
						<DeadlockCard s={gs.deadlock} />
					</Section>
				)}
				{gs.rust && (
					<Section title="Rust · статистика">
						<RustCard s={gs.rust} />
					</Section>
				)}
				{gs.tf2 && (
					<Section title="TF2 · статистика">
						<TF2Card s={gs.tf2} />
					</Section>
				)}
				{gs.l4d2 && (
					<Section title="Left 4 Dead 2 · статистика">
						<L4D2Card s={gs.l4d2} />
					</Section>
				)}
				{gs.pubg && (
					<Section title="PUBG · статистика">
						<PUBGCard s={gs.pubg} />
					</Section>
				)}
				{gs.payday2 && (
					<Section title="Payday 2 · статистика">
						<Payday2Card s={gs.payday2} />
					</Section>
				)}
				{gs.gmod && (
					<Section title="Garry's Mod · статистика">
						<GModCard s={gs.gmod} />
					</Section>
				)}
				{gs.apex && (
					<Section title="Apex Legends · статистика">
						<ApexCard s={gs.apex} />
					</Section>
				)}
				{gs.r6 && (
					<Section title="Rainbow Six Siege · статистика">
						<R6Card s={gs.r6} />
					</Section>
				)}
				{(() => {
					const cache = p.bfCache as
						Record<string, BfStats> | BfStats[] | null | undefined;
					if (!cache) return null;
					const list: BfStats[] = Array.isArray(cache)
						? cache
						: Object.values(cache);
					if (!list.length) return null;
					return (
						<Section title="Battlefield · статистика">
							<BfCard stats={list} />
						</Section>
					);
				})()}
				{(p.osuCache as OsuStats | null) && (
					<Section title="osu! · статистика">
						<OsuCard s={p.osuCache as OsuStats} />
					</Section>
				)}
				{(() => {
					const b = p.bans as import("@/lib/steam").SteamBans | null;
					if (!b || (!b.vacBanned && !b.gameBanned && !b.communityBanned))
						return null;
					return (
						<Section title="⚠ Баны">
							<div className="space-y-1 text-xs">
								{b.vacBanned && (
									<p className="text-red-400">
										VAC бан · {b.numberOfVacBans} ·{" "}
										{b.daysSinceLastBan != null
											? `${b.daysSinceLastBan} дн. назад`
											: ""}
									</p>
								)}
								{b.gameBanned && (
									<p className="text-orange-400">
										Game ban · {b.numberOfGameBans}
									</p>
								)}
								{b.communityBanned && (
									<p className="text-yellow-400">Community ban</p>
								)}
							</div>
						</Section>
					);
				})()}

				{p.achievements?.length > 0 && (
					<Section title="Достижения · топ игры">
						<AchBar items={p.achievements} />
					</Section>
				)}

				{(p.recentGames ?? []).length > 0 && (
					<Section title="За 2 недели">
						<BarList
							items={(p.recentGames ?? []).map((g) => ({
								label: g.name,
								value: Math.round(g.hours * 60),
								icon: g.icon,
							}))}
						/>
					</Section>
				)}

				{(p.topGames ?? []).length > 0 && (
					<Section title="Топ игры · всё время">
						<BarList
							items={(p.topGames ?? []).map((g) => ({
								label: g.name,
								value: Math.round(g.hours * 60),
								icon: g.icon,
							}))}
						/>
					</Section>
				)}
			</details>
		</section>
	);
}

function RatingTable({
	players,
	period,
}: {
	players: SteamPlayerView[];
	period: PeriodKey;
}) {
	const sorted = [...players].sort(
		(a, b) => (b.periods?.[period] ?? 0) - (a.periods?.[period] ?? 0),
	);
	return (
		<div className="overflow-x-auto rounded-lg border border-white/[0.07]">
			<table className="w-full text-sm">
				<thead className="bg-white/[0.02] text-xs text-zinc-500">
					<tr>
						<th className="w-10 py-2 pl-4 text-left font-normal">#</th>
						<th className="py-2 text-left font-normal">Игрок</th>
						<th className="py-2 pr-4 text-right font-normal">За период</th>
						<th className="py-2 pr-4 text-right font-normal">Всего</th>
						<th className="hidden py-2 pr-4 text-right font-normal md:table-cell">
							Уровень
						</th>
						<th className="hidden py-2 pr-4 text-right font-normal md:table-cell">
							Статус
						</th>
					</tr>
				</thead>
				<tbody>
					{sorted.map((p, i) => (
						<tr
							key={p.steamid ?? i}
							className="border-t border-white/[0.05] transition-colors hover:bg-white/[0.02]"
						>
							<td className="py-3 pl-4 text-zinc-600">{i + 1}</td>
							<td className="py-3">
								<div className="flex items-center gap-2">
									<img
										src={p.avatar}
										alt=""
										className="size-6 shrink-0 rounded-full bg-white/[0.05]"
										onError={(e) =>
											((e.currentTarget as HTMLImageElement).style.display =
												"none")
										}
									/>
									<Dot online={p.online} />
									<a
										href={p.profileUrl}
										target="_blank"
										rel="noopener noreferrer"
										className="hover:text-zinc-300"
									>
										{p.name}
									</a>
								</div>
							</td>
							<td className="py-3 pr-4 text-right tabular-nums text-zinc-300">
								{f1(p.periods?.[period] ?? 0)} ч
							</td>
							<td className="py-3 pr-4 text-right tabular-nums text-zinc-500">
								{int(p.totalHours)} ч
							</td>
							<td className="hidden py-3 pr-4 text-right text-zinc-500 md:table-cell">
								{p.steamLevel ?? "—"}
							</td>
							<td className="hidden py-3 pr-4 text-right text-xs text-zinc-500 md:table-cell">
								{p.currentGame ?? (p.online ? "В сети" : "Не в сети")}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export default function SteamClient() {
	const [players, setPlayers] = useState<SteamPlayerView[] | null>(null);
	const [builtAt, setBuiltAt] = useState<number | null>(null);
	const [period, setPeriod] = useState<PeriodKey>("week");
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<string[]>([]);
	const [now, setNow] = useState(() =>
		typeof window !== "undefined" ? Date.now() : 0,
	);

	useEffect(() => {
		const unsub = onSnapshot(doc(clientDb, "snapshots", "steam"), (snap) => {
			if (!snap.exists()) return;
			const data = snap.data();
			setPlayers((data.players as SteamPlayerView[]) ?? []);
			setBuiltAt(data.builtAt ?? null);
		});
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => {
			unsub();
			clearInterval(timer);
		};
	}, []);

	if (!players) return <Skeleton />;

	const online = players.filter((p) => p.online).length;
	const inGame = players.filter((p) => p.currentGame).length;
	const totalPeriodHours = players.reduce(
		(s, p) => s + (p.periods?.[period] ?? 0),
		0,
	);
	const totalAllTime = players.reduce((s, p) => s + p.totalHours, 0);

	const sorted = [...players].sort(
		(a, b) =>
			Number(b.online) - Number(a.online) || b.totalHours - a.totalHours,
	);

	const suggestions = query.trim()
		? sorted.filter(
				(p) =>
					p.name.toLowerCase().includes(query.toLowerCase()) &&
					!selected.includes(p.steamid ?? p.name),
			)
		: [];

	const filtered =
		selected.length > 0
			? sorted.filter(
					(p) => selected.includes(p.steamid) || selected.includes(p.name),
				)
			: sorted;

	const toggleSelect = (steamid: string) => {
		setSelected((prev) =>
			prev.includes(steamid)
				? prev.filter((id) => id !== steamid)
				: [...prev, steamid],
		);
		setQuery("");
	};

	return (
		<>
			<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
				<Tabs items={PERIODS} active={period} onChange={setPeriod} />
				{builtAt && (
					<p className="text-xs text-zinc-600">
						Обновлено {ago(new Date(builtAt).toISOString(), now)}
					</p>
				)}
			</div>

			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				<Kpi
					label="Часов за период"
					value={f1(totalPeriodHours)}
					sub={PERIODS.find((p) => p.key === period)?.label}
				/>
				<Kpi
					label="Онлайн"
					value={String(online)}
					sub={`из ${players.length} игроков`}
				/>
				<Kpi
					label="В игре сейчас"
					value={String(inGame)}
					sub={players.find((p) => p.currentGame)?.currentGame ?? undefined}
				/>
				<Kpi label="Всего часов" value={int(totalAllTime)} sub="за всё время" />
			</div>

			<details className="group mt-8 rounded-lg border border-white/[0.07] bg-white/[0.02] px-4">
				<summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm font-medium text-zinc-300">
					Лидеры · за всё время
					<span className="text-zinc-600 transition-transform group-open:rotate-90">
						›
					</span>
				</summary>
				<div className="pb-4">
					<Leaders players={players} />
				</div>
			</details>

			<div className="mb-3 mt-8 flex items-center justify-between">
				<h2 className="text-sm font-medium text-zinc-300">Рейтинг</h2>
			</div>
			<RatingTable players={filtered} period={period} />

			<div className="mt-8">
				<div className="relative">
					<div className="flex min-h-[38px] flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-1.5 transition-colors focus-within:border-white/[0.15]">
						<svg
							width="14"
							height="14"
							viewBox="0 0 16 16"
							fill="currentColor"
							className="shrink-0 text-zinc-600"
							aria-hidden
						>
							<path d="M6.5 1a5.5 5.5 0 1 0 3.613 9.72l2.853 2.854a.75.75 0 0 0 1.061-1.06L11.173 9.66A5.5 5.5 0 0 0 6.5 1ZM2.5 6.5a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z" />
						</svg>
						{selected.map((id) => {
							const p = players.find((x) => (x.steamid ?? x.name) === id);
							if (!p) return null;
							return (
								<span
									key={id}
									className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.06] pl-1.5 pr-1 py-0.5 text-xs text-zinc-200"
								>
									<img
										src={p.avatar}
										alt=""
										className="size-4 rounded-full"
										onError={(e) =>
											((e.currentTarget as HTMLImageElement).style.display =
												"none")
										}
									/>
									{p.name}
									<button
										type="button"
										onClick={() => toggleSelect(id)}
										className="ml-0.5 flex size-4 items-center justify-center rounded text-zinc-500 hover:text-zinc-200 transition-colors"
									>
										<svg
											width="8"
											height="8"
											viewBox="0 0 8 8"
											fill="currentColor"
										>
											<path
												d="M1 1l6 6M7 1L1 7"
												stroke="currentColor"
												strokeWidth="1.5"
												strokeLinecap="round"
												fill="none"
											/>
										</svg>
									</button>
								</span>
							);
						})}
						<input
							type="text"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder={
								selected.length === 0 ? "Поиск игрока…" : "Добавить…"
							}
							className="min-w-[120px] flex-1 bg-transparent text-sm text-zinc-200 outline-none placeholder:text-zinc-600"
						/>
						{(query || selected.length > 0) && (
							<button
								type="button"
								onClick={() => {
									setQuery("");
									setSelected([]);
								}}
								className="shrink-0 text-zinc-600 hover:text-zinc-300 transition-colors"
							>
								<svg width="14" height="14" viewBox="0 0 14 14" fill="none">
									<path
										d="M2 2l10 10M12 2L2 12"
										stroke="currentColor"
										strokeWidth="1.5"
										strokeLinecap="round"
									/>
								</svg>
							</button>
						)}
					</div>

					{suggestions.length > 0 && (
						<div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-white/[0.1] bg-[#1a1a1c] shadow-xl">
							{suggestions.map((p, i) => (
								<button
									key={p.steamid ?? i}
									type="button"
									onClick={() => toggleSelect(p.steamid ?? p.name)}
									className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-white/[0.05]"
								>
									<img
										src={p.avatar}
										alt=""
										className="size-6 shrink-0 rounded-full"
										onError={(e) =>
											((e.currentTarget as HTMLImageElement).style.display =
												"none")
										}
									/>
									<span className="flex-1 truncate text-zinc-200">
										{p.name}
									</span>
									<Dot online={p.online} />
									<span className="text-xs text-zinc-600">
										{int(p.totalHours)} ч
									</span>
								</button>
							))}
						</div>
					)}
				</div>

				{selected.length > 0 && (
					<p className="mt-2 text-xs text-zinc-600">
						{selected.length} из {players.length} ·{" "}
						<button
							type="button"
							onClick={() => setSelected([])}
							className="hover:text-zinc-400 transition-colors"
						>
							сбросить
						</button>
					</p>
				)}
			</div>

			<h2 className="mb-3 mt-6 text-sm font-medium text-zinc-300">Игроки</h2>
			<div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
				{[0, 1, 2].map((col) => (
					<div key={col} className="flex flex-col gap-4">
						{filtered
							.filter((_, i) => i % 3 === col)
							.map((p, i) => (
								<PlayerCard
									key={p.steamid ?? `col${col}-${i}`}
									p={p}
									period={period}
									now={now}
								/>
							))}
					</div>
				))}
			</div>
		</>
	);
}
