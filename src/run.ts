import { writeFile } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'
import { buildTasks, describeSkipped } from './catalog.ts'
import { fetchJson } from './fetch.ts'
import { Twitch } from './twitch.ts'
import { Collector, nextWindowAt } from './collector.ts'
import { dailyProgress, matchesReward } from './rewards.ts'
import { loadState, saveState } from './state.ts'
import { duration, type Logger } from './logger.ts'
import { t } from './messages.ts'
import { openInBrowser } from './gen-token.ts'
import { renderPage } from './page.ts'
import type { BadgeDetails, Campaign, Config, Task } from './types.ts'

// runs one action until Ctrl+C, SIGTERM or a supervisor 'shutdown' message cancels it; a cancelled action throws the reason
export async function cancellable<T>(reason: string, action: (signal: AbortSignal) => Promise<T>): Promise<T> {
	const controller = new AbortController()
	const stop = () => controller.abort(Object.assign(new Error(reason), { cancelled: true }))
	const onMessage = (message: unknown) => {
		if (message === 'shutdown') stop()
	}

	process.once('SIGINT', stop)
	process.once('SIGTERM', stop)
	process.on('message', onMessage)

	try {
		return await action(controller.signal)
	} catch (error) {
		throw controller.signal.aborted ? controller.signal.reason : error
	} finally {
		process.off('SIGINT', stop)
		process.off('SIGTERM', stop)
		process.off('message', onMessage)
	}
}

function nextWindow(task: Task, now: number) {
	const at = nextWindowAt(task, now)

	return at === null ? '' : new Date(at).toISOString()
}

// a daily group Twitch shows only on a channel has progress the inventory does not list yet; the collector looks it up itself while viewing
function shown(task: Task, discovered: Campaign[], now: number): Task {
	if (!task.days || task.daily) return task

	for (const campaign of discovered) {
		for (const group of campaign.rewardGroups ?? []) {
			try {
				const progress = matchesReward(task, campaign, group, now) ? dailyProgress(group, task.key, now) : null

				if (progress) return { ...task, daily: progress.daily!, serverMinutes: progress.currentMinutesWatched }
			} catch {
				// invalid counters on one group must not hide the whole table
			}
		}
	}

	return task
}

function progress(task: Task) {
	if (task.daily)
		return `${task.daily.completedDays}/${task.daily.requiredDays} ${t.daysCount}, ${task.serverMinutes}/${task.minutes} ${t.minToday}`

	return task.serverMinutes === undefined ? t.notStarted : `${task.serverMinutes}/${task.minutes} ${t.min}`
}

async function loadBadges(config: Config, signal: AbortSignal, log: Logger, withDetails = false) {
	const twitch = new Twitch(config, signal, log)
	const [catalog, globals, owned, campaigns, discovered, details] = await Promise.all([
		fetchJson('https://api.streamdatabase.com/events', { signal, label: 'StreamDatabase' }),
		twitch.globalBadges(),
		twitch.badges(),
		twitch.inventory(),
		twitch.discoverRewards(),
		withDetails
			? twitch.badgeDetails().catch(error => {
					if (!(error instanceof Error) || error.fatal || signal.aborted) throw error

					log.debug('[TWITCH] Badge details unavailable | ' + error.message)

					return new Map<string, BadgeDetails>()
				})
			: new Map<string, BadgeDetails>()
	])

	const now = Date.now()
	const { tasks, upcoming, skipped } = buildTasks(catalog, owned, now, globals, campaigns, discovered)

	for (const message of describeSkipped(skipped)) {
		log.debug(message)
	}

	return { now, upcoming, skipped, details, tasks: tasks.map(listed => shown(listed, discovered, now)) }
}

// writes the badge page next to the config and opens it unless asked not to
export async function badgePage(config: Config, path: string, signal: AbortSignal, log: Logger, open = true) {
	const data = await loadBadges(config, signal, log, true)

	try {
		await writeFile(path, renderPage({ ...data, login: config.login }), 'utf8')
	} catch (error) {
		if (!(error instanceof Error)) throw error

		throw new Error('Badge page | Could not save (' + error.code + ')')
	}

	log.success(t.page.saved(path))
	if (open) openInBrowser(path, log)
}

function eligible(task: Task) {
	return {
		[t.columns.categories]:
			(task.categoryNames[0] || t.anyCategory) + (task.categoryNames.length > 1 ? ' + ' + (task.categoryNames.length - 1) : ''),
		[t.columns.channels]: task.channels.map(channel => channel.login).join(', ') || t.anyChannel
	}
}

export async function listBadges(config: Config, signal: AbortSignal, log: Logger, selectable = false): Promise<Task[]> {
	const viewing = (task: Task) => task.minutes + ' ' + t.min + (task.days ? t.perDay(task.days) : '')
	const { now, tasks, upcoming, skipped } = await loadBadges(config, signal, log)

	console.table(
		tasks.map((task, index) => ({
			...(selectable ? { [t.columns.selection]: index + 1 } : {}),
			[t.columns.title]: task.title,
			[t.columns.viewing]: viewing(task),
			[t.columns.progress]: progress(task),
			[t.columns.nextWindow]: nextWindow(task, now),
			...eligible(task)
		}))
	)

	log.info(t.badgesFound(tasks.length))

	if (upcoming.length) {
		console.table(
			upcoming.map(task => ({
				[t.columns.title]: task.title,
				[t.columns.viewing]: viewing(task),
				[t.columns.starts]: new Date(task.startAt).toISOString(),
				[t.columns.ends]: new Date(task.endAt).toISOString(),
				...eligible(task)
			}))
		)
		log.info(t.upcoming(upcoming.length))
	}

	log.debug(`[CATALOG] Refreshed | Available: ${tasks.length} | Skipped: ${skipped.length}`)

	return tasks
}

// collects until the signal aborts, then saves the state and returns
export async function collect(config: Config, configPath: string, signal: AbortSignal, log: Logger, selectedBadgeKey?: string) {
	const statePath = configPath + '.state.json'
	const state = await loadState(statePath, config.id)
	const collector = new Collector({
		config,
		signal,
		twitch: new Twitch(config, signal, log),
		state,
		selectedBadgeKey,
		save: value => saveState(statePath, value),
		log
	})

	let failures = 0

	try {
		log.info(t.account + config.login)
		log.debug('[SYSTEM] State file | ' + statePath)

		while (!signal.aborted) {
			let delay

			try {
				delay = await collector.step()
				failures = 0

				if (collector.selectedBadgeCollected) break
			} catch (error) {
				if (!(error instanceof Error)) throw error

				if (signal.aborted) break
				if (error.fatal) throw error

				collector.interrupt()
				failures++

				delay = Math.max(Math.min(10_000 * 2 ** Math.min(failures - 1, 5), 300_000), error.retryAfterMs || 0)

				log.warn(t.updateFailed + ' | ' + t.retryingIn + duration(delay))
				log.debug('[SYSTEM] Step failed | ' + error.message)
			}

			try {
				await pause(Math.max(1, delay), undefined, { signal })
			} catch (error) {
				if (!(error instanceof Error)) throw error

				if (!signal.aborted) throw error
			}
		}
	} finally {
		await collector.persist()

		log.info(t.stopped)
	}
}
