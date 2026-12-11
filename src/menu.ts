import { createInterface } from 'node:readline'
import { version } from '../package.json'
import { readConfig, saveConfig, validateConfig } from './config.ts'
import { generateToken, revokeToken } from './gen-token.ts'
import { createLogger, type Logger } from './logger.ts'
import { LANGUAGES, setLanguage, t, translateError, type Language } from './messages.ts'
import { cancellable, collect, listBadges } from './run.ts'
import type { Config } from './types.ts'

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

export async function menu({ configPath, debug, lang, input = process.stdin, output = process.stdout }: MenuOptions) {
	while (true) {
		const { file, config, problem } = await load(configPath)
		const language = lang ?? (LANGUAGES.includes(file?.lang as Language) ? (file!.lang as Language) : 'en')

		setLanguage(language)

		const log = createLogger({ debug, token: config?.token ?? '' })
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
				'',
				'[1] ' + t.menu.start,
				'[2] ' + t.menu.list,
				'[3] ' + t.menu.signIn,
				'[4] ' + t.menu.signOut,
				'[5] ' + t.menu.otherLanguage,
				'[0] ' + t.menu.exit,
				''
			].join('\n') + '\n'
		)

		const choice = await ask(t.menu.choose, input, output)

		if (choice === null || choice === '0') return

		try {
			if (choice === '1' || choice === '2') {
				if (!config) {
					log.warn(t.menu.signInFirst)
				} else if (choice === '1') {
					log.info(t.menu.stopHint)
					await cancellable('Shutdown requested', signal => collect(config, configPath, signal, log))
				} else {
					await cancellable('Cancelled', signal => listBadges(config, signal, log))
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
