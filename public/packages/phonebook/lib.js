// what the tray and the share box both need: the hive, contact cards, and the
// phonebook doc (this account's tool-storage doc for "phonebook")
//
// keyhive lives in the automerge worker. a tab asks it things through
// `window.hive` (this device: its id, its card, taking in someone else's) and
// `handle.keyhive()` (one doc's members and public access), with plain
// values: cards are bytes, people are `0x…` ids, powers are strings
//
// a site still on automerge-repo 2 can have pop's tray running repo 3 beside
// it, as `window.__repo` and `window.__hive`: pop.js makes that answer the
// same, with `hive.repo` for the docs keyhive knows (pop's long ids)
import {request} from "@inkandswitch/patchwork-providers"
import {isKeyhiveUrl, popHive} from "./pop.js"

export const PHONEBOOK_TYPE = "phonebook"
export const LINE_TYPE = "phonebook-line"
export const MAILBOX_TYPE = "phonebook-mailbox"
const INBOX_NAME = ".inbox"
const TOOL_STORAGE_ID = "phonebook"

// a repo 2 site's `window.hive` is keyhive itself, not a tab's view of it
const isTabHive = hive =>
	typeof hive?.id === "string" && typeof hive.contactCard === "function" && typeof hive.onChange === "function"

/**
 * the keyhive this device answers to, now: the worker's, or pop's. undefined
 * on a site without one, or before pop's tray has started
 */
export function hiveFor(element) {
	const worker = [element?.hive, window.patchwork?.hive, window.hive].find(isTabHive)
	if (worker) return worker
	if (window.__hive && window.__repo) return popHive(window.__hive, window.__repo)
}

/**
 * the keyhive, once there is one. pop's tray starts its repo 3 a while after
 * the page, so give it `wait` ms to turn up; undefined if it doesn't
 */
export function findHive(element, wait = 30_000) {
	const now = hiveFor(element)
	if (now || !wait) return Promise.resolve(now)
	return new Promise(resolve => {
		const started = Date.now()
		const timer = setInterval(() => {
			const hive = hiveFor(element)
			if (!hive && Date.now() - started < wait) return
			clearInterval(timer)
			resolve(hive)
		}, 250)
	})
}

/** where `url` lives: pop's repo 3 for a doc keyhive knows, the page's repo otherwise */
export function repoFor(element, hive, url) {
	return hive?.repo && isKeyhiveUrl(url) ? hive.repo : element.repo
}

/** whether keyhive says who can see this doc, or (on repo 2) anyone with the link can */
export function inKeyhive(hive, handle) {
	return hive?.repo ? isKeyhiveUrl(handle?.url) : typeof handle?.keyhive === "function"
}

/** one doc's keyhive membership; throws on a site without keyhive */
export async function docHive(hive, handle) {
	if (hive?.docHive) return hive.docHive(handle)
	if (typeof handle?.keyhive !== "function") throw new Error("this site has no keyhive")
	return handle.keyhive()
}

/** a new doc of `type`, where keyhive can share it */
async function createDoc(hive, type, init) {
	if (hive?.repo) {
		const doc = {"@patchwork": {type}}
		init(doc)
		return hive.repo.create(doc)
	}
	const create = window.patchwork?.create
	if (!create) throw new Error("this site can't make docs")
	return create(type, init)
}

export function toBase64(bytes) {
	let binary = ""
	for (const byte of bytes) binary += String.fromCharCode(byte)
	return btoa(binary)
}

function fromBase64(text) {
	return Uint8Array.from(atob(text), char => char.charCodeAt(0))
}

/**
 * my contact card, as the text someone pastes into their phonebook: keyhive's
 * card, and my mailbox, so whoever makes a line with me can say where it is.
 * each one has a new prekey, so make it when someone asks for it, not ahead
 * of time
 */
export async function myCardText(element, hive, phonebook, line) {
	const card = toBase64(await hive.contactCard())
	const mailbox = await findMailbox(element, hive, phonebook).then(
		handle => handle.url,
		error => console.warn("phonebook: no mailbox, so the card goes without", error),
	)
	if (!mailbox && !line) return card
	return toBase64(new TextEncoder().encode(JSON.stringify({card, mailbox, line})))
}

