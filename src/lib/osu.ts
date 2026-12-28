const BASE = "https://osu.ppy.sh/api/v2";
const TOKEN_URL = "https://osu.ppy.sh/oauth/token";
const TIMEOUT = 15_000;

export type OsuStats = {
	userId: number;
	username: string;
	avatar: string | null;
	globalRank: number | null;
	countryRank: number | null;
	country: string;
	pp: number | null;
	accuracy: number | null;
	playCount: number;
	playTime: number;
	level: number;
	hitCount: number;
	maxCombo: number | null;
	rankSsh: number;
	rankSs: number;
	rankSh: number;
	rankS: number;
	rankA: number;
};

type TokenCache = { token: string; expiresAt: number };
let tokenCache: TokenCache | null = null;

async function getToken(): Promise<string | null> {
	if (tokenCache && Date.now() < tokenCache.expiresAt - 60_000) {
		return tokenCache.token;
	}
	const clientId = process.env.OSU_CLIENT_ID;
	const clientSecret = process.env.OSU_CLIENT_SECRET;
	if (!clientId || !clientSecret) return null;
	try {
		const r = await fetch(TOKEN_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				client_id: Number(clientId),
				client_secret: clientSecret,
				grant_type: "client_credentials",
				scope: "public",
			}),
			signal: AbortSignal.timeout(TIMEOUT),
		});
		if (!r.ok) return null;
		const data = (await r.json()) as { access_token: string; expires_in: number };
		tokenCache = {
			token: data.access_token,
			expiresAt: Date.now() + data.expires_in * 1000,
		};
		return tokenCache.token;
	} catch {
		return null;
	}
}

export async function fetchOsuStats(username: string): Promise<OsuStats | null> {
	const token = await getToken();
	if (!token) return null;
	try {
		const r = await fetch(`${BASE}/users/${encodeURIComponent(username)}/osu`, {
			headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
			cache: "no-store",
			signal: AbortSignal.timeout(TIMEOUT),
		});
		if (!r.ok) return null;
		const d = await r.json() as {
			id: number;
			username: string;
			avatar_url: string;
			country_code: string;
			statistics?: {
				global_rank: number | null;
				country_rank: number | null;
				pp: number | null;
				hit_accuracy: number | null;
				play_count: number;
				play_time: number | null;
				level: { current: number };
				total_hits: number;
				maximum_combo: number | null;
				grade_counts: {
					ssh: number;
					ss: number;
					sh: number;
					s: number;
					a: number;
				};
			};
		};
		const s = d.statistics;
		return {
			userId: d.id,
			username: d.username,
			avatar: d.avatar_url ?? null,
			globalRank: s?.global_rank ?? null,
			countryRank: s?.country_rank ?? null,
			country: d.country_code ?? "",
			pp: s?.pp ?? null,
			accuracy: s?.hit_accuracy ?? null,
			playCount: s?.play_count ?? 0,
			playTime: s?.play_time ?? 0,
			level: s?.level.current ?? 0,
			hitCount: s?.total_hits ?? 0,
			maxCombo: s?.maximum_combo ?? null,
			rankSsh: s?.grade_counts.ssh ?? 0,
			rankSs: s?.grade_counts.ss ?? 0,
			rankSh: s?.grade_counts.sh ?? 0,
			rankS: s?.grade_counts.s ?? 0,
			rankA: s?.grade_counts.a ?? 0,
		};
	} catch {
		return null;
	}
}
