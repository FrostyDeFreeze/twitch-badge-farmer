import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, rename, rm, writeFile } from 'node:fs/promises'
import { version } from '../package.json'
import { fetchJson } from './fetch.ts'

export interface Release {
	version: string
	assets: { name: string; url: string }[]
}

interface GitHubRelease {
	tag_name?: unknown
	assets?: { name?: unknown; browser_download_url?: unknown }[]
}

const REPOSITORY = 'FrostyDeFreeze/twitch-badge-farmer'
const DOWNLOAD_TIMEOUT = 10 * 60_000
const PLATFORMS: Record<string, string> = {
	'win32-x64': 'badge-farmer-windows-x64.exe',
	'linux-x64': 'badge-farmer-linux-x64',
	'darwin-arm64': 'badge-farmer-macos-arm64',
	'darwin-x64': 'badge-farmer-macos-x64'
}

export const currentVersion = version

export function isNewer(candidate: string, current = version) {
	const parse = (value: string) => value.split('.').map(Number)
	const [a, b] = [parse(candidate), parse(current)]

	for (let index = 0; index < 3; index++) {
		if (a[index] !== b[index]) return a[index]! > b[index]!
	}

	return false
}

// the latest published release, or null when it is not newer than this one
export async function checkUpdate(signal?: AbortSignal): Promise<Release | null> {
	const release = await fetchJson<GitHubRelease>(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
		signal,
		label: 'GitHub release',
		headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'badge-farmer' }
	})
	const tag = typeof release?.tag_name === 'string' ? release.tag_name : ''

	if (!/^v\d+\.\d+\.\d+$/.test(tag) || !Array.isArray(release.assets)) throw new Error('GitHub release | Invalid release response')

	const assets = release.assets.flatMap(asset =>
		typeof asset?.name === 'string' && typeof asset.browser_download_url === 'string'
			? [{ name: asset.name, url: asset.browser_download_url }]
			: []
	)

	return isNewer(tag.slice(1)) ? { version: tag.slice(1), assets } : null
}

async function download(url: string, label: string, signal?: AbortSignal) {
	const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT)
	let response

	// GitHub serves release files through a redirect to its storage host, which fetchResponse refuses
	try {
		response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, headers: { 'User-Agent': 'badge-farmer' } })
	} catch (error) {
		if (signal?.aborted) throw signal.reason

		throw new Error(label + ' | ' + (timeout.aborted ? 'Download timed out' : 'Network request failed'), { cause: error })
	}

	if (!response.ok) {
		await response.body?.cancel()

		throw new Error(label + ' | HTTP ' + response.status)
	}

	return new Uint8Array(await response.arrayBuffer())
}

export function expectedHash(sums: string, name: string) {
	for (const line of sums.split('\n')) {
		const match = /^([a-f0-9]{64}) [ *](.+?)\r?$/i.exec(line)

		if (match?.[2] === name) return match[1]!.toLowerCase()
	}

	return null
}

// downloads the executable for this system, checks it against SHA256SUMS and puts it in place of the running one
export async function installUpdate(
	release: Release,
	signal?: AbortSignal,
	executable = process.execPath,
	platform = process.platform + '-' + process.arch
) {
	if (!Bun.isStandaloneExecutable && executable === process.execPath) throw new Error('Update | Running from source | Use git pull')

	const name = PLATFORMS[platform]
	const file = release.assets.find(asset => asset.name === name)
	const sums = release.assets.find(asset => asset.name === 'SHA256SUMS')

	if (!name || !file || !sums) throw new Error('Update | No file for this system | Download it from the releases page')

	const hash = expectedHash(new TextDecoder().decode(await download(sums.url, 'Update checksums', signal)), name)
	const bytes = await download(file.url, 'Update download', signal)

	if (!hash || createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error('Update | Checksum mismatch | Executable unchanged')

	const fresh = executable + '.new'
	const old = executable + '.old'

	try {
		await writeFile(fresh, bytes, { mode: 0o755 })
		await chmod(fresh, 0o755)
		await rm(old, { force: true })
		// Windows refuses to overwrite a running executable but lets it be renamed
		await rename(executable, old)

		try {
			await rename(fresh, executable)
		} catch (error) {
			await rename(old, executable)
			throw error
		}
	} catch (error) {
		if (!(error instanceof Error)) throw error

		await rm(fresh, { force: true }).catch(() => {})

		throw new Error('Update | Could not replace the executable (' + (error.code ?? 'UNKNOWN') + ') | Check write access to its folder')
	}
}

// a Windows executable stays locked while the previous process runs, so the next launch removes it
export async function removeOldExecutable(executable = process.execPath) {
	if (Bun.isStandaloneExecutable) await rm(executable + '.old', { force: true }).catch(() => {})
}

// runs the new executable in this console with the same arguments and exits with its code
export async function restart(): Promise<never> {
	// Ctrl+C reaches both processes; the new one handles it, this one only waits
	process.on('SIGINT', () => {})

	const child = spawn(process.execPath, process.argv.slice(2), { stdio: 'inherit' })
	const code = await new Promise<number>(resolve => {
		child.once('exit', exitCode => resolve(exitCode ?? 0))
		child.once('error', () => resolve(1))
	})

	process.exit(code)
}
