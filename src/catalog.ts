import type { Campaign, Drop, DropProgress, GlobalBadge, RewardGroup, Task } from './types.ts'
import { dailyProgress, matchesReward, rewardBadges } from './rewards.ts'

interface Dates {
	start_at_date?: string
	start_at_time?: string
	end_at_date?: string
	end_at_time?: string
}

interface Objective extends Dates {
	type: string
	minutes?: number
	days?: number | null
	twitch_global_chat_badges?: { set_id?: string; version?: { id?: string | number } }[]
}

interface Availability extends Dates {
	_id?: string | number
	scope?: string
	cost?: string
	hidden?: boolean
	revocable?: boolean
	chance_denominator?: number | null
	channel_count?: number | null
	categories?: { game: { id: string; name?: string } }[] | null
	channels?: { user: { id: string; login: string } }[] | null
	objectives?: Objective[][] | null
}

interface CatalogEvent extends Dates {
	hidden?: boolean
	twitch_global_badges: {
		current: { set_id?: string; version: { id?: string | number; title?: string } }
		availability?: Availability[]
	}[]
}

interface SkippedBadge {
	key: string
	title: string
	reason: string
}

function badgeKey(setId: string | undefined, version: string | number | null | undefined) {
	if (!setId || version == null) {
		throw new Error('Missing badge identifier')
	}

	return `${setId}:${version}`
}

function dateAt(availability: Dates, event: Dates, prefix: 'start' | 'end', end: boolean) {
	const ownDate = availability[`${prefix}_at_date`]
	const date = ownDate || event[`${prefix}_at_date`]
	const time = availability[`${prefix}_at_time`] || (!ownDate ? event[`${prefix}_at_time`] : '') || (end ? '23:59:59.999' : '00:00')

	if (!date) throw new Error('Missing availability dates')

	const timestamp = Date.parse(date + 'T' + time + 'Z')

	if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
		throw new Error('Invalid availability dates')
	}

	return timestamp
}

function subscriptionOnly(group: Objective[]) {
	return group.every(objective => ['twitch_subscription', 'twitch_gift_subscription'].includes(objective.type))
}

// Twitch names a Drop reward by the full badge title or by its part after the last ' - ', either one possibly followed by ' Badge'
function rewardNames(...titles: string[]) {
	return [
		...new Set(
			titles
				.flatMap(title => [title, title.split(' - ').at(-1)!])
				.flatMap(name => [name, name + ' Badge'])
				.map(normalizeName)
		)
	].filter(Boolean)
}

function normalizeName(name: string) {
	return name
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
}

// an upcoming badge has no progress on Twitch yet, so its stages are taken as the catalog lists them
function watchRequirement(
	objectives: Objective[][] | null | undefined,
	owned: Set<string>,
	progress: DropProgress | undefined,
	now: number,
	upcoming = false
) {
	if (!Array.isArray(objectives) || !objectives.length) throw new Error('Missing structured objectives')

	const watches: { minutes: number; days: number; daily: boolean }[] = []
	let prerequisite = false

	for (const group of objectives) {
		if (!Array.isArray(group) || !group.length) throw new Error('Unknown objectives')

		const unlocked = group.some(
			objective =>
				objective.type === 'twitch_unlock' &&
				objective.twitch_global_chat_badges?.some(badge => owned.has(badgeKey(badge.set_id, badge.version?.id)))
		)

		if (unlocked) {
			prerequisite = true

			continue
		}

		const options = group
			.filter(
				(objective): objective is Objective & { minutes: number } =>
					objective.type === 'twitch_watch' &&
					typeof objective.minutes === 'number' &&
					Number.isSafeInteger(objective.minutes) &&
					objective.minutes > 0 &&
					(objective.days == null || (Number.isSafeInteger(objective.days) && objective.days > 0))
			)
			.sort((a, b) => a.minutes * (a.days ?? 1) - b.minutes * (b.days ?? 1))

		if (!options.length) {
			if (progress?.daily && subscriptionOnly(group)) continue

			throw new Error('Unsupported or unmet objectives')
		}

		const watch = options[0]!

		if (watch.end_at_date) {
			const deadline = dateAt(watch, {}, 'end', true)
			const completed = watches.reduce((sum, item) => sum + item.days, 0) + (watch.days ?? 1)

			if (now >= deadline && (progress?.daily?.completedDays ?? 0) < completed) throw new Error('Viewing stage expired')
		}

		watches.push({ minutes: watch.minutes, days: watch.days ?? 1, daily: watch.days != null })
	}

	if (!watches.length || (watches.length > 1 && !progress?.daily && !upcoming)) throw new Error('Ambiguous viewing objectives')

	const minutes = watches[0]!.minutes
	const days = watches.reduce((sum, watch) => sum + watch.days, 0)

	if (
		watches.some(watch => watch.minutes !== minutes) ||
		(watches.length > 1 && !upcoming && (progress!.requiredMinutesWatched !== minutes || progress!.daily!.requiredDays !== days))
	)
		throw new Error('Unsupported staged viewing objectives')

	// an explicit day count, even a single day, is earned through a daily reward group
	return { minutes, days, daily: watches.some(watch => watch.daily), prerequisite }
}

