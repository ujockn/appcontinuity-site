---
title: "Free trials and introductory offers: when a trial should unlock access"
published: false
description: "A free trial or introductory offer is paid access while the RevenueCat entitlement is active. How TRIAL, INTRO, Stripe trialing, and a cancel during the trial should update a Capacitor app."
tags:
  - RevenueCat
  - Capacitor
  - Stripe
  - Supabase
canonical_url: https://appcontinuity.com/articles/free-trials-and-introductory-offers/
---

A customer starts a seven-day trial, opens the app, and meets a paywall because the first invoice was $0. Another customer cancels on day two and loses access immediately, even though Apple, Google, and Stripe still consider the trial running. On this stack — React, Capacitor, Supabase Auth, RevenueCat, Stripe on the web — both bugs usually come from treating “no money moved yet” as “not entitled.” We checked the RevenueCat, Apple, Google Play, and Stripe pages linked below on 31 December 2026. Where those pages disagree, this article says so.

The short version: a free trial or introductory offer is paid access while the entitlement is active. RevenueCat reports that period as `TRIAL` or `INTRO`. Stripe reports a free trial as `trialing`. A cancel during the trial keeps access until the trial ends. Access follows `customerInfo.entitlements.active` and `GET /subscribers`. A payment that has not finished is a different path, covered in [pending purchases](https://appcontinuity.com/articles/pending-purchases-ask-to-buy-and-stripe-incomplete/). A failed first charge after the trial is a billing issue, covered in [grace periods and billing retry](https://appcontinuity.com/articles/grace-periods-and-billing-retry/).

## Quick answers

### Should a free trial unlock premium before the first charge?

Yes, if the entitlement is active. Apple starts the subscription immediately and does not bill until the free trial ends. Google Play charges the full amount after the trial, and a cancel during the trial keeps the subscription active until the trial ends. Stripe says a trialing subscription can safely provision the product. On this stack, unlock from customerInfo.entitlements.active and from GET /subscribers, not from a $0 price and not from the paywall copy.

### Does a $0 INITIAL_PURCHASE mean the customer did not subscribe?

No. RevenueCat sends INITIAL_PURCHASE when a new subscription is purchased, including a trial. period_type TRIAL means a free trial, and price can be 0. period_type INTRO means an introductory price, which is a paid discount, not a free trial. Write the Supabase row after re-fetching GET /subscribers and checking whether the entitlement is active. A $0 trial that started is not the same as a pending payment that has not finished.

### What happens if the customer cancels during the trial?

Keep access until the trial ends. RevenueCat sends CANCELLATION and leaves the entitlement active for the rest of the trial, then EXPIRATION when the trial duration elapses. Google Play says the same: a cancel during the free trial keeps the subscription active until the trial ends, and the customer is not charged. Apple asks customers to cancel at least 24 hours before the trial ends. RevenueCat notes that a cancel less than 24 hours before an Apple trial expires can produce CANCELLATION followed by RENEWAL.

### How should a Capacitor paywall decide whether to show free-trial text?

Do not hardcode free-trial text. On iOS, checkTrialOrIntroductoryPriceEligibility is the eligibility check, and the store payment sheet still shows the real offer. Android always returns INTRO_ELIGIBILITY_STATUS_UNKNOWN for that call. On Google Play, read subscriptionOptions: an ineligible new-customer or upgrade offer is omitted. If you pass a package to the purchase call, RevenueCat applies the longest eligible free trial, else the cheapest eligible introductory offer, else the base plan. Offers tagged rc-ignore-offer are skipped.

### When should a Stripe trialing subscription unlock the Capacitor app?

When RevenueCat shows the entitlement active for the same App User ID. Stripe says trialing can safely provision the product, and the subscription becomes active when the first payment succeeds. That is different from incomplete, which waits for the first invoice. A Checkout trial can report payment_status paid after the $0 trial invoice. Attach the Stripe subscription to the Supabase user id, then let the iPhone and Android apps read the same entitlement. A store Restore button does not restore a Stripe trial.

### Which RevenueCat webhook means the trial converted to a paid subscription?

RENEWAL, often with is_trial_conversion true. RevenueCat says that field is included only on RENEWAL and means the previous period was a free trial. Access usually does not change at conversion if the entitlement was already active. Re-fetch GET /subscribers anyway, and update period type and expiration on the Supabase row. If the first paid charge fails, that is a billing issue, covered in the grace-period article, not a trial cancel.

## What a trial is on this stack

A free trial is a subscription period the customer can use before the regular price is charged. An introductory offer is the wider store term: Apple’s three types are a free trial, pay as you go, and pay up front. Pay as you go charges a reduced price each period for a set duration. Pay up front charges one introductory price for a set duration. Both still renew at the regular price when the introductory period ends. Google Play offers can contain a free-trial phase, an introductory-price phase, or both. After those phases, the subscription renews at the base-plan price.

None of those states is a pending purchase. The store or Stripe has already started the subscription. The customer should already have the entitlement. Unlocking only after the first paid renewal locks out every trial customer. Treating a $0 webhook as “ignore this event” does the same thing on the server.

Gate the screen on the entitlement. Use `periodType` for copy such as “trial ends on”, not as a second access check. The API should trust the subscriber snapshot, the same way it does after a refund or a product change. The webhook map this sits next to is in [refunds, transfers, and which webhook actually updates access](https://appcontinuity.com/articles/refunds-transfers-and-which-webhook-updates-access/).

The free [RevenueCat Capacitor Stripe entitlement checklist](https://appcontinuity.com/checklist/) is the place to confirm the app unlocks from the entitlement, including while a trial is still running.

## App Store: one introductory offer per subscription group

Apple’s [introductory-offer](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-introductory-offers-for-auto-renewable-subscriptions/) page says you can create an introductory offer for each subscription product, and that each person is eligible to redeem one introductory offer per subscription group. If a customer uses a free trial and then upgrades to another product in the same group that also has a free trial, they are not eligible for the second offer. You can have one current and one future introductory offer per storefront. Once created, an introductory offer cannot be edited; delete it and create a new one.

Apple’s [implementing introductory offers](https://developer.apple.com/documentation/storekit/implementing-introductory-offers-in-your-app) page says new subscribers are always eligible. Lapsed subscribers who renew are eligible if they have not previously used an introductory offer for that product or any product in the same subscription group. Existing subscribers are not eligible for an introductory offer on any product in the same group, including when they upgrade, downgrade, or crossgrade, even if they never consumed an offer. Display the offer only after you know the customer is eligible. Apple’s older receipt advice is to check `is_trial_period` and `is_in_intro_offer_period`. On this stack, RevenueCat is the purchase client, so the app reads eligibility through the SDK and still lets the payment sheet have the last word.

RevenueCat’s [free trials and promotional offers](https://www.revenuecat.com/docs/subscription-guidance/subscription-offers) page says Apple applies an introductory offer automatically when the customer is eligible. That is outside the Purchases SDK. If the payment sheet does not show the offer, check eligibility and wait for product propagation. RevenueCat says propagation can take longer than 24 hours, and one product can be ready before another. On iOS the SDK reads offers from StoreKit, while the dashboard reads them from App Store Connect. An offer can appear in the dashboard and still be missing in the app. When StoreKit does not return the offer, the eligibility check returns `noIntroOfferExists`, the same value as a product that never had an offer.

Apple’s [cancel-a-subscription](https://support.apple.com/en-us/118428) page says that if the customer signed up for a trial and does not want to renew, they should cancel at least 24 hours before the trial ends. RevenueCat’s [event-flow](https://www.revenuecat.com/docs/integrations/webhooks/event-flows) page repeats that Apple rule, and adds the support case: a cancel less than 24 hours before the trial expires can produce `CANCELLATION` followed by `RENEWAL`. Do not revoke on that cancel. Re-read the entitlement.

## Google Play: offers, eligibility, and a 3-day minimum trial

Google’s [subscription](https://support.google.com/googleplay/android-developer/answer/12154973) help says an offer is available only to users who meet the eligibility criteria, and that offers can provide a free trial, introductory pricing, or both, through one or more phases. A free-trial phase can last from 3 days to 3 years. After the offer phases, the subscription renews at the base-plan price. Play Console’s [create-and-manage](https://support.google.com/googleplay/android-developer/answer/140504) page says you must state the offer terms in the app: how much the customer will be charged, how often, how to cancel, and whether a subscription is required to use the app.

Play has three eligibility criteria:

- **New customer acquisition.** Play decides eligibility. You can require that the customer never had this subscription, or never had any subscription in the app. RevenueCat says an ineligible offer does not appear in `subscriptionOptions`.
- **Upgrade.** The customer must currently hold a specified subscription. An ineligible upgrade offer is also omitted from `subscriptionOptions`.
- **Developer determined.** Play does not evaluate eligibility. RevenueCat says these offers always appear in `subscriptionOptions`, and you decide whether to apply them. Developer-determined offers cannot be bought outside the app.

Google’s [subscriptions](https://developer.android.com/google/play/billing/subscriptions) page says Play verifies that the user has a valid payment method before a free trial starts. Some customers see that verification as a temporary hold. After the trial, Play charges the full subscription amount. If the customer cancels at any time during the free trial, the subscription stays active until the trial ends, and they are not charged when the trial ends.

Play promo codes are a separate path. RevenueCat’s [Google Play offers](https://www.revenuecat.com/docs/subscription-guidance/subscription-offers/google-play-offers) page says subscription promo codes are limited to a free trial, and that a promo-code trial overrides the subscription’s own free-trial length, even if the promo trial is longer. In the RevenueCat dashboard, a redeemed subscription promo code shows as a trial of the promotion’s length. Promo codes apply only to a backwards-compatible base plan.

### What the RevenueCat Android SDK applies automatically

If you pass a `Package` or `StoreProduct` to the purchase call, RevenueCat applies an available free trial or introductory offer. The documented order is: the longest free trial the customer is eligible for; if there is none, the cheapest introductory period they are eligible for; otherwise the base plan. Tag an offer `rc-ignore-offer` if it should never be chosen by that automatic pick. Developer-determined offers are included in the automatic pick unless you tag them. The [Play review article](https://appcontinuity.com/articles/play-review-item-could-not-be-found/) covers the failure that follows from hardcoding an offer token Play did not return for this account.

For more control, purchase a specific `subscriptionOptions` entry. `defaultOption` is the longest free trial or the cheapest introductory offer. A customer who already used a new-customer free trial will not see that offer in `subscriptionOptions`.

## What the Capacitor app should do

Decide access from the entitlement. Read `periodType` only to explain the current period. The Capacitor plugin’s entitlement object documents `periodType` as `NORMAL`, `INTRO`, `TRIAL`, or `PREPAID`. If `periodType` is `TRIAL`, `expirationDate` is the trial expiration. RevenueCat’s CustomerInfo guide also lists a promotional period type. The Capacitor `PeriodType` union in the current plugin README does not include `PROMOTIONAL`. Webhooks do: `period_type` can be `TRIAL`, `INTRO`, `NORMAL`, `PROMOTIONAL`, or `PREPAID`. A promotional grant is a RevenueCat grant, not a store trial. Access still follows whether the entitlement is active.

```js
import {
  Purchases,
  INTRO_ELIGIBILITY_STATUS,
} from '@revenuecat/purchases-capacitor';

export function entitlementActive(customerInfo) {
  const premium = customerInfo.entitlements.active['premium'];
  return {
    hasAccess: typeof premium !== 'undefined',
    periodType: premium?.periodType ?? null,
    expirationDate: premium?.expirationDate ?? null,
    willRenew: premium?.willRenew ?? false,
  };
}

export async function iosTrialCopy(productIdentifier) {
  const result = await Purchases.checkTrialOrIntroductoryPriceEligibility({
    productIdentifiers: [productIdentifier],
  });
  const status = result[productIdentifier]?.status;
  // Unknown or ineligible: show the regular price, not trial text.
  return status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE;
}

export function playHasFreeTrial(storeProduct) {
  return Boolean(storeProduct.subscriptionOptions?.some(
    (option) => option.freePhase != null,
  ));
}
```

Replace `'premium'` with your entitlement identifier. The Capacitor `SubscriptionOption` documents `freePhase` as the free-trial pricing phase. Read the options the store returned. Do not hardcode a “7-day free trial” string. The iOS eligibility method is documented as iOS only. The Capacitor types say Android always returns `INTRO_ELIGIBILITY_STATUS_UNKNOWN`, and that the safe course on unknown is to show the non-intro price. RevenueCat’s eligibility check is best-effort. The payment sheet shows the real offer.

On iOS, `introPrice` on the store product is the introductory price StoreKit returned. A null `introPrice` can mean there is no offer, or that StoreKit has not propagated the offer yet. Do not treat a dashboard screenshot as proof the app can show the trial.

Identity still has to be right before any of this matters. The App User ID is the Supabase `user.id`. Rules are in [mapping Supabase Auth user IDs to RevenueCat](https://appcontinuity.com/articles/mapping-supabase-auth-to-revenuecat/). A trial started on an anonymous id, followed by `logIn`, is the alias case in that article. On the web, `@revenuecat/purchases-capacitor` does not run. The plugin install is in [setting up @revenuecat/purchases-capacitor](https://appcontinuity.com/articles/setup-revenuecat-purchases-capacitor/).

If the customer cancels during the trial, `willRenew` becomes false and `unsubscribeDetectedAt` can be set, while the entitlement stays active until `expirationDate`. Show “trial ends on” rather than locking the app. There can be a delay of a few hours before those fields match the store, unless platform server notifications are connected.

## Stripe: trialing is not incomplete

Stripe is the web half of this stack. Stripe’s [subscription overview](https://docs.stripe.com/billing/subscriptions/overview) says that if you create a trial to delay the first charge, the initial status is `trialing`, and the subscription becomes `active` when the trial ends and payment succeeds. The status table says a `trialing` subscription can safely provision the product. That is the opposite of `incomplete`, which waits up to 23 hours for the first invoice on a `charge_automatically` subscription with no trial. The pending-purchases article covers `incomplete`. Do not reuse that wait for a trial.

Stripe currently documents two trial integrations. The [free trial periods](https://docs.stripe.com/billing/subscriptions/trials/free-trials) page is marked legacy and uses `trial_end` or `trial_period_days`. The trial must be 730 days or less. Stripe still creates an invoice at the start, for $0, with free-trial wording. Checkout’s [free-trial](https://docs.stripe.com/payments/checkout/free-trials) page still documents `subscription_data.trial_period_days` and `subscription_data.trial_end`. Stripe’s newer recommendation for new integrations is [trial offers](https://docs.stripe.com/billing/subscriptions/trials), which need flexible billing mode and cannot be combined with `trial_end` or `trial_period_days`. A paid trial offer does not use `trialing`; Stripe says that status is `active`, `incomplete`, or `past_due`, because a paid trial needs a successful payment to begin. This stack’s usual web sale is Checkout. Read which trial path your Checkout Session actually creates before you copy a status rule from the other path.

By default, Checkout collects a payment method for use after the trial. You can start a trial without a payment method by setting `payment_method_collection=if_required`. Then `trial_settings.end_behavior.missing_payment_method` decides what happens if no payment method is present when the trial ends:

| Setting | What Stripe does | Access note |
| --- | --- | --- |
| `create_invoice` (default) | Creates an invoice. If it cannot be paid, the subscription moves to `past_due`. | A failed first charge is a billing issue, not a trial cancel. |
| `cancel` | Cancels the subscription immediately. | Re-read RevenueCat. Do not keep a local trial flag after the entitlement ends. |
| `pause` | Sets status to `paused`. Invoices stop until the subscription is resumed. | The grace-period article covers why a Stripe pause can look like a payment failure in RevenueCat webhooks. |

Stripe’s [subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks) page says `customer.subscription.trial_will_end` is sent 3 days before the trial ends, or immediately if the trial is shorter than 3 days or is ended early. Stripe’s [trial compliance](https://docs.stripe.com/billing/subscriptions/trials/manage-trial-compliance) page says that when reminder emails are enabled, Stripe sends a reminder 7 days before the trial ends, or as soon as a shorter trial begins. Those reminder emails are not sent in a sandbox. Card-network rules still apply if you send your own mail. None of those Stripe events is a RevenueCat webhook. After Stripe changes, re-read the RevenueCat subscriber for the same App User ID.

A Checkout Session for a trial can complete with `payment_status` of `paid` after the $0 trial invoice. That is not permission to skip RevenueCat. The pending-purchases article already notes that a free trial can report `paid`, and that `trialing` is not `incomplete`. Unlock the web app and the Capacitor app from the entitlement.

### When RevenueCat sees the Stripe trial

RevenueCat only knows about that Stripe subscription if it is attached to the same App User ID the app passes to `Purchases.logIn`. That attach is the subject of [why a Stripe subscriber hits a paywall](https://appcontinuity.com/articles/why-a-stripe-subscriber-hits-a-paywall/) and [same premium access on web, iPhone and Android](https://appcontinuity.com/articles/same-premium-access-on-web-iphone-android-with-stripe-revenuecat/). RevenueCat’s Stripe setup page says free trials from external Stripe purchases are reflected in Charts and customer events. The short [Stripe free trials](https://www.revenuecat.com/docs/subscription-guidance/subscription-offers/stripe-free-trials) guide only covers adding trial days in Stripe. A store Restore button does not restore a Stripe trial. If the web success page unlocks from the URL alone, the iPhone app can still be right to show a paywall.

Store trial eligibility is per store account, not per Supabase user. Apple counts one introductory offer per subscription group on the Apple Account. Play’s new-customer rule is about entitlement to the subscription or the app. Stripe does not apply those store rules for you. A customer who already used an App Store trial can still start a Stripe trial unless you add your own check. If you need one trial per person across web and stores, that rule lives in your checkout, not in RevenueCat’s store eligibility APIs.

RevenueCat Billing is a different web path, with its own trial-eligibility settings. This stack’s usual web sale is Stripe Checkout attached to RevenueCat. Do not copy RevenueCat Billing’s “everyone can trial again” setting onto a Stripe Checkout trial.

## What to write in Supabase

The Capacitor cache is for the screen in front of the user. The API should trust the subscriber snapshot. After a trial starts you should see `INITIAL_PURCHASE` with `period_type` of `TRIAL` or `INTRO`. Handle it the way the refunds article handles every other event:

1. Do not refuse access because `price` is 0. A started trial is a purchase. A pending payment that has not finished is the other article.
2. When a webhook arrives, call `GET /v1/subscribers/{app_user_id}` and upsert the Supabase row from whether the entitlement is active. Make the handler idempotent on `event.id`.
3. If the snapshot shows the entitlement active, write that, including during `TRIAL` or `INTRO`. Store period type and expiration if the product UI needs them. Do not make `period_type === 'NORMAL'` a condition of access.
4. On `CANCELLATION` during a trial, keep the row entitled while the snapshot still shows the entitlement active. Revoke on `EXPIRATION`, after the re-read.
5. On `RENEWAL` with `is_trial_conversion`, refresh expiration and period type. Access usually stays the same. If the snapshot shows the entitlement inactive, the conversion charge failed or the trial ended unpaid.
6. If Stripe is `trialing` but RevenueCat has no entitlement, the attach is missing. Fix the App User ID. Do not invent a local premium flag on the web app only.

Map the RevenueCat app user id the way you already do for other webhooks: the Supabase `user.id` you passed to `Purchases.logIn`, plus aliases. The REST customer sample uses a lowercase `period_type` of `normal`. Webhook `period_type` values are uppercase. Compare carefully if you store the field.

## How to test it

A paid sandbox purchase with no trial does not exercise this path. The general sandbox and Play internal setup is in [testing subscriptions end to end](https://appcontinuity.com/articles/testing-subscriptions-in-sandbox-and-play-internal/). The trial-specific cases:

### App Store sandbox

Use a fresh sandbox account. Apple’s [sandbox account](https://developer.apple.com/help/app-store-connect/test-in-app-purchases/manage-sandbox-apple-account-settings/) page says the default renewal rate is 1 month = 5 minutes, and that subscriptions renew up to 12 times. Confirm the paywall shows trial terms only when the eligibility check says eligible, start the trial, and confirm the entitlement is active while `periodType` is `TRIAL` and the Supabase row is entitled. Let the shortened trial convert, and confirm `RENEWAL` with the entitlement still active. Repeat with a second purchase on the same account after the first trial: the paywall should not promise another introductory offer in the same subscription group. Clear the sandbox purchase history, or use a new account, before you retest eligibility. Apple’s sandbox page documents Clear Purchase History for that reset.

### Google Play license testers

Google’s [test subscriptions](https://developer.android.com/google/play/billing/test/subscriptions) page says a license-tester free trial lasts 3 minutes, and that introductory price periods use the same shortened length as the subscription test period. Test renewals renew a maximum of six times, not counting free trials and introductory periods. Start a trial with “Test card, always approves.” Confirm access during the 3-minute trial. Cancel during the trial and confirm access remains until the trial ends, with no charge. Play Billing Lab can let a license tester redeem a free trial or introductory offer again without a new account. Use that when you need a second eligibility pass. An ineligible account should not see the new-customer offer in `subscriptionOptions`.

### Stripe test clocks

RevenueCat’s Stripe setup notes say Stripe Billing sandbox subscriptions use full subscription periods. Stripe trials are not shortened the way Play trials are. Start Checkout with a trial, confirm the entitlement is active while Stripe is `trialing`, and confirm the iPhone or Android app unlocks for the same Supabase user without a store purchase. A Stripe [test clock](https://docs.stripe.com/billing/testing) can advance billing time in Stripe. RevenueCat says it continues to use real time, so customer status and events in RevenueCat may not match what the test clock shows. After the clock moves, re-read both Stripe and `GET /subscribers` before you trust the conversion. Repeat with a trial that has no payment method and `missing_payment_method` set to `cancel`, and confirm the entitlement ends when RevenueCat says it has. Replay the RevenueCat webhook and confirm one Supabase write. Stripe does not send trial reminder emails in a sandbox.

## Short checklist

- A started free trial or introductory offer unlocks while the entitlement is active. A $0 price is not a reason to wait.
- `TRIAL` is a free trial. `INTRO` is a paid introductory price. Neither one is a pending payment.
- A cancel during the trial keeps access until `EXPIRATION`. Apple’s 24-hour cancel window can produce `CANCELLATION` then `RENEWAL`.
- iOS trial copy uses the eligibility check. Android trial copy uses `subscriptionOptions`. Free-trial text is not hardcoded.
- Stripe `trialing` unlocks after the subscription is attached to the same App User ID. Restore purchases does not restore a Stripe trial.
- Trial conversion is `RENEWAL`. The Supabase row still changes from `GET /subscribers`.
- An eligible trial, an ineligible repurchase, a cancel during the trial, and a Stripe trial conversion have each been run once. The printable list is the [entitlement checklist](https://appcontinuity.com/checklist/).

## When to hire this out

If a trial already meets a paywall, or a cancelled trial stays unlocked after it ends, a free fit check is the next step. We reply within 1–2 business days about whether the stack matches. If it does, we confirm scope in writing. If it does not, we say so. Public prices: Continuity Audit at $1,250, Integration at $6,500, and optional Continuity Care at $750/month. For the first three good-fit Integration clients, Integration is $4,900 instead of $6,500, in exchange for a short case study or quote. Prefer to check the row yourself first? Use the [free entitlement checklist](https://appcontinuity.com/checklist/).

AppContinuity is a solo developer service for fixed-scope RevenueCat integration and sandbox acceptance testing in React/Capacitor apps with Supabase Auth and Stripe web billing. The aim is that paid access gives the same answer on web, iPhone and Android.
