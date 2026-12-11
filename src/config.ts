import type { Config } from './types.ts'
import { LANGUAGES, type Language } from './messages.ts'
import { randomUUID } from 'node:crypto'
import { readFile, rename, unlink, writeFile } from 'node:fs/promises'

export async function readConfig(path: string | URL): Promise<unknown> {
	let text

	try {
		text = await readFile(path, 'utf8')
	} catch (cause) {
		if (!(cause instanceof Error)) throw cause

		const error = new Error(
			cause.code === 'ENOENT' ? 'Config | Not found | Run with --gen-token' : 'Config | Could not read (' + cause.code + ')'
		)

		error.code = cause.code

		throw error
	}

	try {
		return JSON.parse(text.replace(/^\uFEFF/, ''))
	} catch {
		throw new Error('Config | Invalid JSON')
	}
}

export function validateConfig(input: unknown): Config {
	const fields = ['login', 'client_id', 'token'] as const
	const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
	const config: Config = { id: String(record.id || '').trim(), login: '', client_id: '', token: '' }

	for (const field of fields) {
		config[field] = typeof record[field] === 'string' ? record[field].trim() : ''
	}

	config.login = config.login.toLowerCase()
	config.token = config.token.replace(/^oauth:/i, '').trim()

	if (Object.values(config).some(value => !value) || config.token === 'your_oauth_token') {
		throw new Error('Config | Requires id, login, client_id and token | Run with --gen-token')
	}

	if (record.lang !== undefined) config.lang = language(record.lang)

	return config
}

export function language(value: unknown): Language {
	if (!LANGUAGES.includes(value as Language)) throw new Error('Language must be ' + LANGUAGES.join(' or '))

	return value as Language
}

export async function saveConfig(path: string, config: object) {
	const temp = path + '.' + randomUUID() + '.tmp'

	try {
		await writeFile(temp, JSON.stringify(config, null, '\t') + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx', flush: true })
		await rename(temp, path)
	} catch (error) {
		if (!(error instanceof Error)) throw error

		throw new Error('Config | Could not save (' + error.code + ') | Original file kept')
	} finally {
		await unlink(temp).catch(error => {
			if (error.code !== 'ENOENT') throw error
		})
	}
}
