import { db } from "@/lib/firebase-admin";

const BASE = process.env.SC_BASE ?? "https://eapi.stalcraft.net";
const REGION = "RU";
const FETCH_TIMEOUT_MS = 15_000;

export type SessionParticipant = {
	username: string;
	death: number;
	mobKills: number;
	damageReceived: number;
	damageDealt: number;
	armorClass: string;
	armorItemId: string | null;
	armorLevel: number;
	primaryWeaponItemId: string | null;
	primaryWeaponLevel: number;
	secondaryWeaponItemId: string | null;
	secondaryWeaponLevel: number;
};

export type OperationSession = {
	id: number;
	map: string;
	startTime: string;
	endTime: string;
	difficulty: number;
	sessionDurationSeconds: number;
	difficultyReward: number;
	participants: SessionParticipant[];
};

export type ItemPrice = {
	itemId: string;
	minBuyout: number | null;
	lastSale: number | null;
	fetchedAt: string;
};

export type GearValuation = {
	armorItemId: string | null;
	armorPrice: number | null;
	primaryWeaponItemId: string | null;
	primaryPrice: number | null;
	secondaryWeaponItemId: string | null;
	secondaryPrice: number | null;
	totalPrice: number | null;
	fetchedAt: string;
};

export type PlayerSessionStats = {
	totalSessions: number;
	totalMobKills: number;
	totalDeaths: number;
	totalDamageDealt: number;
	totalDamageReceived: number;
	avgDamageDealt: number | null;
	mobKd: number | null;
	gear: GearValuation | null;
	lastSessionAt: string | null;
};

