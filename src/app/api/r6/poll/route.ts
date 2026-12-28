import { db } from "@/lib/firebase-admin";
import { fetchR6Stats } from "@/lib/r6";
import { buildSteamDashboard, saveSteamSnapshot } from "@/lib/steam";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

const RATE_DELAY_MS = 2000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(req: NextRequest) {
	if (req.headers.get("x-cron-secret") !== process.env.CRON_SECRET)
		return NextResponse.json({ error: "forbidden" }, { status: 403 });

	const t0 = performance.now();
	const refs = await db.collection("steam_players").listDocuments();
	if (!refs.length)
		return NextResponse.json({ ts: new Date().toISOString(), results: [] });

	const snaps = await db.getAll(...refs);
	const results = [];

	for (const snap of snaps) {
		const data = snap.data() ?? {};
		const r6Name = (data.r6Name as string | undefined) ?? null;
		if (!r6Name) {
			results.push({ steamid: snap.id, skipped: true });
			continue;
		}

		try {
			const stats = await fetchR6Stats(r6Name);
			if (stats) {
				await db.collection("steam_players").doc(snap.id).set(
					{ r6Cache: stats, r6UpdatedAt: new Date().toISOString() },
					{ merge: true },
				);
				results.push({ steamid: snap.id, ok: true, username: stats.username });
			} else {
				results.push({ steamid: snap.id, ok: false });
			}
		} catch (e) {
			results.push({ steamid: snap.id, error: String(e) });
		}

		await sleep(RATE_DELAY_MS);
	}

	const anyOk = results.some((r) => "ok" in r && r.ok);
	if (anyOk) await saveSteamSnapshot(await buildSteamDashboard());

	return NextResponse.json({
		ts: new Date().toISOString(),
		wallMs: Math.round(performance.now() - t0),
		results,
	});
}
