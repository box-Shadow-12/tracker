"use client";

import type { PeriodKey, PlayerView, Totals } from "@/lib/dashboard";
import { clientDb } from "@/lib/firebase-client";
import type { GearValuation } from "@/lib/stalcraft-sessions";
import { doc, onSnapshot } from "firebase/firestore";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

type SortKey = "hours" | "kd" | "kills" | "money" | "farm";

const ONLINE_MS = 20 * 60 * 1000;
const STALE_MS = 20 * 60 * 1000;

const RANKS: Record<string, string> = {
	LEADER: "Лидер",
	OFFICER: "Офицер",
	COMMANDER: "Командир",
	MEMBER: "Участник",
	RECRUIT: "Новобранец",
};

const ALLIANCES: Record<string, string> = {
	duty: "Долг",
	freedom: "Свобода",
	stalkers: "Сталкеры",
	bandits: "Бандиты",
	merc: "Наёмники",
};

function add(target: Totals, delta: Totals) {
	for (const [k, v] of Object.entries(delta)) target[k] = (target[k] ?? 0) + v;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

function metrics(t: Totals) {
	const kil = t.kil ?? 0;
	const dea = t.dea ?? 0;
	const dn = dea - (t.suicides ?? 0);
	const hours = (t["pla-tim"] ?? 0) / 3.6e6;
	const trade = t["mon-gai-tra"] ?? 0;
	const quest = t["mon-gai-que"] ?? 0;
	const drop = t["mon-gai-dro"] ?? 0;
	const arena = t["earned-on-arenas"] ?? 0;
	const deliv = t["tpacks-money"] ?? 0;
	const farm = quest + drop + arena + deliv;
	const total = trade + farm;
	const battles = t["part-bf"] ?? 0;
	const wins = t["won-bf"] ?? 0;
	const fired = t["sho-fir"] ?? 0;
	const hits = t["sho-hit"] ?? 0;
	const heads = t["sho-hea"] ?? 0;
	const bought = t["ite-bou-tra"] ?? 0;
	const sold = t["ite-sol-tra"] ?? 0;
	const deals = t.tra ?? 0;
	const duels = t["fights-part"] ?? 0;
	const duelWins = t["won-fights-personal"] ?? 0;
	return {
		hours,
		battle: (t["par-tim"] ?? 0) / 3.6e6,
		kil,
		dea,
		kd: dea > 0 ? kil / dea : null,
		kdNs: dn > 0 ? kil / dn : null,
		battles,
		wins,
		winrate: battles > 0 ? wins / battles : null,
		npc: t["npc-kil"] ?? 0,
		mut: t["mut-kil"] ?? 0,
		dmg: t["dam-dea-pla"] ?? 0,
		trade,
		quest,
		drop,
		arena,
		deliv,
		farm,
		money: total,
		perHour: hours > 0 ? total / hours : null,
		farmPerHour: hours > 0 ? farm / hours : null,
		fired,
		hits,
		heads,
		acc: ratio(hits, fired),
		hs: ratio(heads, hits),
		bought,
		sold,
		deals,
		perItem: sold > 0 ? trade / sold : null,
		perDeal: deals > 0 ? trade / deals : null,
		sellRatio: ratio(sold, bought),
		duels,
		duelWins,
		duelWr: ratio(duelWins, duels),
	};
}
type M = ReturnType<typeof metrics>;

const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number | null) => (n == null ? "—" : n.toFixed(2));
const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);
const pct1 = (n: number | null) =>
	n == null ? "—" : `${(n * 100).toFixed(1)}%`;
const int = (n: number) => Math.round(n).toLocaleString("ru-RU");
function money(n: number | null) {
	if (n == null) return "—";
	const a = Math.abs(n);
	const fmt = (v: number, d: number) =>
		v.toLocaleString("ru-RU", { maximumFractionDigits: d });
	if (a >= 1e9) return `${fmt(n / 1e9, 2)} млрд`;
	if (a >= 1e6) return `${fmt(n / 1e6, 1)} млн`;
	if (a >= 1e3) return `${fmt(n / 1e3, 0)} тыс`;
	return fmt(n, 0);
}
const fmtTime = (s: string | null) =>
	s
		? new Date(s).toLocaleString("ru-RU", {
				timeZone: "Europe/Moscow",
				dateStyle: "short",
				timeStyle: "short",
			})
		: "—";
const fmtDate = (s: string | null) =>
	s
		? new Date(s).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" })
		: "—";

function ago(s: string | null, now: number) {
	if (!s) return "нет данных";
	const m = Math.max(0, Math.round((now - Date.parse(s)) / 60000));
	if (m < 1) return "только что";
	if (m < 60) return `${m} мин назад`;
	const h = Math.floor(m / 60);
	if (h < 24) return `${h} ч назад`;
	return `${Math.floor(h / 24)} д назад`;
}

const isOnline = (p: PlayerView, now: number) =>
	!!p.lastChangeAt && now - Date.parse(p.lastChangeAt) < ONLINE_MS;

const PERIODS: { key: PeriodKey; label: string }[] = [
	{ key: "day", label: "Сегодня" },
	{ key: "week", label: "7 дней" },
	{ key: "month", label: "30 дней" },
];
const SORTS: { key: SortKey; label: string; get: (m: M) => number }[] = [
	{ key: "hours", label: "Часы", get: (m) => m.hours },
	{ key: "kd", label: "K/D", get: (m) => m.kd ?? -1 },
	{ key: "kills", label: "Убийства", get: (m) => m.kil },
	{ key: "money", label: "Деньги", get: (m) => m.money },
	{ key: "farm", label: "Без торговли/ч", get: (m) => m.farmPerHour ?? -1 },
];

type LeaderDef = {
	label: string;
	get: (t: Totals, m: M) => number | null;
	fmt: (n: number) => string;
	asc?: boolean;
};

const hrs = (t: Totals) => (t["pla-tim"] ?? 0) / 3.6e6;
const per = (a: number, b: number) => (b > 0 ? a / b : null);
const fInt = (n: number) => int(n);
const fPct = (n: number) => `${(n * 100).toFixed(1)}%`;
const fNum = (n: number) => n.toFixed(2);
const fMoney = (n: number) => money(n);
const g = (t: Totals, k: string) => t[k] ?? 0;

const st = (label: string, key: string, fmt = fInt): LeaderDef => ({
	label,
	get: (t) => t[key] ?? null,
	fmt,
});

const ph = (label: string, key: string, fmt = f1): LeaderDef => ({
	label,
	get: (t) => per(g(t, key), hrs(t)),
	fmt,
});

