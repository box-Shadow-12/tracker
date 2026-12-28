import { db } from "@/lib/firebase-admin";
import { fetchBfStats, searchBfPersona } from "@/lib/battlefield";
import { buildSteamDashboard, saveSteamSnapshot } from "@/lib/steam";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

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
		let personaId = (data.bfPersonaId as string | undefined) ?? null;

		if (!personaId) {
			const eaName = (data.apexName as string | undefined) ?? (data.apexUid as string | undefined) ?? null;
			if (!eaName || /^\d+$/.test(eaName)) {
				results.push({ steamid: snap.id, skipped: true, reason: "no ea name" });
				continue;
			}
			const persona = await searchBfPersona(eaName);
			if (!persona) {
				results.push({ steamid: snap.id, skipped: true, reason: "persona not found" });
				continue;
			}
			personaId = persona.personaId;
			await db.collection("steam_players").doc(snap.id).set(
				{ bfPersonaId: personaId },
				{ merge: true },
			);
		}

		try {
			const bfStats = await fetchBfStats(personaId);
			const games = Object.keys(bfStats);
			if (games.length > 0) {
				await db.collection("steam_players").doc(snap.id).set(
					{ bfCache: bfStats, bfUpdatedAt: new Date().toISOString() },
					{ merge: true },
				);
				results.push({ steamid: snap.id, ok: true, personaId, games });
			} else {
				results.push({ steamid: snap.id, ok: false, personaId, reason: "no stats" });
			}
		} catch (e) {
			results.push({ steamid: snap.id, error: String(e) });
		}
	}

	const anyOk = results.some((r) => "ok" in r && r.ok);
	if (anyOk) await saveSteamSnapshot(await buildSteamDashboard());

	return NextResponse.json({
		ts: new Date().toISOString(),
		wallMs: Math.round(performance.now() - t0),
		results,
	});
}