/** a pasted card's bytes; throws if it can't be one. keyhive checks it properly */
function parseCard(text) {
	const clean = text.replace(/\s+/g, "")
	if (!/^[A-Za-z0-9+/]{64,}={0,2}$/.test(clean)) {
		throw new Error("that isn't a contact card")
	}
	return fromBase64(clean)
}

export function myId(hive) {
	return hive.id
}

const isUrl = url => typeof url === "string" && /^automerge:/.test(url)

/**
 * a pasted card: {card, mailbox?, line?}, card as bytes; throws if it isn't
 * one. `line` is in a card made for one person, `mailbox` in newer ones, and
 * an older plain card is only keyhive's
 */
export function readCard(text) {
	const clean = text.replace(/\s+/g, "")
	try {
		const json = JSON.parse(new TextDecoder().decode(fromBase64(clean)))
		if (typeof json?.card === "string") {
			const read = {card: parseCard(json.card)}
			if (isUrl(json.mailbox)) read.mailbox = json.mailbox
			if (isUrl(json.line)) read.line = json.line
			return read
		}
	} catch {
		// an older plain card's bytes aren't json
	}
	return {card: parseCard(clean)}
}

/** this account's phonebook doc, made on first use */
export async function findPhonebook(element) {
	const url = await request(element, {type: "patchwork:tool-storage", toolId: TOOL_STORAGE_ID})
	const handle = await element.repo.find(url)
	if (!handle.doc()?.contacts) {
		handle.change(doc => {
			if (doc.contacts) return
			doc["@patchwork"] = {type: PHONEBOOK_TYPE}
			doc.title = "Phonebook"
			doc.contacts = {}
		})
	}
	return handle
}

