import { db } from "@/lib/firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { fetchApexStats } from "@/lib/apex";
import { fetchR6Stats } from "@/lib/r6";
import type { R6Stats } from "@/lib/r6";

export type SteamBans = {
	vacBanned: boolean;
	numberOfVacBans: number;
	daysSinceLastBan: number | null;
	gameBanned: boolean;
	numberOfGameBans: number;
	communityBanned: boolean;
	economyBan: string;
};

export type SteamGame = {
	appid: number;
	name: string;
	playtime_forever: number;
	playtime_2weeks?: number;
	img_icon_url: string;
};

export type SteamPlayerSummary = {
	steamid: string;
	personaname: string;
	avatarmedium: string;
	profileurl: string;
	personastate: number;
	gameextrainfo?: string;
	gameid?: string;
	lastlogoff?: number;
	timecreated?: number;
};

export type AchievementStat = {
	appid: number;
	name: string;
	total: number;
	unlocked: number;
	pct: number;
};

export type CS2Stats = {
	kills: number;
	deaths: number;
	kd: number | null;
	wins: number;
	matches: number;
	winrate: number | null;
	mvps: number;
	headshots: number;
	hsPct: number | null;
	accuracy: number | null;
	timePlayed: number;
	damageDealt: number;
	roundsPlayed: number;
};

export type Dota2Stats = {
	wins: number;
	losses: number;
	winrate: number | null;
};

export type DeadlockStats = {
	wins: number;
	losses: number;
	matches: number;
	winrate: number | null;
	kills: number;
	deaths: number;
	assists: number;
	kd: number | null;
};

export type RustStats = {
	kills: number;
	deaths: number;
	kd: number | null;
	headshots: number;
	shotsFired: number;
	bulletsHit: number;
	accuracy: number | null;
	woodGathered: number;
	stoneGathered: number;
	oreGathered: number;
	timePlayed: number;
};

export type TF2Stats = {
	kills: number;
	deaths: number;
	kd: number | null;
	assists: number;
	playtimeSeconds: number;
	wins: number;
	losses: number;
	winrate: number | null;
	headshots: number;
	backstabs: number;
};

export type L4D2Stats = {
	kills: number;
	headshotsCommon: number;
	shotsFired: number;
	campaignsCompleted: number;
	survivorGamesPlayed: number;
};

export type PUBGStats = {
	wins: number;
	top10s: number;
	roundsPlayed: number;
	kills: number;
	deaths: number;
	kd: number | null;
	headshots: number;
	longestKill: number;
};

export type Payday2Stats = {
	timePlayed: number;
	heistsCompleted: number;
	kills: number;
	bulletsHit: number;
	shotsFired: number;
	accuracy: number | null;
};

export type GarrysMod = {
	timePlayed: number;
	wins: number;
	losses: number;
	kills: number;
	deaths: number;
};

export type GameStats = {
	cs2: CS2Stats | null;
	dota2: Dota2Stats | null;
	deadlock: DeadlockStats | null;
	rust: RustStats | null;
	tf2: TF2Stats | null;
	l4d2: L4D2Stats | null;
	pubg: PUBGStats | null;
	payday2: Payday2Stats | null;
	gmod: GarrysMod | null;
	apex: import("@/lib/apex").ApexStats | null;
	r6: R6Stats | null;
};

export type SteamPlayerView = {
	steamid: string;
	name: string;
	avatar: string;
	profileUrl: string;
	online: boolean;
	currentGame: string | null;
	lastSeen: string | null;
	updatedAt: string | null;
	steamLevel: number | null;
	totalXp: number | null;
	badgeCount: number | null;
	accountAge: string | null;
	totalHours: number;
	gameCount: number;
	topGames: { appid: number; name: string; hours: number; icon: string }[];
	recentGames: { appid: number; name: string; hours: number; icon: string }[];
	snapshots: { date: string; hours: number }[];
	periods: { day: number; week: number; month: number };
	achievements: AchievementStat[];
	gameStats: GameStats;
	bfCache: import("@/lib/battlefield").BfStats[] | null;
	osuCache: import("@/lib/osu").OsuStats | null;
	bans: SteamBans | null;
};

const STEAM_API = "https://api.steampowered.com";
const FETCH_TIMEOUT_MS = 15_000;

export const APPIDS = {
	CS2: 730,
	DOTA2: 570,
	DEADLOCK: 1422450,
	RUST: 252490,
	TF2: 440,
	L4D2: 550,
	PUBG: 578080,
	PAYDAY2: 218620,
	GMOD: 4000,
} as const;

