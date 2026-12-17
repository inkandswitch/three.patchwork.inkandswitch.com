// the bee in the doc title bar: who can see this doc
import {el, boxButton, copy, fillWhen, head, picker, BEE, CAT, HIDER, READER} from "./box.js"
import {contactsOf, docHive, findHive, findPhonebook, inKeyhive, publicAccess, sendDoc, setAccess, setPublic} from "./lib.js"

const LEVELS = [
	["none", "can't see", HIDER],
	["read", "can see", READER],
	["edit", "can edit", CAT],
]

export function ShareButton(handle, element) {
	const hiveReady = findHive(element)
	const phonebookReady = hiveReady.then(hive => hive && findPhonebook(element))

	const {button, close} = boxButton({
		label: "share",
		svg: BEE,
		className: "phonebook-share",
		fill: fillWhen(hiveReady, "share", "this site has no keyhive", (box, hive, {place}) => {
			const problem = el("p", {className: "phonebook-problem", role: "alert"})
			const link = el("button", {type: "button", className: "phonebook-quiet"}, "copy link")
			link.addEventListener("click", () => copy(link, location.href))
			const people = el("ul", {className: "phonebook-people"})
			const anyone = picker(LEVELS, "phonebook-anyone")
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

			// on repo 2 with pop, a doc keyhive doesn't know: anyone with the link
			// can open it already, so there's only sending it
			const keyless = !inKeyhive(hive, handle)
			if (keyless) {
				anyone.parentElement.replaceWith(
					el("p", {className: "phonebook-empty"}, "this doc isn't in keyhive: anyone with the link can open it"),
				)
			}

			let gone = false
			let phonebook
			// who it's gone to while the box is open, so a redraw doesn't forget
			const sent = new Set()
			const say = error => {
				problem.textContent = error?.message ?? String(error)
				place()
			}

			const render = async () => {
				const contacts = contactsOf(phonebook?.doc())
				let members = []
				let mine, open
				if (!keyless) {
					try {
						const doc = await docHive(hive, handle)
						;[members, mine, open] = await Promise.all([doc.members(), doc.myAccess(), doc.publicAccess()])
					} catch (error) {
						return say(error)
					}
				}
				if (gone) return
				const access = new Map(members.map(m => [m.id, m.power]))
				const admin = mine === "admin"

				anyone.value = open
				anyone.disabled = !admin

				people.replaceChildren(
					...(contacts.length
						? contacts.map(person => {
								// relay only passes it on, so for a person that's can't see
								const power = access.get(person.id)
								const level = !power || power === "relay" ? "none" : power
								const id = `phonebook-level-${person.id}`
								const name = el("span", {id}, person.name)
								if (level === "admin") return el("li", {}, name, el("span", {className: "phonebook-owner"}, "owner"))
								const send = sendButton(person, level === "none" && !admin && !keyless)
								if (keyless) return el("li", {}, name, el("span", {className: "phonebook-actions"}, send))
								const pick = picker(LEVELS, id)
								pick.value = level
								pick.disabled = !admin
								pick.addEventListener("change", async () => {
									pick.disabled = true
									problem.textContent = ""
									try {
										await setAccess(hive, handle, person.id, pick.value)
									} catch (error) {
										say(error)
									}
									render()
								})
								return el("li", {}, name, el("span", {className: "phonebook-actions"}, send, pick))
							})
						: [el("li", {className: "phonebook-empty"}, "add people with the phone in the tray")]),
				)
				if (!admin && !keyless) say("only owners can change who sees this")
				place()
			}

			// down your line with them; it lets them see it first
			const sendButton = (person, cant) => {
				const send = el("button", {type: "button", className: "phonebook-quiet"}, sent.has(person.id) ? "sent" : "send")
				send.disabled = sent.has(person.id) || !person.line || cant
				send.title = !person.line
					? `no line with ${person.name} yet: make one with the phone`
					: `put this in your line with ${person.name}`
				send.addEventListener("click", async () => {
					send.disabled = true
					problem.textContent = ""
					try {
						await sendDoc(element, hive, handle, person)
						sent.add(person.id)
						send.textContent = "sent"
					} catch (error) {
						say(error)
						send.disabled = false
					}
				})
				return send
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
			// someone else changed who sees it, or keyhive heard about them
			const stopHive = hive.onChange?.(() => phonebook && render())

			return () => {
				gone = true
				stopHive?.()
				phonebook?.off("change", render)
			}
		}),
	})

	// the title bar's slot is as tall as the bar; centre the bee in it like
	// the other title-bar buttons do
	const slot = el("div", {className: "phonebook-share-slot"}, button)
	element.append(slot)
	return () => {
		close()
		slot.remove()
	}
}
