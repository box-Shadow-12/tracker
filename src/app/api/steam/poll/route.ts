import { db } from "@/lib/firebase-admin";
import type { SteamPlayerView } from "@/lib/steam";
import {
	fetchAchievements,
	fetchAllGameStats,
	fetchBadges,
	fetchOwnedGames,
	fetchPlayerBans,
	fetchSteamLevel,
	fetchSteamPlayers,
	gameIconUrl,
	saveSteamSnapshot,
} from "@/lib/steam";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
	if (req.headers.get("x-cron-secret") !== process.env.CRON_SECRET)
		return NextResponse.json({ error: "forbidden" }, { status: 403 });

	const t0 = performance.now();
	const ts = new Date();
	const today = ts.toISOString().slice(0, 10);
	const weekAgo = new Date(Date.now() - 7 * 86400_000)
		.toISOString()
		.slice(0, 10);
	const monthAgo = new Date(Date.now() - 30 * 86400_000)
		.toISOString()
		.slice(0, 10);

	const refs = await db.collection("steam_players").listDocuments();
	if (!refs.length)
		return NextResponse.json({ ts: ts.toISOString(), results: [] });

	const steamids = refs.map((r) => r.id);

	const [snaps, summaries, bansMap, ...gamesList] = await Promise.all([
		db.getAll(...refs),
		fetchSteamPlayers(steamids),
		fetchPlayerBans(steamids),
		...steamids.map((id) => fetchOwnedGames(id)),
	]);

	const summaryMap = new Map(summaries.map((s) => [s.steamid, s]));

	const extended = await Promise.all(
		steamids.map(async (steamid, i) => {
			const games = gamesList[i] ?? [];
			const ownedAppids = new Set(games.map((g) => g.appid));
			const top3 = [...games]
				.sort((a, b) => b.playtime_forever - a.playtime_forever)
				.slice(0, 10);
			const [level, badges, gameStats, ...achResults] = await Promise.all([
				fetchSteamLevel(steamid),
				fetchBadges(steamid),
				fetchAllGameStats(steamid, ownedAppids),
				...top3.map((g) => fetchAchievements(steamid, g.appid, g.name)),
			]);
			return {
				level,
				badges,
				gameStats,
				achievements: achResults.filter(Boolean),
			};
		}),
	);

	const [dailySnaps, todayDailySnaps] = await Promise.all([
		Promise.all(
			refs.map((r) =>
				r
					.collection("daily")
					.where("date", ">=", monthAgo)
					.where("date", "<=", today)
					.orderBy("date")
					.get(),
			),
		),
		db.getAll(...refs.map((r) => r.collection("daily").doc(today))),
	]);

	const batch = db.batch();
	let ops = 0;
	const players: SteamPlayerView[] = [];

	snaps.forEach((snap, i) => {
		const summary = summaryMap.get(snap.id);
		const games = gamesList[i] ?? [];
		const ext = extended[i];
		const dailyDocs = dailySnaps[i].docs;
		const prev = snap.exists ? snap.data() : undefined;

		const totalPlaytime = games.reduce((s, g) => s + g.playtime_forever, 0);

		const todaySnap = todayDailySnaps[i];
		const savedStart = todaySnap.exists
			? (todaySnap.data()?.start as number | undefined)
			: undefined;
		const dayStart = savedStart ?? totalPlaytime;
		const todayDelta = Math.max(0, totalPlaytime - dayStart);
		let weekMin = 0,
			monthMin = 0;
		for (const d of dailyDocs) {
			if (d.id === today) continue;
			const data = d.data();
			const delta = (data.delta as number | undefined) ?? (data.playtime_delta as number | undefined) ?? 0;
			const date = d.id;
			monthMin += delta;
			if (date >= weekAgo) weekMin += delta;
		}
		monthMin += todayDelta;
		weekMin += todayDelta;

		const dayMin = todayDelta;

		const last7 = Array.from({ length: 7 }, (_, k) => {
			const d = new Date(Date.now() - (6 - k) * 86400_000);
			return d.toISOString().slice(0, 10);
		});
		const dailyMap = new Map(
			dailyDocs.map((d) => {
				const data = d.data();
				const delta = (data.delta as number | undefined) ?? (data.playtime_delta as number | undefined) ?? 0;
				return [d.id, delta];
			}),
		);
		dailyMap.set(today, todayDelta);
		const snapshots = last7.map((date) => ({
			date,
			hours: Math.round(((dailyMap.get(date) ?? 0) / 60) * 10) / 10,
		}));

		const topGames = [...games]
			.sort((a, b) => b.playtime_forever - a.playtime_forever)
			.slice(0, 10)
			.map((g) => ({
				appid: g.appid,
				name: g.name,
				hours: Math.round((g.playtime_forever / 60) * 10) / 10,
				icon: gameIconUrl(g.appid, g.img_icon_url),
			}));

		const recentGames = games
			.filter((g) => (g.playtime_2weeks ?? 0) > 0)
			.sort((a, b) => (b.playtime_2weeks ?? 0) - (a.playtime_2weeks ?? 0))
			.slice(0, 10)
			.map((g) => ({
				appid: g.appid,
				name: g.name,
				hours: Math.round(((g.playtime_2weeks ?? 0) / 60) * 10) / 10,
				icon: gameIconUrl(g.appid, g.img_icon_url),
			}));

		const prevGameStats = (prev?.gameStats ?? {}) as Record<string, unknown>;
		const newGameStats = ext.gameStats as Record<string, unknown>;
		const mergedGameStats = Object.fromEntries(
			Object.entries(newGameStats).map(([k, v]) => [k, v ?? prevGameStats[k] ?? null])
		);

		const player: SteamPlayerView = {
			steamid: snap.id,
			name: summary?.personaname ?? (prev?.name as string) ?? snap.id,
			avatar: summary?.avatarmedium ?? (prev?.avatar as string) ?? "",
			profileUrl: summary?.profileurl ?? "",
			online: summary ? summary.personastate > 0 : false,
			currentGame: summary?.gameextrainfo ?? null,
			lastSeen: summary?.lastlogoff
				? new Date(summary.lastlogoff * 1000).toISOString()
				: null,
			updatedAt: ts.toISOString(),
			steamLevel: ext.level,
			totalXp: ext.badges?.xp ?? null,
			badgeCount: ext.badges?.count ?? null,
			accountAge: summary?.timecreated
				? new Date(summary.timecreated * 1000).toISOString().slice(0, 10)
				: null,
			totalHours: Math.round(totalPlaytime / 60),
			gameCount: games.length,
			topGames,
			recentGames,
			snapshots,
			periods: {
				day: Math.round((dayMin / 60) * 10) / 10,
				week: Math.round((weekMin / 60) * 10) / 10,
				month: Math.round((monthMin / 60) * 10) / 10,
			},
			achievements: ext.achievements.length > 0
				? ext.achievements as SteamPlayerView["achievements"]
				: (prev?.achievements as SteamPlayerView["achievements"]) ?? [],
			gameStats: mergedGameStats as SteamPlayerView["gameStats"],
			bfCache: (prev?.bfCache as SteamPlayerView["bfCache"]) ?? null,
			osuCache: (prev?.osuCache as SteamPlayerView["osuCache"]) ?? null,
			bans: bansMap.get(snap.id) ?? null,
		};

		players.push(player);

		batch.set(
			refs[i],
			{
				name: player.name,
				avatar: player.avatar,
				profileUrl: player.profileUrl,
				online: player.online,
				currentGame: player.currentGame,
				lastLogoff: summary?.lastlogoff ?? null,
				lastSeen: player.lastSeen,
				steamLevel: player.steamLevel,
				totalXp: player.totalXp,
				badgeCount: player.badgeCount,
				accountAge: player.accountAge,
				totalHours: player.totalHours,
				gameCount: player.gameCount,
				topGames: player.topGames,
				recentGames: player.recentGames,
				snapshots: player.snapshots,
				periods: player.periods,
				achievements: player.achievements,
				gameStats: player.gameStats,
				bans: player.bans,
				totalPlaytime,
				updatedAt: ts,
			},
			{ merge: true },
		);
		ops++;

		batch.set(refs[i].collection("daily").doc(today), {
			date: today,
			start: dayStart,
			delta: todayDelta,
			updatedAt: ts,
		});
		ops++;
	});

	if (ops > 0) await batch.commit();
	await saveSteamSnapshot(players);

	return NextResponse.json({
		ts: ts.toISOString(),
		wallMs: Math.round(performance.now() - t0),
		writes: ops,
		players: players.length,
	});
}
