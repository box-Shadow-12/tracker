import { db } from "@/lib/firebase-admin";
import { fetchApexStats } from "@/lib/apex";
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
		const apexId = (data.apexUid as string | undefined) ?? (data.apexName as string | undefined) ?? null;
		if (!apexId) {
			results.push({ steamid: snap.id, skipped: true });
			continue;
		}

		try {
			const stats = await fetchApexStats(apexId);
			if (stats) {
				await db.collection("steam_players").doc(snap.id).set(
					{ apexCache: stats, apexUpdatedAt: new Date().toISOString() },
					{ merge: true },
				);
				results.push({ steamid: snap.id, ok: true, name: stats.name });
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
