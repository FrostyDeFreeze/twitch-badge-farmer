import type { Language } from './messages.ts'

export interface Config {
	id: string
	login: string
	client_id: string
	token: string
	lang?: Language
}

export interface Channel {
	id: string
	login: string
}

export interface DropReference {
	id: string
	campaignId: string
	kind?: 'reward-group'
}

export interface Task {
	key: string
	title: string
	rewardNames: string[]
	availabilityId?: string | number | undefined
	minutes: number
	// the catalog's minutes when Twitch's matched reward asks for a different count, which then is `minutes`
	catalogMinutes?: number
	days?: number
	daily?: DailyProgress
	startAt: number
	endAt: number
	categoryIds: string[]
	categoryNames: string[]
	channels: Channel[]
	drop?: DropReference
	serverMinutes?: number
}

export interface GlobalBadge {
	setID: string
	version: string | number
	title: string
	user: unknown
}

// what the badge page shows for a global badge; any field may be missing
export interface BadgeDetails {
	description: string
	image: string
	link: string
}

export interface DropSelf {
	currentMinutesWatched: number
	isClaimed?: boolean
	hasPreconditionsMet?: boolean
}

export interface Drop {
	id: string
	requiredMinutesWatched: number
	startAt: string
	endAt: string
	requiredSubs?: number | null
	requiredTurboSubs?: number | null
	self?: DropSelf | null
	benefitEdges?: { benefit?: { name?: string | null } | null }[] | null
}

export interface Campaign {
	id: string
	startAt?: string
	endAt?: string
	game?: { id: string } | null
	allow?: { channels?: { id: string }[] | null } | null
	timeBasedDrops?: Drop[] | null
	rewardGroups?: RewardGroup[] | null
}

export interface DailyProgress {
	requiredDays: number
	completedDays: number
	status: string
	windowStartedAt: number | null
	windowEndsAt: number | null
	nextEligibleAt: number | null
}

export interface RewardGroup {
	id: string
	track?: string | null
	lane?: string | null
	progressCriteria?: {
		requirementType?: string
		requirements?: { minutesWatched?: number; subs?: number | null; turboSubs?: number | null }
		repeatableConfig?: { repeatableTimes?: number; resetIntervalSeconds?: number; shouldCompleteAllRepeatsToEarn?: boolean }
	}
	self?: {
		status: string
		currentMinutesWatched: number | null
		grantCount: number
		nextEligibleAt?: string | null
		currentWindow?: { startedAt: string; expiresAt: string } | null
		hasPreconditionsMet?: boolean
		earnedReward?: { id: string } | null
	} | null
	rewards?: (DropsReward & { pool?: { rewards?: DropsReward[] | null } | null })[]
}

export interface DropsReward {
	distributionType?: string
	dropDetail?: { badge?: { setID?: string; version?: string | number } | null } | null
}

export interface DropProgress extends DropSelf {
	requiredMinutesWatched: number
	daily?: DailyProgress
}

export interface Stream {
	id: string
	user_id: string
	user_login: string
	game_id: string
	game_name: string
	type: string
	viewer_count?: number
}

export interface SelectedStream extends Stream {
	// null for a trial: a Drop Twitch shows on no channel is looked up in the inventory after the first minutes
	drop: DropReference | null
}

export type AttemptStatus =
	'watching' | 'earned' | 'waiting' | 'waiting-day' | 'waiting-progress' | 'not-counted' | 'unconfirmed' | 'error' | 'expired-or-unavailable'

export interface Attempt {
	attemptedMs: number
	deferUntil: number
	status: AttemptStatus
	signature?: string
	dailyWindow?: string
	dailyCompletedDays?: number
	dailyCompletedWindow?: string
	completedAt?: number
}

export interface CollectorState {
	version: 2
	id: string
	active: string | null
	attempts: Record<string, Attempt>
}

declare global {
	interface Error {
		code?: string | number | undefined
		status?: number | undefined
		fatal?: boolean | undefined
		retryAfterMs?: number | undefined
		cancelled?: boolean | undefined
	}
}
