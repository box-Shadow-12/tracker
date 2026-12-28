const APEX_API = "https://api.mozambiquehe.re";
const FETCH_TIMEOUT_MS = 15000;
const APEX_DELAY_MS = 10000;

let lastApexCall = 0;

async function apexRateLimit() {
	const now = Date.now();
	const wait = APEX_DELAY_MS - (now - lastApexCall);
	if (wait > 0) await new Promise((r) => setTimeout(r, wait));
	lastApexCall = Date.now();
}

export type ApexRank = {
	rankScore: number;
	rankName: string;
	rankDiv: number;
	rankImg: string;
	rankedSeason: string;
};

export type ApexLegendStats = {
	name: string;
	kills: number | null;
	damage: number | null;
	wins: number | null;
	timePlayed: number | null;
};

export type ApexStats = {
	name: string;
	uid: string;
	avatar: string | null;
	level: number;
	toNextLevelPercent: number;
	kills: number | null;
	damage: number | null;
	wins: number | null;
	kd: number | null;
	rank: ApexRank | null;
	arenaRank: ApexRank | null;
	selectedLegend: string | null;
	legends: ApexLegendStats[];
};

type BridgeResponse = {
	global?: {
		name?: string;
		uid?: number;
		avatar?: string;
		level?: number;
		toNextLevelPercent?: number;
		rank?: {
			rankScore?: number;
			rankName?: string;
			rankDiv?: number;
			rankImg?: string;
			rankedSeason?: string;
		};
		arena?: {
			rankScore?: number;
			rankName?: string;
			rankDiv?: number;
			rankImg?: string;
			rankedSeason?: string;
		};
	};
	legends?: {
		selected?: {
			LegendName?: string;
			data?: { name: string; value: number }[];
		};
		all?: Record<
			string,
			{
				data?: { name: string; value: number }[];
				gameInfo?: {
					kills?: number;
					damage?: number;
					wins?: number;
					timePlayed?: number;
				};
			}
		>;
	};
	total?: Record<string, { name: string; value: number }>;
};

function findStat(
	data: { name: string; value: number }[] | undefined,
	...names: string[]
): number | null {
	if (!data) return null;
	for (const name of names) {
		const found = data.find((d) =>
			d.name.toLowerCase().includes(name.toLowerCase()),
		);
		if (found != null) return found.value;
	}
	return null;
}

export async function fetchApexStats(
	playerIdentifier: string,
): Promise<ApexStats | null> {
	const key = process.env.APEX_API_KEY;
	if (!key || !playerIdentifier) return null;

	try {
		const url = new URL(`${APEX_API}/bridge`);
		url.searchParams.set("auth", key);
		url.searchParams.set("platform", "PC");

		if (/^\d+$/.test(playerIdentifier)) {
			url.searchParams.set("uid", playerIdentifier);
		} else {
			url.searchParams.set("player", playerIdentifier);
		}

		await apexRateLimit();
		const r = await fetch(url.toString(), {
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});

		if (!r.ok) return null;
		const data = (await r.json()) as BridgeResponse;
		if (!data.global) return null;

		const g = data.global;
		const total = data.total ?? {};
		const kills =
			total["kills"]?.value ??
			findStat(data.legends?.selected?.data, "kill") ??
			null;
		const damage = total["damage"]?.value ?? null;
		const wins = total["wins"]?.value ?? null;
		const deaths = total["deaths"]?.value ?? null;
		const kd =
			kills != null && deaths != null && deaths > 0
				? Math.round((kills / deaths) * 100) / 100
				: null;

		const legends: ApexLegendStats[] = Object.entries(data.legends?.all ?? {})
			.map(([name, leg]) => ({
				name,
				kills: leg.gameInfo?.kills ?? findStat(leg.data, "kill") ?? null,
				damage: leg.gameInfo?.damage ?? findStat(leg.data, "damage") ?? null,
				wins: leg.gameInfo?.wins ?? findStat(leg.data, "win") ?? null,
				timePlayed: leg.gameInfo?.timePlayed ?? null,
			}))
			.filter((l) => l.kills != null || l.damage != null);

		const rank: ApexRank | null = g.rank?.rankName
			? {
					rankScore: g.rank.rankScore ?? 0,
					rankName: g.rank.rankName,
					rankDiv: g.rank.rankDiv ?? 0,
					rankImg: g.rank.rankImg ?? "",
					rankedSeason: g.rank.rankedSeason ?? "",
				}
			: null;

		const arenaRank: ApexRank | null = g.arena?.rankName
			? {
					rankScore: g.arena.rankScore ?? 0,
					rankName: g.arena.rankName,
					rankDiv: g.arena.rankDiv ?? 0,
					rankImg: g.arena.rankImg ?? "",
					rankedSeason: g.arena.rankedSeason ?? "",
				}
			: null;

		return {
			name: g.name ?? playerIdentifier,
			uid: String(g.uid ?? ""),
			avatar: g.avatar ?? null,
			level: g.level ?? 0,
			toNextLevelPercent: g.toNextLevelPercent ?? 0,
			kills,
			damage,
			wins,
			kd,
			rank,
			arenaRank,
			selectedLegend: data.legends?.selected?.LegendName ?? null,
			legends,
		};
	} catch {
		return null;
	}
}