const LEADER_GROUPS: { title: string; items: LeaderDef[] }[] = [
	{
		title: "Бой",
		items: [
			{ label: "K/D всего", get: (_, m) => m.kd, fmt: fNum },
			st("Убийств всего", "kil"),
			ph("Убийств в час", "kil"),
			st("Макс. серия убийств", "max-kil-ser"),
			{
				label: "Урон / получено",
				get: (t) => per(g(t, "dam-dea-pla"), g(t, "dam-rec-pla")),
				fmt: fNum,
			},
			st("Урон по игрокам", "dam-dea-pla"),
			st("Получено урона", "dam-rec-pla"),
			{
				label: "Точность",
				get: (_, m) => (m.fired >= 1000 ? m.acc : null),
				fmt: fPct,
			},
			{
				label: "В голову",
				get: (_, m) => (m.hits >= 1000 ? m.hs : null),
				fmt: fPct,
			},
			{ label: "Выстрелов", get: (_, m) => m.fired, fmt: fInt },
			{ label: "Попаданий", get: (_, m) => m.hits, fmt: fInt },
			{ label: "Боёв сыграно", get: (_, m) => m.battles, fmt: fInt },
			{ label: "Дуэлей сыграно", get: (_, m) => m.duels, fmt: fInt },
			{
				label: "Винрейт боёв",
				get: (_, m) => (m.battles >= 20 ? m.winrate : null),
				fmt: fPct,
			},
			{
				label: "Винрейт дуэлей",
				get: (_, m) => (m.duels >= 20 ? m.duelWr : null),
				fmt: fPct,
			},
			st("Убийств ножом", "kni-kil"),
			st("Убийств взрывами", "exp-kil"),
			st("Гранат брошено", "gre-thr"),
			{
				label: "Часов в боях",
				get: (t) => g(t, "par-tim") / 3.6e6,
				fmt: f1,
			},
			{
				label: "Доля времени в боях",
				get: (t) => per(g(t, "par-tim"), g(t, "pla-tim")),
				fmt: fPct,
			},
			{
				label: "Урона на одно убийство",
				get: (t) => per(g(t, "dam-dea-pla"), g(t, "kil")),
				fmt: fInt,
			},
			{
				label: "Убийств на час в боях",
				get: (t) => per(g(t, "kil"), g(t, "par-tim") / 3.6e6),
				fmt: f1,
			},
		],
	},
	{
		title: "Экономика",
		items: [
			{
				label: "Без торговли / час",
				get: (_, m) => m.farmPerHour,
				fmt: fMoney,
			},
			{
				label: "Выручка за предмет",
				get: (_, m) => (m.sold >= 100 ? m.perItem : null),
				fmt: fMoney,
			},
			st("Доход от торговли", "mon-gai-tra", fMoney),
			st("Доход с доставок", "tpacks-money", fMoney),
			st("Доход с заданий", "mon-gai-que", fMoney),
			st("Рекорд денег", "max-mon-amo", fMoney),
			st("Сделок", "tra"),
			st("Куплено предметов", "ite-bou-tra"),
			{
				label: "Общий доход",
				get: (t) =>
					g(t, "mon-gai-tra") + g(t, "mon-gai-que") + g(t, "tpacks-money"),
				fmt: fMoney,
			},
			{
				label: "Общий доход в час",
				get: (t) =>
					per(
						g(t, "mon-gai-tra") + g(t, "mon-gai-que") + g(t, "tpacks-money"),
						hrs(t),
					),
				fmt: fMoney,
			},
			{
				label: "Рекорд денег на час игры",
				get: (t) => per(g(t, "max-mon-amo"), hrs(t)),
				fmt: fMoney,
			},
			{
				label: "Доход на одну смерть",
				get: (t) => per(g(t, "mon-gai-tra") + g(t, "mon-gai-que"), g(t, "dea")),
				fmt: fMoney,
			},
			{
				label: "Доход на одно убийство",
				get: (t) => per(g(t, "mon-gai-tra") + g(t, "mon-gai-que"), g(t, "kil")),
				fmt: fMoney,
			},
			ph("Сделок в час", "tra", fNum),
			{
				label: "Куплено на одну продажу",
				get: (t) => per(g(t, "ite-bou-tra"), g(t, "tra")),
				fmt: fNum,
			},
		],
	},
	{
		title: "PvE и активности",
		items: [
			{ label: "Часов в игре", get: (t) => hrs(t), fmt: f1 },
			st("Убито NPC", "npc-kil"),
			st("Убито мутантов", "mut-kil"),
			st("Артефактов", "art-col"),
			st("Заданий", "que-fin"),
			st("Операций", "completed-ops"),
			st("Крафтов", "hid-wrk-crft"),
			st("Аптечек использовано", "med-sup-use"),
			st("Очки достижений", "ach-points"),
			ph("NPC в час", "npc-kil"),
			ph("Мутантов в час", "mut-kil"),
			ph("Артефактов в час", "art-col", fNum),
			ph("Заданий в час", "que-fin", fNum),
			ph("Крафтов в час", "hid-wrk-crft", fNum),
			ph("Аптечек в час", "med-sup-use"),
			ph("Очков достижений в час", "ach-points", fNum),
			{
				label: "Мутантов на одно убийство игрока",
				get: (t) => per(g(t, "mut-kil"), g(t, "kil")),
				fmt: fNum,
			},
			{
				label: "NPC на одно убийство игрока",
				get: (t) => per(g(t, "npc-kil"), g(t, "kil")),
				fmt: fNum,
			},
			{
				label: "Артефактов на одно убийство",
				get: (t) => per(g(t, "art-col"), g(t, "kil")),
				fmt: fNum,
			},
		],
	},
	{
		title: "Выживаемость",
		items: [
			{
				label: "Самый живучий (смертей в час)",
				get: (t) => per(g(t, "dea"), hrs(t)),
				fmt: f1,
				asc: true,
			},
			{
				label: "Часов жизни на смерть",
				get: (t) => per(hrs(t), g(t, "dea")),
				fmt: fNum,
			},
			{
				label: "Меньше всего смертей",
				get: (t) => t["dea"] ?? null,
				fmt: fInt,
				asc: true,
			},
			{
				label: "Меньше смертей на убийство",
				get: (t) => per(g(t, "dea"), g(t, "kil")),
				fmt: fNum,
				asc: true,
			},
			{
				label: "Получил урона на смерть",
				get: (t) => per(g(t, "dam-rec-pla"), g(t, "dea")),
				fmt: fInt,
			},
			{
				label: "Аптечек на смерть",
				get: (t) => per(g(t, "med-sup-use"), g(t, "dea")),
				fmt: fNum,
			},
			{
				label: "Убийств на смерть в боях",
				get: (t) => per(g(t, "kil"), g(t, "deaths-bf")),
				fmt: fNum,
			},
			{
				label: "Смертей в боях на час боёв",
				get: (t) => per(g(t, "deaths-bf"), g(t, "par-tim") / 3.6e6),
				fmt: f1,
				asc: true,
			},
			{
				label: "Доля смертей в боях",
				get: (t) => per(g(t, "deaths-bf"), g(t, "dea")),
				fmt: fPct,
			},
		],
	},
	{
		title: "Антирекорды",
		items: [
			{
				label: "Смертей в час",
				get: (t) => per(g(t, "dea"), hrs(t)),
				fmt: f1,
			},
			st("Смертей всего", "dea"),
			st("Смертей в боях", "deaths-bf"),
			st("Самоубийств", "suicides"),
			{
				label: "Доля самоубийств",
				get: (t) => per(g(t, "suicides"), g(t, "dea")),
				fmt: fPct,
			},
			st("Смертей от аномалий", "ano-dea"),
			st("Смертей от падения", "fal-dea"),
			st("Смертей от столкновений", "col-dea"),
			{
				label: "Кормушка (смертей на убийство)",
				get: (t) => per(g(t, "dea"), g(t, "kil")),
				fmt: fNum,
			},
			{
				label: "Умер вне боёв",
				get: (t) => Math.max(0, g(t, "dea") - g(t, "deaths-bf")),
				fmt: fInt,
			},
			{
				label: "Доля нелепых смертей",
				get: (t) =>
					per(Math.max(0, g(t, "dea") - g(t, "deaths-bf")), g(t, "dea")),
				fmt: fPct,
			},
			{
				label: "Смертей от аномалий и падений",
				get: (t) => g(t, "ano-dea") + g(t, "fal-dea"),
				fmt: fInt,
			},
			{
				label: "Самый невезучий (винрейт боёв)",
				get: (_, m) => (m.battles >= 20 ? m.winrate : null),
				fmt: fPct,
				asc: true,
			},
			{
				label: "Проигрывает дуэли",
				get: (_, m) => (m.duels >= 20 ? m.duelWr : null),
				fmt: fPct,
				asc: true,
			},
		],
	},
	{
		title: "Тупые рекорды",
		items: [
			{
				label: "Мазила (точность)",
				get: (_, m) => (m.fired >= 1000 ? m.acc : null),
				fmt: fPct,
				asc: true,
			},
			{
				label: "Патронов на одно убийство",
				get: (t, m) => (m.fired >= 1000 ? per(m.fired, g(t, "kil")) : null),
				fmt: f1,
			},
			{
				label: "Гранат на убийство взрывом",
				get: (t) => per(g(t, "gre-thr"), g(t, "exp-kil")),
				fmt: fNum,
			},
			{
				label: "Самоубийств в час",
				get: (t) => per(g(t, "suicides"), hrs(t)),
				fmt: fNum,
			},
			{
				label: "Ножом на 1000 убийств",
				get: (t) => per(g(t, "kni-kil") * 1000, g(t, "kil")),
				fmt: f1,
			},
			{
				label: "Взрывами на 1000 убийств",
				get: (t) => per(g(t, "exp-kil") * 1000, g(t, "kil")),
				fmt: f1,
			},
			{
				label: "Гранат на 1000 выстрелов",
				get: (t, m) =>
					m.fired >= 1000 ? per(g(t, "gre-thr") * 1000, m.fired) : null,
				fmt: f1,
			},
			{
				label: "Торгаш, а не боец (сделок на убийство)",
				get: (t) => per(g(t, "tra"), g(t, "kil")),
				fmt: fNum,
			},
			{
				label: "Крафтов на убийство",
				get: (t) => per(g(t, "hid-wrk-crft"), g(t, "kil")),
				fmt: fNum,
			},
			{
				label: "Заданий на убийство",
				get: (t) => per(g(t, "que-fin"), g(t, "kil")),
				fmt: fNum,
			},
			{
				label: "Пацифист (убийств в час)",
				get: (t) => per(g(t, "kil"), hrs(t)),
				fmt: f1,
				asc: true,
			},
			{
				label: "Гранат на смерть",
				get: (t) => per(g(t, "gre-thr"), g(t, "dea")),
				fmt: fNum,
			},
			{
				label: "Самоубийств на 1000 убийств",
				get: (t) => per(g(t, "suicides") * 1000, g(t, "kil")),
				fmt: f1,
			},
			{
				label: "Больше самоубийств, чем убийств ножом",
				get: (t) => g(t, "suicides") - g(t, "kni-kil"),
				fmt: fInt,
			},
			{
				label: "Лечится и всё равно умирает (аптечек всего)",
				get: (t) => t["med-sup-use"] ?? null,
				fmt: fInt,
			},
			{
				label: "Меньше всего в голову",
				get: (_, m) => (m.hits >= 1000 ? m.hs : null),
				fmt: fPct,
				asc: true,
			},
		],
	},
	{
		title: "Образ жизни",
		items: [
			{
				label: "Мирный житель (время вне боёв)",
				get: (t) => {
					const p = per(g(t, "par-tim"), g(t, "pla-tim"));
					return p == null ? null : 1 - p;
				},
				fmt: fPct,
			},
			{
				label: "Часов вне боёв",
				get: (t) => (g(t, "pla-tim") - g(t, "par-tim")) / 3.6e6,
				fmt: f1,
			},
			{
				label: "Чаще в бою (меньше всего мирных часов)",
				get: (t) => per(g(t, "par-tim"), g(t, "pla-tim")),
				fmt: fPct,
			},
			{
				label: "Меньше всего часов в игре",
				get: (t) => (hrs(t) > 0 ? hrs(t) : null),
				fmt: f1,
				asc: true,
			},
			{
				label: "Ножом, а не стволом",
				get: (t) => per(g(t, "kni-kil"), g(t, "kil")),
				fmt: fPct,
			},
			{
				label: "Любитель взрывов",
				get: (t) => per(g(t, "exp-kil"), g(t, "kil")),
				fmt: fPct,
			},
			{
				label: "Охотник на мутантов",
				get: (t) => per(g(t, "mut-kil"), g(t, "npc-kil") + g(t, "mut-kil")),
				fmt: fPct,
			},
			{
				label: "Сталкер-торговец (сделок в час)",
				get: (t) => per(g(t, "tra"), hrs(t)),
				fmt: fNum,
			},
			{
				label: "Доля денег с торговли",
				get: (t) => {
					const total =
						g(t, "mon-gai-tra") + g(t, "mon-gai-que") + g(t, "tpacks-money");
					return per(g(t, "mon-gai-tra"), total);
				},
				fmt: fPct,
			},
			{
				label: "Доля денег с заданий",
				get: (t) => {
					const total =
						g(t, "mon-gai-tra") + g(t, "mon-gai-que") + g(t, "tpacks-money");
					return per(g(t, "mon-gai-que"), total);
				},
				fmt: fPct,
			},
			{
				label: "Доля денег с доставок",
				get: (t) => {
					const total =
						g(t, "mon-gai-tra") + g(t, "mon-gai-que") + g(t, "tpacks-money");
					return per(g(t, "tpacks-money"), total);
				},
				fmt: fPct,
			},
			{
				label: "Очков достижений на 1000 часов",
				get: (t) => per(g(t, "ach-points") * 1000, hrs(t)),
				fmt: fInt,
			},
		],
	},
];