function restrictions(availability: Availability) {
	const { categories, channels, channel_count: channelCount } = availability

	if (categories === undefined || channels === undefined) throw new Error('Missing eligibility restrictions')
	if (categories !== null && (!Array.isArray(categories) || !categories.length)) throw new Error('Unknown categories')
	if (channels !== null && (!Array.isArray(channels) || !channels.length)) throw new Error('Unknown channels')

	const eligibleCategories = categories ?? []
	const eligibleChannels = (channels ?? []).map(channel => ({ id: channel.user?.id, login: channel.user?.login }))

	if (eligibleCategories.some(category => !category.game?.id) || eligibleChannels.some(channel => !channel.id || !channel.login)) {
		throw new Error('Missing category or channel identifiers')
	}

	if (channelCount != null && channelCount !== eligibleChannels.length) {
		throw new Error('Incomplete eligible channel list')
	}

	return {
		categoryIds: [...new Set(eligibleCategories.map(category => category.game.id))],
		categoryNames: eligibleCategories.map(category => category.game.name || category.game.id),
		channels: eligibleChannels
	}
}

// a campaign filed under Special Events counts on any game; the catalog categories still choose the streams
export const SPECIAL_EVENTS = ['509663', '509672']

export function matchesDrop(task: Task, campaign: Campaign, drop: Drop, now = Date.now()) {
	return (
		(!campaign.startAt || Date.parse(campaign.startAt) <= now) &&
		(!campaign.endAt || Date.parse(campaign.endAt) > now) &&
		(!campaign.game || !task.categoryIds.length || task.categoryIds.includes(campaign.game.id) || SPECIAL_EVENTS.includes(campaign.game.id)) &&
		// minutes are compared by dropCandidates, so a wrong catalog count does not hide the reward
		drop.requiredMinutesWatched > 0 &&
		!drop.requiredSubs &&
		!drop.requiredTurboSubs &&
		drop.self?.hasPreconditionsMet !== false &&
		Date.parse(drop.startAt) <= now &&
		Date.parse(drop.endAt) > now &&
		drop.benefitEdges?.some(edge => typeof edge.benefit?.name === 'string' && task.rewardNames.includes(normalizeName(edge.benefit.name)))
	)
}

// Drops with the catalog's minutes decide between several matches; a single match is trusted with Twitch's minutes
export function dropCandidates<T extends { drop: Drop }>(task: Task, matches: T[]) {
	const exact = matches.filter(match => match.drop.requiredMinutesWatched === task.minutes)

	return exact.length || matches.length !== 1 ? exact : matches
}

// the catalog lists a new event before it fills in its dates or minutes
function incomplete(availability: Availability, event: Dates) {
	return (
		!(availability.start_at_date || event.start_at_date) ||
		!(availability.end_at_date || event.end_at_date) ||
		!!availability.objectives?.some(group => group.some(objective => objective.type === 'twitch_watch' && objective.minutes == null))
	)
}

// the only daily group of a badge, the inventory's progress before a channel's
function twitchGroup(key: string, inventory: Campaign[], discovered: Campaign[], now: number) {
	const found = new Map<string, { campaign: Campaign; group: RewardGroup; progress: DropProgress; listed: boolean }>()

	for (const [campaigns, listed] of [
		[inventory, true],
		[discovered, false]
	] as const) {
		for (const campaign of campaigns) {
			for (const group of campaign.rewardGroups ?? []) {
				const progress = dailyProgress(group, key, now)

				if (progress && !found.has(group.id)) found.set(group.id, { campaign, group, progress, listed })
			}
		}
	}

	return found.size === 1 ? [...found.values()][0] : undefined
}

function useTwitchMinutes(task: Task, minutes: number) {
	if (minutes === task.minutes) return

	task.catalogMinutes = task.minutes
	task.minutes = minutes
}

