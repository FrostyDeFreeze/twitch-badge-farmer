import { appendFileSync, renameSync, statSync } from 'node:fs'
import { createConsola } from 'consola/core'
import { stripVTControlCharacters } from 'node:util'
import { t } from './messages.ts'

export type Logger = ReturnType<typeof createLogger>

const pad = (value: number) => String(value).padStart(2, '0')

// a delay in log text: 45s, 3m, 2h 5m
export function duration(ms: number) {
	const minutes = Math.ceil(ms / 60_000)

	if (ms < 60_000) return Math.ceil(ms / 1000) + t.second

	return minutes < 60 ? minutes + t.minute : Math.floor(minutes / 60) + t.hour + (minutes % 60 ? ' ' + (minutes % 60) + t.minute : '')
}

// a local time of day in log text, like the log timestamps
export function clock(time: number) {
	const date = new Date(time)

	return pad(date.getHours()) + ':' + pad(date.getMinutes())
}

const LOG_LIMIT = 5_000_000

// keeps the current file and one older one; a failed write is reported once and never stops the program
function logFile(path: string) {
	let failed = false

	return (line: string) => {
		try {
			if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) >= LOG_LIMIT) renameSync(path, path + '.old')

			appendFileSync(path, line, { mode: 0o600 })
		} catch {
			if (!failed) process.stderr.write(t.logFailed + ' | ' + path + '\n')

			failed = true
		}
	}
}

// the file receives debug lines in every mode, so a problem can be explained after it happened
export function createLogger({ debug = false, token = '', file = '' }: { debug?: boolean; token?: string; file?: string } = {}) {
	const write = file ? logFile(file) : undefined

	return createConsola({
		level: debug || file ? 4 : 3,
		// collector messages are already deduplicated, write immediately before exit
		throttle: 0,
		reporters: [
			{
				log({ date, type, tag, level, args }) {
					const stream = level < 2 ? process.stderr : process.stdout
					const text = args.map(value => (value instanceof Error ? value.message : String(value))).join(' ')
					const message = stripVTControlCharacters(token ? text.replaceAll(token, '[redacted]') : text)
						.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
						.trim()
						.replace(/\.+$/, '')
					const time = clock(date.getTime()) + ':' + pad(date.getSeconds())
					const label = (tag || (type === 'success' ? 'DONE' : type.toUpperCase())).padEnd(5)

					write?.(
						date.getFullYear() +
							'-' +
							pad(date.getMonth() + 1) +
							'-' +
							pad(date.getDate()) +
							' ' +
							time +
							' ' +
							label +
							' ' +
							message +
							'\n'
					)

					if (level > 3 && !debug) return

					const color = level < 1 ? 31 : type === 'warn' ? 33 : type === 'success' ? 32 : type === 'debug' || tag === 'WAIT' ? 90 : 36
					const marker = stream.isTTY && !('NO_COLOR' in process.env) ? '\x1b[' + color + 'm' + label + '\x1b[0m' : label

					stream.write(time + ' ' + marker + ' ' + message + '\n')
				}
			}
		]
	})
}
