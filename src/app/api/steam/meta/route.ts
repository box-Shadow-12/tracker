import { db } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";

const authed = (req: Request) =>
	!!process.env.CRON_SECRET &&
	req.headers.get("x-admin-secret") === process.env.CRON_SECRET;

const validSteamId = (id: unknown): id is string =>
	typeof id === "string" && /^\d{17}$/.test(id);

const ALLOWED_META_FIELDS = new Set(["pubgName", "apexUid", "apexName", "r6Name", "bfPersonaId", "osuName"]);

export async function GET(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });

	const steamid = new URL(req.url).searchParams.get("steamid");
	if (!validSteamId(steamid))
		return NextResponse.json({ error: "bad steamid" }, { status: 400 });

	const snap = await db.collection("steam_players").doc(steamid).get();
	if (!snap.exists)
		return NextResponse.json({ error: "not found" }, { status: 404 });

	const data = snap.data() ?? {};
	const meta: Record<string, unknown> = {};
	for (const field of ALLOWED_META_FIELDS) {
		if (field in data) meta[field] = data[field];
	}
	return NextResponse.json({ steamid, meta });
}

export async function POST(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });

	const body = await req.json().catch(() => null);
	const { steamid, ...fields } = body ?? {};

	if (!validSteamId(steamid))
		return NextResponse.json({ error: "bad steamid" }, { status: 400 });

	const ref = db.collection("steam_players").doc(steamid);
	if (!(await ref.get()).exists)
		return NextResponse.json(
			{ error: "player not found — add via POST /api/steam first" },
			{ status: 404 },
		);

	const update: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(fields)) {
		if (!ALLOWED_META_FIELDS.has(key))
			return NextResponse.json(
				{ error: `unknown field: ${key}` },
				{ status: 400 },
			);
		if (typeof value !== "string" || !value.trim())
			return NextResponse.json(
				{ error: `${key} must be a non-empty string` },
				{ status: 400 },
			);
		update[key] = value.trim();
	}

	if (!Object.keys(update).length)
		return NextResponse.json({ error: "no fields to update" }, { status: 400 });

	await ref.set(update, { merge: true });
	return NextResponse.json({ ok: true, steamid, updated: update });
}

export async function DELETE(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });

	const url = new URL(req.url);
	const steamid = url.searchParams.get("steamid");
	const field = url.searchParams.get("field");

	if (!validSteamId(steamid))
		return NextResponse.json({ error: "bad steamid" }, { status: 400 });
	if (!field || !ALLOWED_META_FIELDS.has(field))
		return NextResponse.json(
			{ error: `unknown field: ${field}` },
			{ status: 400 },
		);

	await db
		.collection("steam_players")
		.doc(steamid)
		.update({
			[field]: FieldValue.delete(),
		});
	return NextResponse.json({ ok: true, steamid, deleted: field });
}
