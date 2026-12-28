import Link from "next/link";

const TRACKERS = [
	{
		href: "/stalcraft",
		label: "Stalcraft",
		desc: "K/D · Экономика · Бои · Лидеры · Активность",
		icon: (
			<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
				<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
			</svg>
		),
	},
	{
		href: "/steam",
		label: "Steam",
		desc: "Онлайн · Игровое время · Статистика · Лидеры",
		icon: (
			<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
				<circle cx="12" cy="12" r="10" />
				<path d="M12 8v4l3 3" />
			</svg>
		),
	},
];

export default function Home() {
	return (
		<main className="flex min-h-screen flex-col items-center justify-center bg-[#0a0a0b] px-6">
			<div className="w-full max-w-sm">
				<div className="mb-8 flex items-center gap-3">
					<div className="flex size-8 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03]">
						<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-zinc-400">
							<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
						</svg>
					</div>
					<div>
						<p className="text-sm font-medium text-zinc-200">Tracker</p>
						<p className="text-xs text-zinc-600">Выберите раздел</p>
					</div>
				</div>

				<div className="overflow-hidden rounded-lg border border-white/[0.07]">
					{TRACKERS.map((t, i) => (
						<Link
							key={t.href}
							href={t.href}
							className={`group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.03] ${i > 0 ? "border-t border-white/[0.05]" : ""}`}
						>
							<span className="shrink-0 text-zinc-500 transition-colors group-hover:text-zinc-300">
								{t.icon}
							</span>
							<div className="min-w-0 flex-1">
								<p className="text-sm text-zinc-200">{t.label}</p>
								<p className="mt-0.5 text-xs text-zinc-600">{t.desc}</p>
							</div>
							<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" className="shrink-0 text-zinc-700 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-500">
								<path d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" />
							</svg>
						</Link>
					))}
				</div>
			</div>
		</main>
	);
}