export function buildTasks(
	data: unknown,
	owned = new Set<string>(),
	now = Date.now(),
	globals = new Map<string, GlobalBadge>(),
	campaigns: Campaign[] = [],
	discovered: Campaign[] = []
) {
	if (!data || typeof data !== 'object' || !('data' in data) || !Array.isArray(data.data))
		throw new Error('StreamDatabase | Unsupported response format')

	const tasks = new Map<string, Task>()
	const upcoming = new Map<string, Task>()
	const skipped: SkippedBadge[] = []
	const nameKeys = new Map<string, Set<string>>()

	for (const event of data.data as CatalogEvent[]) {
		if (!Array.isArray(event.twitch_global_badges)) throw new Error('StreamDatabase | Missing badge list')

		for (const badge of event.twitch_global_badges) {
			const key = badgeKey(badge.current?.set_id, badge.current?.version?.id)
			const rewardTitle = badge.current.version.title || key
			const title = globals.get(key)?.title || rewardTitle
			const names = rewardNames(title, rewardTitle)

			for (const name of names) nameKeys.set(name, (nameKeys.get(name) ?? new Set()).add(key))

			if (!badge.availability?.length) {
				skipped.push({ key, title, reason: 'Missing availability conditions' })

				continue
			}

			const keep = (task: Task, total: number) => {
				const previous = tasks.get(key)
				// availabilities are compared by the catalog's own numbers
				const best = previous ? (previous.catalogMinutes ?? previous.minutes) * (previous.days ?? 1) : Infinity

				if (total < best || (total === best && task.endAt < previous!.endAt)) tasks.set(key, task)
			}

			for (const availability of badge.availability) {
				try {
					// Twitch's daily group stands in until the catalog describes the event
					const twitch = incomplete(availability, event) ? twitchGroup(key, campaigns, discovered, now) : undefined
					const startAt = twitch ? Date.parse(twitch.campaign.startAt ?? '') : dateAt(availability, event, 'start', false)
					const endAt = twitch ? Date.parse(twitch.campaign.endAt ?? '') : dateAt(availability, event, 'end', true)

					if (!Number.isFinite(startAt) || !Number.isFinite(endAt)) throw new Error('Missing availability dates')

					if (startAt >= endAt) throw new Error('Invalid availability window')
					if (now >= endAt) continue
					if (owned.has(key)) throw new Error('Already owned')
					if (event.hidden || availability.hidden) throw new Error('Hidden record')
					if (availability.scope !== 'global') throw new Error('Not a global badge')
					if (!['free', 'paid'].includes(availability.cost || '')) throw new Error('Paid or unknown cost')
					if (availability.revocable) throw new Error('Temporary badge')

					if (availability.chance_denominator != null && availability.chance_denominator !== 1) {
						throw new Error('Random reward')
					}

					if (now < startAt) {
						const paid = availability.cost === 'paid'

						try {
							const { minutes, days, daily, prerequisite } = watchRequirement(availability.objectives, owned, undefined, now, true)

							if ((!paid || (daily && prerequisite)) && startAt < (upcoming.get(key)?.startAt ?? Infinity))
								upcoming.set(key, {
									key,
									title,
									rewardNames: names,
									minutes,
									...(daily ? { days } : {}),
									startAt,
									endAt,
									...restrictions(availability)
								})
						} catch {
							// a badge that needs more than watching stays only among the skipped ones
						}

						throw new Error('Event has not started')
					}

					if (twitch) {
						if (availability.cost !== 'free') throw new Error('Paid or unknown cost')

						const { campaign, group, progress, listed } = twitch
						// shortcut: any live stream is checked for the group, which may take many channel lookups; a catalog's categories narrow it
						const task: Task = {
							key,
							title,
							rewardNames: names,
							availabilityId: availability._id,
							minutes: progress.requiredMinutesWatched,
							days: progress.daily!.requiredDays,
							startAt,
							endAt,
							categoryIds: [],
							categoryNames: [],
							channels: []
						}

						// a group only seen on a channel is looked up there again, as Twitch lists it in the inventory after the first minutes
						if (listed) {
							task.drop = { id: group.id, campaignId: campaign.id, kind: 'reward-group' }
							task.serverMinutes = progress.currentMinutesWatched
							task.daily = progress.daily!
						}

						keep(task, task.minutes * task.days!)

						continue
					}

					const rewards = campaigns
						.filter(
							campaign =>
								(!campaign.startAt || Date.parse(campaign.startAt) <= now) && (!campaign.endAt || Date.parse(campaign.endAt) > now)
						)
						.flatMap(campaign =>
							(campaign.rewardGroups ?? []).flatMap(group => {
								const progress = dailyProgress(group, key, now)

								return progress ? [{ campaign, group, progress }] : []
							})
						)

					const reward = rewards.length === 1 ? rewards[0] : undefined
					const paid = availability.cost === 'paid'
					// Twitch lists a group in the inventory only after its first minutes, so a staged badge is started from a channel's group
					const progress = reward?.progress ?? (paid || rewards.length ? undefined : twitchGroup(key, [], discovered, now)?.progress)
					let requirement

					try {
						requirement = watchRequirement(availability.objectives, owned, progress, now)
					} catch (error) {
						if (paid) throw new Error('Paid or unknown cost')

						throw error
					}

					const { minutes, days, daily, prerequisite } = requirement

					// an owned prerequisite unlocks a paid evolution; an acquired container must already show on Twitch
					if (paid && !(daily && (prerequisite || (reward && availability.objectives?.some(subscriptionOnly)))))
						throw new Error('Paid or unknown cost')
					if (daily && rewards.length > 1) throw new Error('Ambiguous daily reward')
					// a listed group without usable progress means Twitch rejects it, such as for unmet prerequisites
					if (
						daily &&
						!rewards.length &&
						campaigns.some(campaign => campaign.rewardGroups?.some(group => rewardBadges(group).includes(key)))
					)
						throw new Error('Daily reward unavailable on Twitch')

					const task: Task = {
						key,
						title,
						rewardNames: names,
						availabilityId: availability._id,
						minutes,
						...(daily ? { days } : {}),
						startAt,
						endAt,
						...restrictions(availability)
					}

					if (daily && reward) {
						if (!matchesReward(task, reward.campaign, reward.group, now)) throw new Error('Daily reward requirements do not match')

						task.drop = { id: reward.group.id, campaignId: reward.campaign.id, kind: 'reward-group' }
						task.serverMinutes = reward.progress.currentMinutesWatched
						task.daily = reward.progress.daily!
						useTwitchMinutes(task, reward.progress.requiredMinutesWatched)
					}

					keep(task, minutes * days)
				} catch (error) {
					if (!(error instanceof Error)) throw error

					skipped.push({ key, title, reason: error.message })
				}
			}
		}
	}

	for (const task of tasks.values()) {
		// a short name shared by several catalog badges cannot identify a reward
		task.rewardNames = task.rewardNames.filter(name => nameKeys.get(name)!.size === 1)

		if (task.days) continue

		const matches = campaigns.flatMap(campaign =>
			(campaign.timeBasedDrops ?? [])
				.filter(
					drop =>
						matchesDrop(task, campaign, drop, now) &&
						!drop.self?.isClaimed &&
						Number.isFinite(drop.self?.currentMinutesWatched) &&
						drop.self!.currentMinutesWatched > 0
				)
				.map(drop => ({ campaignId: campaign.id, drop }))
		)
		const picked = dropCandidates(task, matches)

		if (picked.length === 1) {
			const { campaignId, drop } = picked[0]!

			task.drop = { campaignId, id: drop.id }
			task.serverMinutes = drop.self!.currentMinutesWatched
			useTwitchMinutes(task, drop.requiredMinutesWatched)
		}
	}

	return {
		tasks: [...tasks.values()].sort(
			(a, b) =>
				Number(Boolean(b.serverMinutes)) - Number(Boolean(a.serverMinutes)) ||
				Math.max(0, a.minutes - (a.serverMinutes || 0)) - Math.max(0, b.minutes - (b.serverMinutes || 0)) ||
				// badges of one pool share progress, the one with the fewest days left is earned next
				(a.days ?? 1) - (a.daily?.completedDays ?? 0) - ((b.days ?? 1) - (b.daily?.completedDays ?? 0)) ||
				a.endAt - b.endAt ||
				a.key.localeCompare(b.key)
		),
		upcoming: [...upcoming.values()].filter(task => !tasks.has(task.key)).sort((a, b) => a.startAt - b.startAt || a.key.localeCompare(b.key)),
		skipped: skipped.filter(record => !tasks.has(record.key))
	}
}

export function describeSkipped(skipped: SkippedBadge[]) {
	const badges = new Map<string, { title: string; reasons: Set<string> }>()

	for (const { key, title, reason } of skipped) {
		if (!badges.has(key)) badges.set(key, { title, reasons: new Set() })

		badges.get(key)!.reasons.add(reason)
	}

	return [...badges].map(([key, badge]) => `[CATALOG] ${key} | ${badge.title} | Skipped: ${[...badge.reasons].join('; ')}`)
}
