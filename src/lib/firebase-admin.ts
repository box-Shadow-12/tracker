import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import "server-only";

const t0 = performance.now();
const ms = () => Math.round(performance.now() - t0);
const existing = getApps()[0];
console.log(
	`[firebase] module load start existing=${Boolean(existing)} ` +
		`hasProject=${Boolean(process.env.FIREBASE_PROJECT_ID)} ` +
		`hasEmail=${Boolean(process.env.FIREBASE_CLIENT_EMAIL)} ` +
		`hasKey=${Boolean(process.env.FIREBASE_PRIVATE_KEY)}`,
);

const app =
	existing ??
	initializeApp({
		credential: cert({
			projectId: process.env.FIREBASE_PROJECT_ID,
			clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
			privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
		}),
	});
console.log(`[firebase] app ready=${ms()}ms`);

export const db = getFirestore(app);
console.log(`[firebase] firestore ready=${ms()}ms`);

const g = globalThis as { __fsSettings?: boolean };
if (!g.__fsSettings) {
	g.__fsSettings = true;
	try {
		db.settings({ preferRest: true });
		console.log(`[firebase] settings preferRest=true ${ms()}ms`);
	} catch (e) {
		console.log(`[firebase] settings ERROR ${String(e)}`);
	}
}

console.log(`[firebase] module load done=${ms()}ms`);
