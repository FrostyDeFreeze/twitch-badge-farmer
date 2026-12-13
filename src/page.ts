import { version } from '../package.json'
import { nextWindowAt } from './collector.ts'
import { t } from './messages.ts'
import type { BadgeDetails, Task } from './types.ts'

export interface PageData {
	login: string
	now: number
	tasks: Task[]
	upcoming: Task[]
	skipped: { key: string; title: string; reason: string }[]
	details: Map<string, BadgeDetails>
}

// catalog text is written by StreamDatabase users, so every value is escaped
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)

const STYLE = `
:root { color-scheme: dark; --bg: #121212; --line: #2a2a2a; --text: #e6e4e0; --muted: #9b9a97; --accent: #a970ff; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 820px; margin: 0 auto; padding: 48px 24px 64px; }
h1 { font-size: 32px; line-height: 1.2; font-weight: 650; margin: 0 0 8px; }
.meta { color: var(--muted); margin: 0 0 40px; }
.badge { display: grid; grid-template-columns: 72px 1fr; gap: 20px; padding: 28px 0; border-top: 1px solid var(--line); }
.badge > img, .badge > .blank { width: 72px; height: 72px; }
h2 { font-size: 20px; line-height: 1.3; font-weight: 600; margin: 0 0 4px; }
.description { color: var(--muted); margin: 0 0 16px; }
dl { display: grid; grid-template-columns: 9.5em 1fr; gap: 6px 20px; margin: 0; }
dt { color: var(--muted); }
dd { margin: 0; font-variant-numeric: tabular-nums; }
.bar { height: 4px; max-width: 280px; background: var(--line); margin: 8px 0 4px; }
.bar span { display: block; height: 100%; background: var(--accent); }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
details > .badge:first-of-type { border-top: 0; }
details { border-top: 1px solid var(--line); padding: 20px 0; }
summary { cursor: pointer; font-size: 17px; font-weight: 600; }
h3 { font-size: 15px; font-weight: 600; color: var(--muted); margin: 24px 0 0; }
details.more { border: 0; padding: 0; display: inline; }
details.more summary { display: inline; font-size: inherit; font-weight: inherit; color: var(--accent); list-style: none; }
details.more summary::-webkit-details-marker { display: none; }
details.more[open] summary { display: none; }
details.more[open]::before { content: ", "; }
ul { list-style: none; padding: 0; margin: 12px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px 24px; }
li { display: grid; grid-template-columns: 36px 1fr; gap: 12px; align-items: center; }
li > img, li > .blank { width: 36px; height: 36px; }
footer { color: var(--muted); font-size: 13px; border-top: 1px solid var(--line); padding-top: 20px; }
@media (max-width: 560px) {
	.badge { grid-template-columns: 48px 1fr; gap: 16px; }
	.badge > img, .badge > .blank { width: 48px; height: 48px; }
	dl { grid-template-columns: 1fr; gap: 0; }
	dt { margin-top: 8px; }
}
`

function image(details: BadgeDetails | undefined) {
	return details?.image ? `<img src="${escape(details.image)}" alt="">` : '<span class="blank"></span>'
}

