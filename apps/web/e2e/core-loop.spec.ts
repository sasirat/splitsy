// The core loop, end to end, with two people: Mint creates a bill and adds
// items, Ploy joins through an invite link, both claim, and the summary shows
// who owes whom.
import { expect, test, type Page } from "@playwright/test";
import { cleanupBill, cleanupGroup, resetPayment, setBillStatus, unnameUser } from "./db";

const TITLE = `E2E dinner ${Date.now()}`;
const LOCKED_TITLE = `E2E locked ${Date.now()}`;
const GROUP_NAME = `E2E flat ${Date.now()}`;
const NEWBIE_TITLE = `E2E newbie ${Date.now()}`;
const TYPO_TITLE = `E2E typo ${Date.now()}`;
const DOOMED_TITLE = `E2E doomed ${Date.now()}`;
const PRIVATE_TITLE = `E2E private ${Date.now()}`;

async function signInAs(page: Page, name: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: `Continue as ${name}` }).click();
  await expect(page).toHaveURL("/");
}

/** The smallest valid PNG, standing in for a QR screenshot. */
const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Open the invite sheet and read the link out of it. */
async function inviteLink(page: Page) {
  await page.getByRole("button", { name: "Invite friends" }).click();
  const sheet = page.getByRole("dialog", { name: "Invite friends" });
  const field = sheet.getByLabel("Invite link");
  await expect(field).toHaveValue(/\/join\/[A-Za-z0-9_-]{43}\?bill=[^&]+$/);
  const url = new URL(await field.inputValue());
  await sheet.getByRole("button", { name: "Done" }).click();
  return url.pathname + url.search;
}

/** Tick who had an item — yourself by default ("You"), or anyone else in the bill. */
async function claim(page: Page, item: string, who = "You") {
  await page.getByRole("button", { name: new RegExp(`^${item}`) }).click();
  const sheet = page.getByRole("dialog", { name: item });
  // Each row's label names its checkbox: "<name> ฿<their share>".
  const box = sheet.getByRole("checkbox", { name: new RegExp(`^${who} ฿`) });
  await box.click();
  await expect(box).toBeChecked();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
}

test.afterAll(() => {
  cleanupBill(TITLE);
  cleanupBill(LOCKED_TITLE);
  cleanupGroup(GROUP_NAME);
  cleanupBill(NEWBIE_TITLE);
  cleanupBill(TYPO_TITLE);
  cleanupBill(DOOMED_TITLE); // only if the test failed before deleting it
  cleanupBill(PRIVATE_TITLE);
  unnameUser("seed_user_newbie");
  resetPayment("seed_user_mint");
});

async function newBill(page: Page, title: string) {
  await page.getByRole("link", { name: "+ New bill" }).click();
  await page.getByLabel("Bill name").fill(title);
  await page.getByRole("button", { name: "Start bill" }).click();
  // /bills/new also matches /bills/<segment>, so exclude it explicitly.
  await expect(page).toHaveURL(/\/bills\/(?!new$)[^/]+$/);
}

