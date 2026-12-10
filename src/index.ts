import { basename, resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { language, readConfig, validateConfig } from './config.ts'
import { generateToken } from './gen-token.ts'
import { buildTasks, describeSkipped } from './catalog.ts'
import { fetchJson } from './fetch.ts'
import { Twitch } from './twitch.ts'
import { Collector, nextWindowAt } from './collector.ts'
import { loadState, saveState } from './state.ts'
import { createLogger, duration } from './logger.ts'
import { setLanguage, t, translateError, type Language } from './messages.ts'
import type { Task } from './types.ts'

let log = createLogger()

function nextWindow(task: Task, now: number) {
	const at = nextWindowAt(task, now)

	return at === null ? '' : new Date(at).toISOString()
}

function argumentsFor(args: string[]) {
	let mode = 'start'
	let debug = false
	let lang: Language | undefined
	let configPath = resolve('config.json')

	for (let index = 0; index < args.length; index++) {
		const argument = args[index]!
		const value = args[index + 1]

		if (argument === '--config' && value && !value.startsWith('--')) {
			configPath = resolve(value)
			index++
		} else if (argument === '--lang' && value && !value.startsWith('--')) {
			lang = language(value)
			index++
		} else if (argument === '--debug') {
			debug = true
		} else if (['--help', '--list', '--gen-token'].includes(argument) && mode === 'start') {
			mode = argument.slice(2)
		} else {
			throw new Error('Unknown argument or conflicting modes | Use --help')
		}
	}

	return { mode, configPath, debug, lang }
}

async function main() {
	const { mode, configPath, debug, lang } = argumentsFor(process.argv.slice(2))

	log = createLogger({ debug })
	if (lang) setLanguage(lang)

	if (mode === 'help') {
		const section = (title: string, rows: [string, string][]) => [title, ...rows.map(([name, text]) => '  ' + name.padEnd(18) + text)]

		console.log(
			[
				t.help.usage + (Bun.isStandaloneExecutable ? basename(process.execPath) : 'bun src/index.ts') + ' ' + t.help.arguments,
				'',
				...section(t.help.modes, [
					[t.help.none, t.help.start],
					['--list', t.help.list],
					['--gen-token', t.help.genToken]
				]),
				'',
				...section(t.help.options, [
					['--config ' + t.help.file, t.help.config],
					['--debug', t.help.debug],
					['--lang <en|ru>', t.help.lang],
					['--help', t.help.help]
				])
			].join('\n')
		)

		return
	}

	const controller = new AbortController()

	if (mode === 'gen-token') {
		const stop = () => controller.abort(new Error('Token generation cancelled'))

		process.once('SIGINT', stop)
		process.once('SIGTERM', stop)

		try {
			await generateToken(configPath, controller.signal, log, lang)
		} finally {
			process.off('SIGINT', stop)
			process.off('SIGTERM', stop)
		}

		return
	}

	const config = validateConfig(await readConfig(configPath))

	log = createLogger({ debug, token: config.token })
	setLanguage(lang ?? config.lang ?? 'en')

	if (mode === 'list') {
		const twitch = new Twitch(config, controller.signal, log)
		const [catalog, globals, owned, campaigns, discovered] = await Promise.all([
			fetchJson('https://api.streamdatabase.com/events', { signal: controller.signal, label: 'StreamDatabase' }),
			twitch.globalBadges(),
			twitch.badges(),
			twitch.inventory(),
			twitch.discoverRewards()
		])

		const now = Date.now()
		const { tasks, skipped } = buildTasks(catalog, owned, now, globals, campaigns, discovered)

		console.table(
			tasks.map(task => ({
				[t.columns.title]: task.title,
				[t.columns.viewing]: task.minutes + ' ' + t.min + (task.days ? t.perDay(task.days) : ''),
				[t.columns.progress]: task.daily
					? `${task.daily.completedDays}/${task.daily.requiredDays} ${t.daysCount}, ${task.serverMinutes}/${task.minutes} ${t.minToday}`
					: '',
				[t.columns.nextWindow]: nextWindow(task, now),
				[t.columns.categories]:
					(task.categoryNames[0] || t.anyCategory) + (task.categoryNames.length > 1 ? ' + ' + (task.categoryNames.length - 1) : ''),
				[t.columns.channels]: task.channels.map(channel => channel.login).join(', ') || t.anyChannel
			}))
		)

		log.info(t.badgesFound(tasks.length))
		log.debug(`[CATALOG] Refreshed | Available: ${tasks.length} | Skipped: ${skipped.length}`)

		for (const message of describeSkipped(skipped)) {
			log.debug(message)
		}

		return
	}

	const statePath = configPath + '.state.json'
	const state = await loadState(statePath, config.id)
	const collector = new Collector({
		config,
		signal: controller.signal,
		twitch: new Twitch(config, controller.signal, log),
		state,
		save: value => saveState(statePath, value),
		log
	})

	const stop = () => controller.abort(new Error('Shutdown requested'))
	const onMessage = (message: unknown) => {
		if (message === 'shutdown') stop()
	}

	process.once('SIGINT', stop)
	process.once('SIGTERM', stop)
	process.on('message', onMessage)

	let failures = 0

	try {
		log.info(t.account + config.login)
		log.debug('[SYSTEM] State file | ' + statePath)

		while (!controller.signal.aborted) {
			let delay

			try {
				delay = await collector.step()
				failures = 0
			} catch (error) {
				if (!(error instanceof Error)) throw error

				if (controller.signal.aborted) break
				if (error.fatal) throw error

				collector.interrupt()
				failures++

				delay = Math.max(Math.min(10_000 * 2 ** Math.min(failures - 1, 5), 300_000), error.retryAfterMs || 0)

				log.warn(t.updateFailed + ' | ' + t.retryingIn + duration(delay))
				log.debug('[SYSTEM] Step failed | ' + error.message)
			}

			try {
				await pause(Math.max(1, delay), undefined, { signal: controller.signal })
			} catch (error) {
				if (!(error instanceof Error)) throw error

				if (!controller.signal.aborted) throw error
			}
		}
	} finally {
		process.off('message', onMessage)

		await collector.persist()

		log.info(t.stopped)
	}
}

main().catch(error => {
	log.error(error instanceof Error ? translateError(error.message) : t.unexpectedFailure)

	process.exitCode = 1
})