const DEATH_CAUSES: [string, string][] = [
	["bul-dea", "Пули"],
	["ano-dea", "Аномалии"],
	["fal-dea", "Падение"],
	["exp-dea", "Взрывы"],
	["ble-to-dea", "Кровотечение"],
	["rad-dea", "Радиация"],
	["col-dea", "Столкновения"],
	["suicides", "Самоубийства"],
	["suf-dea", "Удушье"],
];

const ANOMALY_DEATHS: [string, string][] = [
	["ele-ano-dea", "Электро"],
	["fun-ano-dea", "Воронка"],
	["lig-ano-dea", "Молния"],
	["ste-ano-dea", "Пар"],
	["tra-ano-dea", "Трамплин"],
	["car-ano-dea", "Карусель"],
	["kis-ano-dea", "Кисель"],
	["cir-ano-dea", "Циркуляр"],
];

const MUTANTS: [string, string][] = [
	["mut-elp-kil", "elp"],
	["mut-boar-kil", "Кабаны"],
	["mut-flsh-kil", "Плоть"],
	["mut-krv-kil", "Кровососы"],
	["mut-dog-kil", "Собаки"],
	["mut-tush-kil", "Тушканы"],
	["mut-pse-kil", "Псевдособаки"],
	["mut-psi-kil", "mut-psi"],
	["mut-chi-kill", "Химеры"],
	["mut-gig-kil", "Гиганты"],
];

