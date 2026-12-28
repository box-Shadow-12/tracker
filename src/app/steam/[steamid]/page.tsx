import Nav from "@/app/nav";
import { Suspense } from "react";
import ProfileClient from "./profile-client";

export const dynamic = "force-dynamic";

export default async function Page({
	params,
}: {
	params: Promise<{ steamid: string }>;
}) {
	const { steamid } = await params;
	return (
		<main className="min-h-screen bg-[#0a0a0b] px-6 py-10 text-[#e6e6e8]">
			<div className="mx-auto max-w-6xl">
				<Suspense>
					<Nav />
				</Suspense>
				<ProfileClient steamid={steamid} />
			</div>
		</main>
	);
}
