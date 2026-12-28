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
	SteamBans,
	SteamPlayerView,
	TF2Stats,
} from "@/lib/steam";
import { doc, onSnapshot } from "firebase/firestore";
import Link from "next/link";
import { useEffect, useState } from "react";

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

function Card({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-5">
			<h3 className="mb-4 text-sm font-medium text-zinc-300">{title}</h3>
			{children}
		</div>
	);
}

function StatRow({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-center justify-between gap-4 border-t border-white/[0.04] py-2 first:border-0 first:pt-0">
			<span className="text-sm text-zinc-500">{label}</span>
			<span className="text-sm tabular-nums text-zinc-200">{value}</span>
		</div>
	);
}

function AchBar({ items }: { items: AchievementStat[] }) {
	if (!items.length) return null;
	return (
		<div className="space-y-3">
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

function BarList({
	items,
}: {
	items: { label: string; value: number; icon?: string }[];
}) {
	const rows = items
		.filter((i) => i.value > 0)
		.sort((a, b) => b.value - a.value);
	const max = Math.max(1, ...rows.map((r) => r.value));
	if (!rows.length) return null;
	return (
		<div className="space-y-2">
			{rows.map((r) => (
				<div key={r.label} className="flex items-center gap-2 text-sm">
					{r.icon && (
						<img
							src={r.icon}
							alt=""
							className="size-5 shrink-0 rounded"
							onError={(e) =>
								((e.currentTarget as HTMLImageElement).style.display = "none")
							}
						/>
					)}
					<span className="w-36 shrink-0 truncate text-zinc-400">
						{r.label}
					</span>
					<div className="h-1.5 flex-1 rounded-full bg-white/[0.05]">
						<div
							className="h-full rounded-full bg-[#5e6ad2]"
							style={{ width: `${(r.value / max) * 100}%` }}
						/>
					</div>
					<span className="w-16 shrink-0 text-right tabular-nums text-zinc-300">
						{r.value >= 60 ? `${f1(r.value / 60)} ч` : `${r.value} мин`}
					</span>
				</div>
			))}
		</div>
	);
}

function CS2Section({ s }: { s: CS2Stats }) {
	return (
		<Card title="CS2">
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="Смертей" value={int(s.deaths)} />
			<StatRow label="K/D" value={f2(s.kd)} />
			<StatRow label="Побед" value={int(s.wins)} />
			<StatRow label="Матчей" value={int(s.matches)} />
			<StatRow
				label="Винрейт"
				value={pct(s.winrate !== null ? Math.round(s.winrate * 100) : null)}
			/>
			<StatRow label="MVP" value={int(s.mvps)} />
			<StatRow label="Хедшоты" value={int(s.headshots)} />
			<StatRow label="HS%" value={pct(s.hsPct)} />
			<StatRow
				label="Точность"
				value={s.accuracy !== null ? `${s.accuracy}%` : "—"}
			/>
			<StatRow label="Раундов" value={int(s.roundsPlayed)} />
			<StatRow label="Время" value={hrs(s.timePlayed)} />
			<StatRow label="Урон нанесён" value={int(s.damageDealt)} />
		</Card>
	);
}

function Dota2Section({ s }: { s: Dota2Stats }) {
	return (
		<Card title="Dota 2">
			<StatRow label="Побед" value={int(s.wins)} />
			<StatRow label="Поражений" value={int(s.losses)} />
			<StatRow
				label="Винрейт"
				value={pct(s.winrate !== null ? Math.round(s.winrate * 100) : null)}
			/>
		</Card>
	);
}

function DeadlockSection({ s }: { s: DeadlockStats }) {
	return (
		<Card title="Deadlock">
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="Смертей" value={int(s.deaths)} />
			<StatRow label="K/D" value={f2(s.kd)} />
			<StatRow label="Помощей" value={int(s.assists)} />
			<StatRow label="Побед" value={int(s.wins)} />
			<StatRow label="Поражений" value={int(s.losses)} />
			<StatRow label="Матчей" value={int(s.matches)} />
			<StatRow
				label="Винрейт"
				value={pct(s.winrate !== null ? Math.round(s.winrate * 100) : null)}
			/>
		</Card>
	);
}

function RustSection({ s }: { s: RustStats }) {
	return (
		<Card title="Rust">
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="Смертей" value={int(s.deaths)} />
			<StatRow label="K/D" value={f2(s.kd)} />
			<StatRow label="Хедшоты" value={int(s.headshots)} />
			<StatRow label="Выстрелов" value={int(s.shotsFired)} />
			<StatRow
				label="Точность"
				value={s.accuracy !== null ? `${s.accuracy}%` : "—"}
			/>
			<StatRow label="Время" value={hrs(s.timePlayed)} />
		</Card>
	);
}

function TF2Section({ s }: { s: TF2Stats }) {
	return (
		<Card title="Team Fortress 2">
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="Смертей" value={int(s.deaths)} />
			<StatRow label="K/D" value={f2(s.kd)} />
			<StatRow label="Помощей" value={int(s.assists)} />
			<StatRow label="Хедшоты" value={int(s.headshots)} />
			<StatRow label="Бекстабы" value={int(s.backstabs)} />
			<StatRow label="Время" value={hrs(s.playtimeSeconds)} />
		</Card>
	);
}

function L4D2Section({ s }: { s: L4D2Stats }) {
	return (
		<Card title="Left 4 Dead 2">
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="Хедшоты" value={int(s.headshotsCommon)} />
			<StatRow label="Выстрелов" value={int(s.shotsFired)} />
			<StatRow label="Кампаний" value={int(s.campaignsCompleted)} />
			<StatRow label="Игр выжившим" value={int(s.survivorGamesPlayed)} />
		</Card>
	);
}

function PUBGSection({ s }: { s: PUBGStats }) {
	return (
		<Card title="PUBG">
			<StatRow label="Побед" value={int(s.wins)} />
			<StatRow label="Топ-10" value={int(s.top10s)} />
			<StatRow label="Раундов" value={int(s.roundsPlayed)} />
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="K/D" value={f2(s.kd)} />
			<StatRow label="Хедшоты" value={int(s.headshots)} />
			<StatRow label="Дальний выстрел" value={`${s.longestKill} м`} />
		</Card>
	);
}

function Payday2Section({ s }: { s: Payday2Stats }) {
	return (
		<Card title="Payday 2">
			<StatRow label="Ограблений" value={int(s.heistsCompleted)} />
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="Выстрелов" value={int(s.shotsFired)} />
			<StatRow
				label="Точность"
				value={s.accuracy !== null ? `${s.accuracy}%` : "—"}
			/>
		</Card>
	);
}

function GModSection({ s }: { s: GarrysMod }) {
	return (
		<Card title="Garry's Mod">
			<StatRow label="Время" value={hrs(s.timePlayed)} />
			<StatRow label="Убийств" value={int(s.kills)} />
			<StatRow label="Смертей" value={int(s.deaths)} />
		</Card>
	);
}

function ApexSection({ s }: { s: ApexStats }) {
	const topLegends = [...s.legends]
		.sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0))
		.slice(0, 5);
	const maxKills = Math.max(1, ...topLegends.map((l) => l.kills ?? 0));
	return (
		<Card title="Apex Legends">
			<StatRow label="Уровень" value={int(s.level)} />
			{s.kills != null && <StatRow label="Убийств" value={int(s.kills)} />}
			{s.kd != null && <StatRow label="K/D" value={s.kd.toFixed(2)} />}
			{s.wins != null && <StatRow label="Побед" value={int(s.wins)} />}
			{s.damage != null && <StatRow label="Урон" value={int(s.damage)} />}
			{s.rank && (
				<StatRow
					label="Ранг"
					value={`${s.rank.rankName}${s.rank.rankDiv ? ` ${s.rank.rankDiv}` : ""}`}
				/>
			)}
			{s.rank && <StatRow label="RP" value={int(s.rank.rankScore)} />}
			{s.selectedLegend && (
				<StatRow label="Текущая легенда" value={s.selectedLegend} />
			)}
			{topLegends.length > 0 && (
				<div className="mt-4">
					<p className="mb-2 text-xs text-zinc-500">Топ легенды · убийства</p>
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
		</Card>
	);
}

function R6Section({ s }: { s: R6Stats }) {
	const seasons = [...s.rankedRecords].reverse().slice(0, 6);
	return (
		<Card title="Rainbow Six Siege">
			<StatRow label="Уровень" value={int(s.level)} />
			<StatRow
				label="K/D"
				value={s.allTimeKd != null ? s.allTimeKd.toFixed(2) : "—"}
			/>
			<StatRow label="HS%" value={`${s.hsPercent.toFixed(1)}%`} />
			<StatRow label="Убийств" value={int(s.allTimeKills)} />
			<StatRow label="Матчей" value={int(s.allTimeMatches)} />
			<StatRow
				label="Винрейт"
				value={s.allTimeWr != null ? `${Math.round(s.allTimeWr * 100)}%` : "—"}
			/>
			{s.currentRank && (
				<StatRow label="Ранг" value={s.currentRank.rank.replace(/-/g, " ")} />
			)}
			{s.currentRank && (
				<StatRow label="RP" value={int(s.currentRank.rankPoints)} />
			)}
			{seasons.length > 0 && (
				<div className="mt-4">
					<p className="mb-2 text-xs text-zinc-500">История рангов</p>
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
		</Card>
	);
}

function OsuSection({ s }: { s: OsuStats }) {
	return (
		<Card title="osu!">
			<StatRow
				label="Глобальный ранк"
				value={s.globalRank != null ? `#${int(s.globalRank)}` : "—"}
			/>
			<StatRow
				label="Страновой ранк"
				value={s.countryRank != null ? `#${int(s.countryRank)}` : "—"}
			/>
			<StatRow label="PP" value={s.pp != null ? `${int(s.pp)}pp` : "—"} />
			<StatRow
				label="Точность"
				value={s.accuracy != null ? `${s.accuracy.toFixed(2)}%` : "—"}
			/>
			<StatRow label="Уровень" value={int(s.level)} />
			<StatRow label="Сыграно карт" value={int(s.playCount)} />
			<StatRow
				label="Часов"
				value={s.playTime ? `${f1(s.playTime / 3600)} ч` : "—"}
			/>
			<StatRow
				label="Макс. комбо"
				value={s.maxCombo != null ? int(s.maxCombo) : "—"}
			/>
			<StatRow label="SS" value={int(s.rankSs + s.rankSsh)} />
			<StatRow label="S" value={int(s.rankS + s.rankSh)} />
			<StatRow label="A" value={int(s.rankA)} />
		</Card>
	);
}

const BF_LABEL: Record<string, string> = {
	bf1: "Battlefield 1",
	bf4: "Battlefield 4",
	bfv: "Battlefield V",
	bf2042: "Battlefield 2042",
	bf6: "Battlefield 6",
};

function BfSection({ stats }: { stats: BfStats[] }) {
	return (
		<>
			{stats.map((s) => (
				<Card key={s.game} title={BF_LABEL[s.game] ?? s.game}>
					<StatRow label="Убийств" value={int(s.kills)} />
					<StatRow label="Смертей" value={int(s.deaths)} />
					<StatRow label="K/D" value={f2(s.kd)} />
					<StatRow label="Побед" value={int(s.wins)} />
					<StatRow label="Поражений" value={int(s.losses)} />
					<StatRow
						label="Винрейт"
						value={s.winPercent != null ? `${f1(s.winPercent)}%` : "—"}
					/>
					<StatRow
						label="Часов"
						value={s.secondsPlayed ? `${f1(s.secondsPlayed / 3600)} ч` : "—"}
					/>
					<StatRow
						label="Точность"
						value={s.accuracy != null ? `${f1(s.accuracy)}%` : "—"}
					/>
					<StatRow
						label="HS%"
						value={s.headshotPct != null ? `${f1(s.headshotPct)}%` : "—"}
					/>
					<StatRow label="Ранг" value={s.rankName || String(s.rank)} />
					<StatRow label="Серия убийств" value={int(s.highestKillStreak)} />
					<StatRow label="Раундов" value={int(s.roundsPlayed)} />
					<StatRow label="Возрождений" value={int(s.revives)} />
					<StatRow label="Помощей" value={int(s.killAssists)} />
				</Card>
			))}
		</>
	);
}

function Skeleton() {
	return (
		<div className="animate-pulse space-y-6">
			<div className="flex items-center gap-4">
				<div className="size-20 rounded-full bg-white/[0.06]" />
				<div className="space-y-2">
					<div className="h-6 w-48 rounded bg-white/[0.06]" />
					<div className="h-4 w-32 rounded bg-white/[0.06]" />
				</div>
			</div>
			<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
				{[0, 1, 2, 3].map((i) => (
					<div key={i} className="h-20 rounded-xl bg-white/[0.06]" />
				))}
			</div>
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
				{[0, 1, 2, 3, 4, 5].map((i) => (
					<div key={i} className="h-48 rounded-xl bg-white/[0.06]" />
				))}
			</div>
		</div>
	);
}

export default function ProfileClient({ steamid }: { steamid: string }) {
	const [player, setPlayer] = useState<SteamPlayerView | null>(null);
	const [notFound, setNotFound] = useState(false);
	const [now, setNow] = useState(() =>
		typeof window !== "undefined" ? Date.now() : 0,
	);

	useEffect(() => {
		const unsub = onSnapshot(doc(clientDb, "snapshots", "steam"), (snap) => {
			if (!snap.exists()) return;
			const players = (snap.data().players as SteamPlayerView[]) ?? [];
			const p = players.find((x) => x.steamid === steamid);
			if (p) setPlayer(p);
			else setNotFound(true);
		});
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => {
			unsub();
			clearInterval(timer);
		};
	}, [steamid]);

	if (notFound)
		return (
			<div className="mt-20 text-center text-zinc-500">
				Игрок не найден.{" "}
				<Link href="/steam" className="text-zinc-300 hover:underline">
					Назад
				</Link>
			</div>
		);
	if (!player) return <Skeleton />;

	const p = player;
	const gs = p.gameStats ?? {};
	const bfList = (() => {
		const c = p.bfCache as
			Record<string, BfStats> | BfStats[] | null | undefined;
		if (!c) return [];
		return Array.isArray(c) ? c : Object.values(c);
	})();
	const osu = p.osuCache as OsuStats | null;
	const bans = p.bans as SteamBans | null;

	return (
		<>
			<Link
				href="/steam"
				className="mb-6 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-300"
			>
				<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
					<path d="M9.78 4.22a.75.75 0 0 1 0 1.06L7.06 8l2.72 2.72a.75.75 0 1 1-1.06 1.06L5.47 8.53a.75.75 0 0 1 0-1.06l3.25-3.25a.75.75 0 0 1 1.06 0Z" />
				</svg>
				Все игроки
			</Link>

			<div className="mb-8 flex items-center gap-4">
				<div className="relative shrink-0">
					<img
						src={p.avatar}
						alt={p.name}
						className="size-20 rounded-full bg-white/[0.05]"
						onError={(e) =>
							((e.currentTarget as HTMLImageElement).style.display = "none")
						}
					/>
					<span className="absolute bottom-0.5 right-0.5">
						<Dot online={p.online} />
					</span>
				</div>
				<div>
					<div className="flex items-center gap-2">
						<a
							href={p.profileUrl}
							target="_blank"
							rel="noopener noreferrer"
							className="text-xl font-semibold hover:text-zinc-300"
						>
							{p.name}
						</a>
						{p.steamLevel != null && (
							<span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs text-zinc-500">
								Lv {p.steamLevel}
							</span>
						)}
						{bans?.vacBanned && (
							<span className="rounded bg-red-500/20 px-1.5 py-0.5 text-xs text-red-400">
								VAC
							</span>
						)}
						{bans?.gameBanned && (
							<span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-xs text-orange-400">
								Game Ban
							</span>
						)}
					</div>
					<p className="mt-1 text-sm text-zinc-500">
						{p.currentGame
							? `Играет в ${p.currentGame}`
							: p.online
								? "В сети"
								: `Был ${ago(p.lastSeen, now)}`}
					</p>
					<p className="text-xs text-zinc-600">
						Регистрация {fmtDate(p.accountAge)} · {int(p.gameCount)} игр
					</p>
				</div>
			</div>

			<div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
				<div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
					<p className="text-xs text-zinc-500">Часов всего</p>
					<p className="mt-1.5 text-2xl font-medium tabular-nums">
						{int(p.totalHours)}
					</p>
				</div>
				<div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
					<p className="text-xs text-zinc-500">Сегодня</p>
					<p className="mt-1.5 text-2xl font-medium tabular-nums">
						{f1(p.periods?.day ?? 0)} ч
					</p>
				</div>
				<div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
					<p className="text-xs text-zinc-500">7 дней</p>
					<p className="mt-1.5 text-2xl font-medium tabular-nums">
						{f1(p.periods?.week ?? 0)} ч
					</p>
				</div>
				<div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
					<p className="text-xs text-zinc-500">30 дней</p>
					<p className="mt-1.5 text-2xl font-medium tabular-nums">
						{f1(p.periods?.month ?? 0)} ч
					</p>
				</div>
			</div>

			{(p.snapshots ?? []).length > 0 && (
				<div className="mb-8 rounded-xl border border-white/[0.07] bg-white/[0.02] p-5">
					<p className="mb-3 text-sm font-medium text-zinc-300">
						Активность за 7 дней
					</p>
					{(() => {
						const snaps = p.snapshots ?? [];
						const max = Math.max(1, ...snaps.map((x) => x.hours));
						return (
							<>
								<div className="flex h-16 items-end gap-1">
									{snaps.map((s) => (
										<div
											key={s.date}
											title={`${s.date}: ${s.hours} ч`}
											className="flex-1 rounded-[2px] bg-[#5e6ad2]"
											style={{
												height: `${Math.max(4, (s.hours / max) * 100)}%`,
												opacity: s.hours > 0 ? 1 : 0.15,
											}}
										/>
									))}
								</div>
								<div className="mt-1 flex gap-1">
									{snaps.map((s) => (
										<span key={s.date} className="flex-1 text-center text-[10px] text-zinc-600">{s.date.slice(8)}</span>
									))}
								</div>
							</>
						);
					})()}
				</div>
			)}

			{(p.topGames ?? []).length > 0 && (
				<div className="mb-8 rounded-xl border border-white/[0.07] bg-white/[0.02] p-5">
					<p className="mb-4 text-sm font-medium text-zinc-300">
						Топ игры · всё время
					</p>
					<BarList
						items={(p.topGames ?? []).map((g) => ({
							label: g.name,
							value: Math.round(g.hours * 60),
							icon: g.icon,
						}))}
					/>
				</div>
			)}

			{(p.recentGames ?? []).length > 0 && (
				<div className="mb-8 rounded-xl border border-white/[0.07] bg-white/[0.02] p-5">
					<p className="mb-4 text-sm font-medium text-zinc-300">За 2 недели</p>
					<BarList
						items={(p.recentGames ?? []).map((g) => ({
							label: g.name,
							value: Math.round(g.hours * 60),
							icon: g.icon,
						}))}
					/>
				</div>
			)}

			{(p.achievements ?? []).length > 0 && (
				<div className="mb-8 rounded-xl border border-white/[0.07] bg-white/[0.02] p-5">
					<p className="mb-4 text-sm font-medium text-zinc-300">Достижения</p>
					<AchBar items={p.achievements} />
				</div>
			)}

			<h2 className="mb-4 text-sm font-medium text-zinc-300">
				Статистика по играм
			</h2>
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
				{gs.cs2 && <CS2Section s={gs.cs2} />}
				{gs.deadlock && <DeadlockSection s={gs.deadlock} />}
				{gs.dota2 && <Dota2Section s={gs.dota2} />}
				{gs.rust && <RustSection s={gs.rust} />}
				{gs.tf2 && <TF2Section s={gs.tf2} />}
				{gs.l4d2 && <L4D2Section s={gs.l4d2} />}
				{gs.pubg && <PUBGSection s={gs.pubg} />}
				{gs.payday2 && <Payday2Section s={gs.payday2} />}
				{gs.gmod && <GModSection s={gs.gmod} />}
				{gs.apex && <ApexSection s={gs.apex} />}
				{gs.r6 && <R6Section s={gs.r6} />}
				{osu && <OsuSection s={osu} />}
				{bfList.length > 0 && <BfSection stats={bfList} />}
			</div>

			{bans && (bans.vacBanned || bans.gameBanned || bans.communityBanned) && (
				<div className="mt-6 rounded-xl border border-red-500/20 bg-red-500/5 p-5">
					<h3 className="mb-3 text-sm font-medium text-red-400">⚠ Баны</h3>
					{bans.vacBanned && (
						<p className="text-sm text-red-400">
							VAC бан · {bans.numberOfVacBans} ·{" "}
							{bans.daysSinceLastBan != null
								? `${bans.daysSinceLastBan} дн. назад`
								: ""}
						</p>
					)}
					{bans.gameBanned && (
						<p className="text-sm text-orange-400">
							Game ban · {bans.numberOfGameBans}
						</p>
					)}
					{bans.communityBanned && (
						<p className="text-sm text-yellow-400">Community ban</p>
					)}
				</div>
			)}
		</>
	);
}
