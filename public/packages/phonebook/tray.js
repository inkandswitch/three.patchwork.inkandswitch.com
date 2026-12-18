// the phone in the system tray: your card to give people, and theirs
import {el, boxButton, copy, fillWhen, head, ROLODEX} from "./box.js"
import {
	addContact,
	cardForContact,
	contactsOf,
	fileSent,
	findHive,
	findMailbox,
	findPhonebook,
	findSoon,
	makeLine,
	myCardText,
	myId,
	readCard,
	removeContact,
	takeOffers,
	unseen,
} from "./lib.js"

/**
 * keeps each contact's line open, calling `changed` when any of them (or the
 * phonebook) changes, and putting docs they send in .inbox as they come;
 * `unread(contact)` says what they've sent you since you last looked
 */
/**
 * takes up the lines people leave in my mailbox, as they come and as I add
 * the people who left them
 */
function watchMailbox(element, hive, phonebook) {
	let mailbox
	let gone = false
	let taking = Promise.resolve()
	const take = () => {
		if (!mailbox) return
		taking = taking
			.then(() => !gone && takeOffers(element, hive, phonebook, mailbox))
			.catch(error => console.warn("phonebook: couldn't take up a line from the mailbox", error))
	}
	findMailbox(element, hive, phonebook).then(
		handle => {
			if (gone) return
			mailbox = handle
			mailbox.on("change", take)
			take()
		},
		error => console.warn("phonebook: no mailbox", error),
	)
	phonebook.on("change", take)
	return () => {
		gone = true
		mailbox?.off("change", take)
		phonebook.off("change", take)
	}
}

function watchLines(element, hive, phonebook, changed) {
	const me = myId(hive)
	const lines = new Map()
	const sync = () => {
		const wanted = new Map(
			contactsOf(phonebook.doc())
				.filter(contact => contact.line)
				.map(contact => [contact.line, contact.id]),
		)
		for (const [url, entry] of lines) {
			if (wanted.get(url) === entry.id) continue
			entry.handle?.off("change", entry.onChange)
			lines.delete(url)
		}
		for (const [url, id] of wanted) {
			if (lines.has(url)) continue
			const entry = {id}
			lines.set(url, entry)
			// one at a time, so two changes close together don't file a doc twice
			let filing = Promise.resolve()
			const file = () => {
				filing = filing
					.then(() => lines.get(url) === entry && fileSent(element, phonebook, id, entry.handle.doc(), me))
					.catch(error => console.warn("phonebook: couldn't put what they sent in .inbox", error))
			}
			entry.onChange = () => {
				file()
				changed()
			}
			findSoon(element, hive, url, () => lines.get(url) !== entry).then(
				handle => {
					if (lines.get(url) !== entry) return
					entry.handle = handle
					handle.on("change", entry.onChange)
					entry.onChange()
				},
				() => {},
			)
		}
		changed()
	}
	phonebook.on("change", sync)
	sync()
	return {
		unread: contact => unseen(lines.get(contact.line)?.handle?.doc(), contact, me),
		stop() {
			phonebook.off("change", sync)
			for (const entry of lines.values()) entry.handle?.off("change", entry.onChange)
			lines.clear()
		},
	}
}

