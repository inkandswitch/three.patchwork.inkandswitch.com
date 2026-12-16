// the bee in the doc title bar: who can see this doc
import {el, boxButton, copy, head, picker, BEE, CAT, HIDER, READER} from "./box.js"
import {
	cardId,
	contactsOf,
	findPhonebook,
	hex,
	hiveFor,
	parseCard,
	publicAccess,
	sendDoc,
	setAccess,
	setPublic,
} from "./lib.js"

const LEVELS = [
	["none", "can't see", HIDER],
	["read", "can see", READER],
	["edit", "can edit", CAT],
]

export function ShareButton(handle, element) {
	const hive = hiveFor(element)
	const phonebookReady = hive ? findPhonebook(element) : undefined

	const {button, close} = boxButton({
		label: "share",
		svg: BEE,
		className: "phonebook-share",
		fill(box, {place}) {
			const problem = el("p", {className: "phonebook-problem", role: "alert"})
			const link = el("button", {type: "button", className: "phonebook-quiet"}, "copy link")
			link.addEventListener("click", () => copy(link, location.href))
			const people = el("ul", {className: "phonebook-people"})
			// no public editor yet, so the link can't edit
			const anyone = picker(LEVELS, "phonebook-anyone", {off: ["edit"]})
			anyone.disabled = true

			box.append(
				head("share", link),
				el(
					"div",
					{className: "phonebook-anyone"},
					el("span", {id: "phonebook-anyone"}, "anyone with the link"),
					anyone,
				),
				people,
				problem,
			)

			if (!hive) {
				problem.textContent = "this site has no keyhive"
				return
			}

			let gone = false
			let phonebook
			const say = error => {
				problem.textContent = error?.message ?? String(error)
				place()
			}

			const render = async () => {
				const contacts = contactsOf(phonebook?.doc())
				let members
				try {
					members = await hive.listMembers(handle.url)
				} catch (error) {
					return say(
						error?.name === "UnprotectedDocError"
							? "this doc isn't in keyhive, so anyone with the link can open it"
							: error,
					)
				}
				if (gone) return
				const access = new Map(members.map(m => [m.id, m.access.toString().toLowerCase()]))
				const me = hex(hive.active.individual.id.toBytes())
				const admin = access.get(me) === "admin"

				anyone.value = await publicAccess(hive, handle.url)
				anyone.disabled = !admin

				people.replaceChildren(
					...(contacts.length
						? contacts.map(person => {
								const level = access.get(cardId(parseCard(person.card))) ?? "none"
								const id = `phonebook-level-${person.id}`
								const name = el("span", {id}, person.name)
								if (level === "admin") return el("li", {}, name, el("span", {className: "phonebook-owner"}, "owner"))
								const pick = picker(LEVELS, id)
								pick.value = level
								pick.disabled = !admin
								// down your line with them; it lets them see it first
								const send = el("button", {type: "button", className: "phonebook-quiet"}, "send")
								send.disabled = !person.line || (level === "none" && !admin)
								send.title = !person.line
									? `no line with ${person.name} yet: make one with the phone`
									: `put this in your line with ${person.name}`
								send.addEventListener("click", async () => {
									send.disabled = true
									problem.textContent = ""
									try {
										await sendDoc(element, hive, handle, person)
										send.textContent = "sent"
									} catch (error) {
										say(error)
										send.disabled = false
									}
								})
								pick.addEventListener("change", async () => {
									pick.disabled = true
									problem.textContent = ""
									try {
										await setAccess(hive, handle, person.card, pick.value)
									} catch (error) {
										say(error)
									}
									render()
								})
								return el("li", {}, name, el("span", {className: "phonebook-actions"}, send, pick))
							})
						: [el("li", {className: "phonebook-empty"}, "add people with the phone in the tray")]),
				)
				if (!admin) say("only owners can change who sees this")
				place()
			}

			anyone.addEventListener("change", async () => {
				anyone.disabled = true
				problem.textContent = ""
				try {
					await setPublic(hive, handle, anyone.value)
				} catch (error) {
					say(error)
				}
				render()
			})

			phonebookReady.then(found => {
				if (gone) return
				phonebook = found
				phonebook.on("change", render)
				render()
			})

			return () => {
				gone = true
				phonebook?.off("change", render)
			}
		},
	})

	element.append(button)
	return () => {
		close()
		button.remove()
	}
}