test("create a bill, add items, split it between two people, see the summary", async ({
  browser,
}) => {
  // Clipboard access for Nudge's copy fallback (checked below).
  const mint = await (
    await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] })
  ).newPage();
  // No share sheet in a test browser: make Nudge fall back to copying.
  await mint.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
  });
  await signInAs(mint, "Mint");

  await newBill(mint, TITLE);
  const billUrl = new URL(mint.url()).pathname;
  await expect(mint.getByText("No items yet")).toBeVisible();

  // Add items in one go via the rapid-entry sheet.
  await mint.getByRole("button", { name: "Add item +" }).click();
  for (const [name, price] of [
    ["Pad thai", "180"],
    ["Singha", "100.50"],
    ["Som tam", "120"],
  ]) {
    await mint.getByLabel("Item name").fill(name);
    await mint.getByLabel("Price in baht").fill(price);
    await mint.getByRole("button", { name: "Add item", exact: true }).click();
    await expect(mint.getByText(name, { exact: true })).toBeVisible();
  }
  await mint.getByRole("button", { name: "Done" }).click();
  await expect(mint.getByText("saving…")).toHaveCount(0);
  await expect(mint.getByText("฿400.50").first()).toBeVisible();

  const invite = await inviteLink(mint);
  await claim(mint, "Pad thai");
  await claim(mint, "Singha");

  // Ploy opens the link while signed out → login → back to the invite → Join.
  const ploy = await (await browser.newContext()).newPage();
  await ploy.goto(invite);
  await ploy.getByRole("button", { name: "Continue as Ploy" }).click();
  await expect(
    ploy.getByRole("heading", { name: new RegExp(`Mint invited you to split ${TITLE}`) }),
  ).toBeVisible();
  await ploy.getByRole("button", { name: "Join" }).click();
  await expect(ploy).toHaveURL(billUrl);
  await claim(ploy, "Pad thai");

  // Ploy's view: Pad thai split 2 ways; Som tam unclaimed.
  await ploy.getByRole("link", { name: "See summary →" }).click();
  await expect(ploy.getByText("You owe Mint")).toBeVisible();
  await expect(ploy.getByText("฿90", { exact: true }).last()).toBeVisible();
  await expect(ploy.getByText(/฿120 not claimed yet/)).toBeVisible();

  // Mint's view: Mint ฿90 + ฿100.50, Ploy owes ฿90.
  await mint.reload();
  await mint.getByRole("link", { name: "See summary →" }).click();
  await expect(mint.getByText("Friends owe you")).toBeVisible();
  await expect(mint.getByText("฿190.50")).toBeVisible();
  const owed = mint.getByText("Friends owe you").locator("..");
  await expect(owed).toContainText("฿90");

  // Som tam is still unclaimed, so Mint can't settle up yet.
  await expect(mint.getByRole("button", { name: "Settle up" })).toBeDisabled();
  await expect(mint.getByText("Every item needs claiming before you can settle up.")).toBeVisible();

  // Mint ticks it for Ploy (anyone can tick anyone); now Mint settles up and
  // lands on "You fronted it".
  await mint.goto(billUrl);
  await claim(mint, "Som tam", "Ploy");
  await mint.goto(`${billUrl}/summary`);
  // The claim shows optimistically, so retry until it has reached the server.
  const settleUp = mint.getByRole("button", { name: "Settle up" });
  await expect(async () => {
    await mint.reload();
    await expect(settleUp).toBeEnabled({ timeout: 1_000 });
  }).toPass();
  // It locks the bill, so it asks first — and Cancel leaves it open.
  const confirm = mint.getByRole("dialog", { name: "Lock the bill and settle up?" });
  await settleUp.click();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(mint).toHaveURL(`${billUrl}/summary`);
  await settleUp.click();
  await confirm.getByRole("button", { name: "Lock and settle up" }).click();
  // Same page: the summary turns into the settle-up, with the breakdown below.
  await expect(mint.getByText("You fronted it")).toBeVisible();
  await expect(mint).toHaveURL(`${billUrl}/summary`);
  await expect(mint.getByRole("heading", { name: "What everyone had" })).toBeVisible();
  await expect(mint.getByText("฿210").first()).toBeVisible();
  await expect(mint.getByText("Waiting to pay")).toBeVisible();

  // Ploy sees what they owe, and the bill is locked with a link here.
  await ploy.goto(billUrl);
  await expect(ploy.getByText("Settling up — items are locked.")).toBeVisible();
  await ploy.getByRole("link", { name: "See settle-up →" }).click();
  await expect(ploy).toHaveURL(`${billUrl}/summary`);
  await expect(ploy.getByText("You owe Mint")).toBeVisible();
  // Old /settle links (in reminders already sent) land on the same page.
  await ploy.goto(`${billUrl}/settle`);
  await expect(ploy).toHaveURL(`${billUrl}/summary`);
  await expect(ploy.getByText("You owe Mint")).toBeVisible();

  // Mint adds how to be paid: a bank account and a QR image.
  await mint.getByRole("button", { name: /Add how friends pay you|Edit/ }).click();
  const details = mint.getByRole("dialog", { name: "How friends pay you" });
  await details.getByLabel("Bank", { exact: true }).selectOption("SCB");
  await details.getByLabel("Account number").fill("123-4-56789-0");
  await details.getByLabel("Name on the account").fill("Mint E2E");
  await details.getByRole("button", { name: /^(Save|Update) bank account$/ }).click();
  await details.getByLabel(/QR image/).setInputFiles({
    name: "qr.png",
    mimeType: "image/png",
    buffer: Buffer.from(ONE_PIXEL_PNG, "base64"),
  });
  await expect(details.getByRole("img", { name: "Your payment QR" })).toBeVisible();
  await details.getByRole("button", { name: "Done" }).click();
  await expect(mint.getByText("SCB · 123-4-56789-0 · Mint E2E")).toBeVisible();

  // Ploy sees it, with the account number ready to copy and the QR.
  await ploy.reload();
  await expect(ploy.getByText("Pay Mint")).toBeVisible();
  await expect(ploy.getByText("123-4-56789-0")).toBeVisible();
  await expect(ploy.getByRole("button", { name: "Copy account number" })).toBeVisible();
  await expect(ploy.getByRole("img", { name: "Mint's payment QR" })).toBeVisible();

  // The QR is re-authorised on every view: the browser cache is shared by
  // whoever signs in on it, so it must never serve the image on its own.
  const qrUrl = await ploy.getByRole("img", { name: "Mint's payment QR" }).getAttribute("src");
  const qr = await ploy.request.get(qrUrl!);
  expect(qr.status()).toBe(200);
  expect(qr.headers()["cache-control"]).toBe("private, no-cache");
  const etag = qr.headers()["etag"];
  const revalidated = await ploy.request.get(qrUrl!, { headers: { "If-None-Match": etag } });
  expect(revalidated.status()).toBe(304);
  // Someone who shares no settling bill with Mint gets a 404, valid ETag or not.
  const outsider = await (await browser.newContext()).newPage();
  await outsider.goto(`/login?next=${encodeURIComponent(qrUrl!)}`);
  await outsider.getByRole("button", { name: "Continue as newbie@seed.splitsy.dev" }).click();
  await expect(outsider.getByText("Not found")).toBeVisible();
  const probe = await outsider.request.get(qrUrl!, { headers: { "If-None-Match": etag } });
  expect(probe.status()).toBe(404);

  // Mint nudges Ploy: the reminder is copied, and the row says when.
  await mint.getByRole("button", { name: "Nudge Ploy" }).click();
  await expect(mint.getByText("Reminder copied — paste it in your chat")).toBeVisible();
  const reminder = await mint.evaluate(() => navigator.clipboard.readText());
  expect(reminder).toContain(`Hi Ploy! Friendly reminder for ${TITLE}`);
  expect(reminder).toContain("you owe ฿210.");
  expect(reminder).toContain(`${billUrl}/summary`);
  await expect(mint.getByText("Nudged just now")).toBeVisible();

  // Ploy says they've paid; Mint sees it and confirms — the only debt, so
  // the bill is settled.
  await ploy.getByRole("button", { name: "I've paid" }).click();
  await expect(ploy.getByText("You told Mint you've paid")).toBeVisible();
  await mint.reload();
  await expect(mint.getByText(/Says they've paid/)).toBeVisible();
  // A double tap must not mark it paid and then straight back to unpaid.
  await mint.getByRole("button", { name: "Mark Ploy paid" }).dblclick();
  await expect(mint.getByText("Everyone has paid you back — all settled.")).toBeVisible();
  // That shows optimistically, so retry until the save has landed.
  await expect(async () => {
    await ploy.reload();
    await expect(ploy.getByText("You're all square with Mint.")).toBeVisible({ timeout: 1_000 });
  }).toPass();

  // Home shows the bill as settled.
  await mint.goto("/");
  const card = mint.getByRole("link", { name: new RegExp(escapeRegExp(TITLE)) });
  await expect(card).toContainText("Settled");
});

