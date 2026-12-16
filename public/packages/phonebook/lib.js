// what the tray and the share box both need: the hive, contact cards, and the
// phonebook doc (this account's tool-storage doc for "phonebook")
import {emptyChange} from "@automerge/automerge"
import {ContactCard, Power} from "@automerge/automerge-repo-keyhive"
import {request} from "@inkandswitch/patchwork-providers"

export const PHONEBOOK_TYPE = "phonebook"
export const LINE_TYPE = "phonebook-line"
const INBOX_NAME = ".inbox"
const TOOL_STORAGE_ID = "phonebook"

// Patchwork's public pair and editor (core/bootloader/src/public-pair-principals.ts).
// The bootloader's public-pair export isn't in the importmap, so the cards are
// copied here. Reader gets read, fetcher gets relay: that's "anyone with the
// link can see", the same grant pushwork's --public-access read makes. Editor
// gets edit on top: "anyone with the link can edit".
const PUBLIC_READER_CARD =
	"S0hUAPWbJm0npwWYZ47LibxUOWr+dDCAC5DDJMnjR4GEUYhsQBp2CjDk7+G52zrN7SrjVlnfN30cqQp3MxTttq/xMfVsHj8BhD/btfRm1mNL0d7tDQjMcZ7B1NFT9KLWuPsvQ0LEcoJSixq2GIo3QyN71uCCqZuHaf9eYK43JVdODI5wU5v4oh3Tpbb7SjI0gNShyZAOBUQ+IXbNHofaup/VfJ4N"
const PUBLIC_EDITOR_CARD =
	"S0hUAFwvlr1QGn6gR/SnrRGxl6cvjc5CK8z2AMgh4rJcs36xQBdqQr1fDiLW4yeTZMNMuDwXAhc/M2P7faDXiV6+XiIWgcO5+P4DqgmMftdrm05Ow9H32Fs97UJengeZX3QLDU6HOBcpgeqX4CjkKjyyd638u8kYcKuW59n65S/BpHijiHIFe+G70H+58o0gTQ2N/axquCGmKx7FoCcaK22nVWEM"
const PUBLIC_FETCHER_CARD =
	"S0hUABQlQe7ocIK62rwmRmz6z3wMdK2cEaxglQBrRQeHL3blQOvB0/ykDa617s1Q0Ka71kr9BLaQNjj8pPjJ3Upqgxgd6ZvSn2DEKI62sFrICxm5jiFwJm76BfrWT0b9hzZ/1iaVW+fsEE/NTCBl0Kiabeqk8urFVlnYLPbI99VmJ21hhc+nCs+C2+vCQQ3noalqLQh1E7gWkIsdG6UsUeZI4E4K"

/** the user's AutomergeRepoKeyhive, or undefined on a site without keyhive */
export function hiveFor(element) {
	return element?.hive ?? window.patchwork?.hive ?? window.hive
}

export function toBase64(bytes) {
	let binary = ""
	for (const byte of bytes) binary += String.fromCharCode(byte)
	return btoa(binary)
}

function fromBase64(text) {
	return Uint8Array.from(atob(text), char => char.charCodeAt(0))
}

/** the hex listMembers uses for a member's id */
export function hex(bytes) {
	return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
}

/** my contact card, as the text someone pastes into their phonebook */
export function myCardText(hive) {
	return toBase64(hive.active.contactCard.toBytes())
}

/** a pasted card, checked; throws if it isn't one */
export function parseCard(text) {
	const clean = text.replace(/\s+/g, "")
	if (!/^[A-Za-z0-9+/]{64,}={0,2}$/.test(clean)) {
		throw new Error("that isn't a contact card")
	}
	return ContactCard.fromBytes(fromBase64(clean))
}

export function cardId(card) {
	return hex(card.id.toBytes())
}

export function myId(hive) {
	return hex(hive.active.individual.id.toBytes())
}

// a card for one person: my card and our line, so pasting it puts the line in
// their inbox too. it's no use to anyone else, who can't open the line
function lineCardText(hive, line) {
	return toBase64(new TextEncoder().encode(JSON.stringify({card: myCardText(hive), line})))
}

/** a pasted card, plain or for one person: {card, line?}; throws if it isn't one */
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

