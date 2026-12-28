const R6_API = "https://api.stats.cc/siege";
const FETCH_TIMEOUT_MS = 15_000;

export type R6SeasonRecord = {
	season: string;
	rank: string;
	maxRank: string;
	rankPoints: number;
	maxRankPoints: number;
};

export type R6ModeRecord = {
	season: string;
	mode: string;
	matches: number;
	wins: number;
	losses: number;
	abandons: number;
	wr: number;
	kills: number;
	deaths: number;
	assists: number | null;
	headshots: number | null;
	kd: number;
	kda: number | null;
	hs: number | null;
};

export type R6Stats = {
	profileId: string;
	username: string;
	platform: string;
	level: number;
	hsPercent: number;
	lastPlayedAt: string | null;
	currentRank: R6SeasonRecord | null;
	currentSeason: string | null;
	rankedRecords: R6SeasonRecord[];
	currentSeasonRanked: R6ModeRecord | null;
	allTimeKills: number;
	allTimeDeaths: number;
	allTimeMatches: number;
	allTimeWins: number;
	allTimeKd: number | null;
	allTimeWr: number | null;
};

type ProfileResponse = {
	id?: string;
	username?: string;
	platform?: string;
	level?: number;
	hs?: number;
	last_played_at?: string | null;
	max_rank_season?: string | null;
	ranked_season_records?: Record<string, {
		season: string;
		rank: string;
		max_rank: string;
		rank_points: number;
		max_rank_points: number;
	}>;
	season_mode_records?: Record<string, Record<string, {
		season: string;
		mode: string;
		matches: number;
		wins: number;
		losses: number;
		abandons: number;
		draws: number;
		wr: number;
		kills: number;
		deaths: number;
		assists: number | null;
		headshots: number | null;
		kd: number;
		kda: number | null;
		hs: number | null;
	}>>;
};

export async function fetchR6Stats(username: string): Promise<R6Stats | null> {
	const key = process.env.R6_API_KEY;
	if (!key || !username) return null;

	try {
		const r = await fetch(`${R6_API}/v2/profiles/pc/${encodeURIComponent(username)}`, {
			headers: { "x-api-key": key },
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});

		if (!r.ok) return null;
		const data = (await r.json()) as ProfileResponse;
		if (!data.id) return null;

		const rankedRecords: R6SeasonRecord[] = Object.values(data.ranked_season_records ?? {}).map((s) => ({
			season: s.season,
			rank: s.rank,
			maxRank: s.max_rank,
			rankPoints: s.rank_points,
			maxRankPoints: s.max_rank_points,
		}));

		const currentSeason = data.max_rank_season ?? (rankedRecords.length > 0 ? rankedRecords[rankedRecords.length - 1].season : null);
		const currentRank = currentSeason
			? rankedRecords.find((r) => r.season === currentSeason) ?? null
			: null;

		const seasonModes = data.season_mode_records ?? {};
		const allModeRecords: R6ModeRecord[] = [];
		for (const [, modes] of Object.entries(seasonModes)) {
			for (const [, m] of Object.entries(modes)) {
				allModeRecords.push({
					season: m.season,
					mode: m.mode,
					matches: m.matches,
					wins: m.wins,
					losses: m.losses,
					abandons: m.abandons,
					wr: m.wr,
					kills: m.kills,
					deaths: m.deaths,
					assists: m.assists,
					headshots: m.headshots,
					kd: m.kd,
					kda: m.kda,
					hs: m.hs,
				});
			}
		}

		const currentSeasonRanked = currentSeason
			? allModeRecords.find((m) => m.season === currentSeason && m.mode === "ranked-bomb") ?? null
			: null;

		let allTimeKills = 0, allTimeDeaths = 0, allTimeMatches = 0, allTimeWins = 0;
		for (const m of allModeRecords) {
			allTimeKills += m.kills;
			allTimeDeaths += m.deaths;
			allTimeMatches += m.matches;
			allTimeWins += m.wins;
		}

		return {
			profileId: data.id,
			username: data.username ?? username,
			platform: data.platform ?? "pc",
			level: data.level ?? 0,
			hsPercent: data.hs ?? 0,
			lastPlayedAt: data.last_played_at ?? null,
			currentRank,
			currentSeason,
			rankedRecords,
			currentSeasonRanked,
			allTimeKills,
			allTimeDeaths,
			allTimeMatches,
			allTimeWins,
			allTimeKd: allTimeDeaths > 0 ? Math.round((allTimeKills / allTimeDeaths) * 100) / 100 : null,
			allTimeWr: allTimeMatches > 0 ? Math.round((allTimeWins / allTimeMatches) * 100) / 100 : null,
		};
	} catch {
		return null;
	}
}
