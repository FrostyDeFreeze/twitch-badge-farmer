import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { version } from '../package.json'
import { readConfig, saveConfig, validateConfig } from './config.ts'
import { generateToken, revokeToken } from './gen-token.ts'
import { createLogger, type Logger } from './logger.ts'
import { LANGUAGES, setLanguage, t, translateError, type Language } from './messages.ts'
import { badgePage, cancellable, collect, listBadges } from './run.ts'
import type { Config } from './types.ts'
import { checkUpdate, installUpdate, restart, type Release } from './update.ts'

interface MenuOptions {
	configPath: string
	debug: boolean
	lang: Language | undefined
	input?: NodeJS.ReadableStream
	output?: NodeJS.WritableStream
}

// a new interface per question: an open one keeps the console in raw mode, and Ctrl+C would not reach a running action
async function ask(query: string, input: NodeJS.ReadableStream, output: NodeJS.WritableStream) {
	const lines = createInterface({ input, output })

	try {
		return await new Promise<string | null>(resolve => {
			lines.once('close', () => resolve(null))
			lines.once('SIGINT', () => lines.close())
			lines.question(query, answer => resolve(answer.trim()))
		})
	} finally {
		lines.close()
	}
}

async function load(configPath: string) {
	let file: Record<string, unknown> | undefined
	let config: Config | undefined
	let problem = ''

	try {
		const value = await readConfig(configPath)

		if (value && typeof value === 'object' && !Array.isArray(value)) file = value as Record<string, unknown>
		config = validateConfig(value)
	} catch (error) {
		if (!(error instanceof Error)) throw error

		// a missing or signed-out config only means nobody is signed in
		if (error.code !== 'ENOENT' && !error.message.includes('Requires id')) problem = translateError(error.message)
	}

	return { file, config, problem }
}

export async function signOut(configPath: string, file: Record<string, unknown>, config: Config, log: Logger) {
	try {
		await revokeToken(config.client_id, config.token)
	} catch (error) {
		if (!(error instanceof Error)) throw error

		log.warn(t.menu.revokeFailed)
		log.debug('[AUTH] Revoke failed | ' + error.message)
	}

	const { id, login, token, ...rest } = file

	await saveConfig(configPath, rest)

	log.success(t.menu.signedOutDone)
}

async function updateNow(release: Release, log: Logger) {
	log.info(t.update.downloading(release.version))
	await cancellable('Cancelled', signal => installUpdate(release, signal))
	log.success(t.update.restarting(release.version))
	await restart()
}

export async function menu({ configPath, debug, lang, input = process.stdin, output = process.stdout }: MenuOptions) {
	let update: Release | null = null
	// the startup offer is made once; item 6 stays for later
	let offered = false

	// only a built executable checks on its own, so tests and source runs never reach GitHub
	if (Bun.isStandaloneExecutable) {
		try {
			update = await checkUpdate(AbortSignal.timeout(5000))
		} catch (error) {
			if (!(error instanceof Error)) throw error

			createLogger({ debug, file: configPath + '.log' }).debug('[UPDATE] Check failed | ' + error.message)
		}
	}

	while (true) {
		const { file, config, problem } = await load(configPath)
		const language = lang ?? (LANGUAGES.includes(file?.lang as Language) ? (file!.lang as Language) : 'en')

		setLanguage(language)

		const log = createLogger({ debug, token: config?.token ?? '', file: configPath + '.log' })
		// anything but y or д declines, so a stray key never signs anyone out
		const confirm = async (query: string) => {
			if (/^[yд]/i.test((await ask(query, input, output)) ?? '')) return true

			log.info(t.menu.cancelled)

			return false
		}

		output.write(
			[
				'',
				`Badge Farmer v${version} | ` + (config ? t.account + config.login : t.menu.signedOut),
				...(problem ? [problem] : []),
				...(update ? [t.update.available(update.version)] : []),
				'',
				'[1] ' + t.menu.start,
				'[2] ' + t.menu.list,
				'[3] ' + t.menu.signIn,
				'[4] ' + t.menu.signOut,
				'[5] ' + t.menu.otherLanguage,
				'[6] ' + (update ? t.update.updateTo(update.version) : t.update.check),
				'[7] ' + t.menu.page,
				'[8] ' + t.menu.collectOne,
				'[0] ' + t.menu.exit,
				''
			].join('\n') + '\n'
		)

		if (update && !offered) {
			offered = true

			try {
				if (await confirm(t.update.confirm(update.version))) await updateNow(update, log)
			} catch (error) {
				if (!(error instanceof Error)) throw error

				log.error(translateError(error.message))
			}

			continue
		}

		const choice = await ask(t.menu.choose, input, output)

		if (choice === null || choice === '0') return

		try {
			if (choice === '1' || choice === '2' || choice === '7' || choice === '8') {
				if (!config) {
					log.warn(t.menu.signInFirst)
				} else if (choice === '1') {
					log.info(t.menu.stopHint)
					await cancellable('Shutdown requested', signal => collect(config, configPath, signal, log))
				} else if (choice === '2') {
					await cancellable('Cancelled', signal => listBadges(config, signal, log))
				} else if (choice === '8') {
					const tasks = await cancellable('Cancelled', signal => listBadges(config, signal, log, true))

					if (!tasks.length) continue

					const answer = await ask(t.menu.selectBadge(tasks.length), input, output)
					const index = Number(answer)

					if (answer === null || answer === '0') continue
					if (!Number.isSafeInteger(index) || index < 1 || index > tasks.length) {
						log.warn(t.menu.unknownChoice)

						continue
					}

					log.info(t.menu.stopHint)
					await cancellable('Shutdown requested', signal => collect(config, configPath, signal, log, tasks[index - 1]!.key))
				} else {
					await cancellable('Cancelled', signal => badgePage(config, join(dirname(configPath), 'badges.html'), signal, log))
				}
			} else if (choice === '3') {
				if (config && !(await confirm(t.menu.confirmSignIn(config.login)))) continue
				await cancellable('Token generation cancelled', signal => generateToken(configPath, signal, log, language))
			} else if (choice === '4') {
				if (!config || !file) {
					log.info(t.menu.signedOut)
				} else if (await confirm(t.menu.confirmSignOut(config.login))) {
					await signOut(configPath, file, config, log)
				}
			} else if (choice === '5') {
				lang = language === 'ru' ? 'en' : 'ru'
				if (file) await saveConfig(configPath, { ...file, lang })
			} else if (choice === '6') {
				await cancellable('Cancelled', async signal => {
					update = await checkUpdate(signal)
				})

				if (!update) log.info(t.update.upToDate(version))
				else if (await confirm(t.update.confirm(update.version))) await updateNow(update, log)
			} else {
				log.warn(t.menu.unknownChoice)
			}
		} catch (error) {
			if (!(error instanceof Error)) throw error

			if (error.cancelled) log.warn(translateError(error.message))
			else log.error(translateError(error.message))
		}
	}
}
