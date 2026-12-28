import Link from "next/link";

const TRACKERS = [
	{
		href: "/stalcraft",
		label: "Stalcraft",
		desc: "K/D · Экономика · Бои · Лидеры · Активность",
		icon: (
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
			</svg>
		),
		accent: "text-orange-400",
		ring: "hover:border-orange-500/30",
		glow: "group-hover:opacity-100 from-orange-500/5",
	},
	{
		href: "/steam",
		label: "Steam",
		desc: "Онлайн · Текущая игра · Часы за период · Топ игр",
		icon: (
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<circle cx="12" cy="12" r="10" />
				<path d="M12 8v4l3 3" />
			</svg>
		),
		accent: "text-blue-400",
		ring: "hover:border-blue-500/30",
		glow: "group-hover:opacity-100 from-blue-500/5",
	},
];

export default function Home() {
	return (
		<main className="flex min-h-screen flex-col items-center justify-center bg-[#0a0a0b] px-6">
			<div className="w-full max-w-sm">
				<div className="mb-10 text-center">
					<div className="mb-3 inline-flex size-10 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04]">
						<svg
							width="18"
							height="18"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
							className="text-zinc-300"
						>
							<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
						</svg>
					</div>
					<h1 className="text-lg font-semibold tracking-tight text-zinc-100">
						Tracker
					</h1>
					<p className="mt-1 text-sm text-zinc-600">Выберите трекер</p>
				</div>

				<div className="flex flex-col gap-2">
					{TRACKERS.map((t) => (
						<Link
							key={t.href}
							href={t.href}
							className={`group relative overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 transition-colors ${t.ring}`}
						>
							<div
								className={`pointer-events-none absolute inset-0 bg-gradient-to-br opacity-0 transition-opacity ${t.glow} to-transparent`}
							/>

							<div className="relative flex items-center gap-3">
								<div className={`shrink-0 ${t.accent}`}>{t.icon}</div>
								<div className="min-w-0 flex-1">
									<p className="text-sm font-medium text-zinc-100">{t.label}</p>
									<p className="mt-0.5 text-xs text-zinc-500">{t.desc}</p>
								</div>
								<svg
									width="14"
									height="14"
									viewBox="0 0 16 16"
									fill="currentColor"
									className="shrink-0 text-zinc-700 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-500"
								>
									<path d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" />
								</svg>
							</div>
						</Link>
					))}
				</div>
			</div>
		</main>
	);
}