test("fix a typo in an item, then delete one after a confirm", async ({ page }) => {
  await signInAs(page, "Mint");
  await newBill(page, TYPO_TITLE);
  await page.getByRole("button", { name: "Add item +" }).click();
  for (const [name, price] of [
    ["Pad thia", "1800"],
    ["Water", "20"],
  ]) {
    await page.getByLabel("Item name").fill(name);
    await page.getByLabel("Price in baht").fill(price);
    await page.getByRole("button", { name: "Add item", exact: true }).click();
  }
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("saving…")).toHaveCount(0);
  await expect(page.getByText("฿1,820").first()).toBeVisible();

  // Edit: the form starts with what's there; ticks would stay.
  await claim(page, "Pad thia");
  await page.getByRole("button", { name: /^Pad thia/ }).click();
  await page
    .getByRole("dialog", { name: "Pad thia" })
    .getByRole("button", { name: "Edit item" })
    .click();
  const edit = page.getByRole("dialog", { name: "Edit item" });
  await expect(edit.getByLabel("Price in baht")).toHaveValue("1800");
  await edit.getByLabel("Item name").fill("Pad thai");
  await edit.getByLabel("Price in baht").fill("180");
  await edit.getByRole("button", { name: "Save" }).click();
  const fixed = page.getByRole("dialog", { name: "Pad thai" });
  await expect(fixed.getByRole("checkbox", { name: /^You ฿180/ })).toBeChecked();
  await fixed.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("฿200").first()).toBeVisible();

  // Delete asks first; "Keep it" backs out.
  await page.getByRole("button", { name: /^Water/ }).click();
  await page.getByRole("dialog", { name: "Water" }).getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Water?" });
  await confirm.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("dialog", { name: "Water" }).getByRole("button", { name: "Delete" }).click();
  await confirm.getByRole("button", { name: "Delete item" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("button", { name: /^Water/ })).toHaveCount(0);
  await expect(page.getByText("฿180").first()).toBeVisible();

  // First change wins: deleted in another tab, so saving here says so.
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: /^Pad thai/ }).click();
  await other
    .getByRole("dialog", { name: "Pad thai" })
    .getByRole("button", { name: "Delete" })
    .click();
  await other.getByRole("button", { name: "Delete item" }).click();
  await expect(other.getByRole("button", { name: /^Pad thai/ })).toHaveCount(0);

  await page.getByRole("button", { name: /^Pad thai/ }).click();
  await page
    .getByRole("dialog", { name: "Pad thai" })
    .getByRole("button", { name: "Edit item" })
    .click();
  await page
    .getByRole("dialog", { name: "Edit item" })
    .getByRole("button", { name: "Save" })
    .click();
  await expect(page.getByText('"Pad thai" was deleted by someone else.')).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pad thai/ })).toHaveCount(0);
});

