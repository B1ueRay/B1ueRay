import type { LegalDocs } from ".";
export const en: LegalDocs = {
  "aviso-legal": (c) => ({ title: "Legal notice", body: `
## Who is behind this site

| Detail | Value |
|---|---|
| Owner | ${c.name} |
| Tax number (NIF) | ${c.nif} |
| Address | ${c.address} |
| Email | ${c.email} |${c.phone ? `\n| Phone | ${c.phone} |` : ""}${c.registry ? `\n| Registry entry | ${c.registry} |` : ""}
| Website | ${c.url} |

${c.brand} is a vehicle classifieds site. Private people and dealers post the ads. We do not sell the vehicles advertised, charge commission on the sale or hold the money of the deal.

## Contact points

Regulation (EU) 2022/2065 on Digital Services asks for two contact points.

- **For authorities** (Member States, the Commission and the European Board for Digital Services): ${c.email}. You can write in Spanish or English. Put "Authority" in the subject.
- **For users:** the same email or the [contact form](/contacto). A person reads and replies, not an automated system.

To tell us about illegal content use [Report content](/denunciar). You do not need an account.

## Terms that apply

- [Terms of use](/legal/condiciones), for everyone.
- [Terms for professionals](/legal/condiciones-profesionales), for dealers, traders and advertisers.
- [Privacy](/legal/privacidad) and [cookies](/legal/cookies).

## Intellectual property

The site's design, code and own texts belong to its owner or are used with permission. The photos and descriptions in ads belong to whoever posts them. Mass extraction of the site's content and reuse of a substantial part of its database are not allowed, except where the law permits it.

Make and model names are used only to describe the vehicles. They do not suggest any link with the manufacturers.

## Links

We link to official and third-party pages for your information. We do not control their content. If a link leads to something unlawful, tell us and we will review it.

## Complaints

Write to us first: we will give you a reference number. If you are a consumer, you can also ask for a complaint form (hoja de reclamaciones), go to your town's consumer office or to the courts where you live. The old EU online dispute resolution platform closed in July 2025, which is why we do not link to it.
` }),
  privacidad: (c) => ({ title: "Privacy policy", body: `
> In short: we use your data so that you can post, search and talk to other people. We do not sell it, build advertising profiles or use third-party analytics. You can download or delete your data from your account.

## Controller

${c.name}, NIF ${c.nif}, ${c.address}. For anything about personal data: ${c.email}.

## What data we use and why

| Data | Purpose | Legal basis |
|---|---|---|
| Name, email, encrypted password, language, and phone and province if you add them | Create and run your account | Contract |
| Ad details and photos, price history, aggregate views | Publish and show your ad | Contract |
| Number plate and chassis number, if you enter them | Detect duplicate or fraudulent ads. They are not published | Legitimate interest in preventing fraud |
| DGT report, if you upload it | So that a moderator can check the document. It is not published | Your choice to upload it, as part of the service |
| Messages and offers | So that buyer and seller can talk | Contract |
| Favourites and saved searches | Show them to you and send the alerts you turn on | Contract |
| A dealer's tax and contact details | Identify who is selling and show it to the public | Legal obligation and contract |
| Purchases: product, amount, date and payment reference | Provide the service, handle withdrawals and keep accounts | Contract and legal obligation |
| Reviews | Publish and moderate them | Contract and legitimate interest in informing other buyers |
| Reports, decisions and appeals | Handle notices of content that is illegal or against the rules | Legal obligation |
| IP address and browser of each session, usage counters | Security and limits against abuse | Legitimate interest in protecting the service |
| Email for news | Send you commercial messages | Consent, which you can withdraw at any time |

We do not ask for your card details. You type them on Stripe's page, and Stripe tells us only the result of the payment.

Fields marked as required are needed for the service. Without them we cannot provide it.

## What others see

A private ad shows the first name, province, town and whatever you wrote. The phone appears only when someone taps to see it, and you can hide it. A dealer page shows the business details. We never show the plate, chassis number, email or address of a private seller.

When you upload a photo we convert it and remove its metadata, including the GPS position. Cover the plate and any faces yourself.

## Messages and scam warnings

A program looks in messages for signs of a scam, such as a request for payment in advance, and shows a warning to the person who receives them. It does not block the message, create a profile or store the result. Someone on the team looks at messages only when a participant reports them or the law requires it.

## Automated decisions

We make no decisions with legal effects by automated means alone. Fraud signals organise the moderation work, but a person decides. Advertising is chosen by the page you are viewing, not by who you are.

## Who we share it with

- The other person in a conversation, with what you write to them.
- Providers that work for us: hosting, database, photo storage and email delivery. They may use the data only on our instructions.
- Stripe, to take and return payments.${c.google ? "\n- Google, if you choose to log in with your Google account." : ""}
- If you turn on notifications in the phone app: Expo, Apple and Google, who deliver them. They receive a device identifier and the text of the notification, which never includes what someone writes to you. You can turn them off at any time.
- Authorities, courts and police, when the law requires it.

You can ask for the current list of providers at ${c.email}. We do not sell or rent data.

Some providers may process data outside the European Economic Area. In that case we require an adequacy decision or the European Commission's standard clauses.

## How long we keep it

| Data | Period |
|---|---|
| Account, ads, messages, favourites and reviews | Until you delete them or your account |
| Drafts without changes | ${c.keep.drafts} days |
| DGT report already reviewed | The file is deleted 30 days after the last change to the ad. The result and date remain |
| Sessions | Until they expire, after 30 days without use, or until you log out |
| Copy of emails sent | ${c.keep.outbox} days. The text is deleted once the email is delivered |
| Notices inside the site | ${c.keep.notifications} days |
| Log of staff actions | ${c.keep.audit} days |
| Purchases | The years required by commercial and tax law. If you delete the account, without your name |
| Reports and decisions | While they are handled and for the period in which liability can be claimed |

Clean-up runs periodically, so it may take slightly longer than the exact period.

## What happens when you delete your account

Your profile, ads with their photos, conversations and reviews are removed. The conversations disappear for the other person too. Purchases are kept without your name. A report you sent may be kept to show how it was handled. Download a copy first if you need one.

## Your rights

You can access, correct, delete and take your data with you, object to its use and limit it. From your account you can correct your profile, download a file with your data and delete the account without asking anyone. For everything else write to ${c.email}. We reply within one month at most. We ask for an ID document only if there is reasonable doubt about who you are.

If you are not satisfied, you can complain to the [Spanish Data Protection Agency](https://www.aepd.es/).

## Security

The connection is encrypted, passwords are stored in a way that we cannot read, and staff access depends on their role and is logged. No system is infallible: if a breach affects you and carries a high risk, we will tell you.

## Minors

The service is only for people aged 18 or over. If you think a minor has opened an account, tell us and we will close it.

## Changes

If we change something important, we will tell you by email or on the site before it applies.
` }),
  cookies: (c) => ({ title: "Cookies and storage", body: `
> We use only what the site needs to work. There are no analytics, advertising or social media cookies, which is why you will not see a banner asking you to accept them.

## What we store in your browser

| Name | Type | Purpose | Duration |
|---|---|---|---|
| better-auth.session_token | First-party cookie | Keep you logged in. It exists only if you log in | 30 days, renewed with use |${c.google ? "\n| better-auth.state | First-party cookie | Protect the Google login while it completes | Minutes |" : ""}
| compare | Local storage | Remember the cars you choose to compare | Until you remove them or clear your browser data |
| App cache | Browser cache | Load the design and photos faster, and show a page when there is no connection | Until the next version or until you clear it |

On a secure connection the cookie name may start with "__Secure-".

The cache does not store your account pages or conversations.

## Why we do not ask for permission

The law does not require consent for what is strictly necessary for a service you asked for, such as staying logged in or the comparison. If we ever want to use anything else, we will ask first, making it as easy to refuse as to accept, and we will not turn it on without your answer.

## Third-party pages

When you pay you go to Stripe's page, and when you click an ad or an external link, to its owner's page. Their own rules apply there.

Advertising on the site is served from our server. We count how many times each ad is shown and clicked, without storing who did it.

## How to delete it

Log out to remove the cookie. You can delete everything else in your browser settings. If you block the session cookie you can still browse ads, but not log in.
` }),
  condiciones: (c) => ({ title: "Terms of use", body: `
These terms are the agreement between you and ${c.name}, owner of ${c.brand}. If you sell or advertise as a business, the [terms for professionals](/legal/condiciones-profesionales) also apply.

## 1. What we do and what we do not

We provide a place to post vehicle ads, search them and talk to the people who post them. We are not a party to the sale. We do not physically check the vehicles, collect the price, hold deposits or deliver the vehicle.

When something has been checked, we say exactly what. "Report reviewed" means that a person saw the DGT document on the date shown. "Verified dealer" means that we reviewed the business details they provided. Neither guarantees the condition of the car.

## 2. Your account

You must be 18 or over and give true information. Confirm your email, keep your password safe and tell us if someone gets into your account. Do not lend it or open another one to get around a block.

You do not need an account to browse ads or use the tools.

## 3. Posting an ad

- A private person can have ${c.freeAds} active ads at once, free of charge.
- A person reviews every ad before it goes live. It is reviewed again if you change important details, such as the model, year, mileage or photos.
- An ad lasts ${c.listingDays} days and you can renew it for free when the end is near.
- Mark the ad as sold or delete it as soon as the vehicle is no longer available.

You must own the vehicle or have permission to sell it. Describe its real condition, including the defects you know about. The price must be the total, not a down payment or an instalment.

The photos and texts remain yours. You give us permission to store them, resize them and show them in the service while the ad exists. You must have the right to use them.

## 4. Private or professional

If you buy and sell vehicles as an activity, even part-time, you must register as a professional. It is illegal to pose as a private person to avoid obligations towards consumers.

Every ad says who is selling. If it is a private person, consumer protection law does not apply to that sale: there is no legal consumer guarantee, although the Civil Code still makes the seller liable for hidden defects.

## 5. What you cannot post

- Vehicles that are stolen, seized without saying so, or that you cannot sell.
- False mileage, owners, faults or prices.
- Forged documents, plates or permits, or services to alter odometers or emissions.
- Photos of another car or copied without permission.
- Other people's personal data, visible plates or documents containing data.
- The same vehicle more than once, content outside the category, chain messages or hidden advertising.
- Phone numbers, emails or links inside the ad text.
- Insults, threats, hate, sexual content or any illegal content.
- Requests for payment in advance without having shown the vehicle.

You also may not harass people in the chat, send bulk messages, extract data automatically or attack the service.

## 6. How we moderate

A program flags signs worth looking at: a repeated chassis number or plate, a price far below similar cars, a phone used by several accounts or phrases typical of scams. Those signs only help the person who reviews. The decision to reject, remove or block is always made by a person.

Depending on how serious and repeated the breach is, we may not publish an ad, remove it, hide a review, suspend a dealer page or block an account. We block accounts in serious cases, such as a scam, or after repeated breaches.

When we restrict something of yours we send you the facts, the rule we rely on, whether automated means were used and how to appeal.

## 7. Appealing a decision

You can appeal free of charge for **six months** from the link in the email or from your account. Someone who sent a report and disagrees with the result can also do so by writing to us with its number. A person reviews it, and a different one from whoever decided whenever the team allows. You keep your right to go to court.

## 8. Reporting

Anyone can [report](/denunciar) an ad, review, user, message or advertisement. We confirm receipt, a person reviews it and we communicate the decision. We may stop handling reports from someone who repeatedly sends false ones.

If we suspect a crime that threatens someone's life or safety, we tell the police.

## 9. The order of ads

We explain it in [How we rank ads](/como-ordenamos). Paid ads always carry the "Sponsored" label.

The price reference is a statistical estimate, not an appraisal. See [How we estimate prices](/como-calculamos-el-precio).

## 10. Reviews

**About sellers.** Only a buyer who has had a conversation with that seller in which both wrote can leave a review, and only about an experience in the last 30 days. That is what we check. We do not check that there was a purchase. The seller can reply once.

**About models.** Registered users write them and a person reads them before they are published. We do not check that they owned that car.

We publish good and bad reviews. We do not pay for them and do not accept anyone offering something in return. We remove only those that break the law or these terms, not the ones that annoy.

## 11. Promoting an ad

Posting is free. Promotion is optional and paid once:

| Product | Price with VAT | What it does |
|---|---|---|
${c.promos}

- There is no automatic renewal and no later charge.
- If you buy twice, the days add up.
- Promotion improves visibility, but does not guarantee contacts or a sale.
- You pay on Stripe's page and receive a confirmation by email.
- If we remove the ad for breaking these terms, the promotion ends with it. This does not limit the rights the law gives you.

## 12. Withdrawing from a purchase

If you buy as a consumer you have **14 calendar days** from payment to withdraw without saying why. When you pay you ask us to start immediately, so we refund the part you have not used: the price multiplied by the time left and divided by the time contracted. If the service has been fully provided, you can no longer withdraw.

Do it at [Withdraw from a purchase](/desistir) or in your purchases. Any other clear statement sent to ${c.email} is also valid. We refund you by the same payment method within 14 days at most and at no cost.

You can copy this text: "I give notice that I withdraw from the contract for order number (…), paid on (…). Name, account email and date."

## 13. What we answer for

We answer for providing our service with care. We do not answer for the condition of the vehicle, what an advertiser says or whether they keep their word, except where the law makes us responsible, for example if we know about illegal content and do not act.

Nothing here excludes our liability for intent or gross negligence, for personal injury, or the rights the law gives consumers.

We may stop the service for maintenance. If a long outage affects a paid promotion, write to us so we can make up for it.

## 14. Closing the account

You can delete it whenever you like from your profile. The [privacy policy](/legal/privacidad) explains what is deleted. We can close it for the reasons in section 6, with its safeguards.

## 15. Changes

If we make important changes to these terms, we will tell you at least **15 days** in advance. You can close your account before then if you do not agree. Changes do not affect what you have already bought. A change required by law or that fixes a security risk may apply sooner.

## 16. Law, language and disputes

Spanish law applies. If you are a consumer, you can go to the courts where you live and you keep the protection of the mandatory rules of your country of residence. Write to us first at ${c.email}: a message often solves it.

The Spanish version is the binding one. Translations are here to help you.
` }),
  "condiciones-profesionales": (c) => ({ title: "Terms for professionals", body: `
These apply to anyone who sells vehicles or buys advertising on ${c.brand} as part of their business. They complete the [terms of use](/legal/condiciones). If the two conflict, these prevail. They take into account Regulation (EU) 2019/1150 on fairness for business users.

## 1. Registration and verification

We ask for the name or company name, NIF, address, phone, email and, if there is one, registry entry. You declare that you offer only vehicles that comply with the law. A person reviews the details before giving you the verified dealer mark. Until then the mark does not appear.

The mark means that we reviewed those details. It is not a recommendation. If they change, update them as soon as you can.

Your page shows the public the details that identify the seller.

## 2. Your obligations to buyers

- The advertised price is the total, with taxes and compulsory costs. A price that depends on financing may appear only next to the price without financing.
- A used vehicle sold to a consumer carries at least **12 months** of guarantee. We do not accept phrases such as "no guarantee" or "sold as seen".
- For new vehicles state consumption, CO₂ emissions and, for electric ones, range.
- If you advertise financing, give the information required by consumer credit law, including the APR (TAE) with an example.
- If you sell at a distance, inform buyers about the right of withdrawal and respect it.
- Do not use environmental terms without proof. The badge is the DGT's.

## 3. Plans

Without a paid plan you can have ${c.dealerFreeAds} active vehicles. Plans raise the limit:

| Plan | Without VAT | With VAT (${c.vat}) | Includes |
|---|---|---|---|
${c.plans}

Some plans include CSV import and top ads. The full description is at [For dealers](/profesionales).

- You pay in advance and it **does not renew by itself**.
- When it ends, your most recent ads stay visible up to the free limit. The rest are paused, not deleted.
- You buy for your business, so the consumer right of withdrawal does not apply.
- If you need an invoice, ask for it at ${c.email} with your tax details.

## 4. Ranking and treatment

The ranking criteria are in [How we rank ads](/como-ordenamos). A plan does not improve your position in itself. Promotions do, and they are always labelled.

We sell no vehicles of our own and give no advantage to related companies. We do not stop you from offering the same vehicle elsewhere at any price you like.

## 5. Data

You see the views, phone reveals and conversations of your ads. You do not see data about people who only browsed or about other dealers. We see the data you generate in the service and use it to provide it, prevent fraud and calculate price references. We do not sell it to third parties. When you finish you can download a copy before deleting the account.

You are responsible for the buyers' data you receive. Use it only to answer their enquiry, unless you have another legal basis.

## 6. Restricting, suspending and terminating

We may reject or remove an ad, suspend your page or terminate the service for these reasons: false or unproven details, illegal content, breach of obligations to consumers, manipulating reviews, getting around limits or repeated breaches.

If we restrict or suspend, we email you the reasons before or at the same time. If we terminate the whole service, we give you **30 days'** notice, except for a legal obligation, an order from an authority or repeated breaches that we can prove.

You can terminate whenever you like by deleting the account.

## 7. Complaints

Complain free of charge from the link in the decision or from your account for six months. A person replies. For other problems write to ${c.email}. If we cannot agree, we are willing to consider mediation by mutual agreement. You can always go to court.

## 8. Advertising

| Impressions | Without VAT | With VAT (${c.vat}) | Maximum period |
|---|---|---|---|
${c.adPacks}

- We review each campaign before it goes live and again if you change it.
- The campaign ends when it reaches the impressions or the period runs out, whichever comes first.
- We show that it is advertising, who advertises and who pays.
- You can choose only by space, province and make of the page. We offer no targeting of people and accept no pixels or tracking code.
- Figures are counts from our server. We guarantee no clicks or sales.
- We do not accept ads that are illegal, misleading, aimed at minors, for gambling, or for credit or insurance without the information and authorisation required by law.
- You are responsible for the content and the landing page.

## 9. Changes

We give at least **15 days'** notice by email, or more if you need to make technical or commercial adjustments. You can end the contract before then. We do not apply changes retroactively, unless the law requires it or they benefit you.

## 10. Liability and law

Between businesses, we do not answer for expected profit or indirect damage, except for intent or gross negligence. You answer for the damage your illegal ads cause.

Spanish law applies. Disputes go to the courts that the law determines. The Spanish version is the binding one.
` }),
  accesibilidad: (c) => ({ title: "Accessibility", body: `
We want anyone to be able to buy and sell here. This page says what we have done and what is missing.

## Status

Our aim is level AA of the WCAG 2.1 guidelines, the basis of the European standard EN 301 549. **No outside body has audited the site**, so we do not claim full conformity. We check it ourselves during development.

## What we have taken care of

- It works with a keyboard and the focus is visible.
- There is a link to skip to the content.
- Fields have labels and errors appear next to each one.
- Text and background colours were chosen with enough contrast, and colour is never the only signal.
- Text can be enlarged and the page adapts to small screens.
- If your device asks for less motion, we remove animations.

## Known limitations

- Advertisers upload the photos. Their alternative text is generic and does not describe damage or details.
- Wide tables, such as the comparison, scroll sideways on phones.
- The payment page belongs to Stripe and we do not control it.
- The printed contract has not been tested with every PDF reader.
- Texts written by users are not translated: you will see the original language.

## If something makes it hard for you

Write to ${c.email} or use the [form](/contacto) with the topic "Accessibility". Tell us which page it is, what you wanted to do and which assistive technology you use. We will give you the information another way and tell you whether we can fix it.

If the answer does not help, you can turn to your region's authority for accessibility or consumer affairs.

This statement was prepared with version ${c.version} and is reviewed when the site changes in an important way.
` }),
};