export function PhonebookTray(element) {
	const hiveReady = findHive(element)
	const phonebookReady = hiveReady.then(hive => hive && findPhonebook(element))
	const listeners = new Set()
	let watch

	const {button, close} = boxButton({
		label: "phonebook",
		svg: ROLODEX,
		fill: fillWhen(hiveReady, "phonebook", "this site has no keyhive", (box, hive, {place}) => {
			const list = el("ul", {className: "phonebook-people"})
			const name = el("input", {id: "phonebook-name", placeholder: "name", autocomplete: "off"})
			name.setAttribute("aria-label", "their name")
			const card = el("textarea", {
				id: "phonebook-card",
				placeholder: "paste their card",
				rows: 2,
				spellcheck: false,
			})
			card.setAttribute("aria-label", "their card")
			const add = el("button", {type: "submit", className: "phonebook-primary", disabled: true}, "add")
			const problem = el("p", {className: "phonebook-problem", role: "alert"})
			const mine = el("button", {type: "button", className: "phonebook-quiet"}, "copy my card")
			mine.addEventListener("click", () =>
				copy(
					mine,
					phonebookReady.then(phonebook => myCardText(element, hive, phonebook)),
				),
			)

			const ready = () => (add.disabled = !(name.value.trim() && card.value.trim()))
			name.addEventListener("input", ready)
			card.addEventListener("input", ready)

			const form = el(
				"form",
				{className: "phonebook-add"},
				name,
				card,
				el("div", {className: "phonebook-row"}, problem, add),
			)

			box.append(head("phonebook", mine), list, form)

			let phonebook
			const say = error => {
				problem.textContent = error?.message ?? String(error)
				place()
			}

			const row = person => {
				const remove = el("button", {type: "button", className: "phonebook-remove", title: `remove ${person.name}`}, "remove")
				remove.addEventListener("click", () => removeContact(element, hive, phonebook, person.id).catch(say))
				// their card for us: my card and our line, so they can join it
				const theirs = el("button", {type: "button", className: "phonebook-quiet"}, person.line ? "copy card for them" : "make a line")
				theirs.title = person.line
					? `${person.name} pastes this to join your line`
					: `a line to send ${person.name} things on`
				theirs.addEventListener("click", async () => {
					if (person.line) return copy(theirs, cardForContact(element, hive, phonebook, person))
					theirs.disabled = true
					try {
						await makeLine(element, hive, phonebook, person.id)
					} catch (error) {
						say(error)
						theirs.disabled = false
					}
				})
				const unread = watch?.unread(person) ?? 0
				const who = el("span", {className: "phonebook-who"}, person.name)
				if (unread) {
					const dot = el("span", {className: "phonebook-dot"})
					dot.title = `${unread} new`
					who.append(dot)
				}
				return el("li", {}, who, el("span", {className: "phonebook-actions"}, theirs, remove))
			}

			const render = () => {
				const people = contactsOf(phonebook?.doc())
				list.replaceChildren(...(people.length ? people.map(row) : [el("li", {className: "phonebook-empty"}, "nobody yet")]))
				place()
			}

			form.addEventListener("submit", async event => {
				event.preventDefault()
				problem.textContent = ""
				if (add.disabled) return
				add.disabled = true
				const who = name.value.trim()
				try {
					// an older card has no mailbox to leave our line in
					const read = readCard(card.value)
					const plain = !read.line && !read.mailbox
					await addContact(element, hive, phonebook, who, card.value)
					name.value = ""
					card.value = ""
					// they join the line we just made when they paste their card
					if (plain) problem.textContent = `${who}'s card is an old one: send them theirs, from their row, so they join your line`
				} catch (error) {
					problem.textContent = error.message
				} finally {
					ready()
					place()
				}
			})

			let gone = false
			listeners.add(render)
			phonebookReady.then(handle => {
				if (gone) return
				phonebook = handle
				render()
			})
			render()
			name.focus()

			return () => {
				gone = true
				listeners.delete(render)
			}
		}),
	})

	// the dot on the phone: someone's sent you something
	const changed = () => {
		const any = contactsOf(phonebook?.doc()).some(contact => watch?.unread(contact))
		button.toggleAttribute("data-unread", any)
		for (const listener of listeners) listener()
	}
	let phonebook
	let gone = false
	let stopMailbox = () => {}
	Promise.all([hiveReady, phonebookReady]).then(([hive, handle]) => {
		if (gone || !handle) return
		phonebook = handle
		watch = watchLines(element, hive, handle, changed)
		stopMailbox = watchMailbox(element, hive, handle)
	})

	element.append(button)
	return () => {
		gone = true
		watch?.stop()
		stopMailbox()
		close()
		button.remove()
	}
}
