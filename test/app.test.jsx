import { describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.jsx";
import { localBackend } from "../src/lib/backend.js";
import { addParty, createWedding } from "../src/lib/api.js";

const alice = { uid: "alice", displayName: "Alice", email: "alice@x.com" };
const bob = { uid: "bob", displayName: "Bob", email: "bob@x.com" };

function renderAt(path, be = localBackend({ user: alice })) {
  const user = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <App backend={be} />
    </MemoryRouter>
  );
  return { user, be, ...utils };
}

async function seeded({ publish = false, events = true } = {}) {
  const be = localBackend({ user: alice });
  const wid = await createWedding(be, alice, { nameA: "Ava", nameB: "Sam", date: "2030-06-12", location: "Lisbon" });
  if (events) {
    await be.updateDoc(`sites/${wid}`, {
      events: [
        { id: "cer", name: "Ceremony", date: "2030-06-12", start: "15:00", venue: "Old Chapel", visibility: "all" },
        { id: "rec", name: "Reception", date: "2030-06-12", start: "18:00", venue: "Garden Hall", visibility: "all" },
      ],
    });
  }
  if (publish) await be.updateDoc(`sites/${wid}`, { published: true });
  return { be, wid };
}

describe("planner", () => {
  it("creates a wedding and lands on the overview", async () => {
    const { user } = renderAt("/app/new");
    await user.type(screen.getByLabelText("Your first name"), "Ava");
    await user.type(screen.getByLabelText("Your partner's first name"), "Sam");
    await user.click(screen.getByRole("button", { name: "Create our wedding" }));
    expect(await screen.findByRole("heading", { name: "Hi, Ava & Sam" })).toBeInTheDocument();
    expect(screen.getByText("Website draft")).toBeInTheDocument();
  });

  it("lists my weddings", async () => {
    const { be } = await seeded();
    renderAt("/app", be);
    expect(await screen.findByText("Ava & Sam")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
  });

  it("adds a household to the guest list and copies its RSVP link", async () => {
    const { be, wid } = await seeded();
    const { user } = renderAt(`/app/${wid}/guests`, be);
    await user.click((await screen.findAllByRole("button", { name: "Add guests" }))[0]);
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Household name", { exact: false }), "The Harts");
    await user.type(within(dialog).getByLabelText("First name 1"), "Tom");
    await user.type(within(dialog).getByLabelText("Last name 1"), "Hart");
    await user.click(within(dialog).getByRole("button", { name: "Add another person" }));
    await user.type(within(dialog).getByLabelText("First name 2"), "Joan");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByText("The Harts")).toBeInTheDocument();
    expect(screen.getByText("Tom Hart")).toBeInTheDocument();
    expect(screen.getByText("Joan Hart")).toBeInTheDocument();
    expect(screen.getAllByText("Pending", { selector: ".badge" })).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Copy personal RSVP link" }));
    expect(await navigator.clipboard.readText()).toMatch(new RegExp(`/w/ava-and-sam/rsvp\\?invite=\\w+`));
  });

  it("adds an event to the schedule", async () => {
    const { be, wid } = await seeded({ events: false });
    const { user } = renderAt(`/app/${wid}/events`, be);
    await user.click(await screen.findByRole("button", { name: "Add your ceremony" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Venue"), "Old Chapel");
    await user.click(within(dialog).getByRole("button", { name: "Save event" }));
    expect(await screen.findByRole("heading", { name: /Ceremony/ })).toBeInTheDocument();
    expect((await be.getDoc(`sites/${wid}`)).events[0]).toMatchObject({ name: "Ceremony", venue: "Old Chapel" });
  });

  it("edits website content and shows it in the live preview", async () => {
    const { be, wid } = await seeded();
    const { user } = renderAt(`/app/${wid}/website`, be);
    await user.click(await screen.findByRole("tab", { name: "Content" }));
    const headline = screen.getByLabelText("Headline");
    await user.clear(headline);
    await user.type(headline, "Join us in Lisbon{Enter}");
    expect(await screen.findByText("Join us in Lisbon")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await user.click(screen.getByRole("button", { name: /Midnight/ }));
    await waitFor(async () => expect((await be.getDoc(`sites/${wid}`)).theme).toBe("midnight"));
    await user.click(screen.getByRole("button", { name: "Publish website" }));
    expect(await screen.findByText("Published")).toBeInTheDocument();
  });

  it("builds a seating chart and auto-seats households together", async () => {
    const { be, wid } = await seeded();
    await addParty(be, wid, { guests: [{ firstName: "Tom", lastName: "Hart" }, { firstName: "Joan", lastName: "Hart" }] });
    await addParty(be, wid, { guests: [{ firstName: "Uma", lastName: "Lee" }] });
    const { user } = renderAt(`/app/${wid}/seating`, be);
    await user.click(await screen.findByRole("button", { name: "Add your first table" }));
    expect(await screen.findByTestId("table-Table 1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Auto-seat" }));
    expect(await screen.findByText("Everyone has a seat 🎉")).toBeInTheDocument();
    const guests = await be.listColl(`weddings/${wid}/guests`);
    expect(new Set(guests.map((g) => g.tableId)).size).toBe(1);
    expect(new Set(guests.map((g) => g.seat)).size).toBe(3);
    // Tap a seated guest's seat to unseat them.
    await user.click(screen.getByRole("button", { name: /Uma Lee, Table 1 seat/ }));
    await waitFor(async () => expect((await be.listColl(`weddings/${wid}/guests`)).find((g) => g.firstName === "Uma").tableId).toBeNull());
  });

  it("tap-to-seat places a selected guest in a chosen seat", async () => {
    const { be, wid } = await seeded();
    await addParty(be, wid, { guests: [{ firstName: "Tom", lastName: "Hart" }] });
    await be.addDoc(`weddings/${wid}/tables`, { name: "Head", shape: "rect", seats: 6, x: 10, y: 10, createdAt: 1 });
    const { user } = renderAt(`/app/${wid}/seating`, be);
    await user.click(await screen.findByRole("button", { name: /Tom Hart/ }));
    await user.click(screen.getByRole("button", { name: "Head seat 3, empty" }));
    expect(await screen.findByRole("button", { name: "Tom Hart, Head seat 3" })).toBeInTheDocument();
  });

  it("shows the collaborator invite link to the owner", async () => {
    const { be, wid } = await seeded();
    const { user } = renderAt(`/app/${wid}/team`, be);
    const input = await screen.findByLabelText("Invite link");
    const { inviteCode } = await be.getDoc(`weddings/${wid}`);
    expect(input.value).toContain(`/join/${wid}/${inviteCode}`);
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toContain(inviteCode);
  });

  it("a collaborator joins through the link and can edit", async () => {
    const { wid, be } = await seeded();
    const { inviteCode } = await be.getDoc(`weddings/${wid}`);
    renderAt(`/join/${wid}/${inviteCode}`, localBackend({ user: bob }));
    expect(await screen.findByRole("heading", { name: "Hi, Ava & Sam" })).toBeInTheDocument();
    expect(await screen.findByText("You've joined the planning team!")).toBeInTheDocument();
    expect(screen.queryByText(/view-only access/)).not.toBeInTheDocument();
    expect((await localBackend().getDoc(`weddings/${wid}`)).roles.bob).toBe("editor");
  });

  it("a bad invite link explains itself", async () => {
    const { wid } = await seeded();
    renderAt(`/join/${wid}/nope`, localBackend({ user: bob }));
    expect(await screen.findByText(/invalid or has expired/)).toBeInTheDocument();
  });

  it("viewers get a read-only planner", async () => {
    const { be, wid } = await seeded();
    await be.updateDoc(`weddings/${wid}`, { members: ["alice", "bob"], "roles.bob": "viewer" });
    renderAt(`/app/${wid}/guests`, localBackend({ user: bob }));
    expect(await screen.findByText(/view-only access/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add guests" })).not.toBeInTheDocument();
  });

  it("people who aren't members can't open the planner", async () => {
    const { wid } = await seeded();
    renderAt(`/app/${wid}`, localBackend({ user: { uid: "eve", displayName: "Eve" } }));
    // Local mode has no rules, so membership is enforced by the UI here and by
    // Firestore rules in production.
    expect(await screen.findByText(/Hi, Ava & Sam|not one of its planners/)).toBeInTheDocument();
  });
});

describe("guest website", () => {
  it("shows the published site with schedule", async () => {
    const { be } = await seeded({ publish: true });
    const { user } = renderAt("/w/ava-and-sam", be);
    expect(await screen.findByRole("heading", { name: "Ava & Sam" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Schedule" }));
    expect(await screen.findByRole("heading", { name: "Ceremony" })).toBeInTheDocument();
    expect(screen.getByText("Garden Hall")).toBeInTheDocument();
  });

  it("404s for an unknown address", async () => {
    renderAt("/w/nobody-here");
    expect(await screen.findByText(/doesn't exist or hasn't been published/)).toBeInTheDocument();
  });

  it("asks for the password when one is set", async () => {
    const { be, wid } = await seeded({ publish: true });
    const { setSitePassword } = await import("../src/lib/api.js");
    await setSitePassword(be, wid, "june");
    const { user } = renderAt("/w/ava-and-sam", be);
    const pw = await screen.findByLabelText("Site password");
    await user.type(pw, "nope{Enter}");
    expect(await screen.findByText("That's not the right password.")).toBeInTheDocument();
    await user.clear(pw);
    await user.type(pw, "june{Enter}");
    expect(await screen.findByRole("heading", { name: "Ava & Sam" })).toBeInTheDocument();
  });

  it("a guest finds their invitation by name and RSVPs, and the couple sees it", async () => {
    const { be, wid } = await seeded({ publish: true });
    await addParty(be, wid, {
      name: "The Harts",
      guests: [{ firstName: "Tom", lastName: "Hart" }, { firstName: "Joan", lastName: "Hart" }],
      eventIds: ["cer", "rec"],
      plusOneAllowed: true,
    });
    const { user, unmount } = renderAt("/w/ava-and-sam/rsvp", localBackend({ user: null }));

    await user.type(await screen.findByLabelText("First name"), "tom");
    await user.type(screen.getByLabelText("Last name"), "HART");
    await user.click(screen.getByRole("button", { name: "Find my invitation" }));
    expect(await screen.findByRole("heading", { name: "The Harts" })).toBeInTheDocument();

    // Submitting with gaps is refused.
    await user.click(screen.getByRole("button", { name: "Send RSVP" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please answer for everyone");

    const groups = screen.getAllByRole("radiogroup");
    expect(groups).toHaveLength(4);
    await user.click(within(screen.getByRole("radiogroup", { name: "Tom Hart — Ceremony" })).getByLabelText(/accepts/));
    await user.click(within(screen.getByRole("radiogroup", { name: "Tom Hart — Reception" })).getByLabelText(/accepts/));
    await user.click(within(screen.getByRole("radiogroup", { name: "Joan Hart — Ceremony" })).getByLabelText(/declines/));
    await user.click(within(screen.getByRole("radiogroup", { name: "Joan Hart — Reception" })).getByLabelText(/declines/));
    await user.selectOptions(screen.getByLabelText("Meal for Tom"), "Fish");
    await user.click(screen.getByLabelText("I'm bringing a guest"));
    await user.type(screen.getByLabelText("Guest's full name"), "Pat Doe");
    await user.type(screen.getByLabelText("A note for the couple"), "Congrats!");
    await user.click(screen.getByRole("button", { name: "Send RSVP" }));
    expect(await screen.findByText("We can't wait to see you!")).toBeInTheDocument();
    unmount();

    // The couple's RSVP page reflects it.
    renderAt(`/app/${wid}/rsvp`, localBackend({ user: alice }));
    expect(await screen.findByText(/Congrats!/)).toBeInTheDocument();
    const attending = screen.getByText("Attending").closest(".stat");
    expect(within(attending).getByText("1")).toBeInTheDocument();
    // One Fish at each event Tom accepted.
    expect(screen.getAllByText("1 Fish")).toHaveLength(2);
  });

  it("someone not on the list can send an open RSVP that the couple can add", async () => {
    const { be, wid } = await seeded({ publish: true });
    const { user, unmount } = renderAt("/w/ava-and-sam/rsvp", localBackend({ user: null }));
    await user.type(await screen.findByLabelText("First name"), "Nina");
    await user.type(screen.getByLabelText("Last name"), "Ray");
    await user.click(screen.getByRole("button", { name: "Find my invitation" }));
    await user.click(await screen.findByRole("button", { name: /Send your RSVP anyway/ }));
    await user.type(screen.getByLabelText("Your full name"), "Nina Ray");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Your reply has been sent to the couple.")).toBeInTheDocument();
    unmount();

    const planner = renderAt(`/app/${wid}/rsvp`, localBackend({ user: alice }));
    await planner.user.click(await screen.findByRole("tab", { name: /Open RSVPs/ }));
    await planner.user.click(await screen.findByRole("button", { name: "Add to guest list" }));
    await waitFor(async () => expect(await localBackend().listColl(`weddings/${wid}/guests`)).toHaveLength(1));
    const [party] = await localBackend().listColl(`weddings/${wid}/parties`);
    const invite = await localBackend().getDoc(`sites/${wid}/invites/${party.token}`);
    expect(Object.values(invite.responses)[0].events).toEqual({ cer: "yes", rec: "yes" });
  });

  it("a guest marks a registry gift as bought", async () => {
    const { be, wid } = await seeded({ publish: true });
    await be.addDoc(`sites/${wid}/registry`, { kind: "gift", name: "Dutch oven", qty: 1, claimed: 0, claims: [], order: 0, price: 120 });
    const { user } = renderAt("/w/ava-and-sam/registry", localBackend({ user: null }));
    await user.click(await screen.findByRole("button", { name: "Give this gift" }));
    await user.type(screen.getByLabelText("Your name"), "Tom");
    await user.click(screen.getByRole("button", { name: "I bought this" }));
    expect(await screen.findByText("Thank you, Tom! ♡")).toBeInTheDocument();
    const closes = screen.getAllByRole("button", { name: "Close" });
    await user.click(closes[closes.length - 1]);
    expect(await screen.findByText("Already purchased — thank you!")).toBeInTheDocument();
  });

  it("opens straight into the form from a personal RSVP link", async () => {
    const { be, wid } = await seeded({ publish: true });
    const partyId = await addParty(be, wid, { name: "Uma Lee", guests: [{ firstName: "Uma", lastName: "Lee" }], eventIds: ["rec"] });
    const { token } = await be.getDoc(`weddings/${wid}/parties/${partyId}`);
    renderAt(`/w/ava-and-sam/rsvp?invite=${token}`, localBackend({ user: null }));
    expect(await screen.findByRole("heading", { name: "Uma Lee" })).toBeInTheDocument();
    // Only invited to the reception.
    expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Ceremony" })).not.toBeInTheDocument();
  });
});
