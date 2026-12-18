// pop: a patchwork still on automerge-repo 2, with pop's tray running
// automerge-repo 3 beside it. its Repo is `window.__repo` and its keyhive is
// `window.__hive`, a LocalKeyhive: keyhive's own wasm objects, not the plain
// values the worker's `window.hive` and `handle.keyhive()` answer with on a
// repo 3 site. this answers the same as those, so the rest needn't care
//
// keyhive's classes come from the page's import map only for pop's own
// packages, so they're taken from objects keyhive hands back instead

/** the Anyone groups of patchwork's public read and edit keys, which pop imports */
const PUBLIC_GROUPS = {
	read: "0x701aba0d1bfaa6461eb739bb740aefb408764f4a0270fabaa823ea6a10023790",
	edit: "0x04226539f6956cc3b0a8de8113f5e76c317108a7b8bbd0c558bd0f97386657cb",
}
const POWERS = ["relay", "read", "edit", "admin"]

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
const DIGIT = new Map([...ALPHABET].map((char, i) => [char, i]))

function base58(text) {
	const bytes = []
	for (const char of text) {
		let carry = DIGIT.get(char)
		if (carry === undefined) return undefined
		for (let i = 0; i < bytes.length; i++) {
			carry += bytes[i] * 58
			bytes[i] = carry & 0xff
			carry >>= 8
		}
		while (carry) {
			bytes.push(carry & 0xff)
			carry >>= 8
		}
	}
	for (const char of text) {
		if (char !== "1") break
		bytes.push(0)
	}
	return new Uint8Array(bytes.reverse())
}

/**
 * the 32 bytes of a doc keyhive minted (automerge-repo 3), or undefined for
 * anything else: a repo 2 id is 16 bytes, and keyhive doesn't know it
 */
export function keyhiveIdOf(url) {
	if (typeof url !== "string" || !url.startsWith("automerge:")) return undefined
	const bytes = base58(url.slice("automerge:".length).split(/[#/]/)[0])
	if (bytes?.length !== 32 + 4) return undefined
	const id = bytes.subarray(0, 32)
	return id.subarray(16).some(byte => byte !== 0) ? id : undefined
}

export const isKeyhiveUrl = url => !!keyhiveIdOf(url)

const fromHex = hex => Uint8Array.from(hex.replace(/^0x/, "").match(/../g) ?? [], pair => parseInt(pair, 16))
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i])

async function withFreed(object, f) {
	try {
		return await f(object)
	} finally {
		object?.free()
	}
}

function withFreedSync(object, f) {
	try {
		return f(object)
	} finally {
		object.free()
	}
}

/** keyhive writes "Read" and so on. frees `power` */
function powerName(power) {
	if (!power) return undefined
	return withFreedSync(power, power => {
		const name = power.toString().toLowerCase()
		if (!POWERS.includes(name)) throw new Error(`unknown power: ${name}`)
		return name
	})
}

const hives = new WeakMap()

/** `window.__hive` as a tab's hive, `repo` beside it. the same one each time */
export function popHive(local, repo) {
	let hive = hives.get(local)
	if (hive) return hive

	const self = local.id
	const id = self.toString()
	const Identifier = withFreedSync(self.toIdentifier(), identifier => identifier.constructor)
	self.free()
	const agent = id => new Identifier(fromHex(id))

	let ContactCard
	const contactCardClass = async () =>
		(ContactCard ??= await withFreed(await local.getExistingContactCard(), card => card.constructor))

	hive = {
		id,
		/** pop's repo 3, where keyhive's docs are */
		repo,
		onChange: listener => local.onChange(listener),
		contactCard: async () => withFreed(await local.contactCard(), card => card.toBytes()),
		async receiveContactCard(bytes) {
			const Card = await contactCardClass()
			return withFreed(Card.fromBytes(bytes), async card =>
				withFreed(await local.receiveContactCard(card), who => who.toString()),
			)
		},
		// near enough for knowing when to look again: a doc I was let into is one
		// keyhive can reach
		async canRead(url) {
			const want = keyhiveIdOf(url)
			if (!want) return false
			const summaries = await local.reachableDocs()
			let found = false
			for (const summary of summaries) {
				const doc = summary.doc
				const docId = doc.docId
				found ||= sameBytes(docId.toBytes(), want)
				docId.free()
				doc.free()
				summary.free()
			}
			return found
		},
		/**
		 * before the first write to a doc anyone can edit, join its keys, or the
		 * write waits forever. alphaville's worker does this for every write
		 */
		async beforeWriting(handle) {
			if (!isKeyhiveUrl(handle?.url)) return
			const doc = (await repo.find(handle.url)).keyhive()
			await withFreed(doc.documentId, docId =>
				local.queue.run(async () => {
					const keyhive = local.keyhive()
					if (!(await keyhive.canRead(docId))) return
					// false, and nothing changes, for a member
					if (await keyhive.addSelfTo(docId)) local.onLocalChange?.()
				}),
			)
		},
		/** one doc's membership, as `handle.keyhive()` answers on a repo 3 site */
		async docHive(handle) {
			if (!isKeyhiveUrl(handle?.url)) {
				const error = new Error("this doc isn't in keyhive: anyone with its link can open it")
				error.code = "not-keyhive"
				throw error
			}
			const found = await repo.find(handle.url)
			return docHive(local, found.keyhive(), agent)
		},
	}
	hives.set(local, hive)
	return hive
}

function docHive(local, doc, agent) {
	// a Power to make others from: you can only give what you have
	const power = async name => {
		if (!POWERS.includes(name)) throw new Error(`no such power: ${name}`)
		const mine = await doc.myAccess()
		if (!mine) throw new Error("you can't share this")
		return withFreed(mine, mine => mine.constructor.fromString(name))
	}
	const add = async (id, name) => withFreed(agent(id), async who => withFreed(await power(name), p => doc.addMember(who, p)))
	const revoke = id => withFreed(agent(id), who => doc.revokeMember(who))
	const accessFor = async id => withFreed(agent(id), async who => powerName(await doc.accessFor(who)))
	const groupPower = async id =>
		withFreed(doc.documentId, async docId => withFreed(agent(id), async who => powerName(await local.accessForDoc(who, docId))))

	return {
		addMember: add,
		revokeMember: revoke,
		accessFor,
		myAccess: async () => powerName(await doc.myAccess()),
		async members() {
			const members = await doc.members()
			return members.map(membership => {
				const who = membership.who
				const whoId = who.id
				try {
					return {id: whoId.toString(), power: powerName(membership.can)}
				} finally {
					for (const object of [whoId, who, membership]) object.free()
				}
			})
		},
		async publicAccess() {
			const [read, edit] = await Promise.all([groupPower(PUBLIC_GROUPS.read), groupPower(PUBLIC_GROUPS.edit)])
			if (edit === "edit" || edit === "admin") return "edit"
			return read || edit ? "read" : "none"
		},
		// an editable doc is readable with the read key too, so pushwork reads it
		async setPublicAccess(level) {
			if (!["none", "read", "edit"].includes(level)) throw new Error(`no such public access: ${level}`)
			const want = {
				read: level === "none" ? undefined : "read",
				edit: level === "edit" ? "edit" : undefined,
			}
			for (const [group, power] of Object.entries(want)) {
				const id = PUBLIC_GROUPS[group]
				const current = await groupPower(id)
				if (current === power) continue
				if (current) await revoke(id)
				if (power) await add(id, power)
			}
		},
	}
}