const iso = (v: unknown) =>
	v instanceof Timestamp ? v.toDate().toISOString() : null;

async function steamGet<T>(
	path: string,
	params: Record<string, string>,
): Promise<T | null> {
	const key = process.env.STEAM_API_KEY;
	if (!key) throw new Error("STEAM_API_KEY not set");
	const url = new URL(`${STEAM_API}${path}`);
	url.searchParams.set("key", key);
	url.searchParams.set("format", "json");
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
	try {
		const r = await fetch(url.toString(), {
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (!r.ok) return null;
		return (await r.json()) as T;
	} catch {
		return null;
	}
}

type StatsRaw = { name: string; value: number }[];

async function fetchGameStats(
	steamid: string,
	appid: number,
): Promise<StatsRaw | null> {
	const data = await steamGet<{ playerstats?: { stats?: StatsRaw } }>(
		"/ISteamUserStats/GetUserStatsForGame/v2/",
		{ steamid, appid: String(appid) },
	);
	return data?.playerstats?.stats ?? null;
}

function g(stats: StatsRaw, name: string): number {
	return stats.find((s) => s.name === name)?.value ?? 0;
}

export async function fetchPlayerBans(steamids: string[]): Promise<Map<string, SteamBans>> {
	if (!steamids.length) return new Map();
	const data = await steamGet<{
		players: {
			SteamId: string;
			VACBanned: boolean;
			NumberOfVACBans: number;
			DaysSinceLastBan: number;
			NumberOfGameBans: number;
			CommunityBanned: boolean;
			EconomyBan: string;
		}[];
	}>("/ISteamUser/GetPlayerBans/v1/", { steamids: steamids.join(",") });
	const map = new Map<string, SteamBans>();
	for (const p of data?.players ?? []) {
		map.set(p.SteamId, {
			vacBanned: p.VACBanned,
			numberOfVacBans: p.NumberOfVACBans,
			daysSinceLastBan: p.DaysSinceLastBan > 0 ? p.DaysSinceLastBan : null,
			gameBanned: p.NumberOfGameBans > 0,
			numberOfGameBans: p.NumberOfGameBans,
			communityBanned: p.CommunityBanned,
			economyBan: p.EconomyBan,
		});
	}
	return map;
}

export async function fetchSteamPlayers(
	steamids: string[],
): Promise<SteamPlayerSummary[]> {
	if (!steamids.length) return [];
	const data = await steamGet<{ response: { players: SteamPlayerSummary[] } }>(
		"/ISteamUser/GetPlayerSummaries/v2/",
		{ steamids: steamids.join(",") },
	);
	return data?.response?.players ?? [];
}

export async function fetchOwnedGames(steamid: string): Promise<SteamGame[]> {
	const data = await steamGet<{ response: { games?: SteamGame[] } }>(
		"/IPlayerService/GetOwnedGames/v1/",
		{ steamid, include_appinfo: "true", include_played_free_games: "true" },
	);
	return data?.response?.games ?? [];
}

export async function fetchSteamLevel(steamid: string): Promise<number | null> {
	const data = await steamGet<{ response: { player_level?: number } }>(
		"/IPlayerService/GetSteamLevel/v1/",
		{ steamid },
	);
	return data?.response?.player_level ?? null;
}

export async function fetchBadges(
	steamid: string,
): Promise<{ count: number; xp: number } | null> {
	const data = await steamGet<{
		response?: { badges?: unknown[]; player_xp?: number };
	}>("/IPlayerService/GetBadges/v1/", { steamid });
	if (!data?.response) return null;
	return {
		count: data.response.badges?.length ?? 0,
		xp: data.response.player_xp ?? 0,
	};
}

export async function fetchAchievements(
	steamid: string,
	appid: number,
	name: string,
): Promise<AchievementStat | null> {
	const data = await steamGet<{
		playerstats?: { achievements?: { achieved: number }[] };
	}>("/ISteamUserStats/GetPlayerAchievements/v1/", {
		steamid,
		appid: String(appid),
		l: "english",
	});
	const list = data?.playerstats?.achievements;
	if (!list?.length) return null;
	const unlocked = list.filter((a) => a.achieved === 1).length;
	return {
		appid,
		name,
		total: list.length,
		unlocked,
		pct: Math.round((unlocked / list.length) * 100),
	};
}

export async function fetchCS2Stats(steamid: string): Promise<CS2Stats | null> {
	const stats = await fetchGameStats(steamid, APPIDS.CS2);
	if (!stats) return null;
	const kills = g(stats, "total_kills");
	const deaths = g(stats, "total_deaths");
	const wins = g(stats, "total_wins");
	const matches = g(stats, "total_matches_played");
	const roundsPlayed = g(stats, "total_rounds_played");
	const headshots = g(stats, "total_kills_headshot");
	const shotsFired = g(stats, "total_shots_fired");
	const shotsHit = g(stats, "total_shots_hit");
	return {
		kills,
		deaths,
		kd: deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : null,
		wins,
		matches,
		winrate:
			roundsPlayed > 0 ? Math.round((wins / roundsPlayed) * 100) / 100 : null,
		mvps: g(stats, "total_mvps"),
		headshots,
		hsPct: kills > 0 ? Math.round((headshots / kills) * 100) : null,
		accuracy:
			shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 1000) / 10 : null,
		timePlayed: g(stats, "total_time_played"),
		damageDealt: g(stats, "total_damage_done"),
		roundsPlayed,
	};
}

export async function fetchDota2Stats(
	steamid: string,
): Promise<Dota2Stats | null> {
	try {
		const accountId = (
			BigInt(steamid) - BigInt("76561197960265728")
		).toString();
		const u = new URL("https://opendota.com");
		u.hostname = "api." + u.hostname;
		u.pathname = ["", "api", "players", accountId, "wl"].join("/");
		const r = await fetch(u.toString(), {
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (!r.ok) return null;
		const data = (await r.json()) as { win?: number; lose?: number };
		const wins = data.win ?? 0;
		const losses = data.lose ?? 0;
		const total = wins + losses;
		if (total === 0) return null;
		return {
			wins,
			losses,
			winrate: Math.round((wins / total) * 100) / 100,
		};
	} catch {
		return null;
	}
}

export async function fetchDeadlockStats(
	steamid: string,
): Promise<DeadlockStats | null> {
	try {
		const accountId = (
			BigInt(steamid) - BigInt("76561197960265728")
		).toString();
		const url =
			"https://api.deadlock-api.com/v1/players/" +
			accountId +
			"/match-history?only_stored_history=true";

		const r = await fetch(url, {
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});

		if (!r.ok) return null;

		const matches = (await r.json()) as {
			match_result?: number;
			player_kills?: number;
			player_deaths?: number;
			player_assists?: number;
		}[];

		if (!Array.isArray(matches) || matches.length === 0) return null;

		let wins = 0;
		let kills = 0;
		let deaths = 0;
		let assists = 0;

		for (const m of matches) {
			if (m.match_result === 1) wins++;
			kills += m.player_kills ?? 0;
			deaths += m.player_deaths ?? 0;
			assists += m.player_assists ?? 0;
		}

		const total = matches.length;
		const losses = total - wins;

		return {
			wins,
			losses,
			matches: total,
			winrate: total > 0 ? Math.round((wins / total) * 100) / 100 : null,
			kills,
			deaths,
			assists,
			kd: deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : null,
		};
	} catch {
		return null;
	}
}

export async function fetchRustStats(
	steamid: string,
	timePlayed = 0,
): Promise<RustStats | null> {
	const stats = await fetchGameStats(steamid, APPIDS.RUST);
	if (!stats) return null;

	const kills = g(stats, "kill_player");
	const deaths = g(stats, "deaths");
	const shotsFired = g(stats, "bullet_fired");
	const bulletsHit =
		g(stats, "bullet_hit_player") +
		g(stats, "bullet_hit_building") +
		g(stats, "bullet_hit_entity") +
		g(stats, "bullet_hit_playercorpse") +
		g(stats, "bullet_hit_bear") +
		g(stats, "bullet_hit_boar") +
		g(stats, "bullet_hit_wolf") +
		g(stats, "bullet_hit_stag") +
		g(stats, "bullet_hit_horse");

	const woodGathered = g(stats, "TREE_HIT");

	if (!kills && !deaths && !shotsFired && !woodGathered) return null;

	return {
		kills,
		deaths,
		kd: deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : null,
		headshots: g(stats, "headshot"),
		shotsFired,
		bulletsHit,
		accuracy:
			shotsFired > 0 && bulletsHit > 0
				? Math.round((bulletsHit / shotsFired) * 1000) / 10
				: null,
		woodGathered,
		stoneGathered: g(stats, "ORE_HIT"),
		oreGathered: g(stats, "wounded"),
		timePlayed,
	};
}

export async function fetchTF2Stats(steamid: string): Promise<TF2Stats | null> {
	const stats = await fetchGameStats(steamid, APPIDS.TF2);
	if (!stats) return null;
	const sum = (suffix: string) =>
		stats
			.filter((s) => s.name.endsWith(suffix))
			.reduce((acc, s) => acc + s.value, 0);

	const kills = sum(".accum.iNumberOfKills");
	const deaths = sum(".accum.iNumberOfDeaths");
	const playtimeSeconds = sum(".accum.iPlayTime");
	if (!kills && !playtimeSeconds) return null;

	return {
		kills,
		deaths,
		kd: deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : null,
		assists: sum(".accum.iKillAssists"),
		playtimeSeconds,
		wins: sum(".accum.iPointCaptures"),
		losses: 0,
		winrate: null,
		headshots: sum(".accum.iHeadshots"),
		backstabs: sum(".accum.iBackstabs"),
	};
}

export async function fetchL4D2Stats(
	steamid: string,
): Promise<L4D2Stats | null> {
	const stats = await fetchGameStats(steamid, APPIDS.L4D2);
	if (!stats) return null;
	const kills = g(stats, "Stat.InfectedKilled.Total");
	const survivorGamesPlayed = g(stats, "Stat.GamesPlayed.Total");
	if (!kills && !survivorGamesPlayed) return null;
	return {
		kills,
		headshotsCommon: g(stats, "Stat.HeadCriticals.Total"),
		shotsFired: g(stats, "Stat.BulletsFired.Total"),
		campaignsCompleted: g(stats, "Stat.FinaleSurvived.Total"),
		survivorGamesPlayed,
	};
}

export async function fetchPUBGStats(
	playerName: string,
): Promise<PUBGStats | null> {
	const key = process.env.PUBG_API_KEY;
	if (!key || !playerName) return null;
	const headers = {
		Authorization: `Bearer ${key}`,
		Accept: "application/vnd.api+json",
	};

	try {
		const u1 = new URL("https://pubg.com");
		u1.hostname = "api." + u1.hostname;
		u1.pathname = ["", "shards", "steam", "players"].join("/");
		u1.searchParams.set("filter[playerNames]", playerName);

		const playerRes = await fetch(u1.toString(), {
			headers,
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (!playerRes.ok) return null;
		const playerJson = await playerRes.json();
		const accountId = playerJson?.data?.[0]?.id;
		if (!accountId) return null;

		const u2 = new URL("https://pubg.com");
		u2.hostname = "api." + u2.hostname;
		u2.pathname = [
			"",
			"shards",
			"steam",
			"players",
			accountId,
			"seasons",
			"lifetime",
		].join("/");

		const statsRes = await fetch(u2.toString(), {
			headers,
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (!statsRes.ok) return null;
		const statsJson = await statsRes.json();
		const modes = statsJson?.data?.attributes?.gameModeStats;
		if (!modes) return null;

		let wins = 0,
			top10s = 0,
			roundsPlayed = 0,
			kills = 0,
			headshots = 0,
			longestKill = 0;
		for (const m of Object.values(modes) as Record<string, number>[]) {
			wins += m.wins ?? 0;
			top10s += m.top10s ?? 0;
			roundsPlayed += m.roundsPlayed ?? 0;
			kills += m.kills ?? 0;
			headshots += m.headshotKills ?? 0;
			if ((m.longestKill ?? 0) > longestKill)
				longestKill = Math.round(m.longestKill);
		}

		if (roundsPlayed === 0) return null;
		const deaths = Math.max(0, roundsPlayed - wins);

		return {
			wins,
			top10s,
			roundsPlayed,
			kills,
			deaths,
			kd: deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : null,
			headshots,
			longestKill,
		};
	} catch {
		return null;
	}
}

export async function fetchPayday2Stats(
	steamid: string,
): Promise<Payday2Stats | null> {
	const stats = await fetchGameStats(steamid, APPIDS.PAYDAY2);
	if (!stats) return null;

	const sumByPrefix = (prefix: string) =>
		stats
			.filter((s) => s.name.startsWith(prefix))
			.reduce((acc, s) => acc + s.value, 0);

	const kills = sumByPrefix("weapon_kills_");
	const shotsFired = sumByPrefix("weapon_shots_");
	const bulletsHit = sumByPrefix("weapon_hits_");
	const heistsCompleted = sumByPrefix("heist_success_");

	if (kills === 0 && heistsCompleted === 0) return null;

	return {
		timePlayed: 0,
		heistsCompleted,
		kills,
		bulletsHit,
		shotsFired,
		accuracy:
			shotsFired > 0 ? Math.round((bulletsHit / shotsFired) * 1000) / 10 : null,
	};
}

export async function fetchGModStats(
	steamid: string,
): Promise<GarrysMod | null> {
	const stats = await fetchGameStats(steamid, APPIDS.GMOD);
	if (!stats) return null;

	const timePlayed = g(stats, "garrysmod_playtime") * 60;
	const kills = g(stats, "garrysmod_npc_kills");
	const deaths = g(stats, "garrysmod_deaths");

	if (!timePlayed && !kills && !deaths) return null;

	return {
		timePlayed,
		wins: g(stats, "garrysmod_props_spawned"),
		losses: 0,
		kills,
		deaths,
	};
}

export async function fetchAllGameStats(
	steamid: string,
	ownedAppids: Set<number>,
): Promise<GameStats> {
	const has = (id: number) => ownedAppids.has(id);
	console.log("[gameStats]", steamid, {
		owned: ownedAppids.size,
		dota2: has(APPIDS.DOTA2),
		tf2: has(APPIDS.TF2),
	});

	let pubgName: string | null = null;
	try {
		const metaSnap = await db.collection("steam_players").doc(steamid).get();
		pubgName = (metaSnap.data()?.pubgName as string | undefined) ?? null;
		const apexCache = (metaSnap.data()?.apexCache as import("@/lib/apex").ApexStats | undefined) ?? null;
		const r6Cache = (metaSnap.data()?.r6Cache as import("@/lib/r6").R6Stats | undefined) ?? null;

		const [cs2, dota2, deadlock, rust, tf2, l4d2, pubg, payday2, gmod] =
			await Promise.all([
				has(APPIDS.CS2) ? fetchCS2Stats(steamid) : null,
				fetchDota2Stats(steamid),
				fetchDeadlockStats(steamid),
				has(APPIDS.RUST) ? fetchRustStats(steamid) : null,
				has(APPIDS.TF2) ? fetchTF2Stats(steamid) : null,
				has(APPIDS.L4D2) ? fetchL4D2Stats(steamid) : null,
				pubgName ? fetchPUBGStats(pubgName) : null,
				has(APPIDS.PAYDAY2) ? fetchPayday2Stats(steamid) : null,
				has(APPIDS.GMOD) ? fetchGModStats(steamid) : null,
			]);
		return { cs2, dota2, deadlock, rust, tf2, l4d2, pubg, payday2, gmod, apex: apexCache, r6: r6Cache };
	} catch {
		const [cs2, dota2, deadlock, rust, tf2, l4d2, pubg, payday2, gmod] =
			await Promise.all([
				has(APPIDS.CS2) ? fetchCS2Stats(steamid) : null,
				fetchDota2Stats(steamid),
				fetchDeadlockStats(steamid),
				has(APPIDS.RUST) ? fetchRustStats(steamid) : null,
				has(APPIDS.TF2) ? fetchTF2Stats(steamid) : null,
				has(APPIDS.L4D2) ? fetchL4D2Stats(steamid) : null,
				null,
				has(APPIDS.PAYDAY2) ? fetchPayday2Stats(steamid) : null,
				has(APPIDS.GMOD) ? fetchGModStats(steamid) : null,
			]);
		return { cs2, dota2, deadlock, rust, tf2, l4d2, pubg, payday2, gmod, apex: null, r6: null };
	}
}

export function gameIconUrl(appid: number, hash: string) {
	if (!hash) return "";
	return `https://media.steampowered.com/steamcommunity/public/images/apps/${appid}/${hash}.jpg`;
}

export async function buildSteamDashboard(): Promise<SteamPlayerView[]> {
	const refs = await db.collection("steam_players").listDocuments();
	if (!refs.length) return [];
	const snaps = await db.getAll(...refs);
	return snaps.map((snap) => {
		const data = snap.data() ?? {};
		return data as SteamPlayerView;
	});
}

export async function saveSteamSnapshot(players: SteamPlayerView[]) {
	await db
		.collection("snapshots")
		.doc("steam")
		.set({ players, builtAt: Date.now() });
}
