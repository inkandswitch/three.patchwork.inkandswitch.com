// three's own tools, added to each account's threepane layout once: the
// phonebook's phone in the tray and its bee on the doc title (from seahive's
// src/defaults.ts). once, so anything someone takes out stays out. threepane
// makes the layout doc itself, with pkg-base's defaults, so this waits for it.

import type {Patchwork} from "@inkandswitch/patchwork"

type Slot = string | [string, string]
type Layout = {tray?: Slot[]; doctitle?: {tools?: Slot[]}; version?: number}
type Account = {tools?: Record<string, string>; threeDefaults?: number}
type Handle<T> = {
	doc(): T | undefined
	change(fn: (doc: T) => void): unknown
	on(event: "change", fn: () => void): void
	off(event: "change", fn: () => void): void
}
type DocUrl = Parameters<Patchwork["repo"]["find"]>[0]

// bump to add more tools to accounts that already have the earlier ones
const THREE_DEFAULTS_VERSION = 1
const TRAY = ["phonebook-tray"]
const DOCTITLE = [{id: "phonebook-share", after: "add-doc-to-sidebar-button"}]

const slotId = (slot: Slot) => (Array.isArray(slot) ? String(slot[0]) : String(slot))

/** resolves with pick(doc) once it's something */
function when<T, R>(handle: Handle<T>, pick: (doc: T) => R | undefined): Promise<R> {
	return new Promise(resolve => {
		const check = () => {
			const doc = handle.doc()
			const picked = doc && pick(doc)
			if (!picked) return
			handle.off("change", check)
			resolve(picked)
		}
		handle.on("change", check)
		check()
	})
}

function addTray(layout: Layout) {
	layout.tray ??= []
	const tray = layout.tray
	TRAY.filter(id => !tray.some(slot => slotId(slot) === id)).forEach(id => tray.push(id))
}

function addDoctitle(layout: Layout) {
	layout.doctitle ??= {}
	layout.doctitle.tools ??= []
	const tools = layout.doctitle.tools
	DOCTITLE.filter(({id}) => !tools.some(slot => slotId(slot) === id)).forEach(({id, after}) => {
		const at = tools.findIndex(slot => slotId(slot) === after)
		if (at < 0) tools.push(id)
		else tools.splice(at + 1, 0, id)
	})
}

export async function addThreeDefaults(patchwork: Patchwork) {
	const account = patchwork.account as unknown as Handle<Account>
	if ((account.doc()?.threeDefaults ?? 0) >= THREE_DEFAULTS_VERSION) return
	const layoutUrl = await when(account, doc => doc.tools?.threepane)
	const layout = (await patchwork.repo.find(layoutUrl as DocUrl)) as unknown as Handle<Layout>
	// threepane sets version once it has filled in its own defaults
	await when(layout, doc => doc.version)
	await layout.change(doc => {
		addTray(doc)
		addDoctitle(doc)
	})
	await account.change(doc => {
		doc.threeDefaults = THREE_DEFAULTS_VERSION
	})
}
