// what the tray and the share box both need: the hive, contact cards, and the
// phonebook doc (this account's tool-storage doc for "phonebook")
//
// keyhive lives in the automerge worker. a tab asks it things through
// `window.hive` (this device: its id, its card, taking in someone else's) and
// `handle.keyhive()` (one doc's members and public access), with plain
// values: cards are bytes, people are `0x…` ids, powers are strings
import {request} from "@inkandswitch/patchwork-providers"

export const PHONEBOOK_TYPE = "phonebook"
export const LINE_TYPE = "phonebook-line"
const INBOX_NAME = ".inbox"
const TOOL_STORAGE_ID = "phonebook"

/** the worker's keyhive, as it answers for this device; undefined on a site without one */
export function hiveFor(element) {
	return element?.hive ?? window.patchwork?.hive ?? window.hive
}

/** one doc's keyhive membership; throws on a site without keyhive */
export function docHive(handle) {
	if (typeof handle?.keyhive !== "function") throw new Error("this site has no keyhive")
	return handle.keyhive()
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
 * my contact card, as the text someone pastes into their phonebook. each one
 * has a new prekey, so make it when someone asks for it, not ahead of time
 */
export async function myCardText(hive) {
	return toBase64(await hive.contactCard())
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

// a card for one person: my card and our line, so pasting it puts the line in
// their inbox too. it's no use to anyone else, who can't open the line
async function lineCardText(hive, line) {
	const card = await myCardText(hive)
	return toBase64(new TextEncoder().encode(JSON.stringify({card, line})))
}

/** a pasted card, plain or for one person: {card, line?}, card as bytes; throws if it isn't one */
export function readCard(text) {
	const clean = text.replace(/\s+/g, "")
	try {
		const json = JSON.parse(new TextDecoder().decode(fromBase64(clean)))
		if (typeof json?.card === "string" && /^automerge:/.test(json.line)) {
			return {card: parseCard(json.card), line: json.line}
		}
	} catch {
		// a plain card's bytes aren't json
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
 * add someone from a pasted card. a plain card gets a new line, which they
 * join when they paste the card for them; a card for me brings theirs
 */
export async function addContact(element, hive, phonebook, name, cardText) {
	const {card, line} = readCard(cardText)
	// keyhive keeps them from now on, so granting them things later needs
	// only the id; the card is kept in case it's ever needed again
	const id = await hive.receiveContactCard(card).catch(() => {
		throw new Error("that isn't a contact card")
	})
	if (id === myId(hive)) throw new Error("that's your own card")
	const had = phonebook.doc()?.contacts?.[id]
	phonebook.change(doc => {
		const contact = doc.contacts[id]
		if (contact) {
			contact.name = name
			contact.card = toBase64(card)
		} else {
			doc.contacts[id] = {name, card: toBase64(card), addedAt: Date.now()}
		}
	})
	if (line) return joinLine(element, phonebook, id, line, had)
	if (!had?.line) await makeLine(element, hive, phonebook, id)
	else await fileLine(element, name, had.line)
}

// we both added each other from plain cards, so there are two lines. the one
// whose owner's id sorts first stays; the other side drops theirs when the
// card for them arrives, as we do here
async function joinLine(element, phonebook, id, line, had) {
	const keepMine = had?.line && had.line !== line && had.lineOwner !== id && had.lineOwner < id
	if (keepMine) return fileLine(element, had.name, had.line)
	if (had?.line && had.line !== line) await unfileLine(element, had.line)
	phonebook.change(doc => {
		doc.contacts[id].line = line
		doc.contacts[id].lineOwner = id
	})
	const name = phonebook.doc().contacts[id].name
	await fileLine(element, name, line)
	// I can open it once my keyhive hears I'm in, which can take a while
	const started = Date.now()
	findSoon(element.repo, line, () => Date.now() - started > 5 * 60_000)
		.then(handle => nameOnLine(handle, id, name))
		.catch(error => console.warn("phonebook: couldn't put their name on the line", error))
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
	const create = window.patchwork?.create
	if (!create) throw new Error("this site can't make docs")
	const me = myId(hive)
	const handle = await create(LINE_TYPE, doc => {
		doc.people = [me, id]
		doc.names = {[id]: contact.name}
	})
	await setAccess(handle, id, "edit")
	phonebook.change(doc => {
		doc.contacts[id].line = handle.url
		doc.contacts[id].lineOwner = me
	})
	await fileLine(element, contact.name, handle.url)
	return handle.url
}

/** the card to give someone so they join our line */
export function cardForContact(hive, contact) {
	if (!contact.line) throw new Error("no line with them yet")
	return lineCardText(hive, contact.line)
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
			const line = await element.repo.find(contact.line)
			await docHive(line).revokeMember(id)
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
function readableOrAfter(url, ms) {
	const hive = hiveFor()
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
export async function findSoon(repo, url, isGone = () => false) {
	for (let wait = 5_000; ; wait = Math.min(wait * 2, 5 * 60_000)) {
		try {
			return await repo.find(url)
		} catch (error) {
			if (isGone()) throw error
			await readableOrAfter(url, wait)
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

/** put something on a line: {url, title} for a doc, {text} for a note */
export async function putOnLine(element, hive, lineUrl, thing) {
	const started = Date.now()
	const line = await findSoon(element.repo, lineUrl, () => Date.now() - started > 60_000)
	const item = {from: myId(hive), at: Date.now()}
	if (thing.url) item.url = thing.url
	if (thing.title) item.title = thing.title
	if (thing.text) item.text = thing.text
	line.change(doc => {
		doc.items ??= []
		doc.items.push(item)
	})
}

/** send a doc down a line, letting them see it if they can't yet */
export async function sendDoc(element, hive, handle, contact) {
	if (!contact.line) throw new Error("no line with them yet")
	if ((await accessOf(handle, contact.id)) === "none") {
		await setAccess(handle, contact.id, "read")
	}
	const doc = handle.doc()
	const title = doc?.title || doc?.["@patchwork"]?.title || doc?.name
	await putOnLine(element, hive, contact.line, {url: handle.url, title: typeof title === "string" ? title : undefined})
}

// on main, each grant was followed by an empty change, since a member could
// only decrypt changes made after they joined. on alphaville's KeyhiveBackend
// they read what was there before too (a line's people and names, a sent doc's
// title, with nothing written after the grant), so there's none here

/** set one person's access to a doc: "none", "read" or "edit" */
export async function setAccess(handle, id, level) {
	const hive = docHive(handle)
	const current = (await hive.accessFor(id)) ?? "none"
	if (current === level) return
	if (current !== "none") await hive.revokeMember(id)
	if (level !== "none") await hive.addMember(id, level)
}

/** "none", "relay", "read", "edit" or "admin" */
export async function accessOf(handle, id) {
	return (await docHive(handle).accessFor(id)) ?? "none"
}

/** what anyone with the link can do: "none", "read" or "edit" */
export function publicAccess(handle) {
	return docHive(handle).publicAccess()
}

/** let anyone with the link do `level`: "none", "read" or "edit". needs admin */
export function setPublic(handle, level) {
	return docHive(handle).setPublicAccess(level)
}
