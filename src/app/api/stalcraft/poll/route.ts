import { saveSnapshot } from "@/lib/dashboard";
import { db } from "@/lib/firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

const BASE = process.env.SC_BASE ?? "https://eapi.stalcraft.net";
const REGION = "RU";

const POLL_MIN = Number(process.env.POLL_INTERVAL_MIN ?? 15);
const ONLINE_WINDOW_MS = Math.round(POLL_MIN * 2 * 60 * 1000);
const FETCH_TIMEOUT_MS = 40_000;
const NUM_TYPES = new Set(["INTEGER", "DECIMAL", "DURATION"]);
const SKIP = ["max", "streak"];

type Stat = { id: string; type: string; value: number | string };
type Profile = {
	username?: string;
	uuid?: string;
	status?: string;
	alliance?: string;
	lastLogin?: string;
	displayedAchievements?: string[];
	clan?: Record<string, unknown> | null;
	stats?: Stat[];
};
type Nums = Record<string, number>;
type Fetched =
	{ ok: true; profile: Profile } | { ok: false; http: number; error?: string };

const MSK = 3 * 3600 * 1000;
const dayKeyOf = (d: Date) =>
	new Date(d.getTime() + MSK).toISOString().slice(0, 10);
const toDate = (v: unknown) => (v instanceof Timestamp ? v.toDate() : null);
const skipKey = (k: string) => SKIP.some((x) => k.includes(x));

function numDelta(start: Nums, end: Nums) {
	const out: Nums = {};
	for (const k in end) {
		const s = start[k];
		if (s == null || skipKey(k)) continue;
		if (end[k] > s) out[k] = end[k] - s;
	}
	return out;
}

function hasChange(start: Nums, end: Nums) {
	for (const k in end) {
		const s = start[k];
		if (s == null || skipKey(k)) continue;
		if (end[k] > s) return true;
	}
	return false;
}

async function fetchProfile(name: string): Promise<Fetched> {
	try {
		const r = await fetch(
			`${BASE}/${REGION}/character/by-name/${encodeURIComponent(name)}/profile`,
			{
				headers: { Authorization: `Bearer ${process.env.SC_TOKEN}` },
				cache: "no-store",
				signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
			},
		);
		if (!r.ok) return { ok: false, http: r.status };
		return { ok: true, profile: (await r.json()) as Profile };
	} catch (e) {
		return { ok: false, http: 0, error: String(e) };
	}
}

export async function GET(req: NextRequest) {
	if (req.headers.get("x-cron-secret") !== process.env.CRON_SECRET)
		return NextResponse.json({ error: "forbidden" }, { status: 403 });

	const t0 = performance.now();
	const c0 = process.cpuUsage();

	const ts = new Date();
	const dk = dayKeyOf(ts);

	const playerRefs = await db.collection("players").listDocuments();
	const names = playerRefs.map((r) => r.id);
	const dayRefs = playerRefs.map((r) => r.collection("daily").doc(dk));
	const n = names.length;

	const [snaps, fetched] = await Promise.all([
		n ? db.getAll(...playerRefs, ...dayRefs) : Promise.resolve([]),
		Promise.all(names.map(fetchProfile)),
	]);

	const batch = db.batch();
	let ops = 0;

	const results = names.map((name, i) => {
		const f = fetched[i];
		if (!f.ok) return { name, http: f.http, error: f.error };

		const profile = f.profile;
		const stats: Nums = {};
		const dates: Record<string, string> = {};
		for (const s of profile.stats ?? []) {
			if (NUM_TYPES.has(s.type) && typeof s.value === "number")
				stats[s.id] = s.value;
			else if (s.type === "DATE" && typeof s.value === "string")
				dates[s.id] = s.value;
		}

		const ref = playerRefs[i];
		const dayRef = dayRefs[i];
		const snap = snaps[i];
		const daySnap = snaps[n + i];

		const prev = snap.exists ? snap.data() : undefined;
		const prevStats = (prev?.stats ?? {}) as Nums;

		const prevPt = prevStats["pla-tim"];
		const curPt = stats["pla-tim"];
		if (prevPt != null && curPt != null && curPt < prevPt)
			return { name, http: 200, stale: true };

		const changed = prev ? hasChange(prevStats, stats) : false;

		const lastChangeAt = changed ? ts : toDate(prev?.lastChangeAt);
		const state =
			lastChangeAt && ts.getTime() - lastChangeAt.getTime() < ONLINE_WINDOW_MS
				? "online"
				: "offline";
		const stateChanged = !prev || prev.state !== state;

		const savedStart = daySnap.exists
			? (daySnap.data()?.start as Nums | undefined)
			: undefined;

		const writePlayer = !prev || changed || stateChanged;
		const writeDay = !savedStart || changed;

		if (!writePlayer && !writeDay)
			return { name, http: 200, state, changed, wrote: false };

		const dayStart: Nums = savedStart ?? stats;
		const delta = writeDay ? numDelta(dayStart, stats) : {};

		if (writePlayer) {
			batch.set(
				ref,
				{
					username: profile.username ?? name,
					uuid: profile.uuid ?? null,
					status: profile.status ?? null,
					alliance: profile.alliance ?? null,
					clan: profile.clan ?? null,
					lastLogin: profile.lastLogin ?? null,
					displayedAchievements: profile.displayedAchievements ?? [],
					stats,
					dates,
					state,
					lastChangeAt: lastChangeAt ?? null,
					updatedAt: ts,
				},
				{ merge: true },
			);
			ops++;
		}

		if (writeDay) {
			batch.set(dayRef, { d: dk, start: dayStart, delta, updatedAt: ts });
			ops++;
		}

		if (stateChanged) {
			batch.set(ref.collection("events").doc(), {
				ts,
				state,
				lastLogin: profile.lastLogin ?? null,
			});
			ops++;
		}

		return {
			name,
			http: 200,
			state,
			changed,
			wrote: true,
			deltaKeys: Object.keys(delta).length,
			hasStart: !!savedStart,
		};
	});

	if (ops > 0) {
		await batch.commit();
		await saveSnapshot();
	}

	const c = process.cpuUsage(c0);
	const timing = {
		wallMs: Math.round(performance.now() - t0),
		cpuMs: Math.round((c.user + c.system) / 1000),
		writes: ops,
	};

	console.log("poll timing", timing);
	console.log(
		"poll results",
		results
			.map((r) =>
				"error" in r && r.error
					? `${r.name}:ERR`
					: `${r.name}:${"state" in r ? r.state : "stale"}${"wrote" in r && r.wrote ? "+" : ""}`,
			)
			.join(" "),
	);

	return NextResponse.json({ ts: ts.toISOString(), timing, results });
}
