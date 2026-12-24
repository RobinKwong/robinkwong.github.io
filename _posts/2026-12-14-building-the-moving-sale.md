---
layout: post
title: "Everything went: building a moving sale with Claude"
tags: [claude, building, product, moving]
permalink: /building-the-moving-sale/
group: main
kind: Essay
garden: potting shed
---

In September, I found myself with just six weeks to completely empty my flat in Astoria before moving to London at the beginning of November. I had about 470 things that needed a home. How did I know that number? I did a full inventory of everything I possessed.

I initially started doing that because the prospect of completely uprooting my entire life and transporting everything across continents was too overwhelming, particularly when I was faced with an apartment full of stuff accumulated over four-and-a-half years. Recording, labelling and putting them into some semblance of order felt calming and reassuring.

As I did this, I gradually realised what I had: a dataset, a product problem (the classic BTF i.e. "Belongings/Takers Fit" challenge). And a Claude subscription.

I ended up designing, building and running [a moving sale page](/moving-sale/) using Claude. People could browse it, put things in a basket and claim them by email. I hosted two Saturday open houses where they could come to collect, and which doubled as my goodbye party.

In total, twenty-one people booked 120 things through the site, the rest I gave away on the stoop, sold, or otherwise got rid of. By 31 October I had an empty flat that I handed back the keys to.

<figure><img src="/images/moving-sale-worth-the-trip.jpg" width="1400" height="981" alt="The sale page: a search box for 53 things, filters for Free, Under $20, $20 and up and Still available, then the “Worth the trip” row with three cards: a Breville Sous Chef food processor for $50, a blue Our Place Always Pan for free, and a BoJack Horseman horse-head costume for $10"><figcaption>The sale page, with its filters and the “Worth the trip” row.</figcaption></figure>

## Who (and what) the sale was for

The first thing I had to decide was who, and what, this exercise would be for. Sure, I wanted to get rid of all my stuff, but did I want to sell some of it or give it all away? Did I want random strangers showing up to my house?

A big part of the answer came when I realised that I also had to say goodbye to my friends before I left New York for good. Instead of hosting a separate leaving drinks event, I wanted to make the moving sale double as my farewell gathering. This gravitated me towards asking everyone to come on two specific open house days, and to aim the sale mainly at friends, neighbours, and friends of friends rather than just anyone who found out about it on the open internet. I also realised that I wanted both to sell some of my more expensive possessions, and to give the rest away for free, so I needed a system that was flexible enough to handle both.

My brief to Claude followed from these decisions. I described what visitors needed to do (see what was going, pick things, arrange to collect them), asked for a single page and pointed at a Shopify store for comparison. On the site's tone, all I said was that it should be "playful rather than sterile, and convey my personality", and that the page should read as an invitation as much as a shop front.

Claude complied. A section headed "It's also a goodbye" opens with "This isn't a yard sale" and asks anyone I know to come and stay a while. Next to it is a photo of me in a tiara, holding a toy wand, with Coco, one of my two cats. Petal, the other one, turns up in the background of the listings, and the small print says "Cats not included".

<figure><img src="/images/moving-sale-goodbye.jpg" width="1414" height="640" alt="The sale page's goodbye section: a photo of Robin in a tiara, holding a toy wand, beside Coco the black cat, next to the heading 'It's also a goodbye'"><figcaption>The goodbye section of the sale page.</figcaption></figure>

The mechanics worked the same way. Visitors to the site could claim items by having the page generate an email for them to send to me. Every claim email said which Saturday you were coming on (or that neither worked), and the site also let you send the email with an empty shopping basket if you just wanted to RSVP to the open house (free food and drinks!).

I made the site with a few other considerations in mind: Clicking on something didn't reserve it automatically, and nothing was held until I replied to confirm. That meant I could choose who to give or sell something to, and help figure out a fair and good solution if multiple people wanted the same thing. This came in handy when my mortar and pestle turned out to be unexpectedly popular.

I kept full control over pricing and set and cut every price myself. Payment was by cash or Venmo on the day they collected, so no payment details ever needed to go onto a public web page or be sent via email.

## Data first, then the page

I had already started by assembling an inventory, but properly building the dataset turned out to be the most time-consuming job.

I had taken photos and a video of every room in my flat so that I could entice someone to take over my lease. I fed these to Claude, which turned it into an initial 162 rows. It also helpfully(?) came up with a list of things that should be somewhere in a flat but weren't in any photo.

Then I went round each room twice, which took about 4 hours. The first time I took wide-angle photos to capture everything that was in the room, and opened cabinets and drawers and photographed those. I gave this new batch of photos to Claude to identify and list all the items that it could see from them.

For the second go-round, I turned on dictation on my phone and walked through each room, describing everything in it out loud. Claude and I then compared the two lists item by item, and checked anything it had spotted in a photo that I didn't mention. We kept narrowing it down until I was confident nothing was missing.