test("delete a bill after a confirm; home stops listing it", async ({ page }) => {
  await signInAs(page, "Mint");
  await newBill(page, DOOMED_TITLE);
  await page.getByRole("button", { name: "Add item +" }).click();
  await page.getByLabel("Item name").fill("Tea");
  await page.getByLabel("Price in baht").fill("45");
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("saving…")).toHaveCount(0);

  // It asks first, says what goes, and Cancel keeps the bill.
  const confirm = page.getByRole("dialog", { name: `Delete ${DOOMED_TITLE}?` });
  await page.getByRole("button", { name: "Delete bill" }).click();
  await expect(confirm).toContainText("Its 1 item and everyone's claims go too.");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();

  await page.getByRole("button", { name: "Delete bill" }).click();
  await confirm.getByRole("button", { name: "Delete bill" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText(DOOMED_TITLE)).toHaveCount(0);
});

// Signing out must not leave signed-in pages viewable with Back. Chromium
// refetches these no-store pages anyway; Safari's back-forward cache may not,
// so each layer of the fix is checked on its own.
test("signing out loads a fresh page, and Back stays signed out", async ({ page }) => {
  await signInAs(page, "Mint");
  await newBill(page, PRIVATE_TITLE);
  await page.getByRole("link", { name: "← Your bills" }).click();
  await expect(page).toHaveURL("/");

  // A: a full page load, not an in-app move — the old app (and the pages it
  // keeps in memory) is gone, so this marker must not survive.
  await page.evaluate(() => Object.assign(window, { signedInMarker: true }));
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/login");
  expect(await page.evaluate(() => "signedInMarker" in window)).toBe(false);

  for (let step = 0; step < 2; step++) {
    await page.goBack();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(PRIVATE_TITLE)).toHaveCount(0);
  }
});

