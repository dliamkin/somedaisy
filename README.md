# SomeDaisy

A shared place for friends to collect ideas for things to do, vote on them, and stop forgetting the good ones.
One codebase (Expo / React Native) for the web, Android and iPhone. Supabase is the backend.

Phase 1: groups, join by link with just a name, lists, ideas, thumbs and emoji reactions,
the "Everyone's in" moment, and live updates between members.

Phase 2 so far: plans. Any idea can be given a day and a time of day, planned ideas show under
"Up next" at the top of the group, and marking a plan as done moves it from the lists to
"Things we did" and earns the group points and a stamp.
And accounts: a guest can add an email, or continue with Google on the website, to keep their groups and sign in on other devices.
And push notifications on phones, kept deliberately few: a comment in one of your groups, a
reaction to an idea you added or a comment you wrote, and a reminder before a plan. Each person
can switch any of them off.
And comments: every idea has a conversation any member of the group can add to, a comment can
be reacted to with an emoji, and you can change or delete your own.
And finding a day: one person asks the group when it is free for an idea, everyone says when
they are, day by day, and a calendar shades each day by how many people can make it together.
And places and the map: an idea can say where it is, a group's ideas are pins on a map, a day's
plans are stops joined in order, and the things the group did show where it has been. The app
never asks where anyone is.

## First-time setup

1. **Database.** In your Supabase project, open the SQL editor, paste in `supabase/schema.sql`, and run it once.
   Then run each file in `supabase/updates/` in number order. Each says at the top what it needs,
   and is safe to run again.
2. **Guest sign-in.** In Supabase under Authentication, turn on **Anonymous sign-ins**.
3. **Settings.** Copy `.env.example` to `.env` and fill in the project URL and the publishable key.
   (If `.env` is already present, this is done.)
4. **Install.** `npm install`

### Email accounts

Everyone starts as a guest. Adding an email turns that guest into an account, so their groups can be
reached from any device. Sign-in is by a code sent to the email, with no passwords. This needs four
things set in the Supabase dashboard under Authentication:

1. **Email provider.** Under Sign In / Providers, turn on **Email**, and turn on **Manual linking**
   (this is what lets a guest gain an email).
2. **Codes in the emails.** Under Emails, edit the **Magic link or OTP** template and the
   **Change email address** template so each shows the code, for example
   `<p>Your SomeDaisy code is {{ .Token }}</p>`. The templates in use are kept in `supabase/emails/`. Without this the emails contain a link, which the
   app does not use.
3. **Your own email service.** Under Emails > SMTP Settings, connect an email provider. Supabase's
   built-in sender only delivers to the project's own team members, at two emails an hour, so
   nobody else can receive a code until this is done.
4. **Rate limit.** With your own email service connected, raise the emails-per-hour limit under
   Rate Limits to suit the number of people signing in.

When someone who has been using a phone as a guest signs in to an account they already have, the
guest's groups, ideas and reactions move into the account. That needs
`supabase/updates/002-account-transfer.sql` to have been run; without it sign-in still works, but
the guest's groups stay behind and the app says so.

### Google sign-in

The account screen also offers **Continue with Google**: on the website with Google's own button,
in the Android app with Android's account sheet. It signs in to the account with that Google address, creating one the first time, and brings the
groups of the guest on this device along (the same move as above, so it needs update 002). Someone
who already has an email account with the same address lands in that same account. iPhones do not
offer it yet.

It needs three things set up once:

1. **Google.** In the Google Cloud console, open Google Auth Platform, fill in the branding and
   audience pages, then create an OAuth client of type **Web application**. Under Authorized
   JavaScript origins add `https://somedaisy.com` (and `http://localhost:8081` to try it locally).
2. **Supabase provider.** Under Authentication > Sign In / Providers > Google, turn it on, paste in
   the client ID and client secret from step 1, and add the same client ID under **Client IDs**.
   Leave "Skip nonce check" off. The secret goes nowhere else.
3. **Settings.** Put the client ID in `.env` as `EXPO_PUBLIC_GOOGLE_CLIENT_ID`. It is a public
   value. Without it the button is not shown.
4. **Android app.** In the same Google Cloud project, create a second OAuth client of type
   **Android** with the package name `com.somedaisy.app` and the SHA-1 fingerprint of the key the
   build is signed with (`npx eas-cli@latest credentials -p android` shows it). Nothing from it
   goes into the code: the app keeps using the Web client ID from step 3, and Google only checks
   that this one exists. Without it the account sheet closes as if the person had cancelled. An
   app installed from the Play Store is signed with a different key, so it will need one more
   Android client with that key's SHA-1 (Play Console > Setup > App signing).

Someone signed in with Google has their Google picture as their circle, in place of their initial,
and friends in their groups see it too. They can switch it off where they change their name. This
needs `supabase/updates/004-profile-photo.sql`; without it everyone keeps their initial.

### Push notifications

Only a few things send a notification:

- **A reaction to an idea you added**, from someone else: one per person per ten minutes, however
  many emoji they tap.
- **A comment on an idea in one of your groups**, from someone else. Everyone else in the group
  hears, not only whoever added the idea, so an answer to something you wrote reaches you. One
  per person per idea per ten minutes, unless someone else has commented in between.
- **A reaction to a comment you wrote**, from someone else: one per person per comment per ten
  minutes. Changing the emoji, or taking it off and putting it back, stays quiet.
- **A reminder** to the group about two hours before a plan.

Adding ideas and picking dates stay quiet. Comments need `supabase/updates/003-comments.sql`.
Each person can switch any kind off under Notification settings, reached from the home screen or
the account screen; the choice follows them to every phone. "Reactions" there covers both kinds
of reaction. The database sends the notifications through Expo's push service; there is no
separate server to run.

The second and third need `supabase/updates/031-comment-pushes.sql`, which needs updates 001,
003, 010 and 026. Before it a comment reaches only the person who added the idea, and a reaction
to a comment reaches nobody. Nothing in the app has to change for it: the database decides who
hears. Its tests are in `supabase/tests/comment-pushes.test.mjs`.

Notifications only work in a built copy of the app on Android or iPhone. They do not work on the
web or inside Expo Go; there the app simply does not offer them.

1. **Database.** In Supabase under Database > Extensions, turn on **pg_net** and **pg_cron**. Then
   run `supabase/updates/001-push-notifications.sql` in the SQL editor.
2. **Expo project.** Create a free account at expo.dev, then run `npx eas-cli@latest login` and
   `npx eas-cli@latest init`. This adds a project ID and owner to `app.json`, which the app needs
   to get a phone's push address. Commit that change.
3. **Android.** Create a Firebase project and add an Android app to it with the package name
   `com.somedaisy.app` (the one in `app.json`). Download its `google-services.json` into this
   folder, next to `app.json`, and commit it; it holds only public identifiers. Then, in Firebase
   under Project settings > Service accounts, generate a private key and upload it at expo.dev
   under the project's Credentials > Android > FCM V1 service account key. That key is a secret:
   keep it out of this folder and out of git.
4. **iPhone.** Needs a paid Apple Developer account. The first `eas build` for iOS offers to set up
   push notifications and create the key; say yes to both.
5. **Build.** `npx eas-cli@latest build --profile preview --platform android` makes an APK that
   installs straight onto a phone from the link or QR code it prints. The first run offers to
   create a signing key; say yes. Builds are set up in `eas.json`. `.env` is sent along with the
   project (see `.easignore`), so the build talks to the same Supabase project as the website.

The small picture in a notification is `assets/images/notification-icon.png`, which has to be
all white on a see-through background. It and the app icon are part of the build, so changing
either needs a new one.

With `supabase/updates/010-notification-polish.sql`, each person can mute a single group from
its settings (no notifications from that group, for them only), and tapping a notification
about a comment, or about a reaction to one, opens that idea's comments instead of the group.

With `supabase/updates/041-blocks.sql`, nothing a person does sends a notification to someone
who has blocked them (see "Blocking a person" below). Reminders are from nobody, so they are not
affected.

With `supabase/updates/024-nudges.sql` there is a fourth kind, and it is the only one a person
sends on purpose: in the garden, watering an idea nudges the members who have not voted on it
(see "The garden" below). A person gets at most one nudge about the same idea in 24 hours, whoever
waters it, and "Nudges" on the Notification settings page switches them off. Run updates 001 and
003 before it.

With `supabase/updates/032-find-a-day.sql` there are three more, all about finding a day for an
idea (see "Finding a day" below) and all switched off by "Nudges" as well: to everyone else in
the group when someone starts asking, to the person who asked the first time each other person
answers, and to everyone who took part when a day is picked. The first two open the calendar for
that idea when tapped. A copy of the app from before this update opens the idea's own page
instead. Picking a date for an idea nobody was asking about stays quiet, as before.

With `supabase/updates/035-daily-board.sql` there is one more, also switched off by "Nudges":
when someone names the winner of a plan that keeps a daily board (see "The daily board" below),
or names a different one, everyone else in the group is told. Tapping it opens that idea.

With `supabase/updates/036-board-pushes.sql` there are two more for a daily board, under "Nudges"
as well: to everyone else when someone adds their entry for a day, and at 8 in the evening to
whoever has not added today's. Both open the board with today's entry ready, and the one about a
winner opens the board too. A copy of the app from before this opens the idea's own page instead.