The last step was confirming what wasn't actually there. We went through the list of things that "ought to" exist in a flat and ticked off Claude's "helpful" but fictional additions: no instruments, no camera gear, no Christmas decorations, for example. This gave me the finished inventory of 470 rows.

Once everything was captured, I started to work out the data structure. The inventory has roughly one row per physical object, with a decision and a status, and it's the only complete record of what I own. Some of these inventory rows were rolled up to create a catalogue of lots, which is the level of granularity that would make sense to a potential taker. A good example is that a mop and its spare mop heads are two rows in the inventory, but one lot on the moving sale page. The catalogue holds each lot's public name, price and description, while the inventory can hold my private notes (such as my reasoning about pricing). An export script joins the inventory with the catalogue and writes the catalogue data to the moving sale page.

When a claim arrives by email, Claude is able to recognise the email from its pre-written subject line. It then reads the email, and writes the details to a separate claims ledger. That ledger records who asked first, keeps a waitlist, and tracks payments and collections. A claimed lot would be labelled as "Spoken for" on the page.

## What changed once people used it

In contrast to the inventory walk around, building the page only took about one hour, so I was able to plan and publish the page on the same day and test it quickly. The first version went live mid-afternoon on 19 September. I spotted and made three quick fixes, then sent it to my group chats the next evening.

Besides sending out the link, I also showed the page to my friends in person on my phone, and watching them use it produced the most useful feedback. More than one friend asked how they could check out, which led me to add a more prominent "Send list" button for the checkout. I also added a "Still available" filter so people could see only what lots were still up for grabs.

The "Worth the trip" row, a curated shelf of the lots most worth coming over for, needed watching too. As lots were claimed, it quietly shrank to eight cards, none of them over $20. I built a reserve list that keeps it at twelve.

## Where Claude helped, and where I had to watch it

The biggest saving was the front-end code. It would have been basically impossible for me to write all of it myself, along with running the checks and code reviews. Next was actually the data entry and validation: without Claude I'd have been doing a great deal of manual entry, checking and correcting, with plenty of room for human error. And reading each incoming claim email and filing it would have been hard to script, because people added their own messages and asked about other collection times, so I'd have been doing that by hand, every time.

In contrast, the writing is where Claude cost me time rather than saving it. I ended up heavily correcting many of the words on the webpage. It helped a bit to turn every correction into a standing rule for Claude. For example, a single listing for a BoJack Horseman costume produced four rules:

- Every factual claim traces to the record. The first draft said the costume had been "worn a few times", which nothing recorded.
- Leave out what the photo already shows.
- Spend the words on the upside.
- End on a reason to act.

But I still had to stay vigilant. Twice, the descriptions came out charming but omitted the practical details (like size dimensions) that a person would need to decide whether or not they wanted the item. Even now, with 60 writing rules in my computer for Claude to follow, I still find myself more or less rewriting everything it initially generates.

I was not comfortable with letting Claude send anything for me without asking, so we settled on a batch system for handling replies to the claims where Claude filed the claims and showed me a summary and its draft reply per person. I could then approve it as is or rewrite it as I saw fit, and Claude would send it on the original email thread.

Overall, what I found was that it was never one large error, but many small ones. For example, the export script was supposed to hold back any photo that also showed any item that was not for sale. For its first two weeks, until it was fixed on 3 October, it listed those photos and then published them anyway, while Claude's own planning notes had started claiming that the script refused them.

## What I'd do differently

Overall the process worked well, and I particularly appreciated being able to code and layer on new features (such as the 'Still available' filter) only as and when I needed them. The moving sale page worked as intended: friends came to the open houses and we played board games and chatted while a steady stream of people came to collect the things they claimed.

There were, of course, still a few places it could have been better. How I handled photography was the biggest. I sent them from my phone in three ways (photo taken through the Claude app, photo taken with my camera app but sent through the Claude app on my phone, and by AirDrop to my laptop), and there was no single place to keep them, so the originals weren't always kept, which was an issue when some later needed cropping.

The other was reach. While I had put some thought into where and how to send the site to my network at the beginning, I didn't really think through what a second or third wave of promotion would look like, so I didn't have any mechanisms in place (short of spamming my group chats, which I didn't want to do) to tell earlier visitors when I cut prices. And although keeping it mostly to friends was deliberate, I still needed to get rid of quite a lot of stuff after the two Saturdays. I did most of that through Reddit and Craigslist, but I probably could have made better use of what I had already built to tap into Facebook Marketplace, Buy Nothing groups, or other channels that went unused.

The page is still up, [frozen as it was when the sale closed](/moving-sale/), with the basket switched off. As it says, you can still scroll, search and judge my taste in lamps if you want to check it out.
