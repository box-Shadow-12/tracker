import Nav from "@/app/nav";
import SteamClient from "./steam-client";

export const metadata = {
	title: "Steam Tracker",
};

export default function Page() {
	return (
		<main className="min-h-screen bg-[#0a0a0b] px-6 py-10 text-[#e6e6e8]">
			<div className="mx-auto max-w-6xl">
				<Nav />
				<SteamClient />
			</div>
		</main>
	);
}