const TIME_KEYS = new Set(["pla-tim", "par-tim"]);
const MONEY_KEYS = new Set([
	"mon-gai-tra",
	"mon-gai-que",
	"mon-gai-dro",
	"earned-on-arenas",
	"tpacks-money",
	"tpacks-money-w",
	"max-mon-amo",
	"hid-mat-mon",
]);
const STAT_LABELS: Record<string, string> = {
	kil: "Убийств всего",
	dea: "Смертей всего",
	"kills-bf": "Убийств в боях",
	"deaths-bf": "Смертей в боях",
	"kills-ops": "Убийств в операциях",
	"part-bf": "Боёв",
	"won-bf": "Побед в боях",
	"lost-bf": "Поражений в боях",
	"fights-part": "Дуэлей",
	"won-fights-personal": "Побед в дуэлях",
	"won-fights-equal": "Побед на равных",
	"sho-fir": "Выстрелов",
	"sho-hit": "Попаданий",
	"sho-hea": "В голову",
	"sho-bod": "В тело",
	"sho-lim": "В конечности",
	"dam-dea-pla": "Урон по игрокам",
	"dam-rec-pla": "Урон получен от игроков",
	"dam-dea-all": "Урон всего",
	"dam-rec-all": "Урон получен всего",
	"max-kil-ser": "Макс. серия",
	"npc-kil": "NPC",
	"mut-kil": "Мутанты",
	"art-col": "Артефактов",
	"mon-gai-tra": "Доход от торговли",
	"mon-gai-que": "Доход с заданий",
	"mon-gai-dro": "Доход с дропа",
	"earned-on-arenas": "Доход с арен",
	"tpacks-money": "Доход с доставок",
	"tpacks-delivered": "Доставок",
	"ite-bou-tra": "Куплено предметов",
	"ite-sol-tra": "Продано предметов",
	tra: "Сделок",
	"max-mon-amo": "Рекорд денег",
	"pla-tim": "Время в игре, ч",
	"par-tim": "Время в боях, ч",
	"que-fin": "Заданий",
	"completed-ops": "Операций",
	"med-sup-use": "Аптечек",
	"ach-points": "Очки достижений",
	"mining-count": "Добыча",
	"scn-cnt": "Сканов",
	"sgn-fnd": "Сигналов найдено",
	"gre-thr": "Гранат брошено",
	"wea-fix": "Починок оружия",
	"arm-fix": "Починок брони",
	"equ-upg": "Улучшений",
	"suc-equ-upg": "Успешных улучшений",
	suicides: "Самоубийства",
};
const statValue = (k: string, v: number) =>
	TIME_KEYS.has(k) ? f1(v / 3.6e6) : MONEY_KEYS.has(k) ? money(v) : int(v);

function Bone({ className }: { className: string }) {
	return (
		<div className={`animate-pulse rounded bg-white/[0.06] ${className}`} />
	);
}

function DashboardSkeleton() {
	return (
		<>
			<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
				<Bone className="h-8 w-56 rounded-md" />
				<Bone className="h-3 w-36" />
			</div>

			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
					<div
						key={i}
						className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4"
					>
						<Bone className="h-3 w-20" />
						<Bone className="mt-3 h-7 w-24" />
						<Bone className="mt-2 h-3 w-28" />
					</div>
				))}
			</div>

			<div className="mt-6 rounded-xl border border-white/[0.07] bg-white/[0.01] px-4 py-3">
				<Bone className="h-4 w-40" />
			</div>

			<div className="mb-3 mt-8 flex items-center justify-between">
				<Bone className="h-4 w-20" />
				<Bone className="h-8 w-64 rounded-md" />
			</div>
			<div className="overflow-hidden rounded-lg border border-white/[0.07]">
				<div className="bg-white/[0.02] px-4 py-3">
					<Bone className="h-3 w-full" />
				</div>
				{[0, 1, 2, 3, 4, 5].map((i) => (
					<div key={i} className="border-t border-white/[0.05] px-4 py-3.5">
						<Bone className="h-4 w-full" />
					</div>
				))}
			</div>

			<Bone className="mb-3 mt-8 h-4 w-20" />
			<div className="grid grid-cols-1 items-start gap-3 md:grid-cols-3">
				{[0, 1, 2, 3, 4, 5].map((i) => (
					<div
						key={i}
						className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4"
					>
						<div className="flex items-center justify-between">
							<Bone className="h-4 w-32" />
							<Bone className="h-3 w-16" />
						</div>
						<Bone className="mt-2 h-3 w-40" />
						<Bone className="mt-2 h-3 w-full" />
						<div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
							{[0, 1, 2, 3].map((j) => (
								<div key={j}>
									<Bone className="h-3 w-12" />
									<Bone className="mt-1.5 h-4 w-16" />
								</div>
							))}
						</div>
						<div className="mt-4 flex h-8 items-end gap-1">
							{[0, 1, 2, 3, 4, 5, 6].map((j) => (
								<Bone key={j} className="flex-1" />
							))}
						</div>
						<Bone className="mt-3 h-8 w-full" />
					</div>
				))}
			</div>
		</>
	);
}

function Tabs<T extends string>({
	items,
	active,
	onChange,
}: {
	items: { key: T; label: string }[];
	active: T;
	onChange: (k: T) => void;
}) {
	return (
		<div className="inline-flex max-w-full flex-wrap rounded-md border border-white/[0.07] bg-white/[0.02] p-0.5 text-xs">
			{items.map((it) => (
				<button
					type="button"
					key={it.key}
					onClick={() => onChange(it.key)}
					className={`rounded px-3 py-1 transition-colors ${
						it.key === active
							? "bg-white/10 text-zinc-100"
							: "text-zinc-500 hover:text-zinc-300"
					}`}
				>
					{it.label}
				</button>
			))}
		</div>
	);
}

function Kpi({
	label,
	value,
	sub,
}: {
	label: string;
	value: string;
	sub?: string;
}) {
	return (
		<div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
			<p className="text-xs text-zinc-500">{label}</p>
			<p className="mt-1.5 text-2xl font-medium tabular-nums tracking-tight">
				{value}
			</p>
			{sub && <p className="mt-0.5 text-xs text-zinc-600">{sub}</p>}
		</div>
	);
}

function Mini({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className="text-[11px] text-zinc-500">{label}</p>
			<p className="mt-0.5 text-sm tabular-nums">{value}</p>
		</div>
	);
}

function Grid({ children }: { children: ReactNode }) {
	return <div className="grid grid-cols-3 gap-x-4 gap-y-3">{children}</div>;
}

