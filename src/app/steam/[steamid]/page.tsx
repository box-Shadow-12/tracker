import Nav from "@/app/nav";
import Link from "next/link";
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
					<Link
						href="/steam"
						className="mb-6 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-300"
					>
						<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
							<path d="M9.78 4.22a.75.75 0 0 1 0 1.06L7.06 8l2.72 2.72a.75.75 0 1 1-1.06 1.06L5.47 8.53a.75.75 0 0 1 0-1.06l3.25-3.25a.75.75 0 0 1 1.06 0Z" />
						</svg>
						Все игроки
					</Link>
				</Suspense>
				<ProfileClient steamid={steamid} />
			</div>
		</main>
	);
}