/** contacts, by name */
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
	const id = cardId(card)
	const me = myId(hive)
	if (id === me) throw new Error("that's your own card")
	await hive.receiveContactCard(card)
	const had = phonebook.doc()?.contacts?.[id]
	phonebook.change(doc => {
		const contact = doc.contacts[id]
		if (contact) {
			contact.name = name
			contact.card = toBase64(card.toBytes())
		} else {
			doc.contacts[id] = {name, card: toBase64(card.toBytes()), addedAt: Date.now()}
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
	// I can write to it once my keyhive hears I'm in, which can take a while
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
	await setAccess(hive, handle, contact.card, "edit")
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
		await hive.revokeMemberFromDoc(contact.line, id).catch(error =>
			console.warn("phonebook: couldn't take them off the line", error),
		)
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

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * a doc someone just let me into: unavailable until my keyhive hears I'm a
 * member, which can take a while. keeps asking, less often, until `isGone()`
 */
export async function findSoon(repo, url, isGone = () => false) {
	for (let wait = 2_000; ; wait = Math.min(wait * 2, 60_000)) {
		try {
			return await repo.find(url)
		} catch (error) {
			if (isGone()) throw error
			await sleep(wait)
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
	const id = cardId(parseCard(contact.card))
	if ((await accessOf(hive, handle.url, id)) === "none") {
		await setAccess(hive, handle, contact.card, "read")
	}
	const doc = handle.doc()
	const title = doc?.title || doc?.["@patchwork"]?.title || doc?.name
	await putOnLine(element, hive, contact.line, {url: handle.url, title: typeof title === "string" ? title : undefined})
}

// a member can only decrypt changes made after they joined, so each grant is
// followed by an empty change, the way pushwork touches its docs
function touch(handle) {
	handle.update(doc => emptyChange(doc))
}

// the sync server only keeps and hands out a doc it's a relay of. patchwork
// .create adds it; a doc from a plain repo.create2 (chat messages, tldraw
// files, the seeded examples) never had it, so sharing one gave access to
// something no one else could fetch
async function withServer(hive, url) {
	const server = hive.syncServerIdentifierHex?.()
	if (!server) return
	const members = await hive.listMembers(url)
	if (members.some(m => m.id === server)) return
	await hive.addSyncServerRelayToDoc(url)
}

const ACCESS = {
	read: () => Power.read(),
	edit: () => Power.edit(),
}

/** set one person's access to a doc: "none", "read" or "edit" */
export async function setAccess(hive, handle, cardText, level) {
	const card = parseCard(cardText)
	const id = cardId(card)
	const current = await accessOf(hive, handle.url, id)
	if (current === level) return
	if (current !== "none") await hive.revokeMemberFromDoc(handle.url, id)
	if (level !== "none") {
		await withServer(hive, handle.url)
		await hive.addMemberToDoc(handle.url, card, ACCESS[level]())
		touch(handle)
	}
}

/** "none", "read", "edit" or "admin" */
export async function accessOf(hive, url, id) {
	const members = await hive.listMembers(url)
	const member = members.find(m => m.id === id)
	return member ? member.access.toString().toLowerCase() : "none"
}

const publicIds = () => ({
	reader: cardId(parseCard(PUBLIC_READER_CARD)),
	fetcher: cardId(parseCard(PUBLIC_FETCHER_CARD)),
	editor: cardId(parseCard(PUBLIC_EDITOR_CARD)),
})

const memberIds = async (hive, url) => new Set((await hive.listMembers(url)).map(m => m.id))

/** what anyone with the link can do: "none", "read" or "edit" */
export async function publicAccess(hive, url) {
	const ids = await memberIds(hive, url)
	const {reader, editor} = publicIds()
	if (ids.has(editor)) return "edit"
	return ids.has(reader) ? "read" : "none"
}

/** let anyone with the link do `level`: "none", "read" or "edit" */
export async function setPublic(hive, handle, level) {
	const {reader, fetcher, editor} = publicIds()
	const ids = await memberIds(hive, handle.url)
	const grant = async (id, card, power) => {
		if (!ids.has(id)) await hive.addMemberToDoc(handle.url, parseCard(card), power)
	}
	const revoke = async id => {
		if (ids.has(id)) await hive.revokeMemberFromDoc(handle.url, id)
	}
	if (level === "none") {
		await revoke(editor)
		await revoke(reader)
		await revoke(fetcher)
		return
	}
	await withServer(hive, handle.url)
	// editors read through the reader, so edit is read and more
	await grant(fetcher, PUBLIC_FETCHER_CARD, Power.relay())
	await grant(reader, PUBLIC_READER_CARD, Power.read())
	if (level === "edit") await grant(editor, PUBLIC_EDITOR_CARD, Power.edit())
	else await revoke(editor)
	touch(handle)
}
