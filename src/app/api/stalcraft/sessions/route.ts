import { saveSnapshot } from "@/lib/dashboard";
import { db } from "@/lib/firebase-admin";
import {
	fetchGearValuation,
	fetchPlayerSessions,
	persistSessions,
} from "@/lib/stalcraft-sessions";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
	if (req.headers.get("x-cron-secret") !== process.env.CRON_SECRET)
		return NextResponse.json({ error: "forbidden" }, { status: 403 });

	const t0 = performance.now();

	const playerRefs = await db.collection("players").listDocuments();
	if (!playerRefs.length)
		return NextResponse.json({ ts: new Date().toISOString(), results: [] });

	const snaps = await db.getAll(...playerRefs);
	const cursorMap = new Map(
		snaps.map((s) => [s.id, s.data()?.lastSessionAt as string | undefined]),
	);

	const results = await Promise.all(
		playerRefs.map(async (ref) => {
			const name = ref.id;
			const cursor = cursorMap.get(name) ?? null;
			try {
				const sessions = await fetchPlayerSessions(name, cursor ?? undefined);

				if (!sessions.length) return { name, newSessions: 0, cursor };

				const newCount = await persistSessions(name, sessions);

				const latest = [...sessions].sort((a, b) =>
					b.endTime.localeCompare(a.endTime),
				)[0];
				const gear = await fetchGearValuation(latest, name);

				await ref.set({ gear, lastSessionAt: latest.endTime }, { merge: true });

				return {
					name,
					newSessions: newCount,
					cursor,
					gearTotal: gear.totalPrice,
				};
			} catch (e) {
				return { name, newSessions: 0, cursor, error: String(e) };
			}
		}),
	);

	const anyNew = results.some((r) => r.newSessions > 0);
	if (anyNew) await saveSnapshot();

	return NextResponse.json({
		ts: new Date().toISOString(),
		wallMs: Math.round(performance.now() - t0),
		results,
	});
}
