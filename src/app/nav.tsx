"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
	{ href: "/stalcraft", label: "Stalcraft" },
	{ href: "/steam", label: "Steam" },
];

export default function Nav() {
	const path = usePathname();
	return (
		<nav className="mb-8 flex items-center justify-between gap-4">
			<div className="flex items-center gap-1 rounded-md border border-white/[0.07] bg-white/[0.02] p-0.5">
				{LINKS.map((l) => {
					const active = path.startsWith(l.href);
					return (
						<Link
							key={l.href}
							href={l.href}
							className={`rounded px-3 py-1 text-xs transition-colors ${
								active
									? "bg-white/10 text-zinc-100"
									: "text-zinc-500 hover:text-zinc-300"
							}`}
						>
							{l.label}
						</Link>
					);
				})}
			</div>
			<Link href="/" className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors">
				← Главная
			</Link>
		</nav>
	);
}