test("/signed-out clears the browser's cached pages and goes to login", async ({ page }) => {
  // B: works without a session, and tells the browser to drop cached pages.
  const response = await page.request.get("/signed-out", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toMatch(/\/login$/);
  expect(response.headers()["clear-site-data"]).toBe('"cache"');
});

test("a page restored from the back-forward cache reloads", async ({ page }) => {
  // C: Safari can restore a whole page from memory; the guard reloads it so
  // the sign-in check runs again.
  await page.goto("/login");
  await page.waitForLoadState("networkidle"); // hydrated, so the guard listens
  await page.evaluate(() => Object.assign(window, { restoredMarker: true }));
  const reloaded = page.waitForEvent("load");
  // On a timer, so the reload doesn't tear down this evaluate mid-call.
  await page.evaluate(() => {
    setTimeout(() => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    }, 0);
  });
  await reloaded;
  expect(await page.evaluate(() => "restoredMarker" in window)).toBe(false);
});

test("an unknown bill shows the not-found page", async ({ page }) => {
  await signInAs(page, "Mint");
  await page.goto("/bills/does-not-exist");
  await expect(page.getByRole("heading", { name: "Bill not found" })).toBeVisible();
});

test("a settling bill is read-only but its summary still loads", async ({ page }) => {
  await signInAs(page, "Mint");
  await newBill(page, LOCKED_TITLE);
  await page.getByRole("button", { name: "Add item +" }).click();
  await page.getByLabel("Item name").fill("Coffee");
  await page.getByLabel("Price in baht").fill("65");
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(page.getByText("saving…")).toHaveCount(0);

  setBillStatus(LOCKED_TITLE, "SETTLING");
  await page.reload();

  await expect(page.getByRole("button", { name: "Add item +" })).toHaveCount(0);
  await expect(page.getByText("Settling up — items are locked.")).toBeVisible();
  await page.getByRole("button", { name: /^Coffee/ }).click();
  const sheet = page.getByRole("dialog", { name: "Coffee" });
  await expect(sheet.getByText("Settling up — claims are locked.")).toBeVisible();
  await expect(sheet.getByRole("checkbox").first()).toHaveAttribute("aria-disabled", "true");
  await sheet.getByRole("button", { name: "Done" }).click();

  // While settling, the bill's one link reads "See settle-up" — same page.
  await page.getByRole("link", { name: "See settle-up →" }).click();
  await expect(page.getByText(/฿65 not claimed yet/)).toBeVisible();
});