/** contacts, by name. each one's `id` is their keyhive id */
export function contactsOf(doc) {
	return Object.entries(doc?.contacts ?? {})
		.map(([id, contact]) => ({id, ...contact}))
		.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * add someone from a pasted card. a card for me brings our line. otherwise
 * it's the line they've left in my mailbox, if they've made one, or a new
 * line, which I leave in theirs
 */
export async function addContact(element, hive, phonebook, name, cardText) {
	const {card, mailbox, line} = readCard(cardText)
	// keyhive keeps them from now on, so granting them things later needs
	// only the id; the card is kept in case it's ever needed again
	const id = await hive.receiveContactCard(card).catch(() => {
		throw new Error("that isn't a contact card")
	})
	if (id === myId(hive)) throw new Error("that's your own card")
	phonebook.change(doc => {
		const contact = doc.contacts[id]
		if (contact) {
			contact.name = name
			contact.card = toBase64(card)
		} else {
			doc.contacts[id] = {name, card: toBase64(card), addedAt: Date.now()}
		}
		if (mailbox) doc.contacts[id].mailbox = mailbox
	})
	const offered = line ?? (await offerIn(element, hive, phonebook, id))
	if (offered) return useLine(element, hive, phonebook, id, offered)
	const had = phonebook.doc().contacts[id]
	if (!had.line) return void (await makeLine(element, hive, phonebook, id))
	await fileLine(element, name, had.line)
	// they may not have heard of it, if I made it before I had their mailbox
	if (had.lineOwner === myId(hive)) offerSoon(element, hive, had)
}

/**
 * take up the line they've made with me, unless I've made one with them too
 * and mine wins: when we both made one, the one whose owner's id sorts first
 * stays, and the other side drops theirs when they hear of it, as I do here
 */
async function useLine(element, hive, phonebook, id, line) {
	const me = myId(hive)
	const had = phonebook.doc()?.contacts?.[id]
	if (!had) return
	if (had.line === line) return fileLine(element, had.name, line)
	if (had.line && had.lineOwner === me && me < id) {
		await fileLine(element, had.name, had.line)
		return offerSoon(element, hive, had)
	}
	if (had.line) await unfileLine(element, had.line)
	phonebook.change(doc => {
		doc.contacts[id].line = line
		doc.contacts[id].lineOwner = id
	})
	await fileLine(element, had.name, line)
	settleLine(element, hive, phonebook, id, line)
}

/**
 * once I can open a line someone else made, check it's theirs and ours, and
 * put my name for them on it. I can open it once my keyhive hears I'm in,
 * which can take a while. a line that isn't theirs (anyone can write in my
 * mailbox) is dropped, and we get a new one
 */
function settleLine(element, hive, phonebook, id, url) {
	const me = myId(hive)
	const stillOurs = () => phonebook.doc()?.contacts?.[id]?.line === url
	const started = Date.now()
	findSoon(element, hive, url, () => !stillOurs() || Date.now() - started > 5 * 60_000)
		.then(async handle => {
			const people = handle.doc()?.people ?? []
			const owner = await accessOf(hive, handle, id).catch(() => "admin")
			if (people.includes(me) && people.includes(id) && owner === "admin") {
				return nameOnLine(handle, id, phonebook.doc().contacts[id].name)
			}
			console.warn("phonebook: that line isn't ours, so it's dropped", url)
			if (!stillOurs()) return
			await unfileLine(element, url)
			phonebook.change(doc => {
				delete doc.contacts[id].line
				delete doc.contacts[id].lineOwner
			})
			await makeLine(element, hive, phonebook, id)
		})
		.catch(error => console.warn("phonebook: couldn't open the line they made", error))
}

// the line's title is what each of us calls the other: "alice & bob"
function nameOnLine(handle, id, name) {
	if (handle.doc()?.names?.[id] === name) return
	handle.change(doc => {
		doc.names ??= {}
		doc.names[id] = name
	})
}

/** a line with someone in my phonebook who hasn't got one with me */
export async function makeLine(element, hive, phonebook, id) {
	const contact = phonebook.doc()?.contacts?.[id]
	if (!contact) throw new Error("they're not in your phonebook")
	if (contact.line) return contact.line
	const me = myId(hive)
	const handle = await createDoc(hive, LINE_TYPE, doc => {
		doc.people = [me, id]
		doc.names = {[id]: contact.name}
		doc.items ??= []
	})
	await setAccess(hive, handle, id, "edit")
	phonebook.change(doc => {
		doc.contacts[id].line = handle.url
		doc.contacts[id].lineOwner = me
	})
	await fileLine(element, contact.name, handle.url)
	offerSoon(element, hive, phonebook.doc().contacts[id])
	return handle.url
}

/** the card to give someone so they join our line */
export function cardForContact(element, hive, phonebook, contact) {
	if (!contact.line) throw new Error("no line with them yet")
	return myCardText(element, hive, phonebook, contact.line)
}

// mailboxes: a doc each, that anyone with my card can write in, where whoever
// makes a line with me leaves it. so two people who add each other from plain
// cards find each other's lines, and settle on one

const mailboxes = new Map()

/** my mailbox, made on first use */
export function findMailbox(element, hive, phonebook) {
	const known = phonebook.doc()?.mailbox
	if (known) return repoFor(element, hive, known).find(known)
	let made = mailboxes.get(phonebook.url)
	if (!made) {
		made = (async () => {
			const handle = await createDoc(hive, MAILBOX_TYPE, doc => {
				doc.title = "mailbox"
				doc.offers = []
			})
			// anyone can read and write it; only the lines in it are private
			if (inKeyhive(hive, handle)) await setPublic(hive, handle, "edit")
			phonebook.change(doc => {
				doc.mailbox ??= handle.url
			})
			// another tab may have got there first
			const url = phonebook.doc().mailbox
			return url === handle.url ? handle : repoFor(element, hive, url).find(url)
		})()
		mailboxes.set(phonebook.url, made)
		made.catch(() => mailboxes.delete(phonebook.url))
	}
	return made
}

/** the line `id` last left in my mailbox, if they have */
async function offerIn(element, hive, phonebook, id) {
	if (!phonebook.doc()?.mailbox) return undefined
	const mailbox = await findMailbox(element, hive, phonebook)
	return latestOffers(mailbox.doc()).get(id)
}

/** the last line each person has left in a mailbox, by their id */
function latestOffers(doc) {
	const latest = new Map()
	for (const offer of doc?.offers ?? []) {
		if (typeof offer?.from === "string" && isUrl(offer.line)) latest.set(offer.from, offer.line)
	}
	return latest
}

// what this tab has left where, so a busy mailbox doesn't send it again
const offered = new Set()

/** leave my line with `contact` in their mailbox, if I know it; in the background */
function offerSoon(element, hive, contact) {
	if (!contact?.mailbox || !contact.line) return
	const key = `${contact.mailbox} ${contact.line}`
	if (offered.has(key)) return
	offered.add(key)
	offerLine(element, hive, contact.mailbox, contact.line).catch(error => {
		offered.delete(key)
		console.warn("phonebook: couldn't leave the line in their mailbox", error)
	})
}

async function offerLine(element, hive, mailboxUrl, line) {
	const me = myId(hive)
	const started = Date.now()
	const mailbox = await findSoon(element, hive, mailboxUrl, () => Date.now() - started > 5 * 60_000)
	if (latestOffers(mailbox.doc()).get(me) === line) return
	// a doc anyone can edit needs joining before the first write to it
	await hive.beforeWriting?.(mailbox)
	mailbox.change(doc => {
		doc.offers ??= []
		for (let i = doc.offers.length - 1; i >= 0; i--) {
			if (doc.offers[i]?.from === me) doc.offers.splice(i, 1)
		}
		doc.offers.push({from: me, line, at: Date.now()})
	})
}

/**
 * take up the lines people have left in my mailbox: of those I've added, as
 * each turns up. someone not in my phonebook waits there until I add them
 */
export async function takeOffers(element, hive, phonebook, mailbox) {
	for (const [id, line] of latestOffers(mailbox.doc())) {
		const contact = phonebook.doc()?.contacts?.[id]
		if (!contact || contact.line === line) continue
		await useLine(element, hive, phonebook, id, line)
	}
}

export async function removeContact(element, hive, phonebook, id) {
	const contact = phonebook.doc()?.contacts?.[id]
	phonebook.change(doc => {
		delete doc.contacts[id]
	})
	if (!contact?.line) return
	await unfileLine(element, contact.line)
	// mine to revoke them from; theirs I just stop looking at
	if (contact.lineOwner === myId(hive)) {
		try {
			const line = await repoFor(element, hive, contact.line).find(contact.line)
			await (await docHive(hive, line)).revokeMember(id)
		} catch (error) {
			console.warn("phonebook: couldn't take them off the line", error)
		}
	}
}

// .inbox: a folder in the sidebar with a line per friend

const accountHandle = () => window.patchwork?.account

let inboxReady
/** this account's .inbox folder, made on first use and put in the sidebar */
export function findInbox(element) {
	inboxReady ??= (async () => {
		const account = accountHandle()
		if (!account) throw new Error("no account")
		const known = account.doc()?.inboxUrl
		if (known) return element.repo.find(known)
		const create = window.patchwork?.create
		if (!create) throw new Error("this site can't make docs")
		const inbox = await create("folder", doc => {
			doc.title = INBOX_NAME
		})
		const root = account.doc()?.rootFolderUrl
		if (root) {
			const folder = await element.repo.find(root)
			folder.change(doc => {
				doc.docs ??= []
				doc.docs.unshift({name: INBOX_NAME, type: "folder", url: inbox.url})
			})
		}
		account.change(doc => {
			doc.inboxUrl ??= inbox.url
		})
		// another tab may have got there first
		const url = account.doc().inboxUrl
		return url === inbox.url ? inbox : element.repo.find(url)
	})()
	inboxReady.catch(() => (inboxReady = undefined))
	return inboxReady
}

async function fileLine(element, name, url) {
	const inbox = await findInbox(element)
	inbox.change(doc => {
		doc.docs ??= []
		const entry = doc.docs.find(link => link.url === url)
		if (entry) {
			if (entry.name !== name) entry.name = name
			return
		}
		doc.docs.push({name, type: LINE_TYPE, url})
	})
}

/**
 * put the docs they've sent down our line in my .inbox, newest at the top,
 * each once. `filed` on their contact is how far down the line I've got, so
 * one taken out of the inbox stays out
 */
export async function fileSent(element, phonebook, id, line, me) {
	const items = line?.items ?? []
	const from = phonebook.doc()?.contacts?.[id]?.filed ?? 0
	if (from >= items.length) return
	const docs = items.slice(from).filter(item => item.from !== me && typeof item.url === "string")
	if (docs.length) {
		const inbox = await findInbox(element)
		inbox.change(doc => {
			doc.docs ??= []
			for (const item of docs) {
				if (doc.docs.some(link => link.url === item.url)) continue
				doc.docs.unshift({name: item.title || "a doc", type: item.type || "", url: item.url})
			}
		})
	}
	phonebook.change(doc => {
		const contact = doc.contacts[id]
		if (contact && (contact.filed ?? 0) < items.length) contact.filed = items.length
	})
}

async function unfileLine(element, url) {
	const inbox = await findInbox(element)
	inbox.change(doc => {
		const at = doc.docs?.findIndex(link => link.url === url) ?? -1
		if (at >= 0) doc.docs.splice(at, 1)
	})
}

// things on a line

/**
 * resolves when keyhive says I can read `url`, or after `ms`, whichever is
 * first. keyhive tells every tab when it learns something; asking it whether
 * that was my access is cheap
 */
function readableOrAfter(hive, url, ms) {
	return new Promise(resolve => {
		let stop = () => {}
		const done = () => {
			clearTimeout(timer)
			stop()
			resolve()
		}
		const timer = setTimeout(done, ms)
		if (hive?.onChange) {
			stop = hive.onChange(() => {
				hive.canRead(url).then(yes => yes && done(), () => {})
			})
		}
	})
}

/**
 * a doc someone just let me into: unavailable until my keyhive hears I'm a
 * member and the server has sent it. tries again when keyhive says I can read
 * it, and now and then anyway, until `isGone()`
 */
export async function findSoon(element, hive, url, isGone = () => false) {
	const repo = repoFor(element, hive, url)
	for (let wait = 5_000; ; wait = Math.min(wait * 2, 5 * 60_000)) {
		try {
			return await repo.find(url)
		} catch (error) {
			if (isGone()) throw error
			await readableOrAfter(hive, url, wait)
			if (isGone()) throw error
		}
	}
}

/** what they've put on a line that I haven't seen */
export function unseen(line, contact, me) {
	const theirs = (line?.items ?? []).filter(item => item.from !== me).length
	return Math.max(0, theirs - (contact?.seen ?? 0))
}

export function markSeen(phonebook, id, line, me) {
	const theirs = (line?.items ?? []).filter(item => item.from !== me).length
	if ((phonebook.doc()?.contacts?.[id]?.seen ?? 0) === theirs) return
	phonebook.change(doc => {
		if (doc.contacts[id]) doc.contacts[id].seen = theirs
	})
}

/** put something on a line: {url, title, type} for a doc, {text} for a note */
export async function putOnLine(element, hive, lineUrl, thing) {
	const started = Date.now()
	const line = await findSoon(element, hive, lineUrl, () => Date.now() - started > 60_000)
	const item = {from: myId(hive), at: Date.now()}
	if (thing.url) item.url = thing.url
	if (thing.title) item.title = thing.title
	if (thing.type) item.type = thing.type
	if (thing.text) item.text = thing.text
	line.change(doc => {
		doc.items ??= []
		doc.items.push(item)
	})
}

/** send a doc down a line, letting them see it if they can't yet */
export async function sendDoc(element, hive, handle, contact) {
	if (!contact.line) throw new Error("no line with them yet")
	// on repo 2 a doc keyhive doesn't know is open to anyone with its link
	if (inKeyhive(hive, handle) && (await accessOf(hive, handle, contact.id)) === "none") {
		await setAccess(hive, handle, contact.id, "read")
	}
	const doc = handle.doc()
	const title = doc?.title || doc?.["@patchwork"]?.title || doc?.name
	// so their sidebar knows what it is before it's opened
	const type = doc?.["@patchwork"]?.type
	await putOnLine(element, hive, contact.line, {
		url: handle.url,
		title: typeof title === "string" ? title : undefined,
		type: typeof type === "string" ? type : undefined,
	})
}

// on main, each grant was followed by an empty change, since a member could
// only decrypt changes made after they joined. on alphaville's KeyhiveBackend
// they read what was there before too (a line's people and names, a sent doc's
// title, with nothing written after the grant), so there's none here

/** set one person's access to a doc: "none", "read" or "edit" */
export async function setAccess(hive, handle, id, level) {
	const doc = await docHive(hive, handle)
	const current = (await doc.accessFor(id)) ?? "none"
	if (current === level) return
	if (current !== "none") await doc.revokeMember(id)
	if (level !== "none") await doc.addMember(id, level)
}

/** "none", "relay", "read", "edit" or "admin" */
export async function accessOf(hive, handle, id) {
	return (await (await docHive(hive, handle)).accessFor(id)) ?? "none"
}

/** what anyone with the link can do: "none", "read" or "edit" */
export async function publicAccess(hive, handle) {
	return (await docHive(hive, handle)).publicAccess()
}

/** let anyone with the link do `level`: "none", "read" or "edit". needs admin */
export async function setPublic(hive, handle, level) {
	return (await docHive(hive, handle)).setPublicAccess(level)
}