function Dot({ online }: { online: boolean }) {
	return (
		<span
			className={`inline-block size-2 shrink-0 rounded-full ${
				online
					? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
					: "bg-zinc-700"
			}`}
		/>
	);
}

function Section({
	title,
	open,
	children,
}: {
	title: string;
	open?: boolean;
	children: ReactNode;
}) {
	return (
		<details open={open} className="group mt-2 border-t border-white/[0.05]">
			<summary className="flex cursor-pointer list-none items-center justify-between py-2.5 text-xs text-zinc-400 hover:text-zinc-200">
				{title}
				<span className="text-zinc-600 transition-transform group-open:rotate-90">
					›
				</span>
			</summary>
			<div className="pb-1">{children}</div>
		</details>
	);
}

function BarList({ items }: { items: { label: string; value: number }[] }) {
	const rows = items
		.filter((i) => i.value > 0)
		.sort((a, b) => b.value - a.value);
	const max = Math.max(1, ...rows.map((r) => r.value));
	if (rows.length === 0)
		return <p className="text-xs text-zinc-600">Нет данных</p>;
	return (
		<div className="space-y-1.5">
			{rows.map((r) => (
				<div key={r.label} className="flex items-center gap-3 text-xs">
					<span className="w-28 shrink-0 text-zinc-400">{r.label}</span>
					<div className="h-1.5 flex-1 rounded-full bg-white/[0.05]">
						<div
							className="h-full rounded-full bg-[#5e6ad2]"
							style={{ width: `${(r.value / max) * 100}%` }}
						/>
					</div>
					<span className="w-16 text-right tabular-nums text-zinc-300">
						{int(r.value)}
					</span>
				</div>
			))}
		</div>
	);
}

const MC: Record<string, string> = {
	"0": "#000000",
	"1": "#0000AA",
	"2": "#00AA00",
	"3": "#00AAAA",
	"4": "#AA0000",
	"5": "#AA00AA",
	"6": "#FFAA00",
	"7": "#AAAAAA",
	"8": "#555555",
	"9": "#5555FF",
	a: "#55FF55",
	b: "#55FFFF",
	c: "#FF5555",
	d: "#FF55FF",
	e: "#FFFF55",
	f: "#FFFFFF",
};

function readable(hex: string) {
	const n = parseInt(hex.slice(1), 16);
	const r = (n >> 16) & 255;
	const g = (n >> 8) & 255;
	const b = n & 255;
	if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 >= 0.3) return hex;
	const k = (c: number) => Math.round(c + (255 - c) * 0.5);
	return `rgb(${k(r)},${k(g)},${k(b)})`;
}

type Span = {
	text: string;
	color?: string;
	bold?: boolean;
	italic?: boolean;
	underline?: boolean;
};