function when(time: number) {
	return new Intl.DateTimeFormat(t.page.locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(time)
}

function progress(task: Task) {
	if (task.daily) {
		const { completedDays, requiredDays } = task.daily

		return { share: completedDays / requiredDays, text: t.page.daily(completedDays, requiredDays, task.serverMinutes ?? 0, task.minutes) }
	}

	if (task.serverMinutes === undefined) return { share: null, text: t.notStarted }

	return { share: task.serverMinutes / task.minutes, text: `${task.serverMinutes} / ${task.minutes} ${t.min}` }
}

// a long list shows its first names and folds the rest, so one badge does not fill the screen
function categories(names: string[]) {
	if (!names.length) return escape(t.anyCategory)
	if (names.length <= 6) return escape(names.join(', '))

	return `${escape(names.slice(0, 5).join(', '))}<details class="more"><summary>${escape(t.page.moreCategories(names.length - 5))}</summary>${escape(names.slice(5).join(', '))}</details>`
}

function row(term: string, value: string) {
	return value ? `<dt>${term}</dt><dd>${value}</dd>` : ''
}

function badge(task: Task, details: BadgeDetails | undefined, now: number) {
	const { share, text } = progress(task)
	const next = nextWindowAt(task, now)
	const started = task.startAt <= now
	const bar =
		share === null
			? ''
			: `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.min(share, 1) * 100)}"><span style="width:${Math.min(share, 1) * 100}%"></span></div>`
	const channels = task.channels.map(channel => `<a href="https://www.twitch.tv/${encodeURIComponent(channel.login)}">${escape(channel.login)}</a>`)

	return `<article class="badge">${image(details)}<div>
<h2>${escape(task.title)}</h2>
${details?.description ? `<p class="description">${escape(details.description)}</p>` : ''}
<dl>
${row(t.page.condition, escape(task.minutes + ' ' + t.min + (task.days ? t.perDay(task.days) : '')))}
${row(t.page.progress, started ? bar + escape(text) : '')}
${row(t.page.nextWindow, next === null ? '' : escape(when(next)))}
${row(t.page.starts, started ? '' : escape(when(task.startAt)))}
${row(t.page.ends, escape(when(task.endAt)))}
${row(t.page.categories, categories(task.categoryNames))}
${row(t.page.channels, channels.join(', ') || escape(t.anyChannel))}
${details?.link ? row(t.page.more, `<a href="${escape(details.link)}">${escape(details.link.replace(/^https:\/\/(www\.)?/, ''))}</a>`) : ''}
</dl>
</div></article>`
}

// a user-facing reason for a skipped badge; technical catalog gaps share one line
function reason(text: string) {
	return t.page.reasons[text] ?? t.page.incomplete
}

export function renderPage({ login, now, tasks, upcoming, skipped, details }: PageData) {
	const badges = new Map<string, { title: string; reasons: Set<string> }>()

	for (const { key, title, reason: why } of skipped) {
		if (upcoming.some(task => task.key === key)) continue
		if (!badges.has(key)) badges.set(key, { title, reasons: new Set() })

		badges.get(key)!.reasons.add(why)
	}

	const item = (key: string, title: string) => `<li>${image(details.get(key))}<span>${escape(title)}</span></li>`
	const owned: string[] = []
	// badges skipped for the same reasons are listed once under that reason instead of repeating it on every line
	const byReason = new Map<string, string[]>()

	for (const [key, { title, reasons }] of badges) {
		if (reasons.has('Already owned')) {
			owned.push(item(key, title))
			continue
		}

		const text = [...new Set([...reasons].map(reason))].join('; ')

		byReason.set(text, [...(byReason.get(text) ?? []), item(key, title)])
	}

	const unavailable = [...byReason].sort((a, b) => b[1].length - a[1].length)
	const count = unavailable.reduce((sum, [, items]) => sum + items.length, 0)

	return `<!DOCTYPE html>
<html lang="${t.page.locale.slice(0, 2)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(t.page.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${escape(t.page.title)}</h1>
<p class="meta">${escape(t.page.meta(login, tasks.length, when(now)))}</p>
${tasks.length ? tasks.map(task => badge(task, details.get(task.key), now)).join('\n') : `<p>${escape(t.page.empty)}</p>`}
${upcoming.length ? `<details open><summary>${escape(t.page.upcoming)} (${upcoming.length})</summary>${upcoming.map(task => badge(task, details.get(task.key), now)).join('\n')}</details>` : ''}
${count ? `<details><summary>${escape(t.page.unavailable)} (${count})</summary>${unavailable.map(([text, items]) => `<h3>${escape(text)}</h3><ul>${items.join('')}</ul>`).join('')}</details>` : ''}
${owned.length ? `<details><summary>${escape(t.page.owned)} (${owned.length})</summary><ul>${owned.join('')}</ul></details>` : ''}
<footer>Badge Farmer v${version} · ${escape(t.page.source)}</footer>
</main>
</body>
</html>
`
}
