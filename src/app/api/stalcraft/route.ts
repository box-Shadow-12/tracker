import { db } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";

const authed = (req: Request) =>
	!!process.env.CRON_SECRET &&
	req.headers.get("x-admin-secret") === process.env.CRON_SECRET;

const validName = (n: unknown): n is string =>
	typeof n === "string" && /^[\p{L}\p{N}_.\-]{2,32}$/u.test(n);

export async function GET(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });
	const refs = await db.collection("players").listDocuments();
	return NextResponse.json({ players: refs.map((r) => r.id).sort() });
}

export async function POST(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });
	const body = await req.json().catch(() => null);
	const name = body?.name;
	if (!validName(name))
		return NextResponse.json({ error: "bad name" }, { status: 400 });
	const ref = db.collection("players").doc(name);
	if ((await ref.get()).exists)
		return NextResponse.json({ error: "exists" }, { status: 409 });
	await ref.set({ addedAt: FieldValue.serverTimestamp() });
	return NextResponse.json({ ok: true, name });
}

export async function DELETE(req: Request) {
	if (!authed(req))
		return NextResponse.json({ error: "unauthorized" }, { status: 401 });
	const name = new URL(req.url).searchParams.get("name");
	if (!validName(name))
		return NextResponse.json({ error: "bad name" }, { status: 400 });
	await db.recursiveDelete(db.collection("players").doc(name));
	return NextResponse.json({ ok: true, name });
}
