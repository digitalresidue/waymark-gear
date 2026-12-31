# Privacy Policy

**Effective date:** [DATE]

Waymark Gear is a website for planning, weighing and sharing the gear you take
on adventures. It is operated by Content Fueled ("we", "us") and is open source under the
GPL-2.0 license: you can read the code that handles your data at
[github.com/digitalresidue/waymark-gear](https://github.com/digitalresidue/waymark-gear).

## The short version

We collect the minimum needed to run the site: a username, an email address, and
whatever you choose to put in your gear lists.
<!-- if analytics -->
We don't run ads. We use Google Analytics to count visits and see which pages
are used (see [Analytics](#analytics)); it's skipped entirely if your browser
sends Global Privacy Control or Do Not Track. We have never sold or shared your
data with anyone for marketing purposes.
<!-- else -->
We don't run ads, we don't use analytics or tracking cookies, and we have never
sold or shared your data with anyone for marketing purposes.
<!-- end if -->
You can delete your account yourself at any time.

The rest of this document is the detail.

## What we collect

### Account information

When you create an account we store:

- **Your username**
- **Your email address** - for account recovery and the emails described below
- **Your password** - hashed with bcrypt.
- **The date you registered and last visited** - for debugging and diagnostics
- **Your signed-in browsers** - a fingerprint of each sign-in and when it began,
  so you can stay signed in on several devices and sign the others out
- **Your settings** - such as language, units, theme and which emails you want
- **If you sign in with Google:** your Google account ID and the email address
  Google confirms, so we can recognize you next time. We don't receive your
  Google password or access anything else in your Google account.

Everything you enter into Waymark Gear, including list names, item names, descriptions,
weights, prices, quantities, links, and the images you upload, is stored in our
database and associated with your account. We attempt to strip all EXIF metadata from uploaded images.

### Community weights

When you set your own weight for gear you added from the Waymark catalog, it
counts toward that catalog item's **community weight**: once at least ten
members' weights agree, the catalog shows the middle of them on the gear
page, in Explore and in Compare. Only that one combined number and how many
members it's from are shown; nobody can see whose weights they were or what
any one member's gear weighs. Gear on your wishlist doesn't count. Deleting
the gear, or your account, takes your weight out within a day. Your own gear
always keeps your weight: the community weight never changes it.

### Body stats (optional)

If you add body stats in **Your profile** (weight, height, year born, sex and
build), we use them only to estimate calories, food and water for your trips.
They are private: Waymark Gear shows them only to you, and they never appear on your
profile, your shared lists, other people's timelines or the API for anyone
else. Leave any of them blank, or clear them at any time with **Clear**;
deleting your account deletes them.

### Your public profile (optional)

Your profile at `/@username` shows only what you choose to add: a name, trail
name, bio, profile picture, banner, and links to other sites, plus the lists
you've published. You can hide your profile at any time from **Your profile**.

### Comments and notifications

Comments you post on published lists are public and show your username,
name and profile picture. We store notifications (who commented or replied,
on which list) so we can show them to you. If you report a comment, the
moderators can see that you reported it and why; the author can't.

### Following, votes, ratings and views

We store who you follow, your votes on lists and your star ratings of gear.
Ratings and votes are shown only as totals. People who follow you can see what
you've already made public, such as a newly published list, in their Following
feed; you can turn that off. We count how often a published list is opened, once
per visitor per day. To avoid counting twice we keep a scrambled code made from
the visitor's IP address and browser in memory for that day; it is never
written to our database.

### Problem reports

If you send a report from the site, we store what you wrote, the page it's
about and your username if you're signed in, so our team can deal with it.

### On your device

The app keeps a copy of your gear list in your browser's local storage so it
opens without a signal. It's removed when you sign out. Your light/dark mode
choice is stored there too.

### Planning a list together

If you invite people to plan one of your lists, they can see and edit that
list and the gear in it (not your other lists or the rest of your closet),
and you can see theirs while you're both looking at it ("here now"). Gear
they add belongs to your list. You can remove people at any time, and they
can leave.

### Trip journals and gear reviews

Trip journals are private unless you choose otherwise: "Your followers" shows
a trip to people who follow you, "Everyone" makes it a public page. Photos
you add are stored with your other uploads. Gear reviews are public and show
your username; you can edit or delete yours, and moderators can hide reviews
that break the rules. Deleting your account deletes your trips; your reviews
are deleted too.

### Trail tags

If you tag a list with a trail (and a year and direction), that tag is shown
with the list when you publish it, and the list counts toward that trail's
page. Trail names you type that aren't in our list yet are visible to the
site owner, with how many people used them (not who), so they can be added.

### Wishlist, price alerts and buy links

Gear you add to your wishlist is stored with the rest of your closet. If a
catalog price drops for something on it, we tell you in the app and, if you
choose, by email. When you follow a **Buy** link we count the click (per item
and per day, with no record of who clicked) so we can see which gear people
buy; the shop then sees you arrive, as with any link. If you're not a
Supporter, the link carries our affiliate code, which tells the shop the
visit came from us. We may tell a brand or shop how many clicks we sent it;
those are totals and never say who clicked.

### Supporter plan

If you subscribe, Stripe handles the payment and stores your card; we
receive your Stripe customer number, the plan and when it renews. We don't
see or store card details. If you choose "Thank me by name", your username, name
and profile picture appear on the public Supporters page until you turn it off.

### AI assistants and API tokens

If you connect an AI assistant or make an API token, the assistant or
software you connected can read your closet, wishlist and lists (and change
them, if you allowed that). We store a fingerprint of each token, its name,
when it was made and when it was last used; the token itself is shown to you
once and never stored. What an assistant does with the data it reads is up to
that assistant's provider and its privacy policy. Disconnect or revoke any of
them at /developers.

### Importing lists and images

When you paste a LighterPack or PackWizard link, our server fetches that list's
public page to read it. When you paste a link to an image, our server fetches
and stores a copy. The other site sees a request from our server; we don't send
it anything about you.

### Server logs

Every request to the site is logged. Each log line records:

- your IP address
- your browser's user-agent string
- the URL requested and the referring URL
- the HTTP method, response status, response size, and response time
- your username, if you were signed in
- a random request identifier

These logs exist to debug problems, understand load, and investigate abuse. We
don't use them to build profiles of people.

### Cookies

Waymark Gear sets these cookies itself. All of them are functional:

| Cookie | Purpose | Lifetime |
| --- | --- | --- |
| `lp` | Your session token — this is what keeps you signed in. Not readable by JavaScript. | 90 days |
| `lp_loggedin` | A flag that tells the page you're signed in so it can render the right navigation. Contains no personal data. | 90 days |
| `wg_lang` | The language you chose. | 1 year |
| `wg_units` | Whether you see metric or imperial units. | 1 year |
| `lp_oauth` | Protects sign-in with Google while it's in progress. | 10 minutes |

<!-- if analytics -->
**We set no advertising cookies.** Google Analytics sets its own cookies
(`_ga`, `_ga_*`), described under [Analytics](#analytics).

<h3 id="analytics">Analytics</h3>

We use Google Analytics to understand how the site is used: which pages are
visited, roughly where from, on what kind of device, and how people arrived.
Google receives this from your browser along with your IP address (which
Google Analytics doesn't store), and sets the `_ga` and `_ga_*` cookies (up to
2 years) to tell repeat visits apart. It never receives your username, email
address, or what's in your lists. Google's script loads only after the page
has finished, and **not at all if your browser sends Global Privacy Control or
Do Not Track**. Shared lists embedded on other websites never load it.

**In the EU/EEA, the UK and Switzerland, Analytics is off until you agree**: a
banner asks first, with "Reject all" as easy as "Accept all", and nothing from
Google loads unless you say yes. We guess where you are from your browser's
time zone; if we can't tell, we ask. Everywhere else it's on unless you turn it
off. Either way you can change your mind at any time under **Cookie settings**
at the bottom of every page; turning it off removes Google's cookies. Your
choice is kept in a `wg_consent` cookie for a year. Ad features and Google
signals are always off; we don't show ads. You can also block Analytics with
Google's [opt-out add-on](https://tools.google.com/dlpage/gaoptout).
<!-- else -->
**We set no advertising, analytics, or tracking cookies.**
<!-- end if -->

**Videos.** Some gear and blog pages can play YouTube videos, using YouTube's
privacy-enhanced player (`youtube-nocookie.com`). When a video loads, YouTube
(Google) receives your IP address and browser details, and may store
information on your device once you play it, under
[Google's privacy policy](https://policies.google.com/privacy).

## What we don't do

- We don't run ads.
<!-- if analytics -->
- We don't use any analytics service other than Google Analytics, described above.
- We don't embed advertising trackers, pixels, or social media buttons that track you.
<!-- else -->
- We don't use Google Analytics or any other analytics service.
- We don't embed third-party trackers, pixels, or social media buttons that track you.
<!-- end if -->
- We don't sell, rent, or trade your personal information.

## Who else handles your data

- **DigitalOcean** hosts the application, database and backups on servers in
  the United States, and therefore stores everything above on our behalf.
- **Cloudflare** sits between your browser and our server to protect and speed
  up the site. Every request passes through it, including your IP address. It may
  set its own strictly necessary security cookies.
- **Mailgun** delivers the emails we send, so it receives your email address and
  the message.
- **Google** handles sign-in if you choose "Sign in with Google", and plays
  YouTube videos as described under Cookies.
- **Stripe** takes payments for the Supporter plan, if you subscribe. Stripe
  receives your email address and payment details directly.
<!-- if analytics -->
- **Google Analytics**, run by Google, receives the visit details described
  under [Analytics](#analytics).
<!-- else -->
<!-- end if -->

Shops you visit through a **Buy** link, and any AI assistant you connect, handle
your data under their own policies.

Uploaded images are stored with the rest of the site's data. An image nothing on the site uses any more (gear you deleted, a profile picture you replaced) is deleted automatically, usually within two days.
No one else receives your data, except where required by law, or if Waymark Gear is
transferred to a new operator, who would have to honor this policy. We'd tell you
before that happened.

## Email we send you

We send a few kinds of email:
- Emails you asked for - username reminder, password reset
- Notifications - for example when someone comments on your list, suggests a
  change, replies to you or invites you to plan a list, or when the price drops on
  something on your wishlist. At most one every 15 minutes. Choose which you
  get, or turn them all off, on the **Notifications** page.
- Service emails - if something needs your attention

We do not send marketing email.

## Lists you share are public

When you share a list, Waymark Gear gives it a URL. Anyone who has
that link can view the list, embed it, or export it as CSV — **no account and no
password is required.** Shared list URLs are hard to guess but they are unlisted, not private.

If you **publish** a list, it's also listed on Explore, on your profile, and in
our sitemap for search engines, and anyone can comment on it.

Images you upload are likewise served from public URLs and can be viewed by
anyone who has the link.

## Support and moderation access

The site owner and the moderators they choose can search accounts by username or
email address. For the accounts they find, they can see the email address, when
the account was made and last used, and its gear and lists, **including lists that
aren't published**. They can create a password reset link for a member and
sign them out everywhere. They review reports and can hide comments and
reviews. This exists to handle account-recovery requests and abuse reports, and
they may use it only for that. Nobody can read your password.

## Deleting your account and how long we keep data

We keep your data for as long as you have an account. You can delete it yourself
from **Account → Delete account**. It asks for your password to confirm, or for
your username if you only sign in with Google.

Deleting your account **immediately and permanently removes** from the live site:

- your user record, including your email address and password hash
- your profile, notifications, follows, votes, ratings, reviews and trips
- all of your gear lists and their contents, and the comments on them
- your uploaded photos

Some things last longer:

- **Comments you left on other people's lists** are emptied and shown as
  "deleted", so the replies other people wrote to them still make sense.
- **Backups** are made every night and kept on our server for 14 days. DigitalOcean
  also keeps backup copies of the whole server for up to four weeks. Together,
  that means deleted data can stay in backups for up to about six weeks. We use
  backups only to restore the site.
- **Server logs, problem reports and records of staff actions** may still contain
  your username.
- **Payment records** are kept by Stripe, and by us where tax or accounting law
  requires it.

If you're a paying Supporter, **cancel your plan first**: deleting your account
doesn't cancel a subscription at Stripe.

## Your rights

Wherever you live, you can ask us to:

- tell you what personal data we hold about you and give you a copy
- correct it, if you can't do that yourself on the site
- delete it
- stop or limit using it in a particular way

You can export any list as a CSV file and delete your account yourself. For
anything else, email [contact@waymarkgear.com](mailto:contact@waymarkgear.com) from the address on your account. We'll reply within 30
days, and we won't treat you differently for asking. If you don't agree with
our answer, reply and ask us to look again. You can also complain to your state
attorney general or your local data protection authority.

We don't sell personal information, share it for targeted advertising, or use it to
make automated decisions that have legal or similarly significant effects on you.

**If you're in the EU/EEA or the UK**, these are our legal reasons for using your
data: to provide the service you signed up for (your account, lists, trips and
Supporter plan); your consent (body stats and Analytics, which you can withdraw at
any time); our legitimate interest in keeping the site secure and working (logs,
moderation and anonymous counts); and legal obligations. Your data is
stored in the United States, and our providers may process it in other countries.

## Children

Waymark Gear isn't for children under 13, and we don't knowingly collect their
data. If you think a child has made an account, email us and we'll delete it.

## Security

Connections to the site are encrypted, passwords are stored only as hashes, and
sign-in tokens only as fingerprints. No site can promise perfect security. If
a breach affects your data, we'll tell you as the law requires.

## Law enforcement and legal requests

We will disclose information if we are legally required to.

## Changes to this policy

If we change this policy, we'll change the date at the top. If the change
matters to how your data is used, we'll also tell members by email or on the site
before it takes effect. Past versions are in the site's public source code.

## Contact

Questions about this policy, or about your data: [contact@waymarkgear.com](mailto:contact@waymarkgear.com)

Waymark Gear is operated by Content Fueled.
