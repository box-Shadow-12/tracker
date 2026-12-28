import { db } from "@/lib/firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import type { GearValuation } from "@/lib/stalcraft-sessions";

export type Totals = Record<string, number>;
export type PeriodKey = "day" | "week" | "month";

export type ClanView = {
	name: string;
	tag: string | null;
	level: number | null;
	members: number | null;
	rank: string | null;
	joinTime: string | null;
};

export type PlayerView = {
	name: string;
	alliance: string | null;
	status: string | null;
	statusRaw: string | null;
	clan: ClanView | null;
	lastLogin: string | null;
	updatedAt: string | null;
	lastChangeAt: string | null;
	regAt: string | null;
	life: Totals;
	periods: Record<PeriodKey, Totals>;
	days: { date: string; hours: number }[];
	gear: GearValuation | null;
	lastSessionAt: string | null;
};

export const MSK = 3 * 3600 * 1000;
export const DAY = 86400 * 1000;

const iso = (v: unknown) =>
	v instanceof Timestamp ? v.toDate().toISOString() : null;
export const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function add(target: Totals, delta: Totals) {
	for (const k in delta) target[k] = (target[k] ?? 0) + delta[k];
}

function cleanStatus(s: string | null) {
	if (!s) return null;
	const t = s
		.replace(/§(#[0-9a-f]{6}|[0-9a-fk-ors])?/gi, "")
		.replace(/-{3,}/g, " ")
		.replace(/\|_\|/g, " ")
		.replace(/\|/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return t || null;
}

type ClanRaw = {
	info?: {
		name?: string;
		tag?: string;
		level?: number;
		memberCount?: number;
	};
	member?: { rank?: string; joinTime?: string };
} | null;

export async function buildDashboard(today: string): Promise<PlayerView[]> {
	const base = Date.parse(`${today}T00:00:00Z`);
	const dates = Array.from({ length: 30 }, (_, k) =>
		dateOf(base - (29 - k) * DAY),
	);
	const weekFrom = dates[23];
	const lastWeek = dates.slice(23);

	const [players, daily] = await Promise.all([
		db
			.collection("players")
			.select(
				"alliance",
				"status",
				"clan",
				"lastLogin",
				"updatedAt",
				"lastChangeAt",
				"dates",
				"stats",
			)
			.get(),
		db
			.collectionGroup("daily")
			.where("d", ">=", dates[0])
			.where("d", "<=", today)
			.select("delta")
			.get(),
	]);

	const byPlayer = new Map<string, { date: string; delta: Totals }[]>();
	for (const doc of daily.docs) {
		const id = doc.ref.parent.parent?.id;
		if (!id) continue;
		const item = { date: doc.id, delta: (doc.get("delta") ?? {}) as Totals };
		const list = byPlayer.get(id);
		if (list) list.push(item);
		else byPlayer.set(id, [item]);
	}

	return players.docs.map((pSnap) => {
		const p = pSnap.data();
		const periods: Record<PeriodKey, Totals> = { day: {}, week: {}, month: {} };
		const perDay: Record<string, number> = {};

		for (const { date, delta } of byPlayer.get(pSnap.id) ?? []) {
			add(periods.month, delta);
			if (date >= weekFrom) add(periods.week, delta);
			if (date === today) add(periods.day, delta);
			perDay[date] = (delta["pla-tim"] ?? 0) / 3.6e6;
		}

		const c = (p.clan ?? null) as ClanRaw;
		const clan: ClanView | null = c?.info?.name
			? {
					name: c.info.name,
					tag: c.info.tag ?? null,
					level: c.info.level ?? null,
					members: c.info.memberCount ?? null,
					rank: c.member?.rank ?? null,
					joinTime: c.member?.joinTime ?? null,
				}
			: null;

		const pdates = (p.dates ?? {}) as Record<string, string>;
		const status = (p.status as string) ?? null;

		return {
			name: pSnap.id,
			alliance: (p.alliance as string) ?? null,
			statusRaw: status,
			status: cleanStatus(status),
			clan,
			lastLogin: (p.lastLogin as string) ?? null,
			updatedAt: iso(p.updatedAt),
			lastChangeAt: iso(p.lastChangeAt),
			regAt: pdates["reg-tim"] ?? null,
			life: (p.stats ?? {}) as Totals,
			periods,
			days: lastWeek.map((d) => ({ date: d, hours: perDay[d] ?? 0 })),
			gear: (p.gear as GearValuation | undefined) ?? null,
			lastSessionAt: (p.lastSessionAt as string | undefined) ?? null,
		};
	});
}

export async function saveSnapshot(today = dateOf(Date.now() + MSK)) {
	const players = await buildDashboard(today);
	await db
		.collection("snapshots")
		.doc("dashboard")
		.set({ players, today, builtAt: Date.now() });
	return players.length;
}