With `supabase/updates/042-polls.sql` there are three more, about polls (see "Polls" below) and
under "Nudges" as well: to everyone else in the group when someone starts a poll ("Denis started
a poll: Where do we stay?"), to the members who have not voted when someone taps "Nudge" on the
poll's page ("Your group is waiting on your vote: Where do we stay?"), and to everyone else when
a poll is closed with a winner ("The group picked Garden flat."). A person gets at most one
nudge about the same poll in 24 hours, whoever taps. Someone who has muted the list the poll's
winner goes on gets none of the three, and still counts among the people the poll is waiting on.
Voting, changing a vote and adding an option stay quiet, and a poll closed with no winner tells
nobody. Tapping one opens the poll (`routeFromPush` in `src/lib/push.ts`). A copy of the app
from before this update opens the group's page instead.

To check it end to end: install the build on two phones, join the same group, turn on notifications
on both from the home screen, add an idea on one and react to it on the other. Expo's push tool at
https://expo.dev/notifications can also send a test to a single phone.

### Invite links that open the app

An invite link is a web address, `https://somedaisy.com/join/<code>`. On an Android phone with the
app installed it opens the app; everywhere else it opens the website. Two things make that work,
and they have to agree:

- `intentFilters` in `app.json` tells Android the app handles `somedaisy.com/join/` links.
- `public/.well-known/assetlinks.json` is the website saying which app may do so. It names the
  package and the SHA-256 fingerprint of the key the build is signed with.

Android checks the website when the app is installed, so publish the website
(`npm run deploy:web`) before installing a new build. A Play Store build is signed with a
different key; add that key's SHA-256 to the list in `assetlinks.json` when the time comes.

### Invite codes that cannot be guessed

Whoever holds a group's invite code can see the group's name and join it, so the code is the
lock on the group. `supabase/updates/043-invite-links.sql` makes it hold from both ends. It needs
update 007.

- **Longer codes.** A new group's code, and one that replaces an old one, is 24 characters where
  it was 10 (`new_invite_code`). Codes from before the update are left alone, so the links people
  have shared keep working. A group's owner gets a long one with "Replace the invite link" in
  the group's settings. The last lines of the update say how to replace every short code at
  once, which stops every link shared before then.
- **Wrong codes are counted.** Each time someone uses a code that no group has, the database
  notes who and when (`invite_tries`, which the app cannot read). It never notes the code. A
  person who has used 10 wrong codes in an hour, or 30 in a day, is stopped for every code,
  right or wrong, until their wrong ones are old enough. They are stopped before the code is
  looked at, so being stopped says nothing about the code they sent. Someone who only opens
  links that work is never counted.
- **What the app says.** For a wrong code, "This invite link is not valid". For someone who has
  been stopped, "Try again later" (`joinTrouble` in `src/lib/links.ts`).
- **A wrong code is answered with nothing, not an error.** An error undoes everything a request
  did, the count included, so `join_group` gives back no group and `joinGroup` in
  `src/lib/data.ts` turns that into the words above. A copy of the app from before this joins
  groups as before. One thing differs: if a link is replaced in the moment between someone
  opening it and tapping "Join group", the older copy opens a page that cannot load.

Without the update, joining works as it always did, with short codes and no count. The
database's side is tested in `supabase/tests/invite-links.test.mjs`.

### What the website tells browsers

`public/_headers` is read by Cloudflare Pages when the site is published, and sets what goes out
with every page:

- No other website may show SomeDaisy inside a frame of its own, where a tap meant for that
  site could land on a button here (`X-Frame-Options` and `frame-ancestors`).
- A file is only ever treated as the kind of file the site says it is (`nosniff`).
- A website that a page loads something from, such as a link's picture, a photo or a piece of
  the map, is told only "somedaisy.com" and never the page's address (`Referrer-Policy`). An
  invite link's address ends in its code, and a group's pages have the group's id in theirs.
- The site can never ask where anyone is (`Permissions-Policy`).

They take effect the next time the website is published (`npm run deploy:web`). The phone apps
are not affected. The same file keeps the admin page out of search engines (see "The admin
page"). A test in `scripts/__tests__/web-head-test.js` checks the file.

### Privacy policy

The policy is the page at `https://somedaisy.com/privacy`, linked from the welcome and account
screens. That address is the one to give the Play Store and Google's sign-in branding page. Its
words live in `src/lib/privacy.ts`: when the app starts keeping something new, or sends
information to a new company, update them in the same change and move the date forward.

It promises one thing that needs doing by hand: mail sent to `hello@somedaisy.com` has to reach
someone (Cloudflare > Email > Email Routing can forward it).

### Terms of service

The terms are the page at `https://somedaisy.com/terms`, linked beside the privacy policy on the
welcome and account screens, and each of the two pages links to the other. That address is the
one to give Google's sign-in branding page as the "Application terms of service link". Their words
live in `src/lib/terms.ts`: when what people may add changes, or how something is reported or
removed, update them in the same change and move the date forward.

The screens where someone new starts say "By continuing you agree to the terms": the welcome
screen, an invite link opened by someone with no name yet, and the sign-in screen for someone
with no name yet (`agree` on `LegalLinks` in `src/components/legal-links.tsx`).

They promise two things that need doing by hand: a report gets read, whether it was sent from
inside the app (see "Reporting" below) or to `hello@somedaisy.com`, and whoever loses an account
for breaking the terms is told why when there is an address to tell them at.

### Reporting

Anyone in a group can report an idea, a comment or a person in it to the people who run
SomeDaisy, from inside the app. Google's rules for apps where people post things to each other
ask for this, and it is how something that breaks the terms gets found.

Where "Report" is:

- **An idea:** in its menu, behind the three dots on its card. Not on an idea you added
  yourself, which you can change or remove.
- **A comment:** under the emoji, on the sheet that opens from the small face on a comment or by
  holding a finger on it. Not on your own comment.
- **A person:** behind the three dots beside their name, under "In this group" in the group's
  settings.

It asks in two steps, so that neither is taller than a small phone with its keyboard up. First
what is wrong, as five lines to tap: threats, bullying or hate; sexual or violent; against the
law, or harms someone; spam or a scam; something else. Then anything to add in the person's own
words, which can be left empty, and **Send report**. Afterwards it thanks them and says what
they can do without waiting: leave the group, or have its owner remove someone. When there is
someone to block, it says that too and offers "Block Sam" there and then: the person the report
is about, or whoever wrote the comment or added the idea (see "Blocking a person" below).

What a report keeps, and who knows:

- It keeps who sent it, the group, what was chosen as wrong, the words added, who it is about,
  and a copy of the thing as it stood at that moment: an idea's name, note, link and the address
  of its picture, a comment's words, or a person's name. Whoever added it can change or delete it
  a minute later and the report still says what was there.
- Nobody in the group is told, and neither is whoever it is about. Nothing on the page changes.
- It goes to the "Reports" tab of the admin page (see "The admin page"). An admin whose phone has
  SomeDaisy's notifications on is sent one saying an idea, a comment or a person was reported,
  with none of the report in it. Tapping it opens the admin page.
- A report stays when the thing, the group or an account is deleted. One that has been dealt
  with is removed a year later by a daily job. The privacy policy says all of this.

Limits: one open report from a person about the same thing (sending it again says it is already
in), 20 reports a day from one person, and nobody can report themselves or their own comment.

Dealing with one is done by hand, like every change: remove what needs removing in the Supabase
dashboard, then mark the report as dealt with by running the line the admin page shows under it
in the SQL editor.

It needs `supabase/updates/030-reports.sql`, which needs updates 003 (comments) and 020 (the
admin page). Without it "Send report" says reporting is not set up yet and gives
`hello@somedaisy.com`, and the admin page's Reports tab says which file to run. The rules and
the words are in `src/lib/reports.ts`, the sheet is `src/components/report-sheet.tsx`, and the
database's side is tested in `supabase/tests/reports.test.mjs`.

A finished idea, in "Things we did", has no "Report": anyone in the group can delete it there.

### Blocking a person

Anyone can block someone they share a group with, for themselves only. A report asks the people
who run SomeDaisy to step in, which takes time. Blocking is what a person can do at once.
Google's rules for apps where people post things to each other ask for both.

What it does, for the person who blocked and for nobody else:

- **Notifications:** nothing the blocked person does sends them one. No comments, reactions,
  nudges, days being found or picked, polls started or closed, daily challenge entries or
  winners. Reminders (a plan coming up, a daily challenge not yet added) are from nobody, so
  they still arrive.
- **Comments:** the blocked person's comments are folded away on an idea's page. A line says
  whose it is, with "Show" beside it, which opens that one comment until the page is left. The
  newest comment on an idea's card is never one of theirs. The number of comments is the true
  number.
- **A daily challenge:** the words they add to an entry are hidden. The score stays, since the
  table is the group's.
- **Their ideas stay**, since ideas belong to the group and anyone in it can change or remove
  one.

Whoever is blocked is not told and sees nothing different, and neither does anyone else. A block
is about the person, not the group: it holds in every group the two share, and leaving a group
and coming back does not undo it.

Where it is:

- **Group settings:** the three dots beside each other person, under "In this group", open
  Report, Block (or Unblock) and, for the owner, Remove from group. Someone blocked has "Blocked"
  under their name, which only the person who blocked them sees.
- **A comment:** "Block Sam" under "Report this comment", on the sheet with the emoji.
- **After a report:** the thanks offers "Block Sam".
- **Your account:** "Blocked people" lists them all, each with "Unblock"
  (`src/app/blocked.tsx`). It is the one place to unblock someone who is no longer in any of
  your groups.

Blocking asks first ("Block Sam?") and says what it does and does not do. Unblocking is done at
once.

It is kept in the database (`supabase/updates/041-blocks.sql`, table `blocks`). A person reads
their own blocks and nobody else's, and only `set_blocked` writes them: it blocks someone in one
of your groups, and unblocks anyone you have blocked. Each block keeps the name the person had
then, so the list can still name someone whose profile can no longer be read. A guest can block
and be blocked like anyone else.

Notifications are stopped in one place, `push_send`. Every push that a person causes passes
through it while that person is the one signed in, and it leaves out whoever has blocked them.
Reminders run on a timer with nobody signed in, so they go to everyone as before. A guest who
signs in to an account keeps the people they blocked, and whoever had blocked the guest has
blocked the account (`claim_transfer`), so signing in does not shake a block off. Deleting an
account removes the blocks it made and the blocks against it.

The hiding is done by the app, not by the database: a blocked person's comments and entries
still reach the phone of whoever blocked them, which is what lets "Show" work. What the database
itself holds back is the notifications.

It needs update 038. It re-issues `push_send` and `claim_transfer` from that update, each with
one addition, so if update 032 or 038 is ever run again, run 041 again after it. Its tests are
in `supabase/tests/blocks.test.mjs`. Without the update the app works as before, and nothing
offers to block anyone. The rules and the words are in `src/lib/blocks.ts`, and the question is
`src/components/block-sheet.tsx`.

### Counting visits to the website

The website's visits are counted by Cloudflare Web Analytics. Nothing in this project turns it
on: it is a switch in Cloudflare (Workers & Pages > somedaisy > Metrics > Web Analytics), and
Cloudflare adds its small script to the page each time the website is published. The numbers are
on Cloudflare's Web Analytics page for the account. It uses no cookies, and the phone apps have
none of it.

Those are not the numbers under the domain's own Analytics page. That page counts every request
that reaches the website, crawlers included, so it runs far higher.

The count lists the page that was opened, so the addresses of groups and of invite links show up
in it. Only someone signed in to the Cloudflare account can see them. The privacy policy says
what is counted; change it there before adding any other way of counting.

### Deleting an account

The account screen has **Delete my account** (for a guest, **Delete my data**), with a second
step to confirm. It needs `supabase/updates/005-delete-account.sql`; without it the app says the
account could not be deleted. It removes the person's sign-in, name, email, picture, memberships,
reactions, comments and notification details. Ideas they added stay in the group with no name on
them, and a group where they were the only member is deleted. The website has the same button, so
`https://somedaisy.com/account` is the address to give the Play Store as the way to delete an
account outside the app.

Someone who cannot get in can still ask by email; delete them in Supabase under Authentication >
Users, which removes the same things.

### Links on ideas

A link on an idea has to be a web address. The app adds a missing `https://` and asks the
person to fix anything else. `supabase/updates/006-idea-links.sql` makes the database tidy
links the same way, for older copies of the app that send them as typed: what cannot be made
into a web address is dropped, and the idea is saved without a link. It also tidies links saved
before it. Without that update the app still tidies new links; the database just does not.

### Group settings

Any member can rename a group, change its cover, rename its lists and leave. The group's owner
can also remove someone and replace the invite link, which stops the old link working. The
owner is whoever started the group, or, once they have gone, whoever has been in it longest.
Leaving, removing and replacing the link need `supabase/updates/007-group-settings.sql`; without
it the app says they are not available yet.

### The menu on a group's card, and deleting a group

On Home, each group's card has a small round button at its top left. It opens a sheet with
"Share group", which goes to the invite page, and one more row that depends on who is asking:

- **The owner** gets "Delete group". It asks first, in a box over the page that says plainly what
  goes: how many ideas, how many pictures the group added, the record of what it did, and who
  else loses the group. "Yes, delete it" deletes the group for everyone. It cannot be undone.
- **Anyone else** gets "Leave group", which asks in the same way and does what leaving from the
  group's settings does.

Deleting needs `supabase/updates/025-delete-group.sql`, which adds `delete_group`. Only the owner
is allowed, and the database is what says so. The database cannot remove a stored file, so the
app does it in three steps (`deleteGroup` in `src/lib/group-files.ts`): it asks the database
whether this person may, without deleting anything, then removes the pictures on the group's
ideas and its cover photo, and only then deletes the group. In that order, a refusal never leaves
a group behind with its pictures gone. Without the update the app says which one is missing.

### Link previews

An idea with a link shows that page's preview picture on its card: the same picture a chat app
shows for the link. Only the picture's web address is saved, never the picture. It needs two
things, and without either the app simply shows no pictures:

1. **Database.** Run `supabase/updates/011-link-previews.sql`.
2. **Server-side helper.** A browser cannot read another site's page, so a small helper on
   Supabase does it. In the Supabase dashboard open **Edge Functions**, choose **Deploy a new
   function**, then **Via Editor**. Name it exactly `link-preview`, replace the sample code with
   the whole of `supabase/functions/link-preview/index.ts`, and press **Deploy function**. It needs
   no keys or settings. To change it later, paste the new version and press **Deploy updates**
   (the dashboard keeps no history; this repository is the record).
3. **A share for each person.** Run `supabase/updates/044-link-preview-limit.sql`, and deploy
   the helper again so that it asks. Each person can have 120 links read in an hour. Without
   it links are read as before, with nothing to stop one person having the server fetch pages
   all day. The order of the two does not matter.

The helper only answers signed-in people, only reads ordinary web addresses (never addresses
inside Supabase's own network), and returns nothing but a picture's address and the page's title.
Before it reads a page it asks the database whether the person is still within their share
(`take_link_preview`). The database notes who and when, never the link
(`link_preview_uses`, which the app cannot read). Someone over their share gets the same answer
as for a page with no picture: the link is saved, and it gets no picture or name from its page
until the hour has moved on. The database's side is tested in
`supabase/tests/link-preview-limit.test.mjs`.
When the address led somewhere else, it also says where it ended up, which is how a short link
shared from a maps app gives up its place (see "Places" below).
The title is what fills in the name when an idea is started from a pasted link ("Paste a link" on
the New idea screen). A helper deployed before it learned to read titles still works: the picture
shows and the name is left for the person to type. To get titles, deploy the current file again. Its rules are
tested in `src/lib/__tests__/link-preview-test.ts`. The picture is looked up in the background
While a link is being typed on the form for an idea, the picture is looked up once the typing
pauses and shown under the link box, so the person knows what the card will get. On saving, a
picture found that way is used as it is; otherwise it is looked up in the background and
appears on the card a few seconds later. A page with no picture, or a picture that will not
load, leaves the card as it was.

Some pages give less than others, and the helper says why in its log:

- **A result shared from Google** (a `share.google` link, or a `google.com/search` address).
  Google's pages name no picture and call themselves only "Google Search". The helper takes the
  words that were searched for as the name (`searchedFor`), and gives no picture. A Google page
  that does not say what it shows, such as `google.com/searchviewer`, gives nothing at all.
- **Facebook.** The name is read. The picture Facebook names is one it hands only to its own
  link reader, so it is passed over. The photos inside the page have addresses that stop working
  within a week, so they are not used either. A picture of the person's own can be added instead.
- **A site that only lets browsers in** gives nothing.

### A picture of your own on an idea

Any idea can have a picture that someone in the group adds, whatever its list asks for and
whether or not it has a link. The forms for a new idea and for editing one show two dashed chips,
beside the ones that add a link or a note:

- **"+ Add a picture"** opens the phone's or computer's own photo chooser. The app never sees
  any photo but the one chosen.
- **"Search free photos"** opens a search under the chips, starting from the idea's name. It is
  the same search a group's cover uses, and tapping a result makes it the idea's picture. See
  "A found photo on an idea" under "Photo search for covers". For what free photos do not have,
  such as a film's poster, "Not there? Look on the web" under the results opens a picture search
  for the idea's name in the person's browser (`pictureSearch` in `src/lib/pictures.ts`). They
  save a picture they like, come back, and add it.

An idea's picture is shown as a strip twice as wide as it is tall, across the top of its card,
and a photo from a phone is nothing like that shape. So after choosing a photo the person
chooses which part of it shows (`src/components/picture-crop.tsx`): the photo sits behind a frame
of that shape, dragging moves it, and pinching, two round buttons or a mouse's wheel make it
bigger or smaller. With a keyboard, the arrow keys move it and plus and minus change its size.
"Use this picture" keeps only the part inside the frame. Until the idea is saved, "Adjust" goes
back to the same photo to choose a different part. The sums are in `src/lib/picture-crop.ts`.
A photo found by search, and a link's preview picture, are not the group's to cut: they still
show their middle.

The chosen part is made small on the device before it is sent: no more than 1280 dots wide, as a
JPEG, which comes to a few hundred kilobytes
(`pickPhoto` and `cropPicture` in `src/lib/picture-files.ts`). It is kept in Supabase Storage, in a place
called `idea-pictures`, under `<group id>/<a new random id>.jpg`, and the idea remembers where
in its `picture` column. An idea's own picture is the one its card shows. Without one, the card
shows the preview picture of the page the idea links to, as before (`cardPicture`).

It needs three things:

1. **Database.** Run `supabase/updates/017-idea-pictures.sql`. It adds the column, makes the
   place in Storage, and sets its rules: only members of a group can add to, list or remove from
   the group's folder, a file is a JPEG of at most 1 MB, and nothing is replaced in place.
   Without it the app says pictures cannot be saved yet, and the idea is not saved without its
   picture (`NO_PICTURES`).
2. **Two packages**, both from Expo: `expo-image-picker` (the photo chooser) and
   `expo-image-manipulator` (makes the picture small). They are native code, so the phone app
   needs a build made after they were added. The website needs only a deploy.
3. **Nothing else.** No keys, and no setting in the dashboard.

Who can open a picture: the place is "public" in Supabase's sense. Anyone who has a picture's
full web address can open it, signed in or not, which is what lets it show on a card like any
picture on the web. The address holds two long random ids, the app gives it only to the group,
and nobody outside the group can list the folder. The privacy policy says so.

A picture's file is removed when the picture is taken off or replaced, or its idea is removed.
When a group is deleted, because its last member leaves or deletes their account, every file in
the group's folder is removed first, while that person is still allowed to
(`removeGroupPictures` in `src/lib/group-files.ts`). The database cannot remove a stored file
itself. Two cases still leave a file behind, wasting a little room and nothing else: a group
deleted by a copy of the app from before 21 November 2026, and an idea removed by a copy from
before pictures. Clear those from the Storage page of the Supabase dashboard, never by deleting
rows from `storage.objects`, which leaves the files in place. Supabase's free plan has 1 GB of Storage,
room for several thousand pictures of this size.

### Group covers

A group's cover is drawn by the app, not kept as an image: a colour, two round shapes, the
flower pattern, the daisy that grows with the group's rank, and the group's name. One component
draws it everywhere it shows (`src/components/cover.tsx`), and the rules are in
`src/lib/covers.ts`. The design is `docs/REDESIGN-HOME-AND-GROUP-2.md`, section 1.

A cover is one of three kinds:

- **Classic:** one of the four colours the app has always had, with the flower pattern.
- **Look:** three colours (background and two shapes). Eight are ready-made (`LOOKS`), and
  `surpriseLook` makes a new one each time from one random hue, so the three never clash.
- **Photo:** a photo of the group's own, or one found by searching Unsplash, with a dark fade
  under the name (see "Cover photos" and "Photo search for covers").

Two things are worked out and never chosen, so any cover stays readable. The name is dark ink or
white, whichever stands out more against the background by the standard contrast sum (`textOn`).
And the name is drawn smaller the longer it is: full size up to 14 letters, about 80% up to 24,
about 68% after that, on two lines at most (`nameSize`). New and edited names stop at 50 letters.

Choosing one: "Change cover" in the group's settings opens the cover picker
(`src/app/group/[id]/cover.tsx`). The cover at its top is a preview with the group's real name
and daisy, and changes with every tap. Under it are the four classic colours, the eight looks with
"Surprise me" beside them, three colours of the group's own (each picked from a grid of 24,
`OWN_COLORS`), and a switch for the flower pattern (`src/components/cover-colors.tsx`). Nothing
changes for anyone else until "Save cover" is tapped, and any member can change it.

The form that makes a group (`src/app/new-group.tsx`) has the same preview and the same picker,
colours and photo both, since the two pages share one (`src/components/cover-picker.tsx`). The
picker takes no setting that hides part of it, so whatever one page offers the other does. A group
does not exist until "Create group" is tapped, so a cover chosen on the form is saved in three
steps: the group is made with a classic colour, as it always was; a photo of the person's own is
then sent to the new group's folder (`coverIn` in `src/lib/covers.ts` points the cover at it);
and the cover is saved onto the group. If the second or third step fails the group is still
made, in its classic colour, and the invite page that follows says the cover could not be saved
and where to choose it again.

How it is kept: every group still has the word for its classic colour in `cover`, as before.
Everything newer is in `cover_style`, which is empty until a group picks something the word
cannot say (`coverOf` reads the two together, `coverChange` writes them). That needs
`supabase/updates/018-group-covers.sql`. Without it the app shows and saves classic colours as
it always did, and says the update is missing if anything else is saved (`NO_COVERS`). Copies
of the app from before the update only know the word: when one of them changes a group's colour,
the database empties `cover_style`, so every copy shows the colour that was just chosen.

### Cover photos

A group can use one photo of its own as its cover. It is chosen on the Photo half of the cover
picker, then the part of it to keep is chosen, and that part is shown in the preview straight from
the device and only sent when "Save cover" is tapped
(`pickPhoto`, `cropCover` and `uploadCover` in `src/lib/picture-files.ts`). The rules are in
`src/lib/cover-photos.ts`.

- **Cut to shape.** After choosing a photo the person chooses which part of it shows, on the same
  screen a picture for an idea uses (`src/components/picture-crop.tsx`, see "A picture of your own on an idea"):
  drag to move the photo, pinch or use the buttons to make it bigger or smaller. A cover shows in
  more than one shape, so the frame is three wide to two tall (`COVER_SHAPE`), close to the cover
  across the top of the group's page, the tallest a cover is shown. Two lines across the frame
  mark the strip in the middle that the group's card on Home shows (`middleBand` in
  `src/lib/picture-crop.ts`). Until the cover is saved, "Adjust this photo" goes back to the same
  photo for a different part.
- **To the very top or bottom.** The photo slides until its top or bottom edge reaches a line,
  not only the frame's edge, so the strip Home shows can be the very top or bottom of the photo.
  Past the frame's edge the frame is left partly empty: only what there is of the photo is kept,
  so the kept part is less tall, and the group's page fills its cover with it by leaving off a
  little at the sides. The strip is then no longer the middle of the kept part, so the cover
  remembers where it is: `down` on the photo in `cover_style`, from 0 (the top) to 1 (the
  bottom), left out for the middle (`bandPlace`, and `photoDown` in `src/lib/covers.ts`). The
  cover is drawn with the photo placed by it (`contentPosition` in `src/components/cover.tsx`).
  The database needed no update: its check on `cover_style` lets the extra detail through. A copy
  of the app from before 27 November 2026 does not know `down` and shows the middle of the kept
  part. A photo that was saved earlier cannot be adjusted, since only the
  part that was kept still exists: upload it again. A photo found by search is never cut.
- **Small.** The part kept is made no wider than 1200 dots and saved as a JPEG at about 70%. If that
  is over 400 KB it is squeezed once more. Saving it afresh also leaves out where and with what it
  was taken. The place it is kept refuses anything over 512 KB.
- **One per group.** It is always the file `<group id>/cover.jpg` in the storage place
  `group-covers`, so a new photo takes the place of the old one. The cover on the group's row
  carries a version taken from the clock, which is what tells each phone its kept copy is out of
  date (`nextVersion`).
- **Private.** Unlike pictures on ideas, the place is not public, because a cover can be a photo
  of people. Only members can add, see, replace or remove a group's photo. To show one, the app
  asks storage, as the signed-in member, for an address that works for a day
  (`useCoverPhotos` in `src/lib/cover-addresses.ts`): one request for every group on Home, and
  each address is used again for the rest of the session. The photo is kept on the device under
  its place and version, not its address, so a new address does not fetch it again.
- **Tidied up.** The file is removed when the group goes back to colours, or on to a photo found
  by search. The database cannot
  remove a stored file, so when the last member leaves, or deletes their account, the app removes
  the photo first. A copy of the app from before this would leave the file behind.
- **While it loads,** the cover is already drawn the way it will look with its photo: dark, with
  the name in white. The dark is a plain colour that slowly glows, and the photo fades in over
  it, so nothing but the picture changes when it arrives. On Home the photos that are ready are
  kept back until all of them are, and come on together. Home waits a second and a half at most:
  after that it shows the ones it has, and a late one fades in by itself. The rules and the
  timings are in `src/lib/cover-loading.ts`.
- **If it will not load,** the cover shows the colour and pattern it had, with the name in a
  colour that can be read on them.
- **Readable on a pale photo.** A photo is darkened behind the name, which is always white on
  one, by a fade drawn over it (`src/components/cover.tsx`). On a card and in the picker the name
  is at the bottom, so the fade is deepest there. On the group's page the name is under the
  buttons, from about half way down, so the page has a fade of its own (`pageFade`): nearly clear
  behind the buttons and at least half dark from the name's top edge down, which is enough for
  the name on a photo that is pure white there (`NAME_FADE` and `fadedContrast` in
  `src/lib/covers.ts`). The name, and the line under it, also have a soft dark shadow on a photo.
  The same goes for a photo found by search.

It needs `supabase/updates/019-cover-photos.sql` (the place and its rules) as well as update
018. Without 019 the app says cover photos cannot be saved yet (`NO_COVER_PHOTOS`). It uses the
two packages that pictures on ideas already brought in, so nothing new is installed.

### Photo search for covers

The Photo half of the cover picker also has "Search free photos": a box to type in and a grid of
up to twelve results (`src/components/photo-search.tsx`). Tapping one shows it in the preview, and
"Save cover" keeps it. The photos come from [Unsplash](https://unsplash.com). Nothing is copied:
the cover keeps only the photo's web address and its credit, in `cover_style` (update 018, no new
update). The rules are in `src/lib/photo-search.ts`.

Setting it up, once. Until both steps are done the app says photo search is not set up, and
everything else works:

1. **A key from Unsplash.** Make a developer account at unsplash.com/developers, make a new
   application there, and copy its **Access Key**. In the Supabase dashboard open **Edge
   Functions**, then **Secrets**, and add a secret named exactly `UNSPLASH_ACCESS_KEY` with that
   key as its value. The key goes nowhere else: never in the app, and never in an `EXPO_PUBLIC_`
   value.
2. **Server-side helper.** In **Edge Functions**, choose **Deploy a new function**, then **Via
   Editor**. Name it exactly `photo-search`, replace the sample code with the whole of
   `supabase/functions/photo-search/index.ts`, and press **Deploy function**. To change it later,
   paste the new version and press **Deploy updates**.
3. **A share for each person.** Run `supabase/updates/021-photo-search-limit.sql`, then
   `supabase/updates/029-photo-search-more.sql`. Without them search works, with nothing to stop
   one person using up the hour. The order of steps 2 and 3 does not matter.

Unsplash approved SomeDaisy for production in November 2026, so the app is allowed 1,000 requests
an hour, across everyone using it. A search is one request, and saving a cover or an idea with a
found photo is one more. Loading the photos themselves is not counted. When the hour is used up
the app says search is busy. A new Unsplash application starts at 50 an hour: to get 1,000, apply
for production on the application's page at Unsplash, showing that the rules below are followed.

So that one person cannot use up that hour, each person has a share of it: 40 searches and 40
saved photos an hour. It takes twelve people all at their limit in the same hour to use up the
1,000. Before it calls Unsplash, the helper asks the database, as that person, whether they are
still within it (`take_photo_search`). Past it, the app says "You have searched a lot in the last
hour" and Unsplash is not called. The database keeps who asked and when, never the words, and
removes each row once it is over an hour old. Update 021 set the share at 12 of each, for the 50
an hour the app had then, and update 029 raises it to 40. With only 021 run it is still 12, and
running 021 again puts it back to 12, so run 029 after it. To change the two numbers again, do it
in a new update that replaces `take_photo_search`, as 029 does. If the count cannot be kept (the
updates are not run, or the database cannot be reached) search carries on without one.

**A found photo on an idea.** The same search is on the forms for a new idea and for editing one
(`IdeaPicture` in `src/components/idea-picture.tsx`). It needs
`supabase/updates/022-idea-photos.sql`, which adds a `photo` column to ideas holding the photo's
web address and its credit, and nothing else. No file is kept. Without the update the app says
which update is missing, and the idea is not saved without its photo (`NO_IDEA_PHOTOS`). The
rules are in `src/lib/idea-photos.ts`:

- An idea has its own picture or a found photo, not both. Choosing one takes the other off.
- A card shows the idea's own picture first, then a found photo, then the picture from its link
  (`cardPicture` in `src/lib/pictures.ts`).
- The credit is under the photo on the idea's card and on the forms (`PhotoCredit`), and
  Unsplash is told when an idea is saved with the photo.
- Only a photo on Unsplash's own servers is ever shown as a found photo, whatever is in the
  database (`ideaPhoto`).

Unsplash's rules, and where each is followed:

- **Photos are shown from Unsplash's own servers,** at the addresses it gives, unchanged. The app
  refuses to show a searched cover from anywhere else (`searchedPhotoAddress` in
  `src/lib/covers.ts`), whatever is in the database.
- **The credit shows wherever the photo does:** "Photo by (name) on Unsplash", with the name
  linked to the photographer's page and "Unsplash" linked to Unsplash, and every link saying it
  came from this app (`CoverCredit` in `src/components/cover-credit.tsx`). It is on the group's
  card on Home, under the cover on the group's page, in the group's settings and in the cover
  picker. Each photo in the search results has its photographer's name under it.
- **Unsplash is told when a photo is put to use,** which here is when a cover with it is saved
  (`reportChosen`). The helper only ever calls the address Unsplash gave with that photo.

The helper only answers signed-in people, only talks to Unsplash, and its log says how many photos
were found, never what was searched for. Searches are wide photos only, with Unsplash's stricter
filter on what they show. What each search found is kept for the session, so the same words are
not asked for twice, and the photos in the results are not kept on the device. The helper's rules
are tested in `src/lib/__tests__/photo-search-helper-test.ts`.

### Places

An idea can say where it is. "Park Güell" is then not only a name on a list: it is somewhere,
and one tap opens it in the phone's maps app. This is the first part of the map work in
`docs/MAPS.md`, and is useful by itself. The map that shows those places is the next section.

Five rules run through all of it:

- **A place is looked up once, then kept.** It is searched for when it is added to an idea and
  saved as a name and two numbers. Distances and everything else are sums done on the device
  from what is saved. Nothing is looked up when a place is shown.
- **No paid services, and no key in the app.** Place search is free, and its key lives in a
  Supabase secret, never in app code or an `EXPO_PUBLIC_` value.
- **Places of ideas, never of people.** The app does not ask for or use anyone's location, and
  has no location package or permission.
- **Directions are the phone's job.** The app hands a place to a maps app by a link. It draws no
  routes and gives no travel times.
- **Every distance is a straight line,** and the app says so wherever it shows one.

**What a place is.** A name, an area (one line saying roughly where, which can be empty), a
latitude and a longitude kept to five decimal places, and how it was set: found by search, a
pin dropped on the map, or read from a pasted map link. It is kept on the idea in a `place`
column (`supabase/updates/039-idea-places.sql`), and the database checks its shape and that the
numbers are on the earth. An idea has one place or none. A place is not a link, and an idea can
have both. A done idea keeps its place. One that is deleted loses it with everything else. The
rules are in `src/lib/places.ts` (`placeOf`, `makePlace`).

**Setting it up, once.** Until the first step is done the app works as it did, and says which
update is missing if a place is saved (`NO_PLACES`). Until the second and third are done, the
place box says place search is not set up, and a place can still come from a dropped pin or a
pasted map link:

1. **Database.** Run `supabase/updates/039-idea-places.sql`.
2. **A key from Geoapify.** Make a free account at geoapify.com, make a project there, and copy
   its API key. In the Supabase dashboard open **Edge Functions**, then **Secrets**, and add a
   secret named exactly `GEOAPIFY_API_KEY` with that key as its value. The key goes nowhere
   else.
3. **Server-side helper.** In **Edge Functions**, choose **Deploy a new function**, then **Via
   Editor**. Name it exactly `place-search`, replace the sample code with the whole of
   `supabase/functions/place-search/index.ts`, and press **Deploy function**.
4. **A share for each person.** Run `supabase/updates/040-place-search-limit.sql`. Without it
   search works, with nothing to stop one person using up the day. The order of steps 3 and 4
   does not matter.
5. **Map links.** Deploy `supabase/functions/link-preview/index.ts` again (paste the new version
   and press **Deploy updates**), so that a short link shared from a maps app can be followed to
   its place. With the older copy, only a link that carries its coordinates itself is read.

**The place box.** On the forms for a new idea and for editing one, "Where? (optional)" sits
under "Which list?" and above the link (`PlaceBox` in `src/components/place-box.tsx`). Search
starts after three letters and a pause in the typing of about a third of a second. Only the
answer to the newest search is shown. Up to five places come back, each with its name and its
area. Choosing one swaps the box for a card with the place on it. On the card, "Change" goes
back to the box, the cross takes the place off, and "Call it something else" changes its name:
what a map calls a place is not always what friends call it. "Move the pin" is for a place that
is the right one with its pin a little off, such as a park whose pin is at the wrong gate. It
opens the map for dropping a pin on that place, with its name in the box, in one tap (see "Drop
a pin" below).

Places near the group's other ideas come first. The app tells the search where to look: the
middle of the places already on the list the idea is going on, or failing that the middle of
every place the group has (`searchHint`). A trip keeps a list for each city, so a search for
"cathedral" on the Seville list finds Seville's. The hint is rounded to about a kilometre, and
it is never where anyone is.

**Drop a pin.** For a place no search knows, such as a friend's house or a bend in a trail.
"Not here? Drop a pin" is under the results, and "Drop a pin on the map" is under the box when
there are none, since it needs no search: it is there before anything is typed, and when search
is not set up or cannot be reached. It opens a map over the whole screen with a pin fixed over
it (`PinDrop` in `src/components/pin-drop.tsx`). The person moves the map until the pin is on
the place, types what to call it, and taps "Use this place". The place is that name and the spot
under the pin, with no area, and nothing is looked up for it (`pinPlace`).

- The map opens on the place the idea had, if it had one, and otherwise near the places the
  group already has (`pinStart`). It never asks where anyone is.
- A group with no places yet gives nothing to go on. Then the map opens on the part of the world
  the device's clock is set to, a few countries wide (`deviceSpot` in `src/lib/zone-spots.ts`,
  zoom 3). The time zone "America/Chicago" opens it over the middle of the United States, for
  someone in Chicago and for someone in Texas alike. It is worked out on the device, it is not
  anyone's location, and nothing is sent anywhere for it. A device that will not say its time
  zone, or is set to one with no place such as "UTC", opens the map on the whole world.
- The table of time zones is `src/lib/zone-spots.json`: each zone's name and the city it is
  named after, to the nearest degree. It is made by `scripts/make-zone-spots.js` from the time
  zone database that IANA keeps, which is in the public domain. The script says where to fetch
  the files from. It only needs running again when a new time zone appears.
- The name starts as whatever was typed in the search box, which is most likely what the place
  is called.
- The pin can only be dropped once the map is close enough for the spot under it to be one place
  and not a whole town (`canDropPin`, from zoom 12). Until then the button waits and a line says
  to move in. A group with no places yet starts that far out.
- **Move the pin.** From the card of a place already chosen, the same map opens on that place,
  close enough to nudge, and says "Move the pin". The place keeps the line saying roughly where
  it is when the pin moved no farther than a kilometre, and loses it beyond that, since nothing
  is looked up and the line may no longer be true (`movedPlace`). A pin that was not moved
  leaves the place as it was.
- The group's other ideas are drawn on that map to find the way by. They cannot be tapped there.
- The spot is the middle of the part of the map that nothing covers, which is where the pin
  stands. The map is told how much of it the bar at the top and the panel at the bottom cover
  (`held` in `src/map/scene.ts`), so the two always agree.

**Where the places come from.** [Geoapify](https://www.geoapify.com), which works from
OpenStreetMap. It was chosen over Photon's public server, which is for "very occasional
searches" and not for search while typing, and over the public Nominatim server, which forbids
it. Google's place search is not used: its results come with rules about what map they may be
shown on and how long they may be kept. Geoapify's rules, and where each is followed:

- **Both are credited wherever results show:** "Places from OpenStreetMap, powered by Geoapify",
  each a link, under the results (`CREDIT` in `src/lib/place-search.ts`).
- **Results may be kept,** which is what an idea's place is.
- **The free plan allows 3,000 searches a day and 5 a second,** across everyone using the app. A
  search for the same words from the same part of town is only made once in a session.

So that one person cannot use up that day, each person has a share: 60 searches an hour. Before
it calls Geoapify, the helper asks the database, as that person, whether they are still within
it (`take_place_search`). Past it, the app says "You have searched for a lot of places in the
last hour" and Geoapify is not called. The database keeps who asked and when, never the words,
and removes each row once it is over an hour old. This is separate from the share of photo
search. To change the number, do it in a new update that replaces `take_place_search`. If the
count cannot be kept (the update is not run, or the database cannot be reached) search carries
on without one.

The helper only answers signed-in people (someone using the app without an email is signed in
too), only talks to Geoapify, passes on a name, an area and coordinates for each place and
nothing else, and its log says how many places were found, never what was searched for. Its
rules are tested in `src/lib/__tests__/place-search-helper-test.ts`, the app's side of it in
`src/lib/__tests__/place-search-test.ts`, and the database's in
`supabase/tests/place-search-limit.test.mjs`.

**A pasted map link.** Many links copied from a maps app carry coordinates in their address.
When one is put in the link box, or given to "Paste a link", the place is read from it and the
place card fills in (`placeFromLink` and `placeForLink`). It reads Google's exact note of a
place (`!3d...!4d...`), two numbers after `q=`, `query=`, `ll=` and their like, coordinates
after an `@`, and the forms OpenStreetMap, Apple Maps, Bing and Waze use. Only a link to a map
is read, whatever numbers another link has in it. The place is named by the link when the link
names it, and after the idea otherwise. A short share link says nothing until it is followed,
so the link-preview helper also says where a link ended up. This is a bonus: when nothing can
be read, the link is saved as a link and nothing is said. In the form for editing an idea, a
place is only read from a link that is new to the idea.

**On a card and on an idea's page.** A card shows one line above the votes: a pin, where the
idea is, cut short if it is long, and "Map" at the right, which opens the group's map on that
idea (`PlaceLine` in `src/components/place-card.tsx`). A place named after its idea would only
say the name twice, so then the line says its area instead (`placeLine`). It is a line of words
and never a map: a page of cards must not hold a page of maps. The idea's page has a card with
a small map, the place's name, its area, **Open in Maps** and "See what's nearby"
(`PlaceCard`). Where other ideas are within 1.5 km, a line under it says how many.

**Open in Maps** needs no key and costs nothing. The links are built in one function
(`mapsLinks`), each from the coordinates, with the place's name as its label wherever the
format has room for one:

- **The Android app:** `geo:0,0?q=41.4145,2.1527(Park Güell)`, which the phone's own maps app
  opens with the name under the pin. If the phone has no maps app, Google's web link below.
- **An iPhone or iPad,** in a browser: `https://maps.apple.com/place?coordinate=...&name=...`.
- **Anywhere else:** Google's universal link, `https://www.google.com/maps/search/?api=1&query=`
  with the coordinates. Google's format has no way to put a name beside coordinates, and
  searching by the name instead could open the wrong place.

**Whether a list asks for a place.** Each list says whether its form shows the place box, like
the link and the note (`showsPlaces` in `src/lib/list-options.ts`). Until someone chooses, a
list follows its kind: "Things to do" shows the box, and "Checklist" and "Just a list" do not.
The switch is "A place" under the kind, when adding or editing a list. The choice is kept in a
`places` column on lists, added by update 039, which starts empty. Where the box is off, the
form shows "+ Add a place" beside "+ Add a link" and "+ Add a note", for that one idea. Once an
idea has a place, its box stays on show whichever list it is moved to. Without update 039 the
choice cannot be kept: the list forms say so (`NO_LIST_PLACES`), and the rest of what the list
asks for is still saved.

**The sums** are in `src/lib/places.ts`, with tests in `src/lib/__tests__/places-test.ts`:
straight-line distance (`distanceKm`), the middle of a set of places (`middleOf`), what is
within a short walk (`nearby`, 1.5 km to begin with), and how a distance is said
(`distanceWords`: "0.6 km", or miles where the device's region uses them). The search hint, the
idea's page and the map's timetable all use them.

**What it sends where.** The search words go from the server to Geoapify, with the rounded
hint. A maps app is handed a place when "Open in Maps" is tapped. When a map is shown, the
device fetches its pieces from OpenFreeMap, which sees the device's internet address and which
part of the map was asked for, and nothing about the ideas on it. All three are in the privacy
policy (`src/lib/privacy.ts`).

### The map

A group gets a map of its ideas (`src/app/group/[id]/map.tsx`). Every idea that has a place is a
daisy where that place is, with its petals in the colour of its list. It sits beside the list on
the group's page and replaces nothing. It also knows when things are planned for: see "The map
and time" below. A switch at the top turns it to the things the group did: see "Where we've
been" below.

It keeps the five rules under "Places". In particular: nothing is looked up when a map is
viewed, it never asks where anyone is (the control that would is never added, and the app has no
location permission), and it draws no routes.

**It needs nothing set up.** There is no key, no account and no database update. Without the
internet, or on a device that cannot draw it, the screen says "The map couldn't load" and its
sheet still works.

**Getting to it.** Once a group has an idea with a place, the shortcuts at the top of its page
have a "Map" chip (see "The group's page"). The line on a card that says
where its idea is ends in "Map" and opens the map on that idea, and so do "See what's nearby"
and the line about ideas a short walk away on the idea's page. "Things we did" has a map button
at its top once something the group did has a place, which opens the map on that side.

**On the map.** Tapping a daisy brings up that idea's sheet: its picture or its list's tile, its
list, its name, where it is and who added it, the "I'm in" and "Eh" votes (which work, as on the
garden's sheet), **Open in Maps**, **Plan it** (or its date with "Change date"), and "Open the
idea". The pin of the open idea is bigger and ringed, and the map moves to keep it clear of the
sheet. A planned idea has a ring and a tag with its day: "Today 7 PM", "Tomorrow", "Thu 10"
(`planTag`). Ideas too close together to tell apart are one daisy with a count, in the colour of
the list most of them belong to. Tapping it moves in until they come apart. The idea that is
open is never lost inside a count.

With nothing chosen the sheet says how many ideas are on the map and how many have no place.
"Add places" lists the ones without, and tapping one opens its form with the place box ready to
type in. "See them as a list" is every idea on the map by name, for when a list is easier than a
map and for when the map could not be drawn.

The small button at the left of the "when" row chooses which lists are on the map. A list the person has muted
starts left off, as it is left out of "Newest", "Up next" and "Pick for us", and can be
ticked to see it. The map listens for changes the way the garden does (`listenToGroup`), so a
place or a plan added by someone else appears without leaving it.

**The map and time.** A group can have thirty ideas of which a few are planned for today, a few
for tomorrow, and the rest for no day at all. One flat map of all of them answers no question, so
under the back arrow is a row of chips for "when" (`WhenRow` in `src/components/map-days.tsx`).
The rules are in `src/lib/map-days.ts`, with no map and no screen in them, and their tests are in
`src/lib/__tests__/map-days-test.ts`.

- **The row.** "All", then each day that has a plan ("Today", "Tomorrow", "Thu 10"), then
  "Someday" for ideas with no date. Each but "All" has a count, and a chip that would hold
  nothing is left out (`whenChips`). A day gets a chip when a plan starts on it. Today and
  tomorrow also get one while a plan of several days runs through them. The days in the middle
  of a long plan do not each get one, or a challenge that lasts a year would fill the row. The
  row slides sideways by the rules of the list tabs (`src/lib/sideways.ts`). The small button at
  its left chooses which lists are on the map.
- **All.** Every idea. Planned ones carry their ring and their tag. The sheet has a row for each
  day with plans, with a count and a few words such as "9 AM, then 7 PM to late" (`dayWords`).
  Tapping a row is the same as tapping its chip.
- **Someday.** Only the ideas with no date, with no tags and no numbers.
- **One day.** That day's plans are numbered in order of time and drawn as numbered pins in the
  button colour, each with its time beside it. Every other idea shrinks to a small faded dot in
  its list's colour, and stays on the map so that free time can be filled from it. The stops are
  joined in order by a dotted line. It is a straight line from each to the next: it says what
  order they come in, not how to get there. The map moves in to fit the day's stops.

The sheet is the day as a timetable (`DayTimetable`, from `planDay`):

- Its heading is the day and the town its stops share, "Today in Barcelona". When they are in two
  towns, or have no area to go by, the town is left off (`sharedPlace`).
- The plans are grouped by part of the day: before noon, noon to 5 PM, and from 5 PM. For today
  the headings are "This morning", "This afternoon" and "Tonight".
- Each row has its number, its time, its name, and under the name how far the next stop is in a
  straight line. The last stop of a group says where it is instead.
- **How long a plan lasts** is a guess from its "Good for" tag, since a plan has a start and no
  end: an hour or so is 1 hour, a few hours is 3, most of a day is 6, and with no tag it is 2
  (`tookMinutes`).
- **Free time** is two hours or more between when one plan is taken to end and when the next
  starts, counted only between 8 AM and 11 PM (`freeBetween`). It is a dashed row, "Free from 11
  AM to 7 PM". On the map, the stretch of line across free time is faint and grey: nobody goes
  straight from a 9 AM stop to a 7 PM one.
- **Open in Maps** opens a run of stops, the ones with no free time between them, as one route
  in the maps app, in order of time (`routeLink` in `src/lib/places.ts`). With one run in the day
  the button says "Open the day in Maps". With more, it names the run it opens ("Open tonight in
  Maps"), and each earlier run has "Open in Maps" beside its heading. The route is Google's
  directions link, which needs no key. It starts at the first stop and ends at the last, so it
  is the way between the stops and says nothing of where anyone is. A link carries five stops in
  a phone's browser and eleven anywhere else, and a longer run says that it opens the first of
  them. A run of one stop opens as a place.
- Under the button: "Distances are straight lines. Your maps app gives real travel times."

**Filling free time.** Where ideas with no date are within 1.5 km of the stop before a stretch
of free time, its row says so ("3 someday ideas are near your morning stop") and offers "Show
them" (`nearbySomeday`). That draws a dashed circle of that distance round the stop, rings those
ideas on the map, and changes the sheet to a list of them, nearest first and five at most: the
name, how far, its "Good for" tag, and how many are in. "Plan it" opens the date page with that
day chosen and the time set to the start of the free time. Any idea someone has said "Eh" to is
left out, as "Pick for us" leaves it out, and so is one on a list that gives no dates.

**The edges.**

- A plan of several days is on every day it covers. Its row says "Day 2 of 3". Only its first
  day has its time.
- A plan with no time of day (one that starts "Anytime", or any day of a long plan after its
  first) is a daisy with a ring and no number, sits at the top of the timetable under "Anytime",
  and is not part of the line.
- A plan with no place cannot be on the map. It is still in the timetable, in its place in the
  order, with "No place yet" and "Add a place", and it has no number.
- Two plans at the same time keep the order the app already gives them, and each has its own
  number.
- A plan whose time has gone by today stays, fainter, until it is marked as done.
- Days and times are the device's own, as everywhere else in the app.

**From an idea's page.** An idea with a date has, in place of "See what's nearby", a line such
as "Fri 11 Dec, 8:30 PM · 2nd of 3 plans that day" (`placeInDay`) and the button "See Fri 11 on
map", which opens the map on that day with this stop chosen. Its small map shows that day's
stops, numbered and joined.

**Where we've been.** The switch at the top of the map has two sides, "Ideas" and "Things we
did" (`SideSwitch` in `src/components/map-chrome.tsx`). The second is everything the group did
that has a place. Its rules are in `src/lib/map-done.ts`, with no map and no screen in them,
their tests are in `src/lib/__tests__/map-done-test.ts`, and what its sheet holds is in
`src/components/map-done.tsx`.

- **What it is drawn from.** A done idea keeps its place, and that is all. The things done are
  read when that side is first looked at (`fetchDone`), not before. A done thing that was deleted
  is not shown and not counted: its idea is gone, and its place went with it. It needs no
  database update of its own.
- **Pins.** Each is a green disc with a tick, in the colours a thing marked as done has
  everywhere else (`done` and `onDone` in the theme). Ones close together are one pin with a
  count, and tapping it moves in, as with daisies.
- **The glow.** Behind the pins is a soft glow that is brighter where more was done. It is
  MapLibre's heatmap layer, with every thing done counted the same. Its three colours are in
  `src/map/palette.ts`, and how strong and how wide it is are at the top of `src/map/scene.ts`.
  It is drawn over the land and the roads and under the names of towns.
- **No "when" row,** and no choosing of lists. It is everything, whenever it was done and
  whatever list it was on, as on "Things we did".
- **The sheet** says "11 things done in 3 cities" (`doneWords`), then the three most recent,
  each with its town and the day it was done, then "Open Things we did". When some things done
  have no place it says how many, since they are not on the map.
- **Cities** are counted from the areas the places keep (`townsOf`). The town is the part of an
  area before its country. A place that is itself the town the others are in counts as that
  town. A place with no area, such as a dropped pin, takes the town of the nearest place that
  has one, when that is within 5 km. When the town of any one thing cannot be worked out, the
  heading says only "11 things done". When there is one town it is named: "4 things done in
  Barcelona".
- **Tapping a pin, or a row of the sheet,** brings up that thing: its picture or its list's
  tile, its list, its name, where it was, "Done Sat 12 Jun", its note, **Open in Maps** and
  **Share as a picture**, which opens the card "Things we did" opens.
- With no map behind it (no internet, or a device that cannot draw one) the sheet still lists
  what was done, and each thing can still be opened.

**How it is drawn.** By [MapLibre GL JS](https://maplibre.org), which is web code, inside an Expo
DOM component (`'use dom'` at the top of `src/components/map-view.tsx`), the way the garden's
scene is held. On the website it is drawn straight into the page. In the phone app Expo puts it
in a web view of its own. That gives one map for both, with no native map package and no map key
in the Android build. `maplibre-gl` is plain JavaScript, so adding it needed no new build beyond
the usual one. The screen passes plain values (the pins, which is chosen, how much room the
sheet takes) and hears back through functions (a pin was tapped). The map's code is its own
piece of the website, fetched only when a map is first opened.

- `src/map/scene.ts` is the map itself. It does not turn or tilt, and for people who have asked
  for less motion it jumps where it would glide.
- `src/map/pins.ts` draws the pins. They are the app's own drawing, not the map style's icons.
- `src/lib/map-pins.ts` has the rules, with no map in them: which ideas are on it, each pin's
  colour and tag, which pins are drawn as one at a zoom (`gather`), how much room a fit asks for
  (`roomToAsk`), and the sheet's words. Its tests are in `src/lib/__tests__/map-pins-test.ts`.
- `src/components/map-chrome.tsx` is everything that floats over the map: the buttons at the
  top, the credit and the sheets.

**Fitting, and the room the map keeps clear.** When a pin is chosen the map is moved with the
room the top buttons and the sheet take, and MapLibre keeps that room from then on. A fit counts
the room the map keeps on top of the room the fit itself asks for. So a fit made after a pin had
been chosen counted the sheet twice: "Show everything" stopped far too far out, or did nothing at
all on a phone-sized screen. `roomToAsk` takes what the map keeps off what is asked for, so the
two always come to what should be clear (`fitTo` in `src/map/scene.ts`).

**The pinned version, and the copy of the worker.** `maplibre-gl` is held at version 5. Two
things about it are worth knowing before changing that:

- Version 6 is made a different way (ES modules only, and it finds its helper from its own
  file's address). It has not been tried here. Version 5 is still kept up to date by MapLibre.
- MapLibre draws its tiles with a helper that runs beside the page. Its usual file makes that
  helper by copying part of its own code as text. In the phone app the map's page is rewritten
  for older web views on the way, and the copied text then breaks: the helper stops with "y is
  not defined" and the map never draws. The website is not rewritten that way, so only the phone
  broke. So the app uses MapLibre's other pair of files, the map without a built-in helper and
  the helper as a file of its own, and keeps the helper as plain text in `src/map/worker.json`,
  which nothing rewrites (`src/map/engine.ts`).

After changing the version of `maplibre-gl`, run `node ./scripts/make-map-worker.js` to copy the
helper again. A test fails until it has been (`src/map/__tests__/worker-test.ts`).

**The tiles** are [OpenFreeMap](https://openfreemap.org)'s: free, with no key, no sign-up and no
stated limit. It is offered as-is with no guarantee, so its two addresses and its credit are in
one file, `src/map/provider.ts`, which is the one place to change the provider. The credit,
"OpenFreeMap © OpenMapTiles Data from OpenStreetMap", is shown wherever a map is, each name a
link (`MapCredit`). The app draws it itself, just above the sheet, in place of the map's own
corner control, which the sheet would cover.

**Its colours.** OpenFreeMap's styles are greys. Each layer is given a colour of the map's own
before it is drawn (`recolor` in `src/map/style.ts`), by what the layer draws and not by what the
provider calls it. Those colours are all in `src/map/palette.ts`, a light set and a dark one with
the same names, tinted towards the app's violet. A map is the one thing besides the garden with
colours that are not theme tokens, and a test checks that no other file in `src/map` has one
(`src/map/__tests__/style-test.ts`). Everything drawn over the map, pins included, uses the
theme.

**The small maps.** The place card on the forms for an idea, and the card on an idea's page, have
a small map that does not move (`SmallMap` in `src/components/small-map.tsx`). On the idea's page
it also shows the other ideas within a short walk as small pins, and moves out just far enough
to hold them (`zoomToShow`). A small map lets touches through to the page, is only kept while
its screen is the one in view, and takes up no room if it cannot be drawn. There is only ever
one map that can be moved on screen: the group's own, or the one a pin is dropped on, which
opens over everything else.

**Looking at it without a phone.** `docs/tour-pictures/look-map.mjs` runs the built website in
Chrome with real tiles and checks the map and every way into it. `look-map-phone.mjs` opens the
phone app's own copy of the map's page, as a file, the way the Android web view does. That is
how the broken helper was found. It is the nearest thing to the phone that can be run on a
computer, and it is not the phone. Most of what they try is tried in dark mode. `LIGHT=1` runs
either of them in light mode from start to finish, and `DID=1` gives `look-map-phone.mjs` the
green pins and the glow of "Things we did".

### The admin page

The website has a page at `/admin` for whoever runs SomeDaisy (`src/app/admin.tsx`, with its
pieces in `src/components/admin.tsx` and its rules in `src/lib/admin.ts`). It only shows. Changing
or removing anything is still done in the Supabase dashboard.

- **Overview:** how many people, groups and ideas there are, what happened in the last seven days,
  new people for each of the last eight weeks, how far people get (picked a name, in a group, added
  an idea, in a group that did something), how many groups are shared and how many last, and which
  kinds of cover are in use.
- **People:** everyone with a name, newest first, found by name or email. Opening one shows how
  they sign in, when they joined and the groups they are in.
- **Groups:** busiest, newest or biggest first, found by name. Opening one shows its people and
  its lists.
- **Reports:** what people have reported from inside the app (see "Reporting" above), the ones
  waiting first and the ones dealt with behind a switch. Each shows what it is about, why, the
  copy of what was reported, who sent it, and the line to run once it is dealt with. While any
  are waiting, the other tabs say how many. This tab needs update 030.

It shows names, email addresses, dates and counts. It never shows the words of an idea, a note or
a comment, or anyone's pictures, with one exception: a report comes with a copy of the one thing
that was reported. The privacy policy says all of this.

Setting it up, once:

1. Run `supabase/updates/020-admin.sql` in the Supabase SQL editor. That lets nobody in.
2. Let yourself in by running this one line there, with your own email in it. Do not save your
   email into a file in this repository.

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where lower(email) = lower('you@example.com')
   on conflict do nothing;
   ```

   "INSERT 0 1" means it found you. "INSERT 0 0" means no account has that email yet: sign in to
   SomeDaisy with it once and run the line again.
3. Sign in to the website with that account and open `/admin`.

To let someone else in later, run the same line with their email. To shut someone out, delete
their row from `admins` (the line for that is at the top of the update).

How it is kept shut:

- **The database decides, not the page.** Each thing the page asks for is a database function that
  first checks the `admins` table and refuses everyone else, so reading the app's code or calling
  the functions by hand gets nothing. The app cannot read or change `admins` at all. A guest is
  never an admin.
- **Nothing leads to it.** No screen links to `/admin`. To anyone who is not an admin, signed in or
  not, the address shows the same "not found" page as any address that leads nowhere.
- **Search engines are asked to leave it out,** by `public/_headers` (read by Cloudflare Pages)
  and by a tag the page adds while it is open. It is deliberately not named in `robots.txt`.

Being hard to find is not what protects it: this repository is public, so the address is no
secret. The check in the database is the protection.

### Typing on a phone

Every text box in the app is one component (`Field` in `src/components/ui.tsx`), and two things
about it are deliberate:

- **Password managers are kept away from it.** A phone offers to save what was typed as a sign-in
  ("Save sign-in info to Samsung Pass?") whenever it takes a form for one. Only the email box and
  the code box on the sign-in screen are for signing in. Every other box says so
  (`autoComplete="off"`, and `importantForAutofill="no"` on Android), so the name of an idea, a
  link, a note or a comment is never offered for saving.
- **A link box asks Android for the ordinary keyboard,** not the one for web addresses
  (`keyboardFor` in `src/lib/text-boxes.ts`). React Native builds the web-address keyboard on
  Android in a way that leaves the box marked like a password box, and a pasted link was then
  offered for saving as a password. The file says exactly how. Do not put `keyboardType="url"`
  back for Android without trying a pasted link on a Samsung phone first.
- **The box being typed in stays in view.** In the app, the page (`Screen`) scrolls it back above
  the keyboard whenever the room for the page changes. On the website the page is told to get
  shorter for the keyboard (`interactive-widget=resizes-content`), so the buttons pinned to the
  bottom ride above it, and the box is scrolled into view when it is not
  (`steadyWebPage` in `src/lib/web-page.ts`). A box that can already be seen is not moved.

  Safari on an iPhone does not take that setting (checked 6 December 2026: no version of it
  has), and iPhones only have the website. Its keyboard lay over the bottom of the page, so a box
  pinned there, such as the one for a comment, the buttons pinned there, and a sheet with a box on
  it were typed in out of sight. So where a keyboard covers part of a page the browser left as
  tall, the app is made as tall as the part that can be seen, and is kept in that part when the
  browser moves the page under the keyboard (`roomAboveKeyboard`, and `fit` in
  `steadyWebPage`). Where the browser made the page shorter itself, this does nothing. It was
  checked in Chrome with a made-up keyboard, which cannot show what Safari itself does: try the
  comment box on a real iPhone before trusting it, and after any change to it.

  In the app, a box of several lines that grows as it is typed in is brought back into view each
  time it grows.

### Guests

Nobody is signed in just for opening the app or the website. A person becomes a guest when
they pick a name or open an invite link, so visitors who only look leave nothing behind.
`supabase/updates/009-guest-cleanup.sql` adds a daily job that removes guests who never picked
a name and are more than 30 days old (older copies of the app made one for every visitor).
Guests with a name, and accounts with an email, are never removed by it.

### The welcome screen and the practice round

Someone new finds out what SomeDaisy does in two steps: they are told in plain words, and then
they do it once themselves.

The welcome screen says what the app is for before it asks for anything: "Do the things you keep
saying you'll do someday", one sentence on what SomeDaisy is, and how it works in three numbered
lines (add ideas, see who's in, pick a day). The name box comes after that. The line "Turn
someday into a day" is still the app's own, on the opening screen and in link previews, but it
is no longer the first and only thing a newcomer has to make sense of.

The first time a person picks their name, on the welcome screen or on an invite link, the
**practice round** opens over whatever screen they land on. It is a pretend group, the newcomer
and two pretend friends, and the newcomer does the five things a real group does:

1. **Add an idea**: tap **Add** on one of three ideas.
2. **Say you're in**: the idea is on a card, as in a group. The two friends are already in, so
   tapping **I'm in** makes it everyone.
3. **Pick a day**: tap **Plan it** on the card, then one of the days.
4. **Go and do it**: the idea is now a plan, a small card under "Up next", as at the top of a
   group's page. Tap **We did it!** on it, which brings the real "You did it" screen, with the
   points and the stamp a group's first done thing earns.
5. **See your garden**: tap **Garden**, among the shortcuts on a small copy of the top of a
   group's page, which is where a real group has it. The pretend group's garden opens: the real garden (see
   "The garden" below), drawn from made-up flowers, one at each point of an idea's growing. A
   moment later the idea that was just done flies into the house, as a done idea does in a real
   garden. Tapping a flower moves in on it, and a line at the foot says what its shape means.
   **Keep going** leaves it.

The garden was added as a step because people who had used the app for a while had not found
it. The words of the step say where it is in a real group: Garden on the group's page, and the
daisy on its cover.

A last page goes over the five steps, and for a newcomer with no group its button, **Start my
first group**, leads straight on to making one. For someone who came by an invite link it reads
**Go to my group**, and for someone who opened the round again it reads **Done**.

Those five steps are **the basics**, and they are the only round that opens by itself. Two
shorter rounds teach what a group can also do, and nobody has to take them. The last page of a
round offers the others under **More to try**, above the button that goes on, so a newcomer who
has had enough taps **Start my first group** and is done. A round that has been finished since
the tutorial was opened is not offered again.

**Polls** (four steps) is the practice poll. It starts where a real poll starts: behind
**Help us pick**.

1. **Find where a poll starts**: the pretend group has three ideas and each person is in on a
   different one. Tap **Help us pick** at the foot of its page, then **Ask everyone** among the
   ways to decide. In a group those are on a sheet. The round is drawn over every page and
   opens no sheets, so it shows them on a card with the sheet's title, and the rows are the
   sheet's own.
2. **Start the poll**: a new poll, filled in, with its question and the three ideas as its
   options. Tap **Start the poll**.
3. **Vote**: both friends have voted, and what they chose is hidden, as it is in a real poll
   until you have voted. Tap an option, then **Save my vote**.
4. **Close the poll**: how it stands, with the newcomer's choice ahead by two votes to one. Tap
   **Close the poll**, and the closed poll shows what the group picked. **Keep going** leaves it.

**The map** (three steps) is the practice map.

1. **Give it a place**: three places that a search for a beach would find. Tap one.
2. **Open the map**: the idea's card now says where it is, and **Map** has appeared among the
   shortcuts at the top of the group's page, which is when it appears in a real group. Tap it.
   **Map** on the card opens it too. The row has the other shortcuts a group has, **Polls**
   among them, and they do nothing in the round. On a narrow phone they do not all fit, so the
   row starts slid along far enough for **Map** to be on the screen.
3. **Look round**: the pretend group's map opens, the real map (see "The map" above),
   drawn from four made-up ideas in Barcelona, one of them with a date. Tapping a daisy moves in
   on it, and a line at the foot says which idea it is. **Keep going** leaves it.

The pretend places are well-known public spots whose positions come from OpenStreetMap. A map has
to be of somewhere, and the round never asks where anyone is, so it cannot be of the newcomer's
own town.

The round was made this way because the tour it replaced, six pages of pictures with Next and
Back, did not work: people did not know they had to press Next, the buttons ringed in the
pictures could not be tapped, and at the end they still could not say what the app was for. So
the rules of the round are these, and a change to it should keep them:

- Each step asks for one tap, and that tap is what moves the round on. There is no "Next".
  There is a way back, though: see below.
- The words at the top name the button to tap, on a line of their own, exactly as the button is
  labelled. That button wears a pink ring with an echo that spreads from it. The ring is drawn
  round the button itself, wherever it is on the screen, so nothing has to be measured.
- The buttons are the app's own, with the words they have in a real group (**I'm in**, **Eh**,
  **Plan it**, **We did it!**), so what is learned in the round is found again in a group.
- What the buttons are on is the app's own too, and never a copy of it. The idea is drawn by
  `IdeaCard`, the card a group's page uses, from a pretend idea, pretend people and pretend
  votes (`practiceCard` in `src/lib/tour.ts`). Once it is a plan it is the real small card under
  the real "Up next" heading (`UpNext`), made by the code that makes a group's (`upNext`). The
  celebration and the garden are the real ones as well. The round used
  to draw its own copies of the card, and they showed an old card for as long as nobody
  remembered to redraw them. Now a change to the card is a change to the round. The card takes
  one thing for the round's sake, `ring`, which is how the round puts its mark round one of the
  card's buttons. The card's other buttons (the menu, "+ emoji", the comments)
  are there as in a group and do nothing in the round, and neither does a tap on the plan's
  small card anywhere but its button. The two shorter rounds are
  built the same way. The pretend poll is handed to the code that reads a real one (`viewPoll`)
  and drawn by the pieces of a poll's page in `src/components/poll-bits.tsx` and by
  `ClosedPoll`. The buttons at the foot of a group's page (`GroupFoot`), the ways to decide on the
  "Help us pick" sheet (`HelpWays`, where the mark goes round a whole row, so `Glow` takes how
  round the row's corners are), the card of places a
  search finds (`FoundPlaces`), the small cards under "Up next" (`UpNext`) and the shortcuts at
  the top of a group's page (`Shortcuts`, which the garden step and the map's second step both
  draw) each take a `ring` of the same kind, and the pretend pins are made by the code that makes a real group's (`toPins`). Where a piece was only ever written inside a page, it was moved out to be shared
  and not written twice.
- The step is never moved further than it has to be. On a small phone the idea's card is taller
  than the room under the words, so the button that glows asks to be seen and the step moves up
  by just enough for it (`show` in `tour.tsx`). The line that names the button stays on screen
  with it. A button that a real page pins to its foot (the two at the foot of a group's page,
  and a poll's) is pinned to the foot of the round, so it is always on the screen. Marking an
  option in the practice poll leaves the page where it is, so the mark stays in view.
- It always says that it is practice: "Practice round" at the top, "Your pretend group" over the
  idea, and a line at the foot saying nothing is saved or sent. Nothing is: the round keeps what
  was tapped in memory and never talks to the database.
- A tap that does not belong to the step on show does nothing, so tapping twice cannot skip one.
  **Eh** is answered with a line saying it is a fine answer in a real group.
- Two things are simpler than in a group, to keep to one tap a step. Picking a day is one tap on
  a day, where a group's page for it has a calendar, a time and a button to save. And **We did
  it!** finishes the plan at once, where a group is asked to be sure first. The round pretends
  the day has come, so the plan reads "Today" and "Now" and its button is the filled **We did
  it!**, not the quiet "Did it early" a plan has before its time. The shorter rounds are
  simpler in the same way. The new poll and the search for a place are shown already filled in,
  with nothing to type. **Close the poll** closes at once, where a group is asked to be sure.
  Tapping the marked option again leaves it marked, where a real poll clears it. And the
  practice map draws every daisy, where a real map draws ideas that are close together as one
  daisy with a count.

The garden's drawing code is large, so the round fetches it only when it reaches that step
(`src/components/tour-garden.tsx`, loaded by `tour.tsx`), and the website's first page is no
heavier for it. The map is fetched the same way (`src/components/tour-map-view.tsx`). It needs
the internet for its tiles, as every map in the app does. On a device that cannot draw the
garden, or cannot reach the map, the round goes on to its last page. For
someone whose device asks for less motion the garden stands still and nothing flies: the line at
the foot says the done idea is framed in the house. The house stays shut in the round, and a tap
on its door says what is inside.

**Skip** at the top leaves a round from any step. From a round that was opened under "More to
try" it goes back to the last page that offered it, and otherwise it leaves the tutorial. The
Escape key always leaves the tutorial.

**Redo the tutorial** opens it again at any time. It is on the account screen and at the foot of
a group's settings (`REDO_TOUR` in `src/lib/tour.ts`). It opens on a page that offers all three
rounds, **Pick a round**, so someone who has used the app for a while can try only what is new
to them. That page has **Close** where a round has "Skip". A round opened from it starts at its
first step every time, and "Skip" and the back arrow lead back to it. The tutorial ends back on
the page it was opened from. For someone whose device asks for less motion, the ring keeps
still.

A **back arrow** at the top left goes to the step before, for someone who wants another look at
one. It was asked for by a tester who liked the round and wanted to see a step again. It is the
app's own round back arrow, in the corner where every screen has it, and it is on every step but
the first, and on the last page, from where it leads back into the garden. Going back takes back
what that step chose, so another idea or another day can be picked. It never goes back to the
"You did it" screen, which is a moment: from the garden's button it goes to **We did it!**, and
tapping that celebrates again. The phone's own back button does the same, and leaves the round
from the first step. On a device that could not draw the garden, back from the last page stops
at the garden's button (`canGoBack` and the "back" move in `src/lib/tour.ts`). The shorter
rounds go back a step in the same way. From the first step of a round that another page
offered, the arrow goes back to that page, so the only place with no arrow is the page the
tutorial opened on.

Whether the round is due is kept on the device, like the choice of light or dark mode: "due" from
the moment a name is first picked until the round is finished or skipped, and "seen" after that.
So it opens by itself once, comes back from its first step if the app is closed partway through,
and is not shown to people who were using the app before there was one, nor to someone signing
in on a new phone to an account they already have. Nothing about it is kept in the database.

The round is drawn over the screens and is not a screen of its own, so a newcomer who came by an
invite link lands in their group underneath it. The steps, their words and what each tap leads
to are in `src/lib/tour.ts` for the basics, `src/lib/tour-poll.ts` for the practice poll and
`src/lib/tour-map.ts` for the practice map. Which round is on show, which are on offer and
where "Skip" and the back arrow lead are in `src/lib/tour-rounds.ts`. The drawing is
`src/components/tour.tsx`, with the two shorter rounds' screens in `tour-poll.tsx` and
`tour-map.tsx` and the ring in `tour-bits.tsx`.

### Points, stamps and the do-again shelf

Marking a plan as done opens one "You did it" screen: the points it earned, the stamp, a new
title if the group reached one, and the question "Would you do it again?". Someone who leaves
that screen without answering, or who was not the one to mark it done, is asked on the group's
page instead, for anything done in the last 30 days: a card under "Up next" with the idea's
picture (or its list's icon) with a green tick, when it was done, and the two answers
(`src/components/did-it-card.tsx`). Its X puts the question off until the page is next opened.
Each group has one
shared bar and rises through eight titles, from Homebodies to Legends (shown in the app as the
group's rank). The rank and its bar are one line at the top of the group's page (each rank is
a petal on the group's daisy), the title shows on the home screen, and the stamps page lists
everything done.
A stamp has the icon and colour its list has today (`stampLook` in `src/lib/looks.ts`); if the
list has been removed, both are worked out from the name the list had.

Points come only from doing things: 10 for an idea (5 for a repeat), 5 for everyone being there
(always given for now; the app does not ask who came), 5 for the first thing done from a list,
and 10 if the idea had waited more than 90 days. They never go down. The database works them
out when an idea is marked as done, so older copies of the app earn them too. The numbers live
in `supabase/updates/008-you-did-it.sql`, and the titles in `src/lib/points.ts`.

When everyone in a group says they would do something again, it goes on the do-again shelf in
Things we did. "Do it again" there puts it back on its list, to be planned and done once more.
That is the only way a done idea goes back, apart from undo.

A plan is marked as done from its card, which is on the sheet its small card under "Up next"
opens (see "The group's page"), or from the idea's card among what a search found, which shows
the same button once the idea has a date. Before the plan's time the button is a quiet "Did it
early"; from then on it is "We did it!". Both ask to be sure first (`FinishChip` and
`DoneButtons` in `src/components/coming-up.tsx`). Once a plan's time has come its small card has
"We did it!" on it as well. That one opens the sheet with the question already asked, so "Yes,
mark as done" and "Not yet" are the next tap. "Did it early" is not on the small card: it is one
tap further, on the sheet, so nobody marks a plan as done by brushing past it.

On an idea's card the plan has one row of its own, under the votes: the date at the left, which
is also the way to change it, and the button that finishes the plan at the right. The date is
not beside the votes, where it was pushed onto a line by itself whenever the votes left it no
room. On a phone too narrow for both, the button goes under the date, still at the right.

A "We did it" tapped by mistake can be undone for 10 minutes, from the celebration screen or from
Things we did, by anyone in the group. The idea returns to its list and the points and stamp it
has just earned are removed. This is the one case where points go down, and it needs
`supabase/updates/013-undo-done.sql`; without it the app says undo is not set up yet.

Something the group did can be deleted, for example one it would rather not be reminded of.
"Delete" is under it in three places: on its card in Things we did, on its card under the day it
was done in the calendar, and on its card in the garden's house, which comes up when its frame on
the wall is tapped. Anyone in the group can, as anyone can remove an idea that is still on a
list. The app asks to be sure first and says it cannot be undone (`src/components/delete-done.tsx`).

A plan in the calendar, one that is still to come or one whose day has passed without being
marked as done, has "Delete" as well, beside "Change date". A plan is an idea with a date, so the
app asks which is meant: "Take it off the calendar" removes the date and leaves the idea on its
list, and "Delete the idea" removes the idea for everyone, as "Remove" on the page that edits an
idea does (`src/components/remove-plan.tsx`). Neither needs anything new in the database.

A plan's card, on the sheet its small card under "Up next" opens, has the same "Delete", and it
asks the same question, over the sheet. It is in the menu behind the "..." button on the plan's
card, under "Edit".

For something the group did:

- It goes for everyone, from all three places, with its comments, votes, do-again answers and
  its own picture.
- Its stamp goes too, and so does any "first from a list" or "Worth the wait" stamp it had. The
  number of things done together on the stamps page goes down by one.
- The group keeps the points it earned, so its rank, its daisy's petals and its house in the
  garden stay as they are. What the garden's yard has earned (the bench, the pond and the rest)
  stays too: something deleted still counts towards those (`countForgotten` in
  `src/lib/together.ts`).
- In the database the record of it is kept for its points, marked as forgotten and with its name
  wiped. If it was the first thing done from its list, the next one from that list is not a
  "first" again: those 5 points were given once and are still there.

This needs `supabase/updates/027-delete-done.sql`, which needs updates 003 and 008. Without it
the app says deleting is not set up yet, and everything else works as before. An older copy of
the app, from before 26 November 2026, shows a stamp with no name for something deleted.

All of this needs update 008. Without it the app works as before: no bar, no stamps, and done
ideas keep their plain "Put it back on the list".

### Shareable idea cards

"Share" on an idea's card, and "Share as a picture" in Things we did, open a card with the idea's
name, its list and its date: "We're finally doing this" for a plan, "We did it!" for something
done, "Who's in?" otherwise (`src/lib/share.ts`). An idea with no date that was added today says
"On our someday list", so the card is never bare. No names, notes or links are on it. The
picture is made on the device, 1080 by 1350, and nothing is uploaded or stored
(`src/lib/share-picture.ts`). In the app it goes to the phone's share sheet through
`react-native-view-shot` and `expo-sharing`, which are native code, so this needs a build made
after they were added. On the website it goes to the browser's share sheet where there is one,
and is saved as a download otherwise.

### What each list asks for

Every idea needs a name, and nothing else. Each list says whether its ideas can be given a date,
and whether the form for a new idea shows the link box and the note box. Movies, Places and Food
want all of that; a list such as "Song titles" can be a list of names only. The choice is put as
three kinds of list. "Things to do" can be given dates, and starts with the link and the note on.
"Checklist" has no dates, and each thing on it can be marked as done where it is (see
"Checklists" below). "Just a list" has neither. Both of those start with only the name. The link
and the note each have a switch under the kind, so either can be changed. The kind is not stored
by itself: it is whether the list gives dates and, when it does not, whether its ideas can be
marked as done (`kindOf` and `withKind`). The choices are made
when adding a list and changed under Group settings, by any member. They need
`supabase/updates/015-list-options.sql`; without it every list has everything turned on, as
before. Turning something off only changes what the app offers: an idea that already has a
date, a link or a note keeps it, and can still have it changed or taken off. The rules are in
`src/lib/list-options.ts`.

A list without dates is for keeping things, not for making plans, and its ideas are shown that
way. Instead of the "I'm in" and "Eh" votes there is a thumbs up and a thumbs down beside the
comment, share and edit icons. There is no "Plan it" button, nobody is said to be waited on, a
thumbs up from everyone is not celebrated, and the form for a new idea has no "Count me in". The
votes are stored the same either way, so turning dates on or off loses nothing.

A list's kind is never dropped quietly. If update 015 has not been run, a list with anything
turned off is not made at all, and the "New list" page says the database is missing the update
(`NO_LIST_OPTIONS` in `src/lib/data.ts`). To check the database, run this in the SQL editor. It
should list `dates`, `links` and `notes`:

```sql
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'lists' order by 1;
```

A box the list leaves off can still be added to one idea: the forms for a new idea and for
editing one show "+ Add a link" and "+ Add a note" for whatever is not on show. That changes the
idea only, not the list.

A list also says whether its form shows the place box. That one follows the kind of list until
someone switches it by hand, and is kept by update 039: see "Places".

### Checklists

A checklist is the third kind of list, for shopping, packing or chores. It is shown like "Just a
list" (a thumbs up and a thumbs down, no dates, nobody waited on), with one more button on each
idea's card, where "Plan it" is on a list of things to do: "Mark as done". One tap marks it, with
nothing to confirm. A done idea stays on its list. Its card gets a green edge, a tick where its
list's icon was, "Done by Sam · 5 min ago" in place of who added it, and "Undo" where the button
was, which anyone in the group can tap at any time. The idea's own page says the same.

What is done goes under what is still to do. On the checklist itself, whatever has waited longest
is at the top and the most recently marked is the first of the done ones, with "3 of 7 done" over
them all. On "Newest" the order stays newest first, with done ideas last (`doneLast` in
`src/lib/checklist.ts`). "Pick for us" never picks a done idea, and the page of every list says
how much of each checklist is done.

A mark is only a mark. It earns no points and no stamp, sends no notification, and the idea does
not move to "Things we did": all of that still belongs to "We did it!" on an idea with a date,
which works as before. The two are kept apart in the database too: `ideas.done_at` is "We did
it!", and `ideas.checked_at` with `ideas.checked_by` is the mark.

It needs `supabase/updates/033-checklists.sql`, which needs update 015. It adds `lists.checks`
and the two columns on ideas. The app only says "done" or "not done": the database writes the
time from its own clock and the person from who is signed in, so nobody can mark something in
someone else's name, and marking what is already done changes nothing. Turning a checklist into
another kind removes no mark: a marked idea keeps its green edge and its "Undo" on any list.
Without the update nothing else changes. A checklist is not made as some other kind instead, and
the page says the database is missing update 033 (`NO_CHECKLISTS` in `src/lib/data.ts`). A copy
of the app from before this shows a checklist as "Just a list", with its ideas and no marks.

The rules are tested in `src/lib/__tests__/checklist-test.ts` and
`src/lib/__tests__/list-options-test.ts`, and the database's side in
`supabase/tests/checklists.test.mjs`.

### Plans that last more than a day

A plan used to be one moment, such as Saturday at 7 PM. A wedding from Friday to Sunday, a trip or
a week-long challenge takes longer, so a plan can have a last day as well as a start. It is a
choice about the idea, on the page that gives it a date, not about its list: the idea stays on
whichever list it belongs to.

The date page starts with a switch, "One day" or "Several days", over one calendar. "One day"
is one tap on the calendar. "Several days" is two taps on the same calendar, the first day and
then the last. The two are shown in boxes over the calendar, the box the next tap sets is marked,
and a line says what that tap does ("Tap the first day on the calendar.", "Now tap the last
day.", "7 days. Tap a day to move the last day, or a box to change the other."). Tapping a box
goes back to that day, a tap before the first day is taken as a new first day, and "3 days", "A
week" and "2 weeks" set the last day in one tap. The calendar fills in the days between the two.
A plan of several days cannot be saved until its last day is there. The time it starts is in a
row under the calendar, which opens the clock in place.

A plan of several days can also start "Anytime" on its first day, which suits a week of
something that has no hour to begin at. "Anytime" and "At 7 PM" sit side by side under "Starts on
the first day", and the one with a time opens the clock. Anytime is kept as the very start of
the first day (12 AM), so the database needs nothing new, and on a plan of several days 12 AM and
"Anytime" are the same thing (`startsAnytime` in `src/lib/plans.ts`). Its dates are then said
without a time: "Fri 4 Dec to Thu 10 Dec". Three things follow from keeping it that way. The
reminder goes out in the two hours before midnight, the evening before, and says 12 AM. "Coming
up" counts down to midnight and says "Day 1 of 7" from then. And someone in another time zone
sees the moment the first day began for whoever made the plan, as a time. A plan of one day
always has a time.

There is one rule about when: a plan's last day, or its only day, is today or later. So a plan
can be for today at a time that has already gone (the page says it will show as happening now),
and one of several days can have started days ago. With "Several days" chosen, days that have
gone are drawn faint on the calendar but can be tapped as the first day. This is how a challenge
that is already under way is put in, and its earlier days are then open on its scoreboard to
fill in, marked as late. A last day that has gone is not taken, and the page says why. With "One
day" chosen, days that have gone cannot be tapped. Moving the first day leaves the last day
where it was put. Changing a plan that is running starts from the day it really started.

Everywhere a plan is shown, one that lasts several days gives its first and last day ("Fri 4 Dec
to Thu 10 Dec"). "Up next" counts down to it, then counts "Day 3 of 7" while it runs, then says
"Ended". The calendar has it on every day it covers, and Home's "Next:" line says "day 3 of 7".
"We did it!" is the filled button from the last day on, with the quiet "Did it early" before
then. Finishing it earns its points once, however many days it lasted. The reminder two hours
before a plan still goes by its start.

It needs `supabase/updates/034-date-ranges.sql`, which depends on nothing else. It adds
`ideas.planned_until`, a moment on the plan's last day. The app writes the same time of day as
the start (`untilFor`), so the plan covers the same days in any time zone, and only the day it
falls on is read back (`lastDayOf`). The database keeps the two in step: a last day that is not
after the start is dropped, taking the date off takes it off too, and 366 days is the longest.
Without the update a plan of one moment is saved exactly as before, and a longer one is refused
with the name of the missing update (`NO_RANGES` in `src/lib/data.ts`), never saved as something
shorter. A copy of the app from before this shows such a plan on its first day only.

The rules are in `src/lib/plans.ts`, tested in `src/lib/__tests__/plans-test.ts`, and the
database's side in `supabase/tests/date-ranges.test.mjs`.

### The daily board

A plan that lasts several days can keep a board where each person adds something every day. It
is for a challenge between friends, which used to be kept as comments under the idea, each
written its own way. People see it under two names: a "Daily challenge" is what a plan is, and
the "Scoreboard" is the page where it is kept. (The code and the database call both a board.) On
the date page, once "Several days" is chosen, there is a "Daily challenge" switch under the
dates, with a line saying what it does. Switched on, it asks "How is it scored?" and shows the
ways to choose from. Games keep score in different ways, so there are four, each named for what
wins (`DAILY_KINDS` in `src/lib/board.ts`):

- **Check-in.** Did it that day or not: steps, a workout, reading. One tap on a square. Whoever
  has the most days is ahead.
- **Highest score wins.** A number typed each day: Krillion, bowling. The highest total is ahead.
- **Lowest score wins.** A number typed each day: golf strokes, a timed run. Whoever has entered
  the most days is ahead, then the lowest total. Days come first because a day not played has
  no number, and would otherwise be the best score of all.
- **Fewest tries.** How many tries it took, tapped from 1 to 6, or "Didn't get it": Wordle. The
  6 can be changed on the date page, from 2 to 20. The lowest total is ahead, where a miss
  counts as one more than the most tries (7), and so does any day up to today with nothing
  entered, so everyone is compared over the same days.

The board says under its standings how its kind decides who is ahead (`rankWords`). That is only
a guide: the winner is whoever the group names.

The board is a page of its own (`src/app/group/[id]/board.tsx`). The idea's card on the group's
page says where it stands ("Day 3 of 7 · 2 of 4 in today") with "Add today's" for whoever has not
yet, and the idea's own page has the same line above its comments. So does the plan's small card
under "Up next", for whoever has not added today's: the line takes the place of the plan's date
there, and the button is "Add today's", which opens the board ready for today. On the board:

- A grid, a row for each person and a column for each day. A week fits across the page, and a
  longer board slides sideways and opens with today in view.
- Your own squares are the ones you can tap. An empty one adds that day's entry. A filled one
  changes it (a score can have a few words with it), or takes a check-in back.
- **An entry belongs to the day it is for, not the moment it was saved.** Someone who forgot
  Saturday taps Saturday's square on Sunday. The entry is marked as late, with a dot on its
  square, and tapping anyone's square says when it was added and whether its score was changed.
  There is one entry for a person and a day, so saving again replaces it.
- A day that has not come yet cannot be filled in.
- The board takes entries for two days after the plan's last day (`GRACE_DAYS`), and closes then,
  or as soon as the plan is marked as done. A closed board is still there to look back at, from
  "See the board" in "Things we did".
- "How it stands" has whoever is ahead first, by the rule of the board's kind, with each
  person's days, best day and misses. People who are level share a place.
- **Anyone in the group can name the winner, and anyone can name someone else instead** or take
  the name off. The board says who won and who named them. The rest of the group gets a
  notification, unless they have "Nudges" switched off or the group muted.
- Once the last day has gone, "Run it again" starts the next round as a new idea on the same
  list, opened on the date page set to the same length and the same thing each day. Its name
  counts on from a number at its end ("WEEK 1" becomes "WEEK 2", `nextRoundTitle`), and any other
  name gets a 2. The round that ended keeps its board as it ended.

With `supabase/updates/036-board-pushes.sql` the board also tells people, all under the "Nudges"
switch. When someone adds their entry for a day, the others are told, with the score ("Sam added
today's score for Krillion battle: 305"), the first time only and not when it is changed. At 8 in
the evening on each person's own clock, whoever has not added today's entry on a board that is
running is reminded, once. The clock is the time zone their phone gave when notifications were
turned on, and the look is every ten minutes, by pg_cron. Tapping either opens the board with
today's entry ready to add. The same update takes the winner's name off an idea when its date is
taken off, so something put back on its list by "Do it again" starts without last time's winner.
It needs updates 032 and 035, and is tested in `supabase/tests/board-pushes.test.mjs`.

"Lowest score wins" and "Fewest tries" need `supabase/updates/037-board-kinds.sql`, which needs
update 036. It lets `ideas.daily` be 'low' or 'tries' as well as 'tick' and 'score', adds
`ideas.daily_max` (the most tries, 6 when empty) and `check_ins.missed`, and replaces
`save_check_in` with one that takes a miss and checks an entry against its board's kind: a whole
number of tries within the most allowed, or a miss. The notifications say the right thing for
each kind. Every board and entry from before is left as it was. Without the update the two older
kinds work as before, and the two newer ones are refused with the name of the missing update
(`NO_BOARD_KINDS`), never saved as another kind. If update 035 or 036 is ever run again, run 037
again after it: each puts back an older copy of the function that saves an entry. Its tests are
in `supabase/tests/board-kinds.test.mjs`.

There are no streaks. A missed day is an empty square that can still be filled, and nothing
resets. An entry earns no points: the plan earns its points once, when it is marked as done.

It needs `supabase/updates/035-daily-board.sql`, which needs updates 001, 010, 024 and 034, and
016 for entries to reach the other screens at once. It adds `ideas.daily`, the `check_ins` table,
and `ideas.winner` with who named them and when. Entries are only written through two database
functions, `save_check_in` and `remove_check_in`, which hold to the rules above whatever a phone
sends: only the caller's own entry, never a day still to come, never on a closed board. The app
sends today's date as the phone has it, which is how the database tells that a day has come and
whether an entry is late. It believes a date within a day of its own, for phones whose clocks
are ahead or behind. The winner is an ordinary change to the idea, which any member can make,
and the database writes who made it. Someone who leaves a group takes their entries with them.
Without the update nothing else changes: the date page does not ask about each day, and a board
is refused with the name of the missing update (`NO_BOARDS`).

The rules are in `src/lib/board.ts`, tested in `src/lib/__tests__/board-test.ts`, and the
database's side in `supabase/tests/daily-board.test.mjs`.

### The group's page

The design is `docs/REDESIGN-HOME-AND-GROUP-2.md`, sections 3 to 5. The page is put together in
`src/app/group/[id]/index.tsx` from these parts:

- **The cover** across the top, edge to edge and under the clock and battery
  (`src/components/cover-page.tsx`). Back, Invite and Settings are round white buttons on it, with
  the group's name and members under them. The clock and battery are drawn dark over a pale cover
  and light over a dark one. The cover scrolls away with the page. Once it has gone, a small bar
  with the way back, the name and the same buttons stays at the top.
- **Who is in the group.** The members' circles on the cover, and the count beside them, are one
  button. It opens a small card under the circles (`src/components/people-card.tsx`) with
  everyone's circle and name, "you" and "owner" marked, and "+ Add people" after the names, which
  leads to the invite link.
  - A tap or a click opens the card and it stays. A tap anywhere else, the phone's back button or
    the Escape key shuts it, and that tap does nothing else.
  - On a computer, a mouse resting on the circles for half a second opens it too (`HOVER_MS`).
    It stays while the mouse is on the circles or the card, and shuts a quarter of a second after
    the mouse has left both, which is long enough to cross the gap between them. Sliding the
    page shuts it. A click while it is open makes it stay. A finger never counts as a mouse
    resting.
  - The card is never taller than the room under the circles. Past that the names scroll inside
    it, and "+ Add people" stays in view under them.
  - The cover cuts off whatever hangs outside it, so the card is not drawn inside the cover. It
    is drawn over the whole page and placed by measuring where the circles are. `placeCard` in
    `src/lib/people-card.ts` is the rule for where it goes, and has tests.
  - It was checked on the website in headless Chrome, with a finger and with a mouse. It was
    not checked in the Android app.
- **A panel** in the page's colour that rides up over the bottom of the cover and holds the rest.
- **The top of the panel** follows `docs/LAYOUT-GROUP-PAGE.md`, sections 1 and 2. It took the
  place of a white Garden pill on the line where the panel meets the cover, a rank strip three
  lines tall, and a "Calendar" link in the heading of "Coming up". Those were three ways to
  another page, each drawn its own way and in its own place, and a fourth, the map, was a round
  button with no word beside "Ideas".
  - **The rank line** (`RankLine` in `src/components/together.tsx`), one line the full width of
    the page: the rank the group holds, a thin bar that takes the room between, how far it is
    to the next rank by name ("30 to Dabblers"), and a caret. The whole line is one button and
    opens the stamps page, which has the rank, the ladder of ranks and the stamps. It is drawn
    32 tall in a tap area of 44. When there is not room, the words at the right are the ones
    cut short. At the top rank the bar is full and the right reads "Top rank". A group with no
    points yet set up in the database has no rank line: "Things we did" is among the shortcuts.
    A screen reader is told the whole of it, "Rank: Homebodies. 30 points to Dabblers. Opens
    your stamps." The words are `rankLine` in `src/lib/points.ts`, with tests.
  - **The shortcuts** (`src/components/shortcuts.tsx`), one row of chips under the rank line,
    each an icon and a word on the colour of a card: **Garden** (once the group has an idea),
    **Calendar**, **Polls** (once the database has polls), **Map** (once an idea has a place)
    and **Done**, which opens "Things we did" and is read out as that. They are always in that
    order. This row is the one place a person learns what else a group has, so every way in
    looks the same. **Polls** opens the Polls page (see "Polls"). When open polls are waiting
    for this person's vote it has their number after its word, on the accent colour, and a
    screen reader hears "Polls. 2 waiting for your vote." No other chip has a count. Which chips
    a group has, and the count, is `shortcutsFor` in `src/lib/shortcuts.ts`, with tests in
    `src/lib/__tests__/shortcuts-test.ts`. A chip is 40 tall in a tap area of 44. When the
    chips do not all fit, the row slides sideways by the rules of the list tabs (see "Finding,
    making and changing lists"): a fade and a small arrow where there is more, and no
    scrollbar. Its fade is 24 wide where the tabs' is 40: on a phone 360 wide the count on
    **Polls** ends 20 from the right edge, and the wider fade dimmed it. The row reaches both
    edges of the screen, and scrolls away with the page.
  - **The daisy on the cover** leads to the garden, whenever the Garden shortcut is there. Tapped,
    it turns once, for about half a second. Then the screen dives into its yellow middle: the
    daisy grows, turning a little more, until the middle covers everything. The garden is
    opened behind the yellow, which lifts once the garden has been drawn, as the garden's own
    camera comes down from high and far back. While the garden is still loading the screen is
    plain yellow, and after half a second a small white daisy turns on it. If the garden has
    drawn nothing after four seconds the yellow lifts anyway.
    - More taps while it turns or dives start nothing more.
    - People who have asked for less motion get no turn and no dive: the tap opens the garden.
    - A keyboard and a screen reader pass the daisy by. The Garden shortcut under the cover
      leads to the same place and has a name.
    - In a group with no ideas yet, which has no Garden shortcut, the daisy only spins, as it
      always did: a tap while it turns adds a turn.
    - The rules (how long each part takes, how far the daisy grows, where a dive has got to) are
      in `src/lib/daisy-dive.ts`. The dive is drawn by `src/components/daisy-dive.tsx`, which
      sits over the screens in `src/app/_layout.tsx` because it starts on one screen and ends
      on another. The garden says when it has been drawn (`onReady` in
      `src/components/garden-view.tsx`).
    - Its taps are still counted, for a surprise that may come later; nothing reads the count.
- **Up next** (`src/components/up-next.tsx`), which follows `docs/LAYOUT-GROUP-PAGE.md`, section
  3. One small card for everything that is under way: each plan, each idea without a date that
  the group is finding a day for, and each open poll. It took the place of "Coming up", which
  showed every plan as its whole card, and of the "Polls" row under it, which showed every open
  poll as its whole card: one plan was taller than everything above it put together, and the
  first idea started below the bottom bar. On a phone 390 wide and 844 tall, with one plan, the
  first idea's card started 800 from the top of the screen, and with one plan and one open poll
  1088. It now starts at 522 either way, which is above the bottom bar: the bar starts at 774.
  That was the check the layout was held to: with one plan and one open poll, the top of the
  first idea is on the first screen. It was measured on the website in headless Chrome, in
  light and in dark mode. It was not measured in the Android app.
  - **The heading** says "Up next" and how many cards there are. With no cards there is nothing
    here, not even the heading.
  - **A card** is 68 tall. At its left a box 44 square: a plan's day, the day of the week over
    the date, or an icon for anything else. Then the name on one line, and under it one line that
    says what it is and where it stands: "Plan · 7 PM · in 9 days", "Plan · to Thu 10 Dec · Day 3
    of 7" for a plan that lasts several days, "Finding a day · 2 of 5 answered", "Poll · 3 of 5
    voted", and "Poll · 3 of 5 voted · you voted" once the person has. A poll's name is its
    question. A plan's line
    leaves out the day the box already shows, and a screen reader, which has no box, hears the
    date in full. At the right is a button when the card is waiting on the person looking, and a
    small arrow when it is not. The outline says the kind: the button colour for a plan, the
    accent colour for a poll, a faint line for the rest.
  - **The buttons.** "Vote" on a poll the person has not voted in. "We did it!" on a plan whose
    time has come. "Add today's" on a plan with a
    daily board, for whoever has not added today's entry. That comes before "We did it!" when
    both are true, because marking the plan as done closes its board. "Add days" on an idea the
    group is finding a day for, for whoever has not answered. It is "Add your days" on the
    idea's own card, and shorter here so the line beside it is not cut off. A button is 36 tall in
    a tap area the height of the card.
  - **The order** is `upNext` in `src/lib/up-next.ts`, with what each card says, and tests in
    `src/lib/__tests__/up-next-test.ts`. First the cards with a button: polls to vote in, plans
    whose time has come, daily challenges, ideas to add days for. Then the other plans, soonest
    first. Then the ideas the person has added their days for, and last the polls they have voted
    in, newest first.
  - **One card** is as wide as the page. **More than one** go in a row that slides sideways
    (`ComingUpRow` in `src/components/coming-up.tsx`, the row the plans' whole cards were in),
    each a little narrower than the page so the next one shows at the edge.
  - **A tap on a button** does that one thing. "Add today's" opens the board ready for today, and
    "Add days" the page for the days. "We did it!" opens the plan's sheet with the question
    already asked.
  - **A tap anywhere else on a plan's card** opens the plan's whole card on a sheet over the page.
    It is the idea's own card (`IdeaCard` with `comingUp`), as "Coming up" showed it, so nothing
    a plan could do there is lost: the votes, "Did it early" or "We did it!", "Change date", the
    comments and the "..." menu. It is marked as a plan in three ways: an outline in the button
    colour round the whole card, the faint flowers behind everything below the picture, and the
    date. The day is in a box at the foot of the picture with the name beside it, "Did it early"
    (or "We did it!") is where "Plan it" was, and a line under the votes says when the plan is
    and how long there is to go, with "Change date" at its right. Where that line runs out of
    room, how long there is to go is left out. A plan without a picture has its list's colour and
    icon where the picture would be, the same shape (`ListBanner` in
    `src/components/list-tile.tsx`), so every plan's card is built the same way.
  - **The sheet** is the app's ordinary one (`Sheet` in `src/components/sheet.tsx`) with `page`
    set: the panel is the colour of the page, so the card looks as it did on the page, and what
    it holds scrolls on a screen too short for it. A tap on the dimmed page, the back button or
    the Escape key puts it away. It stays open under whatever the card opens: the page for the
    date, the comments, the board, the map. Coming back finds the plan again. The card's menu
    and the question "Delete" asks open over it. A sheet or a dialog used to answer the back
    button and the Escape key whether or not anything was open over it, which would have shut
    two at one press, and a sheet left open under another page would have taken that page's back
    button. Now only the one on top answers, and only while its own screen is the one in view
    (`useTopLayer` in `src/components/layers.ts`). The sheet goes when its plan does: marked as
    done, its date taken off, the idea deleted.
  - **A tap anywhere else on a finding-a-day card** opens the page for the days.
  - **A tap anywhere on a poll's card**, its "Vote" button included, opens the poll. The poll's
    whole card, with the options' pictures and its "..." menu, is on the Polls page.

  An idea with a date is shown once, here, and not among the ideas further down. A plan still
  counts on its list's tab, and "Up next" shows every plan whichever tab is
  picked. A list whose ideas all have dates says so under its tab. Search finds a plan as well,
  on a card among what it found, since by then "Up next" may be off the top of the screen.
  "Finding a day" also stays on the idea's own card further down. The small card is a second way
  in, at the top.

  It was checked on the website in headless Chrome, in both modes, at 390, 360 and 1280 wide,
  with a finger and with a mouse. It was not checked in the Android app.
- **The "Ideas" heading** (`src/components/ideas-heading.tsx`): "Ideas" at the left, and at the
  right a small round button for search, once the group has enough ideas to lose one among
  them. The search button turns the
  whole row into the search box, with the keyboard up and "Cancel" at its right. "Cancel" empties
  the box and brings the heading back, and so does leaving the box with nothing typed in it.
  After search is the switch between big cards and small rows (see "Big cards or small rows"
  below), once the group has an idea.
- **The row of lists** (see below).
- **The ideas** (`src/components/idea-card.tsx`). An idea with a picture gets a picture card: the
  picture across the top, the name in white over its darkened foot, and small labels for its list,
  its date and "Everyone's in". The list's label is the one meant to be seen first: its icon and
  name on the list's own colour, with a white edge so it stands off any picture, a little bigger
  than the others (`ListBadge` in `src/components/list-tile.tsx`). It is the same colour and
  icon as the square on a card without a picture. The picture is always twice as wide as it is tall. An idea with no
  picture, or one that will not load, gets a compact card with its list's icon. Both end the same
  way: the votes with "Plan it" at the right, then a row that shows the newest comment.
  Tapping a card anywhere that is not a button of its own opens the idea's page
  (`src/app/group/[id]/comments.tsx`): its picture, name, note, link and date, then its comments,
  with the box to add one at the bottom. A picture that came with a link opens the link instead.
  Sharing and editing are behind the "..." button, which opens a sheet. The idea's page has
  "Edit" beside the idea's name as well, which opens the same form. Saving there comes back to
  the idea's page, and deleting the idea there goes on back to the group.
- **Big cards or small rows** (`src/components/idea-row.tsx`), which follows
  `docs/LAYOUT-GROUP-PAGE.md`, section 7. A switch at the right of the "Ideas" heading shows the
  ideas one of two ways: big cards, which are the cards above and how the page starts, or small
  rows. A row is 72 tall, so about seven fit on a screen where one card did.
  - **The switch** is one pill with two halves, an icon in each, and the chosen half filled in
    the button colour. It is drawn 36 tall, as tall as the search button's circle, and each half
    is a tap target 44 by 44. A screen reader hears "How ideas are shown", then "Big cards" and
    "Small rows", and which is chosen. It is there once the group has an idea, and steps aside
    while the search box is open.
  - **The choice is kept on the device**, like light and dark mode, and not on the account
    (`src/lib/idea-view-state.ts`). It is one choice for every group. A phone takes a moment to
    say what was saved, and the page waits for it, so it does not draw cards and then turn them
    into rows.
  - **A row** starts with the idea's picture, or its list's square when it has none, 56 by 56.
    Then its name on one line, cut short when it is long. Under the name is one line: its list
    and who added it ("Barcelona · stef"), then a small comment mark and the number of comments
    when there are any. A screen reader hears all of it: "Flamenco in Triana. Seville, added by
    Syrnik. 5 comments. Opens the idea."
  - **At the right of a row** is one thing to tap. Which one is `rowControl` in
    `src/lib/idea-view.ts`:
    - "I'm in" with its count, on a list that gives dates. It is drawn 36 tall in a tap area as
      tall as the row.
    - Thumbs up and down, on a list that only keeps things.
    - A tick, on a checklist: an empty circle marks the idea as done, and the filled one takes
      the mark off. A row that is done has the green edge its card has, a tick where its
      picture was, and who marked it in its line ("Camping kit · Done by Maya").
  - **A tap anywhere else on a row** brings up the idea's whole card on a sheet over the page, as
    a plan's small card does under "Up next". It is the same card (`IdeaCard`), so "Eh", the
    emoji, "Plan it", the comments and the "..." menu are all there, and nothing a card does is
    lost. The spec has a tap open the idea's own page and says the votes are on it. They are
    not: that page has the picture, the note, the link, the place and the comments. So the card
    comes up, and the comments row on it still opens the idea's page. The sheet stays open under
    whatever the card opens, and goes when its row does: the idea given a date, which moves it
    up to "Up next", or removed.
  - **What a search finds** is shown the same way as the rest. **The practice rounds** draw big
    cards whatever the choice.
  - The words and the rules are in `src/lib/idea-view.ts`, with tests in
    `src/lib/__tests__/idea-view-test.ts`.
  - It was checked on the website in headless Chrome, in both modes, at 390, 360, 320 and 1280
    wide. It was not checked in the Android app.
- **The bottom bar** (`src/components/group-foot.tsx`): "Help us pick" and "Add an idea" on the
  band of flowers. "Add an idea" is one tap, as it was. Each button starts as wide as its own
  words need, and what is left of the row is shared out, two parts in three to "Add an idea".
  A plain share of the row gave "Help us pick", which is longer than the "Pick for us" it took
  the place of, 2 dots too few on a phone 360 wide, and its words broke onto two lines. The
  room at each end of a button's words is 12 here, where a button usually has 20, so both are
  on one line on a phone 320 wide as well. The practice poll draws the same two buttons.
- **Help us pick** (`src/components/help-pick.tsx`), which follows `docs/LAYOUT-GROUP-PAGE.md`,
  section 4. A group that cannot decide has three ways out, and they were in three places. The
  button opens the app's ordinary sheet with them side by side, as large rows: a picture, a
  name, one line, an arrow.
  - **Surprise us**: "One idea, picked by chance from the ones everyone is in on." It opens the
    "Pick for us" page, which works as it did. Always there.
  - **Ask everyone**: "Start a poll. Everyone votes on a few options." It opens the New poll
    page, with the list that is showing as the one the winner goes on. There once the database
    has polls.
  - **Find a day**: "See when everyone is free for an idea." The sheet turns into **Which
    idea?**: the ideas with no date on a list that gives dates, the ones the group is already
    finding a day for first and then newest first. Each has its picture, its name, and under
    it its list or how far the asking has got ("Finding a day · 2 of 5 answered", the words of
    its card under "Up next"). Ideas on a muted list are left out, as they are under "Up next".
    The list scrolls when it is long. A tap on an idea opens the find-a-day page for it, and
    "Back" brings the three rows back. The row is there when the group has two or more people,
    there is such an idea, and the database keeps the days people are free.

  The sheet is put away before the page opens, so coming back finds the group's page. Escape,
  the phone's back button and a tap outside put it away too. The line under a name is two lines
  on most phones and takes more on a narrow one, where the row grows, so no words are cut. On
  a screen too short for the three rows they scroll. With only "Surprise us" to list,
  there is nothing to choose between: the button keeps its old name, **Pick for us**, and opens
  that page itself. The garden's own "Pick for us" button is as it was. Which rows show, what
  they say, what the button says and the list of ideas are in `src/lib/help-pick.ts`, with
  tests in `src/lib/__tests__/help-pick-test.ts`.

### Finding, making and changing lists

The group's page shows its lists as one row of tabs that slides sideways
(`src/components/list-strip.tsx`), so the row stays one line tall however many lists there are.
Each tab says how many ideas its list holds. A round button at the start of the row, which
stays put while the tabs slide past it, opens a page of every list (`src/app/group/[id]/lists.tsx`): one under
the other in order of name, each with its icon and how many ideas it holds, and from eight lists
up a box to type part of a name in. Tapping a list there shuts the page and shows that list, and
the row of tabs moves to bring its tab into view.

A row that slides has to say so, or a tab cut off at its edge only looks broken. Wherever there
are more tabs out of view, at the left, the right or both, the tabs fade into the page there and
a small arrow points that way. At an end of the row that side has neither, so the row starts
with nothing at the left. The rule is `moreEachWay` in `src/lib/sideways.ts`. The fade, the
arrow and what moves the row are in `src/components/sideways-row.tsx`, which the shortcuts at
the top of the page use as well.

How the row is moved depends on what it is moved with. There is no scrollbar under it for
either. With a finger (the phone app, and the website on a phone or a tablet) the arrows only
point. With a mouse an arrow can be clicked to move the row along, and the wheel slides the row,
since a wheel only turns up and down. The website decides which with one media query,
`FINGER_QUERY` in `src/lib/sideways.ts`: a finger is the main way of pointing, or nothing can
hover, or the screen can be touched and the page is no wider than 640 dots. The third is for
phones with a pen, which say the pen is a mouse. The row of small cards under "Up next" goes by
the same query, and does keep a scrollbar for a mouse, which has no arrows there.

A list's own menu is on its tab, so it takes no room on the page. The tab of the list on show
has three small dots and opens the menu when tapped again. Holding a finger on any list's tab
opens that list's menu without switching to it. The menu has "Edit list" and "Remove list".
"Newest" is not a list and has no menu. Holding is a shortcut and never the only way: the dots
are there for everyone who does not think to hold.

"Edit list" opens a page of its own (`src/app/group/[id]/edit-list.tsx`): the page that makes a
list, filled in, with the name, the kind and the look saved by one button, and "Remove this
list" at its foot. The list names in the group's settings open the same page, so there is one
place a list is changed. A list with ideas on it is never removed: the group's page says so
before trying, and the page for the list says so if the database refuses.

The last tab in the row is dashed and says "+ Add a list". It and "New list", at the bottom of
the page of every list, open a page of their own
(`src/app/group/[id]/new-list.tsx`) with the name, the kind and
the look, an X to shut it and "Add list" pinned at the bottom. Both pages tell the group page which
list to show by leaving word in `openList` (`src/lib/data.ts`), which the group page reads when it
comes back into view. No form opens the keyboard by itself, so the whole form is seen first.

"Which list?" on the forms for an idea (`ListChooser` in `src/components/list-chooser.tsx`) is a
row of chips for up to six lists. With more, the form shows only the chosen list, and tapping it
opens every list in order of name, with the same box to find one by name.

### Muting a list

A group can keep a list that only some of its people care about: a trip has a list for each
city, and not everyone is going to every city. Whoever is not going can mute that list, for
themselves only. Nobody else is affected, and nobody else can see who has muted what.

For that person a muted list's ideas stay out of "Newest" and out of "Up next", "Pick for us"
leaves them out of "Any list", and the list sends them no notifications. The garden, the
calendar and the group's card on Home are the group's own and still show everything.

A muted list is never out of reach. It keeps its tab, after the lists the person follows,
fainter and with a bell with a line through it where the count was. Opening it shows its ideas
and its plans as usual, under a note that says it is muted, with "Unmute". At the foot of
"Newest" one line says how much is being left out ("3 ideas in Barcelona are not shown here. You
muted that list."), and a search on "Newest" says when what it looked for is on a muted list.

There are two places to mute, both on the list itself, so the group's page has no new button:

- **The list's menu** (the dots on its tab, or holding the tab) starts with "Mute for me", or
  "Unmute", with a line under it that says what that does.
- **The page of every list** has a bell at the end of each row. Tapping it mutes the list where
  it stands. Muted lists go last, under "Muted for you".

It is kept in the database, not on the device (`supabase/updates/038-list-mutes.sql`, table
`list_mutes`). Everyone who uses the app is a person in the database, a guest as much as an
account, so it works for someone who only ever opens the same link on the same phone, follows an
account from device to device, and comes along when a guest signs in to an account. A person
can read their own mutes and nobody else's, and only `set_list_muted` writes them. Leaving a
group forgets what was muted there.

The update re-issues five database functions, each the same as before with one addition: the
function that sends every notification (from update 032), the three older notifications that do
not name their idea (a reaction to your idea and the reminder of a plan from update 001, the
nudge from update 024), and the one that moves a guest into an account (from update 008). If
update 001, 008, 024 or 032 is ever run again, run 038 again after it. Its tests are in
`supabase/tests/list-mutes.test.mjs`.

Without the update the app works as before: every list is followed and nothing offers to mute
one. The rules the screens share are in `src/lib/list-mutes.ts`, the bell and the note are
`src/components/list-mute.tsx`, and muting from the group's page answers at once and saves
behind that (`muteList` in `src/app/group/[id]/index.tsx`).

### Reactions on comments

On an idea's page (`src/app/group/[id]/comments.tsx`), a comment can be reacted to with an emoji.

- **The small face with a plus** opens the emoji. It is a pill that hangs off the bottom left
  corner of every comment, half on it and half below, on phones and on computers.
- **Press and hold a comment** with a finger to do the same. It takes a quarter of a second
  (`HOLD_MS`), which is longer than a tap and shorter than a phone's own press and hold.
- **Tap a comment twice, quickly,** with a finger to leave a heart (`DOUBLE_TAP_EMOJI`, and
  `DOUBLE_TAP_MS` for how quickly). It changes another reaction of yours to a heart, and never
  takes a heart away.
- **A person has one reaction to a comment at a time.** Tapping another emoji changes it, and
  tapping the same one again takes it away. You can react to your own comment.
- **A comment's reactions are gathered in a pill at its bottom right corner**: the three emoji
  used most, each overlapping the last, then how many people reacted. The number is in the link
  colour when you are one of them. Tapping it lists who reacted and with what, and yours can be
  taken away from there.
- The emoji offered are the ones under "+ emoji" on an idea, with a thumbs up, a heart, a laugh,
  a wow and a tear first (`COMMENT_REACTIONS` in `src/lib/theme.ts`). There is no thumbs down.
- Reactions show for everyone looking at the comments as they happen (see "Live updates").
  With update 031 the person who wrote the comment is sent a notification about one (see "Push
  notifications"). Before it, nobody is.

It needs `supabase/updates/026-comment-reactions.sql`, which needs update 003 (comments) first.
Without it the comments still open, with no reactions on them, and trying to react says which
update is missing. The rules are in `src/lib/comment-reactions.ts` and what is drawn is in
`src/components/comment-reactions.tsx`.

Holding and tapping twice are for a finger: the phone app, and a browser on a phone or a tablet.
With a mouse they are left alone, so that a comment's words can be selected and copied, and the
small face is the way to react.

Three things about a phone's browser, where the same finger also means something to the browser:

- The words of a comment cannot be selected, because holding a finger on them is for reacting.
- The browser has its own, slower, press and hold, which selects the word under the finger and
  offers to copy or look it up. By then the emoji have come up under the finger, so it used to
  select a word of their heading. From the hold until the finger lifts, `afterHold` makes nothing
  on the page selectable and turns the browser's menu down.
- Lifting the finger is followed by a click on whatever is under it by then, which would shut the
  emoji that had just opened. `afterHold` lets that one click go by.

The room the two pills hang into is part of the comment (it is padding, not a gap), because an
Android phone does not pass on a tap that lands outside the box a button is in.

A guest who moves to an account keeps their comments but not their reactions to other people's
comments.

### A new comment slides into view

On an idea's page the comments run oldest first, so a new one lands at the bottom, which on a
long conversation is off the screen. When a comment arrives, your own or someone else's while you
are looking, the page slides down to it (`slideToEnd` on `Screen` in `src/components/ui.tsx`).
What counts as an arrival is `arrived` in `src/lib/comments.ts`: a comment that was not there at
the last look. The page still opens at the top, on the idea, and a comment being changed or
deleted moves nothing. People who have asked their device for less motion are taken there
without the slide.

### Changing or deleting your own comment

On an idea's page, each of your own comments has a small pencil beside the face for reacting
(`EditCommentPill` in `src/components/comment-editor.tsx`). Other people's comments have none.

- **The pencil opens the comment** on a sheet (`CommentEditor`): its words in a box, "Save", and
  "Delete comment". The keyboard does not come up until the box is tapped.
- **"Save"** is there to press once the words are different and not empty. The words are trimmed,
  and 500 characters is still the most.
- **A comment whose words were changed says "edited" under them**, small and grey, for everyone
  who reads it. It says so from the first change on, and saving the same words changes nothing.
- **"Delete comment" asks once more**, on the same sheet, before it does: the comment goes for
  everyone, with the reactions to it. This took the place of the "Remove" that used to sit on
  the comment and deleted it at one tap.
- The comment keeps its reactions, its place in the conversation and the time it was written.
- Nobody is sent a notification about a changed comment. People with the comments open see the
  new words as they are saved (see "Live updates").
- The newest comment shown on an idea's card on the group's page has the new words, without the
  word "edited".

Changing needs `supabase/updates/028-edit-comment.sql`, which needs update 003 (comments).
Without it the comments open as before, and "Save" says that changing a comment is not set up
yet. Deleting needs nothing new. In the database a comment can only be changed through the
function `edit_comment`, by whoever wrote it while they are still in the group, and only its
words: there is still no rule that lets anyone update the comments table. The helper is
`editComment` in `src/lib/comments.ts`. An older copy of the app, from before 26 November 2026,
shows the new words without "edited" and still has "Remove".

A sheet (`src/components/sheet.tsx`) now rides above the keyboard, because this one has a box to
type in. That also holds for every other sheet opened while the keyboard is up, such as the emoji
for a comment.

### Reaction emoji

The emoji under "+ emoji" are drawn from pictures kept in the app (`assets/emoji`, one 72 by 72
PNG for each), so a reaction looks the same on every phone and in every browser. Left to the
device, Apple, Google, Samsung and Windows each draw their own. The pictures are Google's Noto
Emoji, used under the Apache licence, which is kept beside them in `assets/emoji/LICENSE`.
`src/lib/emoji-pictures.ts` maps each emoji to its picture and `src/components/emoji.tsx` shows
one. The emoji itself is still what is stored and what a notification says. To offer a new one,
add it to `MORE_REACTIONS` in `src/lib/theme.ts` and add its picture: a test fails if one is
missing. The thumbs up and the tear offered on a comment have pictures from the same set.

On a list that is just a list, the thumbs, the emoji people have used and the icon that adds one
all sit on the one line with the comment, share and edit icons. They run on to a second line only
when there are more than fit.

### Big groups: loading, long lists and search

Three things keep a group with hundreds of ideas working.

- **Loading all of it.** Supabase gives back at most 1,000 rows for one request and says nothing
  when it stops there. Five people voting on 250 ideas is already 1,250 reactions. So ideas,
  reactions, comments, done things and do-again answers are read a page at a time until the
  count the database gives has arrived (`everyRow` in `src/lib/every-row.ts`). A small group
  still makes one request for each. Anything new that can grow past 1,000 rows should be read the
  same way, in an order no two rows share.
- **"Show more".** The group's page and "Things we did" draw 25 cards, then a "Show more" button
  that adds 25. Everything is already loaded, so the button asks the database for nothing.
- **Search.** Once a group has six ideas the "Ideas" heading on its page has a search button,
  which opens the search box in the heading's place. It looks through names,
  notes, links, tags and list names as each letter is typed (`src/lib/search.ts`), in the list
  that is picked, or in every list on "Newest". It asks the database for nothing either. Ideas
  that are done are not searched.

  On a phone, tapping the box first slides it up to just under the top of the page, and only then
  brings the keyboard (`bringUp` in `src/components/ui.tsx`, `slideToTop` in
  `src/lib/text-boxes.ts`). What is found then has all the room between the box and the
  keyboard, and the page is not sliding while the keyboard is on its way up. Dragging the page
  puts the keyboard away, but not in the first moments after the tap (`dragHidesKeyboard`).

  On the website the page never puts the keyboard away itself. It used to be told to "on drag",
  which on the web means on any movement of the page at all. A phone's browser moves the page
  to bring a tapped box above its keyboard, so the first tap on the box moved the page and lost
  the keyboard, and a search that found little, which shortens the page, took the box away
  mid-word.

### Live updates

When someone changes something in a group, the others looking at that group see it without
refreshing. The group's page listens on a channel of Supabase's Realtime for a "something
changed" signal and loads the group again when one arrives. The signal carries no data, so who
may read what is still decided by the usual loading.

The database sends the signal as part of saving any change to the group
(`supabase/updates/016-live-updates.sql`), so it does not depend on the phone that made the
change. Signals that arrive together are answered with one load (`src/lib/live.ts`).

The garden opens on top of the group's page and listens to the same channel. Supabase hands out one
channel for each name, so the two screens share it through `listenToGroup` in `src/lib/live.ts`,
which closes the channel only when the last of them has gone. A screen that makes a change tells
the other one directly. An idea's comments have a channel of their own (`listenToIdea`).

A phone or a browser tab stops listening while it is in the background, so the group is also
loaded again when the person comes back to it, and every 20 seconds while it is open. If
Realtime is turned off or unreachable, nothing breaks: changes still save, and the 20 seconds
is the fallback.

#### Signals for members only

`supabase/updates/045-private-live-updates.sql` moves the signals to members-only channels. Run
it after updates 016 and 026.

- **Who may listen.** Realtime asks the database before it lets anyone onto a channel, through
  a rule on its own table (`realtime.messages`). The rule says yes to a signed-in person for
  `group:` and a group they are in, and for `idea:` and an idea in a group they are in
  (`may_hear`). Anything else is a no.
- **Who may send.** Only the database. No rule lets a person send, so on these channels the app
  sends no signals of its own.
- **How the app knows.** Before it opens a channel the app asks `may_hear`. If the database has
  no such thing, the update has not been run, and the app uses the open channel as it did
  before. After one yes it does not ask again until it is next started.
- **Without the update** the channels are open ones. Anyone who has a group's id can listen for
  its signal, which carries nothing, and can send one, which makes members' phones load the
  group again. The phone that made a change sends a signal too, next to the database's.
  Realtime must allow public access (Supabase dashboard, Realtime, Settings).

To move over:

1. Publish the website and the app. This build asks before it listens, and works the same as
   before until step 2.
2. Run update 045. It ends with one row, which should read "Live updates now go to members
   only."
3. Check it for real: sign in as two members of one group, on two phones or a phone and a
   browser, and change something on one. It should show on the other within a second or two,
   well before the 20 seconds.
4. Once the phones have the new build, turn off "Allow public access" under Realtime, Settings
   in the Supabase dashboard. From then on no open channel can be opened at all.

A phone on an older build keeps listening on the open channel, where the database no longer
sends after step 2. It is left with the 20-second reload until it is updated.

If update 016 or 026 is ever run again, run update 045 again after it. They put the open signal
back.

Realtime checks the rule when a channel is opened and when a sign-in is renewed, which happens
within the hour. Until then a person who has left a group, or been removed from it, can go on
hearing that something changed. The signal carries nothing, and the database stops showing them
the group at once, as it always has.

The database's side is tested in `supabase/tests/private-live-updates.test.mjs`, against a
stand-in for Realtime. The tests cannot reach the real Realtime, which is what step 3 is for.

### Inviting people

Making a group has two steps: name it, then invite people. The second step is the Invite
screen with one big button, which hands the invite link to the phone's share sheet (or copies
it, in a browser without one), and a small "Invite later, go to the group". Its words say what
happens when a friend taps the link, and that inviting can wait. While a group has only one person
in it, its page shows a card saying so with an "Invite" button. The screen for sharing an idea
as a picture says that a picture cannot let anyone join, and links to the Invite screen.

### Pick for us

For when the group is free and cannot decide. It is "Surprise us" on the "Help us pick" sheet at
the foot of a group's page, and the button itself, under its own name, in a group with no other
way to decide (see "Help us pick" under the group's page). The page asks how much time
there is, staying in or going out, and which list, then picks one idea by chance from those
everyone is in on that have no date yet. It can also take in ideas still waiting on someone, but
never one somebody said "Eh" to. "Any list" leaves out the lists the person picking has muted
(see "Muting a list"). The rules are in `src/lib/pick.ts`.

An idea can carry two optional tags, set when adding or editing it: how long it takes and
staying in or going out. An idea without a tag is never left out because of it. The tags need
`supabase/updates/014-idea-tags.sql`; without it the screen still works, on every idea, and
tags chosen on the forms are simply not kept.

### Finding a day

For when no day is the obvious one. Settling on a date used to mean asking round: "does Saturday
work for you? No? What about Sunday?". Now one person asks everyone at once, in one place.

- **Asking.** The page that picks a date ("Plan it" on an idea) has a card, "Not sure when?",
  with a "Find a day" button. It opens a page for that idea. The person says when they could do
  it and taps "Ask the group". Everyone else gets a notification that opens the same page. A
  group of one has nobody to ask, so the card is not there.
- **My times: a day at a time.** A strip shows one week, with arrows to the weeks after it. Tap
  a day and that day is drawn under the strip, hour by hour, the way a calendar app draws a day.
  It starts at 7 AM, with "Show the hours before 7 AM" for the rest.
  - Tap an hour to add a block of two hours there.
  - Each block has a handle at its top and at its bottom. Drag one and the block starts or ends
    at another time, in half hours. A block is never shorter than an hour, an end stops at the
    block beside it, and two blocks that touch become one.
  - A day takes as many blocks as it needs: 1 PM to 3 PM and 6 PM to 10 PM, say.
  - Tap a block for a panel with buttons that move each end half an hour, and "Remove this
    time". They do what the handles do, for a screen reader, a keyboard, and anyone who would
    rather tap.
  - "All day" is one switch.
  Only a finger put down on a handle moves a block. Anywhere else on the day a finger slides the
  page as usual, so a day taller than the screen can still be read through.
- **Copy to other days.** Under the day is a button that opens a month calendar: choose the days
  that are the same and the day's times are put on all of them. Tap a day to choose it and again
  to let it go, tap a letter for every one of that day in the month, or rest a finger on a day
  for a moment and slide across the others (with a mouse, hold the button down and drag). A drag
  that starts on a day that is not chosen chooses what it crosses, and one that starts on a
  chosen day lets go of what it crosses. A day that had times already gets the new ones in their
  place.
- **What you have marked** is read back under the day, with days that share the same times
  gathered and days in a row said as one ("Sat 13 Jun to Tue 16 Jun"). A line goes to its first
  day. "Save my times" saves. Saving with nothing marked is an answer too: it says "I looked,
  and I am free on none of the days".
- **Everyone: the picture of what the group said.** Once the group has been asked, a switch at
  the top goes between "My times" and "Everyone". "Everyone" has who has answered and who is
  still waited for, and a month in which each day is shaded by how many people are free together
  on it: the more people, the deeper the colour, and the whole button colour only on a day
  everyone can make. Free together means at the same time, for an hour at least: someone free in
  the morning and someone free in the evening are not counted together. The number of people is
  under each day's number, so the shade is not the only thing that says it, and a ring marks
  your own days. Tap a day for the hours people share on it, a strip of the day shaded the same
  way, and buttons to pick it or to go and change your own times for it. Under the month are the
  days most people can make, three at first.
- **While answering, the others are in view.** Beside the blocks on "My times" is a narrow strip
  shaded where the others are free that day, with how many. The days of the week strip are
  shaded like the month is.
- **Picking.** "Pick this day" goes on to the page that picks a date, with the day already
  chosen and the time set to one the people who are free can make: 7 PM when that suits them,
  and otherwise when they are first free. While the group is asking, that page's own calendar is
  shaded the same way, and it says when the people free on the chosen day can make it. Anyone in
  the group can pick, as anyone can plan.
- **While it goes on**, the idea's card on the group's page says "Finding a day" and how many
  have answered, with "Add your days" for someone who has not, and "See the days" otherwise.
  The idea also has a small card under "Up next" at the top of the page, which says the same
  and opens the same page (see "The group's page").
- **When it ends.** Saving a date for the idea ends the asking, and so does marking the idea as
  done, or anyone tapping "Stop asking" (it asks to be sure first). The times everyone marked
  are removed with it. When it was a date, the people who took part are told which day, in their
  own time zone.

A day is a calendar day and a time is the time on the clock that day, as minutes after midnight.
Neither has a time zone: they mean the same day and the same time on the clock for everyone, the
way an invitation does, which suits friends who meet in one place. A day ends at midnight, so
"until 1 AM" cannot be said. Days that have passed cannot be chosen and are left out when
saving. Someone who leaves the group takes their times with them.

How it came to be shaped like this. The first version marked whole days on a month, which left
no way to say "only the evening". The second chose a time of day first and then tapped days for
it: one drag could not both mark and clear, and only one set of times of one's own could be in
hand at once, so it was dropped. This one is the day view of a calendar app, which most people
already know how to use: the day is the thing on the screen, and its times are blocks to add and
drag. What a day-at-a-time page costs is repeating a day, which "Copy to other days" is for.

It needs `supabase/updates/032-find-a-day.sql`, which needs updates 001, 003, 010 and 024, and
016 for other people's times to show up straight away (without it, within 20 seconds). Without
update 032 nothing breaks: the group loads as before and the card that offers to find a day is
simply not there. A database that ran an earlier draft of update 032 needs the file run again:
until then the page either is not offered (the first draft, which kept no times) or says on
saving that the update is missing (the second, whose function kept one stretch for a day and
would have dropped the rest without a word, so the app calls a function by another name).
Everything saved under a draft is kept. One thing is not carried over: a guest's times are not
moved when they sign in to an account they already had, so they would mark them again.

The rules are in `src/lib/free-days.ts` (a day's blocks and how they are added, dragged and
joined; who is free together when; the best days; how deep each shade is). The week strip and
the day are `src/components/day-timeline.tsx`, the buttons for a block and the strip of a day's
hours are `src/components/time-range.tsx`, and the month is `src/components/month-grid.tsx`, the
same one the group's calendar and the date page use. While a finger is on a block's handle, or
slides over the days of the copy calendar, the phone apps ask the page to hold still
(`HoldStillContext` in `src/components/ui.tsx`); in a browser the handle and the calendar do
that themselves. The shades are the theme's button colour laid over the card, so they follow
light and dark mode, and `src/lib/__tests__/free-days-test.ts` checks that a day's number can be
read on every one of them. The database's side is tested in `supabase/tests/find-a-day.test.mjs`.

### Polls

For when a group has to choose one thing out of many. A group planning a trip has a "Barcelona"
list of fifteen things to do, and twenty-five places to stay to choose between. Those
twenty-five must not flood the list, and the one that wins should end up on it. So the group
puts them to a vote: everyone picks a first choice, and a second if the poll asks for two.

The whole of it comes down to five lines:

1. A poll is a question, a set of options, and each person's vote.
2. **Every option is an idea**, with its own page, picture, link, note and comments.
3. **While an idea is an option in an open poll, the poll holds it.** It shows in the poll and
   nowhere else: not under "Ideas", not in the counts on the tabs, not in search, "Pick for us",
   the garden or the map.
4. **When the poll is closed, the winner goes on a list** as an ordinary idea, marked "Group
   pick".
5. The rest go where they came from, and nobody is asked. An option that was **made for the
   poll** stays with the closed poll, off every list, until someone puts it on one. An idea that
   was **borrowed from a list** goes back to its own list.

It is the rule the app already has for plans: an idea with a date is shown once, under "Coming
up", and not among the ideas further down. There are no lists inside lists and no setting that
hides things.

On screen, "vote" belongs to polls. In the database and the code, what a person chose in a poll
are their picks.

**An idea that a poll holds.** One place decides what is listed, counted and searched:
`fetchGroup` in `src/lib/data.ts` keeps the held ideas apart from the rest (`held` beside
`ideas`), so no screen has to remember to leave them out. A held idea's own page still opens,
from the poll. It says "An option in the poll: Where do we stay?" at the top, which goes to the
poll, and everything else about it works: comments, the link, the picture, the note, the place
and "Edit". Its list cannot be changed while it is held. It has no "I'm in", no "Eh" and no "Plan
it": those are on an idea's card on a list, and it gets them when it lands on one. Once its poll
is closed and it did not win, its page has "Put on a list", which asks which list and makes it
an ordinary idea.

An idea is in one open poll at a time. An idea with a date, one that is done or ticked off, and
one the group is finding a day for cannot go in a poll, and an idea a poll holds cannot be given
a date or marked as done. A list with held ideas on it cannot be removed, and neither can the
list an open poll puts its winner on. The message says a poll is why.

**The database decides.** It needs `supabase/updates/042-polls.sql`, which needs update 041 and
everything before it, and 016 for a vote to show on other people's screens as it is saved
(without it, within 20 seconds). The app never writes the poll tables. Each thing a person can
do is one database function that takes the person from who is signed in and checks they are in
the group: `start_poll`, `add_poll_options`, `remove_poll_option`, `rename_poll`,
`save_poll_picks`, `clear_poll_picks`, `close_poll`, `reopen_poll`, `delete_poll`,
`release_poll_option` and `nudge_poll`. Starting a poll makes the poll, its new ideas and its
borrowed ones in one call, and closing one names the winner, lets the borrowed ideas go and
tells the group in one call, so neither can be half done. The app's side of each is one function
in `src/lib/poll-data.ts`.

- **Who can see what people chose.** Before someone has voted they can see who has voted and who
  has not, and not what anyone chose. After they vote, and for everyone once the poll is closed,
  every vote is on show. The database keeps that, not the screen: who has voted is one table
  (`poll_votes`, which the whole group can read) and what they chose is another (`poll_picks`,
  which a person can read for a poll only once they have a vote of their own in it or it is
  closed).
- **Scores.** With one pick each, an option's score is how many people picked it ("3 votes").
  With two, a first choice counts 2 and a second counts 1 ("8 points"). Highest score first.
  Level on score, the one with more first choices is ahead. Still level, they share a place. The
  rule is written twice, in `src/lib/polls.ts` for the screens and in the database for closing,
  and both are checked against the same cases (`supabase/tests/poll-cases.json`), so the two
  cannot drift apart.
- **The limits.** A question has 80 characters at most. A poll starts with 2 to 30 options.
  Closing can be undone for 10 minutes.
- **People who go.** Someone who leaves the group takes their votes with them, and so does
  someone who is removed. Deleting an account removes its votes. Polls a person started stay,
  with no name on them, as ideas do. A guest who signs in to an account keeps their polls and
  their votes, except where the account has already voted in the same poll.
- **A poll earns no points.**

**Starting a poll.** There are two ways in. "Ask everyone" on the "Help us pick" sheet starts
one, so that button is on a group's page as soon as the group has a list. And "Start a poll" is
pinned to the foot of the Polls page, where a group that has never had a poll is also offered
three questions to start from (see "The Polls page" below). The group's page had "New poll" at
the right of a Polls heading, and the "Pick for us" page had a card for it ("Can't agree? Ask
everyone."). Both are gone: the group's page has no Polls heading, and "Pick for us" is for the
daisy's pick alone.
The New poll page (`src/app/group/[id]/new-poll.tsx`) asks for the question, the list the winner
goes on, the options, and whether each person picks one or their top two. **Nothing is saved
until "Start the poll".** What has been typed is held on the device (`src/lib/poll-draft.ts`),
and leaving with options on the page asks first. The page's address can carry a question to
fill in (`new-poll?question=Which%20restaurant%3F`, made by `newPollPage` in
`src/lib/poll-page.ts`), which is how a question tapped on the Polls page gets there. It is
tidied and cut to the 80 characters as a typed one is (`draftFrom`). Options come two ways:

- **Add an option** is a sheet (`src/components/add-option.tsx`) with the same two ways the New
  idea page has, and it shares that page's link box and "Found this" card
  (`src/components/link-preview.tsx`). Paste a link and its page gives the name and the picture,
  or type a name. Several links pasted at once, one on each line, are read three at a time and
  each becomes an option. A link whose page gave no name is listed, to be typed in.
- **Pick from ideas** (`src/app/group/[id]/poll-ideas.tsx`) borrows ideas the group already has.
  An idea with a date, one the group is finding a day for, and one another poll has borrowed are
  shown faded, each with the reason.

An option made for the poll takes the winner's list as its list. Its picture is the one its link
gave. One of the person's own can be added once the poll has started, by editing the option,
since a stored picture needs an idea to belong to.

**On the group's page** polls are in two places and have no section of their own. Each open
poll is a small card under "Up next" (see "Up next" above): its question, "Poll · 3 of 5 voted",
and "Vote" for someone who has not voted. A poll that needs this person's vote comes first in
that row. And the **Polls** shortcut at the top opens the Polls page, with the number of open
polls waiting for this person's vote after its word. There used to be a "Polls" section between
"Up next" and "Ideas", with every open poll as its whole card, "New poll" at the right of its
heading, and a quiet "No open polls" with the way to "Past polls". It pushed the first idea a
card's height further down, and its parts are on the Polls page now. A search that would have
found an option says so under its results ("1 more is in a poll"), as it does for a muted list.

**The Polls page** (`src/app/group/[id]/polls.tsx`) is the home of a group's polls. What it
says is in `src/lib/poll-page.ts`, and its own pieces are in `src/components/polls-page.tsx`.
It reads the group afresh each time it is come back to.

- **Before the group's first poll** it says what a poll is for: a small picture of a poll (a
  question and three options, two of them marked), "Can't agree? Ask everyone.", and "Put a few
  options to a vote. Everyone picks a favorite, and the winner goes on your list." The picture
  is decoration. It takes no taps and a screen reader passes it by. Under it, "Start from one
  of these" and three questions as dashed chips: "Where do we stay?", "Which restaurant?",
  "What do we watch?". A tap on one opens the New poll page with that question filled in.
- **Open** and how many, over each open poll as its whole card
  (`src/components/poll-card.tsx`), newest first, one under another at the full width of the
  page. The card has the question, a few of the options' pictures, how many have voted, and one
  button: "Vote" for someone who has not, "See how it stands" for someone who has. Its "..."
  opens the poll with its menu up. With polls in the past and none open, the heading is a quiet
  "No open polls".
- **Past polls**, the one closed last first. Each is a row: a trophy on the daisy's yellow, the
  question, and one line with what won and when ("Garden flat won · today", "Garden flat won ·
  Sat 21 Nov"). A long winner's name is cut short, so "won" and the day always show. A poll
  closed with no winner has a quiet mark in place of the trophy and says
  "No winner · closed today". The row opens the closed poll. A long history shows its latest 25
  and a "Show more" button.
- **Start a poll** is pinned to the foot in every case. It opens the New poll page with nothing
  filled in.

A poll puts its winner on a list, so a group with no lists has no "Start a poll" and no
questions to tap, and is told to make a list first. A database without update 042 has no Polls
shortcut. Someone who opens the page's address anyway is told the update is missing.

The headings are the ones "Up next" has (`HeadedRow` and `RowHeading` in
`src/components/coming-up.tsx`). "Past polls" counts nothing, so its heading is its words alone.

The page, the small cards and the shortcut's count were checked on the website in headless
Chrome, in both modes, at 390, 360, 320 and 1280 wide. They were not checked in the Android app.

**A poll's page** (`src/app/group/[id]/poll.tsx`). What it shows is worked out in
`src/lib/poll-page.ts` from what the group's page already loaded.

- **Before voting:** every option as a row, in the order they were added. Tapping a row gives it
  the next free mark, "1st" then "2nd". Tapping a marked row clears it, and a "2nd" that is left
  becomes "1st". With one pick each, tapping another row moves the mark. A second choice is
  never required. In a long poll the picks so far are named over "Save my vote", since the
  marked rows may have scrolled away. "Open the idea" goes to the option's page and comes back
  with the marks as they were. "Add an option" is the last row.
- **After voting:** how it stands. The options in order, the one ahead outlined, each with its
  score, a bar, and the circles of the people who picked it with a small 1 or 2. Several options
  nobody picked are folded away ("Show the 19 nobody picked"). Over them, who the poll is
  waiting on, with "Nudge". "Change my vote" goes back to the rows with the saved vote marked,
  and clearing every mark there takes the vote back.

The page listens for the group's "something changed" signal like the group's page does, so a
vote from someone else moves the numbers as it is saved.

**Closing a poll.** Anyone in the group can, as anyone can mark a plan as done. A poll never
closes by itself, even when everyone has voted. "Close the poll" is beside "Change my vote"
under the standings, and in the poll's menu for someone who has not voted. It asks first, on a
sheet (`src/components/poll-close.tsx`), and what it asks depends on how the poll stands
(`closeAsk` in `src/lib/poll-page.ts`):

- **One option ahead:** "Garden flat wins with 8 points.", and who has not voted yet.
- **A tie at the top:** "It's a tie. Which one wins?", with the tied options to choose from.
- **Nobody has voted:** "Nobody has voted yet. Close it with no winner?"
- **People have voted and the person closing has not:** they cannot see how it stands, so it
  says that whatever is ahead wins. If the top turns out to be a tie, the database refuses, and
  the app says to vote first, since only someone who can see the tied options can choose.

The app sends the winner its screen showed. The database works the winner out itself, and
refuses if the votes have moved on since.

**The closed poll** (`src/components/poll-closed.tsx`) is the same page. It has the question,
who closed it and how many voted, the winner as a large card ("The group picked this", its
score, "Now on your Barcelona list", "Open the idea", and "Plan it" when its list gives dates),
and the rest in order with their scores: three on show, and "See all". Each opens its idea,
where one the poll still holds has "Put on a list". Under them it says what became of them. For
ten minutes after closing there is "Closed by mistake? Undo", for anyone in the group, which
puts everything back as it was, votes included. The database refuses to undo once one of the
options has been given a date, marked as done or put in another poll.

**The winner on its list** is an ordinary idea with two marks: a yellow "Group pick" label
beside its list's label, which opens the poll it won, and "Picked in a poll" on its by-line. The
yellow is the daisy's center, the same in light and dark mode, with dark words on it.

**The poll's menu** is behind "..." at the top of the poll's page, and behind "..." on a poll's
card, which opens the page with the menu already up (`src/components/poll-menu.tsx`).

- **Change the question** and **Add an option**, while the poll is open.
- **Close the poll**, while it is open.
- **Report**, for anyone but the person who started the poll. It reports the question, the same
  way an idea or a comment is reported, and the admin page shows it as "A poll started by Bo".
- **Delete poll.** What it asks depends on what the poll holds (`deleteAsk`). A poll that holds
  options made for it gives two choices: "Put the 4 options on the Barcelona list, then delete
  the poll", which makes them ordinary ideas, or "Delete the poll and its 4 options", which
  removes them for everyone with their comments and pictures. A poll that holds only ideas from
  lists gives one, and they go back to their lists. A winner that is already on a list is never
  touched, and keeps its "Group pick" label, which then opens nothing.

Each option has a "..." of its own on an open poll: "Open the idea", "Report" for an option
someone else added, and "Remove from the poll". Removing asks first. An idea from a list goes
back to it. An option made for the poll is deleted for everyone. Someone who has voted is told
how many people picked it before they decide, and everyone is told afterwards.

The update re-issues four database functions, each the same as before with one addition: the one
that moves a guest into an account (from update 041), and the three behind reporting (from
update 030), so that a poll's question can be reported. If update 030, 038 or 041 is ever run
again, run 042 again after it. Its tests are in `supabase/tests/polls.test.mjs`.

Without the update the app works as before, with no polls and nothing that offers to start one.
**A copy of the app from before this update** does not know that a poll holds an idea. It shows
a poll's options among the group's ideas, and shows no polls. Trying to give one of those ideas
a date there, or to mark it as done, is refused with a sentence that says why.

### The garden

Another way to look at a group's ideas, reached from the Garden shortcut on the group's page, or by
tapping the daisy on the group's cover (see "The daisy on the cover" above). Newcomers are shown
a pretend one as the last step of the practice round.
Instead of a list, the group sees a little house on a hilltop, and every idea is a daisy in the
yard. It sits beside the list and replaces nothing: the arrow at the top goes back to the list.
The design came in three handoffs, `design_handoff_garden_a/`, `design_handoff_garden_a_v2/` and
`design_handoff_garden_a_v3/` (working prototypes and their notes), whose colours, sizes and
timings are final.

How to read a flower:

- **Its shape** is how far the idea has come. A closed bud is new. A half-open cup has some
  answers. A full bloom means everyone is in. A date marker behind the bloom means it is planned,
  with the day of the month on it.
- **Its petals** are the colour of its list.
- **Its leaves** are the members, each in that member's colour: a full leaf for "I'm in", a
  smaller one for "Eh", a green nub for no answer yet. A flower has up to six leaves. In a bigger
  group they are the six who joined first, with the person looking always among them.
- **The daisy in the sky** is the group's rank: one petal filled in for each rank reached.

Tapping a flower moves the camera in on it and opens a sheet with who has answered and what can be
done next: "Plan it" once everyone is in, then "We did it!" once there is a date. "I'm in" and "Eh"
are on the sheet at every stage, so an answer can be changed at any time, as it can on the list.
The one the person has given is tinted and ticked, tapping the other changes the answer, and
tapping the ticked one again takes the answer back (the garden says "Your answer on ... is taken
back"). "I'm in" is the filled button only while it is the next thing to do. They were once taken
off the sheet as soon as a person was in, which left no way to change that answer from the
garden. Taking an answer back can take "Plan it" away again, since not everyone is in any more.
On a narrow phone the buttons run on to a second line. The rules are `sheetVotes` and
`voteAfter` in `src/lib/garden.ts`. Tapping the
sheet anywhere else opens the idea's own page, with its picture, details and comments. "We did
it!" sends the flower into the house, and the usual "You did it" screen follows, where a mistaken
tap can be undone. "Pick for us" chooses a flower: its ring pulses and "How about ...?" shows at
once, and a bee flies in to circle it. "Add an idea" opens the usual form: the new idea comes up
as a bud in the front row.

What else is in it:

- **The house grows with the group's rank.** It starts as a cottage. Each of the next five ranks
  adds to it: a garage (Dabblers), a second story (Weekenders), a lanai across the front
  (Go-Getters), a patio with an umbrella (Thrill Seekers), and a room over the garage with a
  cupola and a pennant (Trailblazers). Daredevils and Legends keep that mansion. New walls and
  roofs take the group's paint. When a rank is reached with the garden open, the new part springs
  up and the app says what the house gained. Nobody chooses this: it is `houseLevel` in
  `src/lib/garden-look.ts`, and the parts are in `src/garden/house.ts`. From the garage on, the
  fence and the two shrubs right of the house are away, to make room for it.
- **The house can be walked into.** Tap the door, or the book at the top. Inside is a hallway
  where every finished idea hangs in a frame. A frame shows the picture the idea's card showed:
  its own if the group gave it one, otherwise a photo found by search, otherwise the picture of
  the page it links to. With none of those, or with one that cannot be loaded, it shows a pressed
  flower in its list's colour. A wall holds up to twenty frames and covers whole months. Quiet
  months share a wall and a busy month runs on to the next, and walls fill from the oldest forward,
  so only the newest wall ever changes. Up to twelve hang roomily, as the design handoff drew them
  (`FRAMES` in `src/garden/plan.ts`). A wall with more hangs them about a quarter smaller in four
  columns of five (`FRAMES_FULL`, the app's own). The handoff's wall stopped at twelve, which
  could leave a quiet month's three frames on a wall of their own while the rest were a swipe
  away: people asked to see more at once, so it was raised to twenty on 6 December 2026. Swipe
  sideways or use the arrows to walk along, and use the
  list button to see everything and walk straight to one. The link at the foot of that list opens
  the full "Things we did" page. The rule for the walls is `buildWalls` in
  `src/lib/garden-house.ts`.
- **A card to share.** Tapping a frame leans in to it and brings its picture up as a card, with
  the idea's name, its list and the day it was done. "Share" and "Save picture" make one picture
  of that card, with the group's name on it, and hand it over as the postcard is (see below).
  Under the buttons the card says where the picture is from. A photo found by search is credited
  there, "Photo by <name> on Unsplash" with its links, and on the shared picture in small type:
  that is what lets it hang in a frame with no caption. "Add our photo" lets anyone in the group
  put their own photo on something already done. They choose the part of it the card shows, it
  becomes the idea's own picture (`setIdeaPicture` in `src/lib/data.ts`), and the frame takes it
  at once.
- **Pictures from other websites may not load in the house.** A frame's picture is drawn into the
  scene, and a browser only allows that for a picture whose website says other pages may read it.
  The group's own pictures and Unsplash's photos do. The picture of a page an idea links to often
  does not, and then the frame and the card show the pressed flower, though the idea's card on the
  list shows the picture as usual.
- **"Our garden"**, the round button left of "Pick for us", in three tabs. House: how far the
  house has grown and what the next rank adds, and paint for the roof, walls and door, twenty-four
  colours each. Lawn: soft, mown or meadow, and this device's sounds. Extras: the things the group
  has earned. Everyone in the group sees the same garden, and any member can change it. It needs
  `supabase/updates/023-garden-look.sql`. Without it the garden still opens, as it first was, and
  a change says which update is missing.
- **Things to earn.** A bench at 5 things done, a birdbath at 10, string lights at 20, a picnic
  blanket at 30, a woodpile at 40, a fire pit at 60 and a pond at 80 (`EXTRAS` in
  `src/lib/garden-look.ts`). Each can be switched off and on in "Our garden". The grass lies flat
  under the last four, and the fire lights the lawn round it after dark.
- **Seasons** follow the date: blossom in spring, turning leaves in autumn, snow in winter. The
  device's time zone decides which half of the world it is in, so December is summer in Sydney.
  Nothing about where anyone is gets kept.
- **Water to nudge.** While an idea is waiting on someone, its sheet has "Water to nudge" with
  their names. The watering can tips, and the members who have not voted get a notification on
  their phones. Someone who said "Eh" is never nudged. It needs `supabase/updates/024-nudges.sql`
  (see "Push notifications"). Without it the can still pours and the app says nudges cannot be
  sent yet.
- **Friends drop by.** When another member says "I'm in" while you have the garden open, their
  butterfly flies in under their name and lands on that flower, and their leaf unfurls as it
  does. Only votes that arrive while the garden is open do this.
- **A postcard.** The camera at the top takes a picture of the garden as it is. "Share" opens the
  share sheet with it. "Save picture" downloads it on the website. In the phone app it opens the
  share sheet too, which is where a phone offers to keep a picture: saving straight into the
  phone's photos would mean asking for access to them, and the app does not.
- **Sounds**, off until someone turns them on in "Our garden", and remembered on that device only:
  wind, birds by day, crickets at night, a few notes when things happen, and the small noises of
  the things below. They are made as they play. There are no sound files.
- **Things that answer a tap, for the fun of it.** None of them changes anything about the group
  or its ideas, and none is kept. In the garden (`src/garden/toys.ts`):
  - A tree, a conifer or a shrub waves its leaves and lets a few go: blossom in spring, turned
    leaves in autumn, snow in winter.
  - A stepping stone starts footprints up the path, one to a stone, and the door opens a crack
    for whoever made them.
  - The attic window swings open and a little person waves, wearing one of the members' colours.
  - The chimney chuffs three big puffs and blows a ring of smoke.
  - The birdbath splashes, the pond ripples and the fire pit throws sparks, when the group has them.
  - The daisy in the sky spins once.

  In the house (`src/garden/hallway.ts`):
  - The table lamp and the wall light each turn through five colours of light and back to their
    own. The lamps are their own colour again the next time someone comes in.
  - The top album on the sideboard opens and turns two pages.
  - The flowers in the vase open into daisies, and shut again on the next tap.

  A flower, the door and a frame come first: these only answer a tap that lands on none of those.
  While a flower is chosen, "Our garden" is open or a frame is leaned in to, a tap elsewhere puts
  that away as before. These are the app's own additions, not part of the design handoffs.

What it shows, and what it leaves to the list:

- Only things to go and do. Ideas on a list that is just a list have nothing to plan.
- Twelve flowers at a time, newest first, which is what the yard holds. A group with more gets
  "Bed 1 of 3" and two arrows above the bottom bar.
- Dark mode is night, with stars, a shooting star now and then, fireflies and a lit window. Light
  mode is day, and dusk from five until nine in the evening.
- People who have asked their device for less motion get a garden that stands still: nothing
  sways, the walk into the house is a quick cut, and a friend's vote simply shows. Of the things
  that answer a tap, only the lamps (a change of colour) and the vase (open at once) still do.
- The flowers are also there as a list nobody sees, so a keyboard or a screen reader can reach
  each one and open it. Inside the house the list of finished ideas does that job. The list view
  remains the fuller way to do everything.

How it is built:

- **The scene** is in `src/garden/`, drawn with three.js: `scene.ts` (flowers, camera, taps and
  each frame), `land.ts` (hill, house), `sky.ts` (sky, stars, clouds, the valley round the hill),
  `house.ts` (what the house gains with rank), `plants.ts` (trees, shrubs, grass, wildflowers),
  `extras.ts` (bench, birdbath, lights, picnic, woodpile, fire pit, pond, snow), `hallway.ts`
  (inside the house), `creatures.ts` (butterflies, the bee, fireflies, the watering can),
  `toys.ts` (what answers a tap for the fun of it), `sound.ts`, and three files with no drawing in them that the tests cover: `ground.ts`, `plan.ts`
  and `palette.ts`. Nothing is loaded from an image file except the pictures in the frames. Trees
  and grass are worked out from the same run of made-up numbers every time, so it is always the
  same garden.
- **It is web code.** `src/components/garden-view.tsx` starts with `'use dom'`, which makes it an
  Expo DOM component: on the website it is drawn straight into the page, and in the phone app Expo
  puts it in a web view of its own. Nothing extra needs installing for that. The screen passes it
  plain values (the flowers, the walls of the house, the season) and hears back through functions.
- **Everything over the garden** (header, sheets, the bar inside the house, the postcard and a
  finished idea's card) is the app's own, in `src/components/garden-chrome.tsx`, put together by
  `src/app/group/[id]/garden.tsx`.
- **The rules** are in `src/lib/garden.ts` (an idea's stage, who gets a leaf, who is nudged),
  `src/lib/garden-look.ts` (paint, lawn, what is earned, how far the house has grown, the season)
  and `src/lib/garden-house.ts` (which frames hang on which wall, which picture each shows, and
  the words on a card).
- **A phone draws less.** In the app, and on the website with a finger for a pointer, the garden
  has about half the leaves and grass, softer shadows and fewer dots to the screen (`QUALITY` in
  `src/garden/kit.ts`). It stops drawing while another screen is over it or the app is in the
  background, the garden is not drawn while the camera is inside the house, and only three walls of
  the hallway are ever built.

Of the options in the prototypes' side panels, this is the Meadow layout, petals in the list's
colour, daisy-shaped petals and vote leaves on. The Path and Tall stems layouts are not built, and
the side panel itself is a review tool, not part of the app.

Checked against the prototypes in a browser on a computer, where they look alike and the garden
holds 60 frames a second, in every season and time of day, with 0, 1, 3, 12, 40 and 320 things
done in the house, with the house at each of its six levels by day, at night and in winter, and
with all seven extras out. The things that answer a tap were each tapped in a browser on a
computer. Not yet seen on a phone, and not yet timed on one, and their noises have not been
listened to: a test browser makes no sound.

## Run it

```bash
npm run web        # opens in your browser
npm run android    # needs Android Studio or the Expo Go app on your phone
```

To try it with a friend: start a group, copy the invite link from the Invite screen, and open it in a
private browser window or on another device.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app/` | Screens. Each file is a page (Expo Router). |
| `src/app/index.tsx` | Welcome (what the app is for, and name entry) and Home (your groups) |
| `src/app/new-group.tsx` | Create a group: its name, its cover (colours or a photo) and the lists it starts with |
| `src/app/account.tsx` | Add an email, continue with Google, sign in, sign out, delete the account, choose light or dark mode, open the list of people you have blocked, and open the practice round again |
| `src/app/privacy.tsx` | The privacy policy, at `/privacy`. Its words are in `src/lib/privacy.ts` |
| `src/app/terms.tsx` | The terms of service, at `/terms`. Their words are in `src/lib/terms.ts` |
| `src/app/notifications.tsx` | Choose which notifications to get |
| `src/app/admin.tsx` | The admin page, at `/admin`. Only for the people in the `admins` table |
| `src/app/profile.tsx` | Change your name and colour, and show or hide your Google photo |
| `src/app/join/[code].tsx` | Join by invite link |
| `src/app/group/[id]/index.tsx` | Group page: lists, ideas, reactions |
| `src/app/group/[id]/add.tsx` | Add an idea, by typing it or from a pasted link, with a picture of your own if you like |
| `src/app/group/[id]/edit.tsx` | Change an idea or remove it |
| `src/app/group/[id]/plan.tsx` | Pick a date for an idea: a day, then a time by its hour and its minute (`src/components/time-picker.tsx`, every fifth minute). Also the way in to finding a day |
| `src/app/group/[id]/when.tsx` | Find a day: say when you are free for an idea, a day at a time, and see which days suit the most people |
| `src/app/group/[id]/calendar.tsx` | The group's calendar: plans and done things, a month at a time, each with a way to delete it |
| `src/app/group/[id]/comments.tsx` | An idea's own page: its details, and the conversation about it, with reactions on each comment. "Add a comment" on an idea's card opens it with the box ready to type in |
| `src/app/group/[id]/done.tsx` | Things we did: the do-again shelf, and done ideas with the do-again question |
| `src/app/group/[id]/stamps.tsx` | The group's rank, the ladder of ranks, points and stamps |
| `src/app/group/[id]/pick.tsx` | Pick for us |
| `src/app/group/[id]/new-poll.tsx`, `src/app/group/[id]/poll-ideas.tsx` | Start a poll: its question, the list its winner goes on and its options, and choosing ideas the group already has as options |
| `src/app/group/[id]/poll.tsx` | A poll's own page: voting, how it stands, closing it, and the closed poll |
| `src/app/group/[id]/polls.tsx` | The Polls page: what a poll is for before a group's first one, the open polls, the past ones with what won and when, and "Start a poll" |
| `src/app/group/[id]/garden.tsx` | The garden: a group's ideas as flowers round a little house |
| `src/app/group/[id]/share.tsx` | Share an idea as a picture |
| `src/app/group/[id]/invite.tsx` | Invite link, a QR code of it, and members |
| `src/app/group/[id]/settings.tsx` | Rename the group, tidy its lists, report, block or remove a person, replace the invite link, open the practice round again, leave |
| `src/app/group/[id]/edit-list.tsx` | Change a list: its name, its kind, its icon and colour, or remove it |
| `src/components/` | Shared interface pieces (buttons, cards, logo) |
| `src/lib/` | Theme colors, Supabase client, session, data access, plan dates |
| `src/lib/theme.ts` | Every colour in the app, for light and dark mode. Screens read them with `useTheme()` |
| `src/lib/appearance.tsx` | Which mode the app is in, and the saved choice of Auto, Light or Dark |
| `src/lib/polls.ts`, `src/lib/poll-page.ts`, `src/lib/poll-draft.ts`, `src/lib/poll-data.ts` | Polls: the rules for scores, order and ties, what a poll's page, its card and the Polls page show, a poll before it is started, and the database functions that change one |
| `src/components/poll-card.tsx`, `src/components/polls-page.tsx`, `src/components/poll-bits.tsx`, `src/components/add-option.tsx`, `src/components/poll-close.tsx`, `src/components/poll-closed.tsx`, `src/components/poll-menu.tsx` | Polls on screen: an open poll's whole card on the Polls page, that page's own pieces (what it says before a first poll, and a past poll's row), the rows and labels and the parts of a poll's page that the practice poll draws too (the question, the standings, the buttons at its foot), the "Add an option" sheet, the sheet that asks before closing, the closed poll, and the menu with its questions |
| `src/components/group-foot.tsx` | The two buttons pinned to the foot of a group's page, "Help us pick" and "Add an idea" |
| `src/lib/shortcuts.ts`, `src/components/shortcuts.tsx` | The shortcuts under the rank line on a group's page: which ones a group has and in what order, the count on Polls, and the row of chips |
| `src/lib/up-next.ts`, `src/components/up-next.tsx`, `src/components/coming-up.tsx` | "Up next" on a group's page: what each small card says, its button and the order, the heading and the cards, and the row several of them go in |
| `src/lib/sideways.ts`, `src/components/sideways-row.tsx` | A row that slides sideways (the list tabs, the shortcuts): where there is more to see, the fade and the arrow at its edges, and what moves it |
| `src/components/layers.ts` | Which sheet or dialog is on top, so the back button and the Escape key shut only that one |
| `src/lib/idea-view.ts`, `src/lib/idea-view-state.ts`, `src/components/idea-row.tsx` | Big cards or small rows on a group's page: what a small row says and what is at its right, the choice kept on the device, and the row itself |
| `src/lib/help-pick.ts`, `src/components/help-pick.tsx` | "Help us pick": which ways to decide a group can use and what they say, the ideas a day can be found for, and the sheet that lists them |
| `src/lib/reports.ts`, `src/components/report-sheet.tsx` | Reporting an idea, a comment, a person or a poll's question to the people who run SomeDaisy: the rules and words, and the sheet that asks |
| `src/lib/blocks.ts`, `src/components/block-sheet.tsx`, `src/app/blocked.tsx` | Blocking a person, for yourself only: the rules and words, the question before a block, and the list of people you have blocked |
| `src/lib/tour.ts`, `src/lib/tour-state.tsx`, `src/components/tour.tsx`, `src/components/tour-garden.tsx` | The practice round for newcomers: its steps and rules, what a device remembers about it, the round drawn over the app, and the pretend group's garden |
| `src/lib/tour-rounds.ts`, `src/lib/tour-poll.ts`, `src/lib/tour-map.ts`, `src/components/tour-poll.tsx`, `src/components/tour-map.tsx`, `src/components/tour-map-view.tsx`, `src/components/tour-bits.tsx` | The two shorter practice rounds and how the three fit together: which round is on show and which are offered, the rules of the practice poll and the practice map, their screens, the pretend group's map, and the ring round the button to tap |
| `src/lib/daisy-dive.ts`, `src/components/daisy-dive.tsx` | The dive from the daisy on a group's cover into the group's garden: its rules, and the drawing of it over the screens |
| `src/lib/pictures.ts`, `src/lib/picture-files.ts` | An idea's own picture: the rules, and choosing, shrinking and keeping it |
| `src/lib/picture-crop.ts`, `src/components/picture-crop.tsx` | Choosing which part of a photo an idea shows: the sums, and the frame to drag it behind |
| `src/lib/idea-photos.ts` | A photo found by search as an idea's picture: only its address and credit are kept |
| `src/lib/places.ts` | Where an idea is: what a place is, the sums done with it (distance, the middle, what is nearby), reading a place from a map link, and the link that opens it in a maps app |
| `src/lib/place-search.ts`, `src/components/place-box.tsx`, `src/components/found-places.tsx` | Looking a place up while it is typed: the app's side of the search, the box on the forms for an idea, and the card of places it finds |
| `src/components/place-card.tsx` | The line on a card that says where an idea is, and the card on its page with "Open in Maps" |
| `src/app/group/[id]/map.tsx` | The map: a group's ideas as daisies where their places are, a day's plans as stops in order, and the things the group did |
| `src/map/` | The map's own code, drawn with MapLibre GL JS. Web code, shown through `src/components/map-view.tsx`. Its provider, its colours and the copy of its worker are here |
| `src/lib/map-pins.ts` | Which ideas are on the map, what each pin looks like, which pins are drawn as one, and the words on the map's sheet |
| `src/lib/map-days.ts`, `src/components/map-days.tsx` | The map and time: which days get a chip, a day's order, parts, free time and runs, the someday ideas near a stop, and the row, timetable and lists drawn from them |
| `src/lib/map-done.ts`, `src/components/map-done.tsx` | Where we've been: which done things are on the map, how their towns are counted, the words on the sheet, and the sheet's summary and the card for one thing done |
| `src/components/map-chrome.tsx`, `src/components/small-map.tsx` | What floats over the map (buttons, the Ideas and Things we did switch, credit, sheets), and the small map that shows one place |
| `src/components/pin-drop.tsx` | Dropping a pin: a map to move under a fixed pin, for a place no search knows |
| `scripts/make-map-worker.js` | Copies the map's worker out of the maplibre-gl package. Run it after changing that package's version |
| `src/lib/zone-spots.ts`, `src/lib/zone-spots.json`, `scripts/make-zone-spots.js` | Roughly where each time zone is, for where the map for dropping a pin opens in a group with no places yet, and the script that makes the table |
| `src/lib/every-row.ts` | Reading past the 1,000 rows one request gives |
| `src/lib/free-days.ts` | Finding a day: a day's blocks of time, who is free together when, the days that suit the most people, and how deep each day is shaded |
| `src/lib/group-files.ts` | Clearing out a group's idea pictures before the group is deleted, and deleting a group |
| `src/lib/board.ts`, `src/app/group/[id]/board.tsx` | The daily board of a plan that lasts several days: a tick or a score from each person for each day, late entries, how it stands, and naming the winner |
| `src/lib/checklist.ts` | Checklists: which ideas are marked as done, the order that puts them last, and the words on a done idea |
| `src/lib/search.ts` | Finding an idea in a group by typing part of it |
| `src/lib/people-card.ts`, `src/components/people-card.tsx` | Who is in a group, on a small card opened from the circles on its cover: where the card goes and how long a mouse rests before it opens, and the card itself |
| `src/garden/` | The garden's 3D scene, drawn with three.js. Web code, shown through `src/components/garden-view.tsx` |
| `src/lib/garden.ts` | What each idea looks like as a flower, the words on its sheet, and who a watering nudges |
| `src/lib/garden-look.ts` | A garden's paint and lawn, what a group has earned for its yard, how far its house has grown, and the season |
| `src/lib/garden-house.ts` | Inside the house: which finished ideas hang on which wall, the picture in each frame, and the words on a card |
| `src/lib/postcard.ts`, `src/lib/garden-sound.ts` | Sharing a postcard of the garden or a finished idea's card, and whether the garden's sounds are on |
| `supabase/schema.sql` | Tables, access rules and functions |
| `supabase/functions/` | Server-side helpers that run on Supabase (link previews, photo search, place search) |

## Checks

```bash
npx tsc --noEmit         # type-check
npx expo export -p web   # production web build into dist/
```

## Colours, and light and dark mode

No screen or component has a colour value of its own. They are all in `src/lib/theme.ts`, as two
sets with the same names (`light` and `dark`) plus the colours that never change (the pastels, the
daisy, the logo tile). A screen gets the right set from `useTheme()`. The names and values come from
`docs/POLISH-AND-DARK-MODE.md`, and `src/lib/__tests__/theme-test.ts` checks that both sets have the
same names and that text can be read on what it sits on.

The one exception is the garden. Its scene is a picture of a place, with greens, bark and sky of
its own that follow the time of day, not the mode. Those are all in `src/garden/palette.ts`, and a
test checks the ones it shares with the brand against the theme. The buttons and sheets over the
garden use the theme like everything else.

The map is the other. Its land, water and roads have colours of their own, and so does the glow
behind the things a group did: a light set and a dark one, all in `src/map/palette.ts`. A test
checks that the map's names can be read on its land and its water in both
(`src/map/__tests__/style-test.ts`). The pins, the buttons and the sheets over it use the theme.

The mode is chosen under **Appearance** on the account screen: Auto (follow the phone or browser),
Light or Dark. The choice is kept on the device, not the account, so guests have it too. Two things
are always light: the picture made for sharing, and the QR code on the invite screen.

`app.json` allows both modes (`userInterfaceStyle`), and the `expo-navigation-bar` entry there stops
Android drawing its own see-through strip behind the bottom buttons. Both are native settings, so
they need a new build to take effect on a phone.

## Not built yet

Apple and Facebook sign-in, and the app store listings.

## Splash screen, icons and link previews

The phone shows `assets/images/splash-icon.png` on violet while the app starts (set in `app.json`
under `expo-splash-screen`), and `src/components/launch.tsx` carries on from there with the name
and tagline. The colour and the width of the mark are written in both places and must match. A
phone cannot show a full-screen picture at this point, so the artwork in `assets/splash/` is a
reference only. Test the splash in a preview or production build: Expo Go does not show it.

What a shared link looks like, and what search engines read, is set in `scripts/web-head.js` and
added to the site by `npm run deploy:web`. The picture is `public/og.png` (1200 x 630). The files
in `public/` (the picture, `manifest.json`, `robots.txt`, `sitemap.xml`, the home-screen icons)
are published as they are.

The two colours in `public/manifest.json` are the dark mode background, in both modes. Once the
site is added to an Android home screen, Chrome colours the strip along the bottom of the screen
from the manifest alone. The page cannot change it while running, as it does the bar along the
top, and a manifest has no second colour for dark mode. So the strip matches dark mode, and in
light mode it is a dark strip, with a dark screen for the moment the app starts. An app that is
already on a home screen gets a changed manifest when Chrome next refreshes it, which can take a
day or more, or at once when it is removed and added again.
