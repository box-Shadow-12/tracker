const BASE = "https://api.gametools.network";
const TIMEOUT = 15_000;

export type BfStats = {
	game: string;
	userName: string;
	rank: number;
	rankName: string;
	kills: number;
	deaths: number;
	kd: number | null;
	wins: number;
	losses: number;
	winPercent: number | null;
	secondsPlayed: number;
	accuracy: number | null;
	headshotPct: number | null;
	killsPerMinute: number | null;
	scorePerMinute: number | null;
	longestHeadShot: number | null;
	highestKillStreak: number;
	roundsPlayed: number;
	revives: number;
	killAssists: number;
	headShots: number;
};

export type BfPersona = {
	personaId: string;
	personaName: string;
	avatar: string | null;
};

type RawStats = {
	userName?: string;
	rank?: number;
	rankName?: string;
	kills?: number;
	deaths?: number;
	killDeath?: number;
	wins?: number;
	loses?: number;
	winPercent?: number;
	secondsPlayed?: number;
	accuracy?: number;
	headshots?: number;
	killsPerMinute?: number;
	scorePerMinute?: number;
	longestHeadShot?: number;
	highestKillStreak?: number;
	roundsPlayed?: number;
	revives?: number;
	killAssists?: number;
	headShots?: number;
	hasResults?: boolean;
	errors?: string[];
};

async function gGet(path: string): Promise<string | null> {
	try {
		const r = await fetch(`${BASE}${path}`, {
			cache: "no-store",
			signal: AbortSignal.timeout(TIMEOUT),
		});
		if (!r.ok) return null;
		return await r.text();
	} catch {
		return null;
	}
}

function parseRaw(text: string): RawStats | null {
	try {
		return JSON.parse(text) as RawStats;
	} catch {
		return null;
	}
}

function mapStats(game: string, raw: RawStats): BfStats | null {
	if (raw.errors?.length) return null;
	if (raw.hasResults === false) return null;
	if (!raw.kills && !raw.deaths && !raw.secondsPlayed) return null;
	return {
		game,
		userName: raw.userName ?? "",
		rank: raw.rank ?? 0,
		rankName: raw.rankName ?? "",
		kills: raw.kills ?? 0,
		deaths: raw.deaths ?? 0,
		kd: raw.deaths ? Math.round(((raw.kills ?? 0) / raw.deaths) * 100) / 100 : null,
		wins: raw.wins ?? 0,
		losses: raw.loses ?? 0,
		winPercent: raw.winPercent ?? null,
		secondsPlayed: raw.secondsPlayed ?? 0,
		accuracy: raw.accuracy ?? null,
		headshotPct: raw.headshots ?? null,
		killsPerMinute: raw.killsPerMinute ?? null,
		scorePerMinute: raw.scorePerMinute ?? null,
		longestHeadShot: raw.longestHeadShot ?? null,
		highestKillStreak: raw.highestKillStreak ?? 0,
		roundsPlayed: raw.roundsPlayed ?? 0,
		revives: typeof raw.revives === "number" ? Math.round(raw.revives) : 0,
		killAssists: typeof raw.killAssists === "number" ? Math.round(raw.killAssists) : 0,
		headShots: raw.headShots ?? 0,
	};
}

export async function searchBfPersona(name: string): Promise<BfPersona | null> {
	const text = await gGet(`/bfglobal/search/?name=${encodeURIComponent(name)}`);
	if (!text) return null;
	try {
		const list = JSON.parse(text) as { personaId: string; personaName: string; avatar?: string }[];
		const match = list.find((p) => p.personaName.toLowerCase() === name.toLowerCase()) ?? list[0];
		if (!match) return null;
		return {
			personaId: match.personaId,
			personaName: match.personaName,
			avatar: match.avatar ?? null,
		};
	} catch {
		return null;
	}
}

const GAMES = ["bf1", "bf4", "bfv", "bf2042", "bf6"] as const;
export type BfGame = (typeof GAMES)[number];

export async function fetchBfStats(personaId: string): Promise<Partial<Record<BfGame, BfStats>>> {
	const results = await Promise.all(
		GAMES.map(async (game) => {
			const text = await gGet(
				`/${game}/stats/?format_values=false&playerid=${encodeURIComponent(personaId)}&platform=pc&lang=en-us`,
			);
			if (!text) return [game, null] as const;
			const raw = parseRaw(text);
			if (!raw) return [game, null] as const;
			return [game, mapStats(game, raw)] as const;
		}),
	);
	const out: Partial<Record<BfGame, BfStats>> = {};
	for (const [game, stats] of results) {
		if (stats) out[game] = stats;
	}
	return out;
}
