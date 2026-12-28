import { db } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";

const authed = (req: Request) =>
	!!process.env.CRON_SECRET &&
	req.headers.get("x-admin-secret") === process.env.CRON_SECRET;

const validSteamId = (id: unknown): id is string =>
	typeof id === "string" && /^\d{17}$/.test(id);

export async function GET(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });
	const refs = await db.collection("steam_players").listDocuments();
	return NextResponse.json({ players: refs.map((r) => r.id).sort() });
}

export async function POST(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });
	const body = await req.json().catch(() => null);
	const steamid = body?.steamid;
	if (!validSteamId(steamid))
		return NextResponse.json({ error: "bad steamid (need 17-digit id)" }, { status: 400 });
	const ref = db.collection("steam_players").doc(steamid);
	if ((await ref.get()).exists)
		return NextResponse.json({ error: "exists" }, { status: 409 });
	await ref.set({ addedAt: FieldValue.serverTimestamp() });
	return NextResponse.json({ ok: true, steamid });
}

export async function DELETE(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });
	const steamid = new URL(req.url).searchParams.get("steamid");
	if (!validSteamId(steamid))
		return NextResponse.json({ error: "bad steamid" }, { status: 400 });
	await db.recursiveDelete(db.collection("steam_players").doc(steamid));
	return NextResponse.json({ ok: true, steamid });
}