function parseStatus(raw: string): Span[] {
	const out: Span[] = [];
	let st: Omit<Span, "text"> = {};
	const re = /§(#[0-9a-f]{6}|[0-9a-fk-ors])|§|([^§]+)/gi;
	let m: RegExpExecArray | null;
	while ((m = re.exec(raw))) {
		if (m[2]) {
			out.push({ text: m[2], ...st });
			continue;
		}
		const c = m[1]?.toLowerCase();
		if (!c) continue;
		if (c.startsWith("#")) st = { color: readable(c) };
		else if (c === "r") st = {};
		else if (MC[c]) st = { color: readable(MC[c]) };
		else if (c === "l") st = { ...st, bold: true };
		else if (c === "o") st = { ...st, italic: true };
		else if (c === "n" || c === "m") st = { ...st, underline: true };
	}
	return out;
}

function StatusText({ raw, inline }: { raw: string; inline?: boolean }) {
	return (
		<>
			{parseStatus(raw).map((s, i) => (
				<span
					key={i}
					style={{
						color: s.color,
						fontWeight: s.bold ? 600 : undefined,
						fontStyle: s.italic ? "italic" : undefined,
						textDecoration: s.underline ? "underline" : undefined,
					}}
				>
					{inline
						? s.text
								.replace(/-{3,}/g, " ")
								.replace(/\|_\|/g, " ")
								.replace(/\|/g, " ")
								.replace(/\s+/g, " ")
						: s.text}
				</span>
			))}
		</>
	);
}

function Leaders({ players }: { players: PlayerView[] }) {
	const data = players.map((p) => ({
		name: p.name,
		t: p.life,
		m: metrics(p.life),
	}));
	return (
		<div className="space-y-2">
			{LEADER_GROUPS.map((g) => (
				<details
					key={g.title}
					className="group rounded-xl border border-white/[0.07] bg-white/[0.01]"
				>
					<summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm text-zinc-300 [&::-webkit-details-marker]:hidden">
						<span>
							{g.title}
							<span className="ml-2 text-xs text-zinc-600">
								{g.items.length}
							</span>
						</span>
						<span className="text-xs text-zinc-600 transition-transform group-open:rotate-180">
							▾
						</span>
					</summary>
					<div className="grid grid-cols-2 gap-3 px-4 pb-4 pt-1 md:grid-cols-4">
						{g.items.map((l) => {
							const top = data
								.map((d) => ({ name: d.name, v: l.get(d.t, d.m) }))
								.filter((x): x is { name: string; v: number } => x.v != null)
								.sort((a, b) => (l.asc ? a.v - b.v : b.v - a.v))
								.slice(0, 3);
							return (
								<div
									key={l.label}
									className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3"
								>
									<p className="text-[11px] text-zinc-500">{l.label}</p>
									{top.length === 0 ? (
										<p className="mt-1 text-sm text-zinc-600">—</p>
									) : (
										top.map((x, i) => (
											<div
												key={x.name}
												className="mt-1 flex items-center justify-between gap-2 text-xs"
											>
												<span
													className={`truncate ${
														i === 0 ? "text-zinc-100" : "text-zinc-500"
													}`}
												>
													{i + 1}. {x.name}
												</span>
												<span
													className={`shrink-0 tabular-nums ${
														i === 0 ? "text-zinc-300" : "text-zinc-600"
													}`}
												>
													{l.fmt(x.v)}
												</span>
											</div>
										))
									)}
								</div>
							);
						})}
					</div>
				</details>
			))}
		</div>
	);
}

function AllStats({ life }: { life: Totals }) {
	const rows = Object.entries(life)
		.filter(([, v]) => typeof v === "number" && Number.isFinite(v))
		.map(([k, v]) => ({ k, label: STAT_LABELS[k] ?? k, v }))
		.sort((a, b) => a.label.localeCompare(b.label, "ru"));
	if (rows.length === 0)
		return <p className="text-xs text-zinc-600">Нет данных</p>;
	return (
		<div className="max-h-72 overflow-auto rounded-md border border-white/[0.05] bg-white/[0.02] p-2">
			<div className="grid grid-cols-1 gap-y-1 text-xs">
				{rows.map((r) => (
					<div key={r.k} className="flex items-center justify-between gap-3">
						<span className="truncate text-zinc-500" title={r.k}>
							{r.label}
						</span>
						<span className="shrink-0 tabular-nums text-zinc-300">
							{statValue(r.k, r.v)}
						</span>
					</div>
				))}
			</div>
		</div>
	);
}

function GearBlock({ gear }: { gear: GearValuation }) {
	const rows: { label: string; itemId: string | null; price: number | null }[] =
		[
			{ label: "Броня", itemId: gear.armorItemId, price: gear.armorPrice },
			{
				label: "Оружие (осн.)",
				itemId: gear.primaryWeaponItemId,
				price: gear.primaryPrice,
			},
			{
				label: "Оружие (доп.)",
				itemId: gear.secondaryWeaponItemId,
				price: gear.secondaryPrice,
			},
		];
	const hasAny = rows.some((r) => r.itemId);
	if (!hasAny) return null;

	return (
		<div className="mt-3 rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
			<p className="mb-2 text-[11px] text-zinc-500">
				Снаряжение (последняя операция)
				{gear.totalPrice != null && (
					<span className="ml-2 text-zinc-400">≈ {money(gear.totalPrice)}</span>
				)}
			</p>
			<div className="space-y-1.5">
				{rows.map((r) => {
					if (!r.itemId) return null;
					return (
						<div
							key={r.label}
							className="flex items-center justify-between gap-2 text-xs"
						>
							<span className="text-zinc-500">{r.label}</span>
							<span
								className="font-mono text-[10px] text-zinc-600 truncate max-w-[80px]"
								title={r.itemId}
							>
								{r.itemId}
							</span>
							<span className="shrink-0 tabular-nums text-zinc-300">
								{r.price != null ? money(r.price) : "нет цены"}
							</span>
						</div>
					);
				})}
			</div>
			<p className="mt-2 text-[10px] text-zinc-700">
				Цены с аукциона · обновлено{" "}
				{new Date(gear.fetchedAt).toLocaleString("ru-RU", {
					timeZone: "Europe/Moscow",
					dateStyle: "short",
					timeStyle: "short",
				})}
			</p>
		</div>
	);
}

function PlayerCard({
	p,
	m,
	on,
	now,
}: {
	p: PlayerView;
	m: M;
	on: boolean;
	now: number;
}) {
	const n = (k: string) => p.life[k] ?? 0;
	const lm = metrics(p.life);
	const maxH = Math.max(1, ...p.days.map((d) => d.hours));
	const lifeKd = ratio(n("kil"), n("dea"));
	const dmgRatio = ratio(n("dam-dea-pla"), n("dam-rec-pla"));
	const known = MUTANTS.reduce((s, [k]) => s + n(k), 0);
	const otherMut = Math.max(0, n("mut-kil") - known);
	const deathSum = DEATH_CAUSES.reduce((s, [k]) => s + n(k), 0);
	const otherDeaths = Math.max(0, n("dea") - deathSum);
	const alliance = p.alliance
		? (ALLIANCES[p.alliance.toLowerCase()] ?? p.alliance)
		: null;

	const ART_SPACE = "-0.14em";
	const ART_LETTER = "0.01em";

	return (
		<section className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
			<div className="flex items-center justify-between gap-3">
				<div className="flex min-w-0 items-center gap-2">
					<Dot online={on} />
					<h3 className="truncate text-sm font-medium">{p.name}</h3>
					{p.clan?.tag && (
						<span className="text-xs text-zinc-600">[{p.clan.tag}]</span>
					)}
				</div>
				<span className="shrink-0 text-xs text-zinc-500">
					{on ? "активен" : ago(p.lastChangeAt, now)}
				</span>
			</div>

			<p className="mt-1 truncate text-xs text-zinc-500">
				{[alliance, p.clan?.name].filter(Boolean).join(" · ") || "—"}
			</p>

			{p.statusRaw && p.status && (
				<p className="mt-1 truncate text-xs text-zinc-600">
					<StatusText raw={p.statusRaw} inline />
				</p>
			)}

			<div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
				{[
					["Часы", f1(m.hours)],
					["K/D", f2(m.kd)],
					["У / С", `${int(m.kil)}/${int(m.dea)}`],
					["Деньги", money(m.money)],
				].map(([label, value]) => (
					<Mini key={label} label={label} value={value} />
				))}
			</div>

			<div className="mt-4 flex h-8 items-end gap-1">
				{p.days.map((d) => (
					<div
						key={d.date}
						title={`${d.date}: ${f1(d.hours)} ч`}
						className="flex-1 rounded-[2px] bg-[#5e6ad2]"
						style={{
							height: `${Math.max(6, (d.hours / maxH) * 100)}%`,
							opacity: d.hours > 0 ? 1 : 0.2,
						}}
					/>
				))}
			</div>
			<div className="mt-1 flex gap-1">
				{p.days.map((d) => (
					<span
						key={d.date}
						className="flex-1 text-center text-[10px] text-zinc-600"
					>
						{d.date.slice(8)}
					</span>
				))}
			</div>

			<details className="group mt-3 border-t border-white/[0.05]">
				<summary className="flex cursor-pointer list-none items-center justify-between py-2 text-xs text-zinc-500 hover:text-zinc-300">
					Подробнее
					<span className="transition-transform group-open:rotate-90">›</span>
				</summary>

				{p.statusRaw && (
					<div className="mb-3 max-h-40 overflow-auto rounded-md border border-white/[0.05] bg-white/[0.02] p-2">
						<pre
							className="mx-auto w-fit whitespace-pre font-sans text-[9px] leading-none"
							style={{
								fontFamily: "Arial, Helvetica, sans-serif",
								wordSpacing: ART_SPACE,
								letterSpacing: ART_LETTER,
							}}
						>
							<StatusText raw={p.statusRaw} />
						</pre>
					</div>
				)}

				{p.clan && (
					<div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
						<span>
							Звание:{" "}
							<span className="text-zinc-300">
								{p.clan.rank ? (RANKS[p.clan.rank] ?? p.clan.rank) : "—"}
							</span>
						</span>
						<span>
							Уровень:{" "}
							<span className="text-zinc-300">{p.clan.level ?? "—"}</span>
						</span>
						<span>
							Состав:{" "}
							<span className="text-zinc-300">{p.clan.members ?? "—"}</span>
						</span>
						<span>
							С:{" "}
							<span className="text-zinc-300">{fmtDate(p.clan.joinTime)}</span>
						</span>
					</div>
				)}

				<Grid>
					<Mini label="В боях, ч" value={f1(m.battle)} />
					<Mini label="K/D без суицидов" value={f2(m.kdNs)} />
					<Mini
						label="Бои / победы"
						value={`${int(m.battles)} / ${int(m.wins)}`}
					/>
					<Mini label="NPC" value={int(m.npc)} />
					<Mini label="Мутанты" value={int(m.mut)} />
					<Mini label="Урон по игрокам" value={int(m.dmg)} />
					<Mini label="Точность" value={pct1(m.acc)} />
					<Mini label="В голову" value={pct1(m.hs)} />
					<Mini label="Выстрелов" value={int(m.fired)} />
				</Grid>

				<div className="mt-3 border-t border-white/[0.05] pt-3">
					<p className="mb-2 text-xs text-zinc-500">Деньги за период</p>
					<Grid>
						<Mini label="Всего" value={money(m.money)} />
						<Mini label="В час" value={money(m.perHour)} />
						<Mini label="Без торговли / ч" value={money(m.farmPerHour)} />
						<Mini label="Торговля" value={money(m.trade)} />
						<Mini label="Задания" value={money(m.quest)} />
						<Mini label="Дроп" value={money(m.drop)} />
						<Mini label="Арены" value={money(m.arena)} />
						<Mini label="Доставки" value={money(m.deliv)} />
						<Mini label="Без торговли" value={money(m.farm)} />
					</Grid>
				</div>

				<Section title="Торговля · за период">
					<Grid>
						<Mini label="Куплено" value={int(m.bought)} />
						<Mini label="Продано" value={int(m.sold)} />
						<Mini label="Сделок" value={int(m.deals)} />
						<Mini label="За предмет" value={money(m.perItem)} />
						<Mini label="За сделку" value={money(m.perDeal)} />
						<Mini label="Продано / куплено" value={f2(m.sellRatio)} />
					</Grid>
				</Section>

				<Section title="Бой · за всё время">
					<Grid>
						<Mini label="Убийств в боях" value={int(n("kills-bf"))} />
						<Mini label="Смертей в боях" value={int(n("deaths-bf"))} />
						<Mini label="Убийств в операциях" value={int(n("kills-ops"))} />
						<Mini label="Ножом" value={int(n("kni-kil"))} />
						<Mini label="Взрывами" value={int(n("exp-kil"))} />
						<Mini label="Гранат брошено" value={int(n("gre-thr"))} />
						<Mini label="Выстрелов" value={int(n("sho-fir"))} />
						<Mini label="Точность" value={pct1(lm.acc)} />
						<Mini label="В голову" value={pct1(lm.hs)} />
						<Mini label="Макс. серия" value={int(n("max-kil-ser"))} />
						<Mini label="Урон нанесён" value={int(n("dam-dea-pla"))} />
						<Mini label="Урон получен" value={int(n("dam-rec-pla"))} />
						<Mini label="Урон / получено" value={f2(dmgRatio)} />
						<Mini label="K/D всего" value={f2(lifeKd)} />
						<Mini label="Самоубийства" value={int(n("suicides"))} />
					</Grid>
				</Section>

				<Section title="Смерти · за всё время">
					<div className="mb-3">
						<Grid>
							<Mini label="Всего" value={int(n("dea"))} />
							<Mini label="В боях" value={int(n("deaths-bf"))} />
							<Mini label="От игроков" value={int(n("bul-dea"))} />
						</Grid>
					</div>
					<BarList
						items={[
							...DEATH_CAUSES.map(([k, label]) => ({ label, value: n(k) })),
							{ label: "Прочее", value: otherDeaths },
						]}
					/>
					<p className="mb-2 mt-3 text-xs text-zinc-500">Аномалии по типам</p>
					<BarList
						items={ANOMALY_DEATHS.map(([k, label]) => ({
							label,
							value: n(k),
						}))}
					/>
				</Section>

				<Section title="PvE · за всё время">
					<div className="mb-3">
						<Grid>
							<Mini label="NPC" value={int(n("npc-kil"))} />
							<Mini label="Мутанты" value={int(n("mut-kil"))} />
							<Mini label="Артефактов" value={int(n("art-col"))} />
						</Grid>
					</div>
					<BarList
						items={[
							...MUTANTS.map(([k, label]) => ({ label, value: n(k) })),
							{ label: "Прочие", value: otherMut },
						]}
					/>
				</Section>

				<Section title="Экономика · за всё время">
					<Grid>
						<Mini label="Торговля" value={money(n("mon-gai-tra"))} />
						<Mini label="Задания" value={money(n("mon-gai-que"))} />
						<Mini label="Дроп" value={money(n("mon-gai-dro"))} />
						<Mini label="Арены" value={money(n("earned-on-arenas"))} />
						<Mini label="Доставки" value={money(n("tpacks-money"))} />
						<Mini label="Доставок, шт" value={int(n("tpacks-delivered"))} />
						<Mini label="Куплено предметов" value={int(n("ite-bou-tra"))} />
						<Mini label="Продано предметов" value={int(n("ite-sol-tra"))} />
						<Mini label="Сделок" value={int(n("tra"))} />
						<Mini label="Продано / куплено" value={f2(lm.sellRatio)} />
						<Mini label="За предмет" value={money(lm.perItem)} />
						<Mini label="За сделку" value={money(lm.perDeal)} />
						<Mini label="Без торговли / ч" value={money(lm.farmPerHour)} />
						<Mini label="Рекорд денег" value={money(n("max-mon-amo"))} />
						<Mini label="Убежище, материалы" value={money(n("hid-mat-mon"))} />
					</Grid>
				</Section>

				<Section title="Активности · за всё время">
					<Grid>
						<Mini label="Заданий" value={int(n("que-fin"))} />
						<Mini label="Операций" value={int(n("completed-ops"))} />
						<Mini label="Добыча" value={int(n("mining-count"))} />
						<Mini label="Аирдропы" value={int(n("air-drops-hckd"))} />
						<Mini label="Сигналов найдено" value={int(n("sgn-fnd"))} />
						<Mini label="Сканов" value={int(n("scn-cnt"))} />
						<Mini label="Аптечек" value={int(n("med-sup-use"))} />
						<Mini label="Починок оружия" value={int(n("wea-fix"))} />
						<Mini label="Починок брони" value={int(n("arm-fix"))} />
						<Mini
							label="Улучшения"
							value={`${int(n("suc-equ-upg"))} / ${int(n("equ-upg"))}`}
						/>
						<Mini label="Крафтов" value={int(n("hid-wrk-crft"))} />
						<Mini label="Очки достижений" value={int(n("ach-points"))} />
					</Grid>
				</Section>

				<Section title="Режимы · за всё время">
					<Grid>
						<Mini
							label="Бои / победы"
							value={`${int(n("part-bf"))} / ${int(n("won-bf"))}`}
						/>
						<Mini
							label="Винрейт"
							value={pct(ratio(n("won-bf"), n("part-bf")))}
						/>
						<Mini label="Дуэли" value={int(n("fights-part"))} />
						<Mini
							label="Побед в дуэлях"
							value={int(n("won-fights-personal"))}
						/>
						<Mini label="Винрейт дуэлей" value={pct(lm.duelWr)} />
						<Mini label="GG побед" value={int(n("gg-won"))} />
						{n("incident-part") > 0 && (
							<Mini
								label="Инциденты"
								value={`${int(n("incident-win"))} / ${int(n("incident-part"))}`}
							/>
						)}
						<Mini
							label="Престиж, У / С"
							value={`${int(n("pres-kills"))} / ${int(n("pres-deaths"))}`}
						/>
						<Mini label="Рудольф, победы" value={int(n("rudolf-won"))} />
						<Mini
							label="Равенты"
							value={`${int(n("ravent-won"))} / ${int(n("ravent-count"))}`}
						/>
					</Grid>
				</Section>

				<Section title="Вся статистика">
					<AllStats life={p.life} />
				</Section>

				<p className="mt-3 text-[11px] text-zinc-600">
					Всего {f1(n("pla-tim") / 3.6e6)} ч · в боях {f1(n("par-tim") / 3.6e6)}{" "}
					ч · с {fmtDate(p.regAt)} · последний вход {fmtTime(p.lastLogin)}
				</p>
			</details>

			{p.gear && <GearBlock gear={p.gear} />}
		</section>
	);
}

function useDashboard() {
	const [players, setPlayers] = useState<PlayerView[] | null>(null);
	const [now, setNow] = useState(0);
	const [error, setError] = useState(false);

	useEffect(() => {
		const unsub = onSnapshot(
			doc(clientDb, "snapshots", "dashboard"),
			(s) => {
				setPlayers((s.data()?.players ?? []) as PlayerView[]);
				setNow(Date.now());
				setError(false);
			},
			() => setError(true),
		);
		const tick = setInterval(() => setNow(Date.now()), 60_000);
		return () => {
			unsub();
			clearInterval(tick);
		};
	}, []);

	return { players, now, error };
}

export default function DashboardClient() {
	const { players, now, error } = useDashboard();
	const [period, setPeriod] = useState<PeriodKey>("week");
	const [sort, setSort] = useState<SortKey>("hours");

	if (!players) {
		return error ? (
			<p className="text-sm text-zinc-500">Не удалось загрузить данные.</p>
		) : (
			<DashboardSkeleton />
		);
	}

	if (players.length === 0)
		return (
			<p className="text-sm text-zinc-500">
				Данных пока нет. Дождитесь первого опроса.
			</p>
		);

	const sorter = SORTS.find((s) => s.key === sort)!;
	const rows = players
		.map((p) => ({ p, m: metrics(p.periods[period]), on: isOnline(p, now) }))
		.sort((a, b) => sorter.get(b.m) - sorter.get(a.m));

	const total: Totals = {};
	for (const p of players) add(total, p.periods[period]);
	const tm = metrics(total);
	const online = rows.filter((r) => r.on).length;
	const lastUpdate =
		players
			.map((p) => p.updatedAt)
			.filter(Boolean)
			.sort()
			.at(-1) ?? null;
	const stale = lastUpdate ? now - Date.parse(lastUpdate) > STALE_MS : false;

	return (
		<>
			<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
				<Tabs items={PERIODS} active={period} onChange={setPeriod} />
				<p className={`text-xs ${stale ? "text-amber-400" : "text-zinc-600"}`}>
					Обновлено {fmtTime(lastUpdate)}
					{stale ? ` · ${ago(lastUpdate, now)}` : ""}
				</p>
			</div>

			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				<Kpi
					label="Часы в игре"
					value={f1(tm.hours)}
					sub={`${online} из ${players.length} активны`}
				/>
				<Kpi
					label="K/D команды"
					value={f2(tm.kd)}
					sub={`${int(tm.kil)} / ${int(tm.dea)}`}
				/>
				<Kpi
					label="Заработано"
					value={money(tm.money)}
					sub={tm.perHour ? `${money(tm.perHour)} / час` : undefined}
				/>
				<Kpi
					label="Бои"
					value={int(tm.battles)}
					sub={`винрейт ${pct(tm.winrate)}`}
				/>
				<Kpi
					label="Без торговли"
					value={money(tm.farm)}
					sub={tm.farmPerHour ? `${money(tm.farmPerHour)} / час` : undefined}
				/>
				<Kpi
					label="Торговля"
					value={money(tm.trade)}
					sub={`продано ${int(tm.sold)} · куплено ${int(tm.bought)}`}
				/>
				<Kpi
					label="Точность"
					value={pct1(tm.acc)}
					sub={`${int(tm.fired)} выстрелов`}
				/>
				<Kpi
					label="В голову"
					value={pct1(tm.hs)}
					sub={`${int(tm.hits)} попаданий`}
				/>
			</div>

			<details className="group mt-8 rounded-lg border border-white/[0.07] bg-white/[0.02] px-4">
				<summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm font-medium text-zinc-300">
					Лидеры · за всё время
					<span className="text-zinc-600 transition-transform group-open:rotate-90">
						›
					</span>
				</summary>
				<div className="pb-4">
					<Leaders players={players} />
				</div>
			</details>

			<div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-3">
				<h2 className="text-sm font-medium text-zinc-300">Рейтинг</h2>
				<Tabs items={SORTS} active={sort} onChange={setSort} />
			</div>
			<div className="overflow-x-auto rounded-lg border border-white/[0.07]">
				<table className="w-full min-w-[760px] text-sm">
					<thead className="bg-white/[0.02] text-xs text-zinc-500">
						<tr>
							<th className="w-10 py-2 pl-4 text-left font-normal">#</th>
							<th className="py-2 text-left font-normal">Игрок</th>
							<th className="py-2 text-right font-normal">Часы</th>
							<th className="py-2 text-right font-normal">K/D</th>
							<th className="py-2 text-right font-normal">Убийства</th>
							<th className="py-2 text-right font-normal">Смерти</th>
							<th className="py-2 text-right font-normal">Винрейт</th>
							<th className="py-2 text-right font-normal">Деньги</th>
							<th className="py-2 text-right font-normal">В час</th>
							<th className="py-2 pr-4 text-right font-normal">Без торг./ч</th>
						</tr>
					</thead>
					<tbody>
						{rows.map(({ p, m, on }, i) => (
							<tr
								key={p.name}
								className="border-t border-white/[0.05] hover:bg-white/[0.02]"
							>
								<td
									className={`py-2.5 pl-4 tabular-nums ${
										i === 0 ? "text-amber-300" : "text-zinc-600"
									}`}
								>
									{i + 1}
								</td>
								<td className="py-2.5">
									<span className="inline-flex items-center gap-2">
										<Dot online={on} />
										{p.name}
										{p.clan?.tag && (
											<span className="text-xs text-zinc-600">
												[{p.clan.tag}]
											</span>
										)}
									</span>
								</td>
								<td className="py-2.5 text-right tabular-nums">
									{f1(m.hours)}
								</td>
								<td className="py-2.5 text-right tabular-nums">{f2(m.kd)}</td>
								<td className="py-2.5 text-right tabular-nums">{int(m.kil)}</td>
								<td className="py-2.5 text-right tabular-nums text-zinc-500">
									{int(m.dea)}
								</td>
								<td className="py-2.5 text-right tabular-nums">
									{pct(m.winrate)}
								</td>
								<td className="py-2.5 text-right tabular-nums">
									{money(m.money)}
								</td>
								<td className="py-2.5 text-right tabular-nums text-zinc-400">
									{money(m.perHour)}
								</td>
								<td className="py-2.5 pr-4 text-right tabular-nums text-zinc-400">
									{money(m.farmPerHour)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<h2 className="mb-3 mt-8 text-sm font-medium text-zinc-300">Игроки</h2>
			<div className="grid grid-cols-1 items-start gap-3 md:grid-cols-3">
				{[0, 1, 2].map((col) => (
					<div key={col} className="flex flex-col gap-3">
						{rows
							.filter((_, i) => i % 3 === col)
							.map(({ p, m, on }) => (
								<PlayerCard key={p.name} p={p} m={m} on={on} now={now} />
							))}
					</div>
				))}
			</div>
		</>
	);
}