async function scGet<T>(
	path: string,
	params: Record<string, string> = {},
): Promise<T | null> {
	const token = process.env.SC_TOKEN;
	if (!token) throw new Error("SC_TOKEN not set");
	const url = new URL(`${BASE}${path}`);
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
	try {
		const r = await fetch(url.toString(), {
			headers: { Authorization: `Bearer ${token}` },
			cache: "no-store",
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (!r.ok) return null;
		return (await r.json()) as T;
	} catch {
		return null;
	}
}

export async function fetchPlayerSessions(
	username: string,
	after?: string,
): Promise<OperationSession[]> {
	const params: Record<string, string> = {
		username,
		limit: "100",
		sort: "date_finish",
		order: "asc",
	};
	if (after) params.after = after;

	const data = await scGet<{ total: number; sessions: OperationSession[] }>(
		`/${REGION}/operations/sessions`,
		params,
	);
	return data?.sessions ?? [];
}

export async function fetchItemMinBuyout(
	itemId: string,
): Promise<number | null> {
	const data = await scGet<{ total: number; lots: { buyoutPrice: number }[] }>(
		`/${REGION}/auction/${encodeURIComponent(itemId)}/lots`,
		{ limit: "1", sort: "buyout_price", order: "asc" },
	);
	const price = data?.lots?.[0]?.buyoutPrice ?? null;
	return price;
}

export async function fetchItemLastSale(
	itemId: string,
): Promise<number | null> {
	const data = await scGet<{ total: number; prices: { price: number }[] }>(
		`/${REGION}/auction/${encodeURIComponent(itemId)}/history`,
		{ limit: "1" },
	);
	return data?.prices?.[0]?.price ?? null;
}

export async function fetchItemPrice(itemId: string): Promise<number | null> {
	const [buyout, sale] = await Promise.all([
		fetchItemMinBuyout(itemId),
		fetchItemLastSale(itemId),
	]);
	return buyout ?? sale ?? null;
}

export async function fetchGearValuation(
	session: OperationSession,
	username: string,
): Promise<GearValuation> {
	const participant = session.participants.find(
		(p) => p.username.toLowerCase() === username.toLowerCase(),
	);
	const now = new Date().toISOString();

	if (!participant) {
		return {
			armorItemId: null,
			armorPrice: null,
			primaryWeaponItemId: null,
			primaryPrice: null,
			secondaryWeaponItemId: null,
			secondaryPrice: null,
			totalPrice: null,
			fetchedAt: now,
		};
	}

	const ids = [
		participant.armorItemId,
		participant.primaryWeaponItemId,
		participant.secondaryWeaponItemId,
	];
	const uniqueIds = [...new Set(ids.filter((id): id is string => id != null))];
	const prices = await Promise.all(
		uniqueIds.map(async (id) => [id, await fetchItemPrice(id)] as const),
	);
	const priceMap = new Map(prices);

	const armorPrice = participant.armorItemId
		? (priceMap.get(participant.armorItemId) ?? null)
		: null;
	const primaryPrice = participant.primaryWeaponItemId
		? (priceMap.get(participant.primaryWeaponItemId) ?? null)
		: null;
	const secondaryPrice = participant.secondaryWeaponItemId
		? (priceMap.get(participant.secondaryWeaponItemId) ?? null)
		: null;

	const parts = [armorPrice, primaryPrice, secondaryPrice].filter(
		(p): p is number => p != null,
	);
	const totalPrice = parts.length > 0 ? parts.reduce((a, b) => a + b, 0) : null;

	return {
		armorItemId: participant.armorItemId ?? null,
		armorPrice,
		primaryWeaponItemId: participant.primaryWeaponItemId ?? null,
		primaryPrice,
		secondaryWeaponItemId: participant.secondaryWeaponItemId ?? null,
		secondaryPrice,
		totalPrice,
		fetchedAt: now,
	};
}

export async function persistSessions(
	playerName: string,
	sessions: OperationSession[],
): Promise<number> {
	if (!sessions.length) return 0;
	const playerRef = db.collection("players").doc(playerName);
	const sessRef = playerRef.collection("sessions");

	const ids = sessions.map((s) => String(s.id));
	const existingSnaps = await Promise.all(
		ids.map((id) => sessRef.doc(id).get()),
	);
	const existingSet = new Set(
		existingSnaps.filter((s) => s.exists).map((s) => s.id),
	);

	const batch = db.batch();
	let count = 0;
	for (const session of sessions) {
		const idStr = String(session.id);
		if (existingSet.has(idStr)) continue;
		batch.set(sessRef.doc(idStr), {
			...session,
			savedAt: new Date(),
		});
		count++;
	}
	if (count > 0) await batch.commit();
	return count;
}

export async function buildSessionStats(
	playerName: string,
): Promise<PlayerSessionStats> {
	const playerRef = db.collection("players").doc(playerName);
	const [playerSnap, sessionsSnap] = await Promise.all([
		playerRef.get(),
		playerRef
			.collection("sessions")
			.orderBy("endTime", "desc")
			.limit(200)
			.get(),
	]);

	let totalSessions = 0;
	let totalMobKills = 0;
	let totalDeaths = 0;
	let totalDamageDealt = 0;
	let totalDamageReceived = 0;
	let lastSessionAt: string | null = null;

	for (const doc of sessionsSnap.docs) {
		const s = doc.data() as OperationSession;
		const me = s.participants?.find(
			(p) => p.username?.toLowerCase() === playerName.toLowerCase(),
		);
		if (!me) continue;
		totalSessions++;
		totalMobKills += me.mobKills ?? 0;
		totalDeaths += me.death ?? 0;
		totalDamageDealt += me.damageDealt ?? 0;
		totalDamageReceived += me.damageReceived ?? 0;
		if (!lastSessionAt || s.endTime > lastSessionAt) lastSessionAt = s.endTime;
	}

	const gear = (playerSnap.data()?.gear as GearValuation | undefined) ?? null;

	return {
		totalSessions,
		totalMobKills,
		totalDeaths,
		totalDamageDealt,
		totalDamageReceived,
		avgDamageDealt: totalSessions > 0 ? totalDamageDealt / totalSessions : null,
		mobKd:
			totalDeaths > 0
				? totalMobKills / totalDeaths
				: totalMobKills > 0
					? totalMobKills
					: null,
		gear,
		lastSessionAt,
	};
}
