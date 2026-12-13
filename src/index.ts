import { basename, dirname, join, resolve } from 'node:path'
import { language, readConfig, validateConfig } from './config.ts'
import { generateToken } from './gen-token.ts'
import { createLogger } from './logger.ts'
import { menu } from './menu.ts'
import { badgePage, cancellable, collect, listBadges } from './run.ts'
import { setLanguage, t, translateError, type Language } from './messages.ts'
import { checkUpdate, currentVersion, installUpdate, removeOldExecutable } from './update.ts'

let log = createLogger()

function argumentsFor(args: string[]) {
	let mode = ''
	let debug = false
	let html = false
	let lang: Language | undefined
	let configPath = ''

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
		} else if (argument === '--html') {
			html = true
		} else if (['--help', '--list', '--gen-token', '--start', '--update'].includes(argument) && !mode) {
			mode = argument.slice(2)
		} else {
			throw new Error('Unknown argument or conflicting modes | Use --help')
		}
	}

	// a double-click opens a console window, so the menu shows; supervisors and services without one start collecting
	if (!mode) mode = process.stdin.isTTY && process.stdout.isTTY ? 'menu' : 'start'
	if (html && mode !== 'list') throw new Error('Unknown argument or conflicting modes | Use --help')
	// macOS starts a program double-clicked in Finder in the home folder, so the menu keeps its config next to the executable
	if (!configPath)
		configPath = mode === 'menu' && Bun.isStandaloneExecutable ? join(dirname(process.execPath), 'config.json') : resolve('config.json')

	return { mode, configPath, debug, lang, html }
}

async function main() {
	const { mode, configPath, debug, lang, html } = argumentsFor(process.argv.slice(2))

	log = createLogger({ debug, file: mode === 'help' ? '' : configPath + '.log' })
	if (lang) setLanguage(lang)
	await removeOldExecutable()

	if (mode === 'help') {
		const section = (title: string, rows: [string, string][]) => [title, ...rows.map(([name, text]) => '  ' + name.padEnd(18) + text)]

		console.log(
			[
				t.help.usage + (Bun.isStandaloneExecutable ? basename(process.execPath) : 'bun src/index.ts') + ' ' + t.help.arguments,
				'',
				...section(t.help.modes, [
					[t.help.none, t.help.menu],
					['--start', t.help.start],
					['--list', t.help.list],
					['--gen-token', t.help.genToken],
					['--update', t.help.update]
				]),
				'',
				...section(t.help.options, [
					['--config ' + t.help.file, t.help.config],
					['--debug', t.help.debug],
					['--html', t.help.html],
					['--lang <en|ru>', t.help.lang],
					['--help', t.help.help]
				])
			].join('\n')
		)

		return
	}

	log.debug(`[SYSTEM] Badge Farmer v${currentVersion} | ${process.platform}-${process.arch} | Mode: ${mode}`)

	if (mode === 'menu') return menu({ configPath, debug, lang })

	if (mode === 'update') {
		return cancellable('Cancelled', async signal => {
			const release = await checkUpdate(signal)

			if (!release) return log.info(t.update.upToDate(currentVersion))

			log.info(t.update.downloading(release.version))
			await installUpdate(release, signal)
			log.success(t.update.installed(release.version))
		})
	}

	if (mode === 'gen-token') return cancellable('Token generation cancelled', signal => generateToken(configPath, signal, log, lang))

	const config = validateConfig(await readConfig(configPath))

	log = createLogger({ debug, token: config.token, file: configPath + '.log' })
	setLanguage(lang ?? config.lang ?? 'en')

	if (mode === 'list' && html)
		return cancellable('Cancelled', signal => badgePage(config, join(dirname(configPath), 'badges.html'), signal, log, false))
	if (mode === 'list') return cancellable('Cancelled', signal => listBadges(config, signal, log))

	// servers are not changed without asking: a new release is only announced
	if (Bun.isStandaloneExecutable) {
		checkUpdate(AbortSignal.timeout(10_000))
			.then(release => release && log.info(t.update.announce(release.version)))
			.catch(error => log.debug('[UPDATE] Check failed | ' + (error instanceof Error ? error.message : String(error))))
	}

	await cancellable('Shutdown requested', signal => collect(config, configPath, signal, log))
}

main().catch(error => {
	log.error(error instanceof Error ? translateError(error.message) : t.unexpectedFailure)

	process.exitCode = 1
})