test("create a group and start a bill inside it", async ({ page }) => {
  await signInAs(page, "Mint");

  await page.getByRole("link", { name: "+ New group" }).click();
  // No name yet: the error shows under the plate.
  await page.getByRole("button", { name: "Create Group +" }).click();
  await expect(page.getByLabel("Group name")).toHaveAccessibleDescription("Give the group a name");
  // A quick pick writes on the plate; typing replaces it.
  await page.getByRole("button", { name: "Flatmates" }).click();
  await expect(page.getByLabel("Group name")).toHaveValue("Flatmates");
  await page.getByLabel("Group name").fill(GROUP_NAME);
  await page.getByRole("button", { name: "Create Group +" }).click();
  await expect(page).toHaveURL(/\/groups\/(?!new$)[^/]+$/);
  await expect(page.getByRole("heading", { name: GROUP_NAME })).toBeVisible();
  await expect(page.getByText("No bills in this group yet.")).toBeVisible();

  await page.getByRole("link", { name: "+ New bill in this group" }).click();
  await expect(page.getByText(`In ${GROUP_NAME}`)).toBeVisible();
  await page.getByLabel("Bill name").fill("Rent October");
  await page.getByRole("button", { name: "Start bill" }).click();
  await expect(page).toHaveURL(/\/bills\/(?!new)[^/?]+$/);

  // The bill links back to its group, which now lists it.
  await page.getByRole("link", { name: `← ${GROUP_NAME}` }).click();
  await expect(page.getByRole("link", { name: /Rent October/ })).toBeVisible();

  // Home shows the group, and the bill tagged with the group's name.
  await page.goto("/");
  await expect(page.getByRole("link", { name: new RegExp(GROUP_NAME) }).first()).toBeVisible();
  const billCard = page.getByRole("link", { name: /Rent October/ });
  await expect(billCard).toContainText(GROUP_NAME);
});

test("an unknown group shows the not-found page", async ({ page }) => {
  await signInAs(page, "Mint");
  await page.goto("/groups/does-not-exist");
  await expect(page.getByRole("heading", { name: "Group not found" })).toBeVisible();
  await page.goto("/bills/new?group=does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("a brand-new user joins through onboarding without losing the invite", async ({ browser }) => {
  const mint = await (await browser.newContext()).newPage();
  await signInAs(mint, "Mint");
  await newBill(mint, NEWBIE_TITLE);
  const billUrl = new URL(mint.url()).pathname;
  const invite = await inviteLink(mint);

  // Reset link: the old one dies, the new one works.
  await mint.getByRole("button", { name: "Invite friends" }).click();
  const sheet = mint.getByRole("dialog", { name: "Invite friends" });
  await expect(sheet.getByLabel("Invite link")).toHaveValue(new RegExp(`${escapeRegExp(invite)}$`));
  await sheet.getByRole("button", { name: /Reset link/ }).click();
  await expect(sheet.getByLabel("Invite link")).not.toHaveValue(
    new RegExp(`${escapeRegExp(invite)}$`),
  );
  await expect(sheet.getByLabel("Invite link")).toHaveValue(/\/join\//);
  const freshUrl = new URL(await sheet.getByLabel("Invite link").inputValue());
  const fresh = freshUrl.pathname + freshUrl.search;

  // Signed out, no name yet: login → onboarding → straight back to the invite.
  const newbie = await (await browser.newContext()).newPage();
  await newbie.goto(fresh);
  await newbie.getByRole("button", { name: "Continue as newbie@seed.splitsy.dev" }).click();
  await expect(newbie).toHaveURL(/\/onboarding\?next=/);
  await newbie.getByLabel("Your name").fill("Newbie");
  await newbie.getByRole("button", { name: "Continue" }).click();
  await expect(newbie).toHaveURL(fresh);
  await newbie.getByRole("button", { name: "Join" }).click();
  await expect(newbie).toHaveURL(billUrl);

  // The link from before the reset no longer works.
  await newbie.goto(invite);
  await expect(newbie.getByRole("heading", { name: /doesn't work any more/ })).toBeVisible();
});
