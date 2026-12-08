# TripSplit user guide

A task-based guide for travellers. Live app: https://tripsplit-gdg.vercel.app

You do not need to sign up. TripSplit asks for a name, and each device gets its own anonymous account. Section names below match the tabs in the app: Overview, Route & map, Expenses, Balances, Chat, Analytics, People and AI.

Contents: [Try the demo](#try-the-demo-trip) · [Start a trip](#start-a-trip) · [Join a trip](#join-a-trip) · [People](#add-people-and-mark-someone-as-left) · [Stops and legs](#add-stops-and-plan-the-route) · [Expenses](#add-an-expense) · [Balances](#see-balances-and-why-do-i-owe) · [Settle up](#settle-up-and-confirm-payments) · [Chat, polls, bills](#chat-polls-and-bills) · [Close and share](#close-the-trip-and-share-the-report) · [Offline](#use-it-offline) · [Accessibility](#accessibility-tips)

![Trip overview](screenshots/light-overview.webp)

## Try the demo trip

1. Open https://tripsplit-gdg.vercel.app.
2. Choose **Try the demo trip**. You get your own private copy of the sample Rajasthan trip (Delhi, Jaipur, Ajmer, Pushkar, Udaipur; Neha joins on Day 4).
3. Follow the guided tour, or choose *Skip the tour*. Restart it any time with **Guide**.

## Start a trip

1. On the home page, create a new trip.
2. Enter the trip name, origin, destination, dates and base currency.
3. Enter your name. You become the trip's admin.
4. Open the invite block (see the next section) and send the link, code or QR to your group.

![Home page](screenshots/light-landing.webp)

## Invite people (join code, QR, approval)

1. In the invite block you will find a shareable link, a 6-character join code, a QR code and a WhatsApp share button.
2. Pick who may join, in the trip settings (admin only): **open**, **approval required** or **locked**.
3. With *approval required*, a join request appears in a queue. The admin approves or declines it.
4. If a link gets out, the admin can **reset the invite link**. Old links then stop working.

## Join a trip

1. Open the invite link, or on the home page type the 6-character code (for example `K7MQ2X`) into **Join code**.
2. Enter your name.
3. If the trip needs approval, wait for the admin to approve you.
4. Your join time is recorded. From then on you are included in new expenses by default. You are not charged for expenses dated before you joined, unless an admin includes you.

![People and invite](screenshots/light-people.webp)

## Add people and mark someone as left

1. Open **People**.
2. Admins can add a person who does not use the app (for example a parent), with a join time. They are split with like anyone else.
3. To record that someone left, choose **Mark as left** and set the time. They are not charged for later expenses.
4. If they come back, choose **Re-join**. This adds a new period for them.
5. Members can edit their own name, colour, UPI ID and whether their phone number is public or hidden.

![People tab](screenshots/light-people.webp)

## Add stops and plan the route

1. Open **Route & map**.
2. Add a stop, and enter its arrival and departure times and notes. The stay length is worked out from the two times.
3. To insert a stop between two others, use **Stop here** on the leg between them. Both halves keep the old travel mode.
4. To reorder stops, drag them, or use the up and down buttons.
5. Between each pair of stops, tap the leg and pick a travel mode: car or cab, bus, train, flight, bike or walk. The map line updates for everyone.
6. Optional: **Suggest times** fills arrival and leave times from the travel durations. Nothing changes until you apply it.
7. Optional: **Directions** on a leg opens Google Maps (Google Flights for flights). **Whole route in Google Maps** opens every stop at once.
8. If two people edit the same stop at once, one save wins and the other person is told. Nothing is lost silently.

![Route and map](screenshots/light-route.webp)

## Add an expense

1. In **Expenses**, press the add button (or `N` on a keyboard).
2. Enter the title, amount, category, date and time, and who paid.
3. Choose who shares it. People who were not on the trip at that time are greyed out, with a lock icon. Only an admin can tick them.
4. Choose how to split:
   - **Equal**: shares add up to the total exactly. For example, 100 split three ways is 33.34, 33.33 and 33.33.
   - **Exact**: type each person's amount. The amounts must add up to the total.
   - **Shares**: for example 2:1:1.
   - **Percent**: percentages that add up to 100.
5. Save. If the same payer and amount were entered in the last 12 hours, you get a duplicate warning first.

Other ways to enter an expense:

- **Foreign currency**: pick any currency for the expense. The rate for that day is filled in and saved with the expense, so balances do not change later. You can type a rate by hand when offline.
- **Plain English**: type a sentence such as "Riya paid 2400 for dinner, split all". The form fills in. Check it, then save.
- **Receipt scan**: add a photo. The amount, merchant, date and category are filled in for you to check. If AI is not available, text recognition runs in your browser.
- **Pre-booked or fixed cost**: use the fixed-cost toggle for something paid up front, with any date and any people.
- **Skip a stop**: mark who is skipping a stop. Expenses tagged to that stop leave them out by default.

AI never calculates money. It only fills in fields, and you confirm them.

![Add expense](screenshots/light-add-expense.webp)

## See balances and "Why do I owe?"

1. Open **Balances** to see who owes and who is owed. Amounts show a plus or minus sign, not only colour.
2. Tap any balance, then **Why do I owe?** You see every expense and payment behind the number, and which expenses you were not charged for because you were not on the trip.
3. Drag the **time slider** to see balances as of any moment in the trip.

![Balances](screenshots/light-balances.webp)

## Settle up and confirm payments

1. In **Analytics**, the settlement plan lists the fewest payments that clear everyone.
2. Open a payment to see the pay screen: the payee's UPI ID with a copy button, their phone number if they made it public, **Pay in UPI app** with the amount filled in, and a QR code you can scan from another phone.
3. After paying, the payer taps **I paid** and adds a note.
4. The receiver gets it in the inbox (the bell) and taps **Received** or **Didn't get it**, with their own note.
5. Only confirmed payments change balances.
6. The person who is owed can tap **Remind**. At most one reminder per person every 6 hours is sent. WhatsApp is also offered.

![Settlement](screenshots/dark-balances.webp)

## Chat, polls and bills

1. Open **Chat**. Sections are #general, #payments and #travel. Add your own with the plus button.
2. Reply to a message to quote it. Admins and authors can pin a message to the top of a section.
3. For a private message, tap a person's name, or choose **Reply privately**. Only the two of you can read it.
4. To ask the group a question, create a **poll**. Each person has one vote, and results are live.
5. To split a restaurant bill, post the receipt photo and total in the chat. Everyone taps **I had this** and enters their amount and items. One tap then turns the bill into an exact-split expense.

![Chat](screenshots/light-chat.webp)

## Ask the AI

1. Open **AI** and type a question about the trip, or tap a suggested one.
2. Answers use the trip's live data. All numbers come from the app, not from the AI.
3. If AI is unavailable, the rest of the app still works.

## Close the trip and share the report

1. Open **Analytics** to see total cost, per-person spend, categories, day-wise spend, and paid versus consumed.
2. Check the settlement plan.
3. When everyone is settled, an admin chooses **Close trip & settle up** (in People or Analytics) and confirms. A closed trip takes no new expenses.
4. To share, you can: copy the settlement summary for WhatsApp, export a CSV, print or save as PDF, or download the itinerary as a calendar (`.ics`) file.
5. An admin can create a **read-only summary link** for people who do not use the app. It has no chat, phone numbers or UPI IDs. The admin can refresh it or remove it so the link stops working.

![Report](screenshots/light-report.webp)

## Use it offline

1. TripSplit keeps a copy of your trip on your device.
2. Without a connection, an offline banner shows. You can still view the trip and add expenses.
3. Expenses added offline sync when you are back online.
4. Maps, routing, exchange rates, weather and AI need a connection. When they fail, the app falls back to estimates or manual entry.

## Accessibility tips

- **Keyboard**: use the *Skip to content* link at the top of the page. Dialogs and sheets can be operated by keyboard, and focus rings are visible in both themes. `N` opens a new expense. In the guided tour the arrow keys move between steps.
- **Reordering without a mouse**: use the up and down buttons instead of dragging stops.
- **Screen readers**: icon buttons have labels. Charts come with a text table. Balances use signs and words, not only colour. No manual screen-reader audit has been done; automated checks (axe, Lighthouse) pass.
- **Dark mode**: switch the theme from the app menu. Both themes meet AA contrast.
- **Motion**: if your system asks for reduced motion, animations are turned off.
- **Phones**: touch targets are at least 40 px, and the layout works from 390 px wide.

![Dark mode](screenshots/dark-overview.webp)

## More

[README](../README.md) · [Architecture](ARCHITECTURE.md) · [Test report](TEST_REPORT.md) · [Security](../SECURITY.md)
