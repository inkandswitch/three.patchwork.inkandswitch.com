// the bee in the doc title bar: who can see this doc
import {el, boxButton, copy, head, picker, BEE, CAT, HIDER, READER} from "./box.js"
import {contactsOf, docHive, findPhonebook, hiveFor, publicAccess, sendDoc, setAccess, setPublic} from "./lib.js"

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

			if (!hive) {
				problem.textContent = "this site has no keyhive"
				return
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
				let members, mine, open
				try {
					const doc = docHive(handle)
					;[members, mine, open] = await Promise.all([doc.members(), doc.myAccess(), publicAccess(handle)])
				} catch (error) {
					return say(error)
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
								const pick = picker(LEVELS, id)
								pick.value = level
								pick.disabled = !admin
								// down your line with them; it lets them see it first
								const send = el("button", {type: "button", className: "phonebook-quiet"}, sent.has(person.id) ? "sent" : "send")
								send.disabled = sent.has(person.id) || !person.line || (level === "none" && !admin)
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
								pick.addEventListener("change", async () => {
									pick.disabled = true
									problem.textContent = ""
									try {
										await setAccess(handle, person.id, pick.value)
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
					await setPublic(handle, anyone.value)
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
		},
	})

	element.append(button)
	return () => {
		close()
		button.remove()
	}
}
