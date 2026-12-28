import { getApp, getApps, initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const app = getApps().length
	? getApp()
	: initializeApp({
			apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
			projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
			appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
		});

export const clientDb = getFirestore(app);
