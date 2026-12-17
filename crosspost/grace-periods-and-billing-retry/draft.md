---
title: "Grace periods and billing retry: when a failed renewal should not revoke access"
published: false
description: "A failed App Store, Google Play, or Stripe renewal is not an expiration. How RevenueCat billing issues, grace periods, and Play account hold should change access in a Capacitor app."
tags:
  - RevenueCat
  - Capacitor
  - Stripe
  - Supabase
canonical_url: https://appcontinuity.com/articles/grace-periods-and-billing-retry/
---

A renewal charge fails. The card expired, the bank declined it, or the Play instrument is out of date. Support then sees two opposite bugs: a paying customer locked out while the store is still retrying, or a customer who failed to pay and still has premium weeks later. On this stack — React, Capacitor, Supabase Auth, RevenueCat, Stripe on the web — both bugs usually come from treating `BILLING_ISSUE` as “turn premium off.” We checked the RevenueCat, Apple, Google Play, and Stripe pages linked below on 17 December 2026. Where those pages disagree, this article says so.

The short version: a failed charge is not an expiration. During a store grace period the RevenueCat entitlement stays active. Access ends when the grace period ends without a successful charge, which is an `EXPIRATION`, or when your Stripe failed-payment setting tells RevenueCat to revoke. The webhook map that this sits next to is [refunds, transfers, and which webhook actually updates access](https://appcontinuity.com/articles/refunds-transfers-and-which-webhook-updates-access/). The install and identity wiring is in [setting up @revenuecat/purchases-capacitor](https://appcontinuity.com/articles/setup-revenuecat-purchases-capacitor/).

## Quick answers

### Should I revoke access when RevenueCat sends a BILLING_ISSUE webhook?

No. A BILLING_ISSUE webhook means a charge attempt failed. It does not mean the subscription has expired. RevenueCat also sends CANCELLATION with cancel_reason BILLING_ERROR at that moment, and it sends only one BILLING_ISSUE until a renewal succeeds or the subscription ends and is restarted. Those events can arrive out of order. Re-fetch GET /subscribers, keep access while that snapshot still shows the entitlement active (including during a store grace period), and revoke only when a later snapshot shows it inactive. That inactive state is what EXPIRATION with expiration_reason BILLING_ERROR is for, after a grace period ends without a successful charge. Make the handler idempotent on event.id.

### Does a RevenueCat entitlement stay active during an App Store or Google Play grace period?

Yes, once the store has reported the grace period. RevenueCat keeps the entitlement active through the grace period and revokes it with an EXPIRATION event if billing has not succeeded by the end. A grace period you configured in App Store Connect or Play Console does not keep the entitlement active at the exact moment the previous period ends. Access continues through grace only after the store reports that the subscription is in a grace period or otherwise extends the period. On Google Play, active entitlements can be empty for a short time after the previous period ends, before that update arrives, even though RevenueCat has not sent EXPIRATION yet.

### What is the difference between a Google Play grace period and account hold?

During a grace period the subscriber should keep access while Google retries the payment. If the payment is still unresolved when grace ends, the subscription can enter account hold, and the subscriber should not have access. Play enables a grace period and account hold by default on auto-renewing base plans. The default account hold length is 60 days minus the grace period, unless you set another length. Recovering during the grace period does not move the renewal date. Recovering from account hold does: the billing date moves to the date of recovery, and the purchase token stays the same. If you set the grace period to 0 days, Play still waits at least one day (a silent grace period) and the subscription stays in the ACTIVE state during that day.

### How long is Apple’s billing grace period, and how is that different from billing retry?

Billing retry and Billing Grace Period are different. After a renewal payment fails, the App Store attempts to collect payment for up to 60 days (billing retry). Billing Grace Period is optional. You turn it on per app in App Store Connect, not per product, and choose 3, 16, or 28 days. Monthly and longer subscriptions use the length you chose. Weekly subscriptions are 3 days if you chose 3, and 6 days if you chose 16 or 28. During the grace period the subscriber keeps access. After it ends, billing retry can continue without that access until Apple collects payment or the retry period ends. Those production lengths do not apply in sandbox. Sandbox grace and retry lengths follow the tester’s subscription renewal rate. At the default rate (1 month = 5 minutes), a monthly subscription’s sandbox grace period is 5 minutes and billing retry is 10 minutes. Billing Grace Period does not apply to monthly subscriptions with a 12-month commitment.

### Why is grace_period_expires_date null for a Stripe subscription in RevenueCat?

RevenueCat documents that grace_period_expires_date is always null for Stripe subscriptions, including subscriptions in a billing retry period. Stripe folds the retry window into the expiration date of the new transaction, and updates expires_date if every retry fails. Decide access from the entitlement on GET /subscribers, not from that null field. RevenueCat’s grace-period page says it revokes access if your Stripe setting cancels the subscription or marks it unpaid after retries, and does not revoke access if the setting leaves the subscription past due. Stripe’s current retries page also offers pausing an eligible subscription. A Stripe pause and a Stripe payment failure currently produce the same RevenueCat webhook events, so the event name alone cannot tell them apart.

### How do I ask a Capacitor user to fix a failed subscription payment?

On iOS 16.4 and later, RevenueCat documents that the App Store shows a system sheet asking the customer to update their payment method when they open the app during a billing issue. Google Play can show its own in-app message with a link to fix the payment method. The Purchases SDK shows those store messages automatically unless you set shouldShowInAppMessagesAutomatically to false. To show them at a time you choose, turn that flag off in Purchases.configure and call Purchases.showInAppMessages with IN_APP_MESSAGE_TYPE.BILLING_ISSUE. On iOS older than 16, that call resolves immediately and shows nothing. For a Stripe subscriber on the web, send them to the Stripe Customer Portal payment-method flow. Update the payment method the failing subscription actually charges: if the subscription has its own default payment method, updating only the customer’s invoice default does not change what Stripe retries. A Stripe purchase cannot be restored from the Capacitor app the way an App Store or Play purchase can.

## What a failed renewal is

RevenueCat sends `BILLING_ISSUE` when a charge attempt fails because the payment method is invalid or expired. It sends that event once. Further failed attempts do not send another `BILLING_ISSUE` unless a renewal succeeds in between, or the subscription ends and is started again. In the rare case where the failure happens on the initial purchase, before the store creates a purchase token, RevenueCat may not record the billing issue at all.

The [billing-issue event flow](https://www.revenuecat.com/docs/integrations/webhooks/event-flows) says RevenueCat dispatches `BILLING_ISSUE` and `CANCELLATION` with `cancel_reason` `BILLING_ERROR` together. If grace periods are off, it also dispatches `EXPIRATION` at that moment and revokes the entitlement. If grace periods are on, the customer keeps the entitlement while the store retries. At the end of the grace period, a failed recovery sends `EXPIRATION` and revokes the entitlement. A successful charge during the grace period sends `RENEWAL` and leaves the entitlement in place. RevenueCat notes that this `RENEWAL` can show up in Customer History *before* the billing issue, so timestamps matter more than list order. The three events can also arrive at your server in a different order than they were dispatched.

RevenueCat’s event reference says you can ignore `BILLING_ISSUE` if you already listen for `CANCELLATION` with `cancel_reason=BILLING_ERROR`. That sentence is about detecting the failure. It is not permission to revoke. `CANCELLATION` with `BILLING_ERROR` fires as soon as the billing issue is detected. `EXPIRATION` with `expiration_reason` `BILLING_ERROR` fires if the grace period, when you have one, ends without a recovered payment. The handler shape — verify the webhook, dedupe on `event.id`, `GET /subscribers`, write the entitlement — is the one in the [refunds and transfers article](https://appcontinuity.com/articles/refunds-transfers-and-which-webhook-updates-access/). Apply it here too.

The free [RevenueCat Capacitor Stripe entitlement checklist](https://appcontinuity.com/checklist/) includes the billing-issue check: a failed charge is not an immediate revoke, and expiration is applied from the re-read.

## App Store: billing retry is up to 60 days, grace is shorter

Apple’s [Reducing Involuntary Subscriber Churn](https://developer.apple.com/documentation/storekit/reducing-involuntary-subscriber-churn) guide says that when a renewal charge fails, the subscription enters a billing retry state and the App Store attempts to collect payment for up to 60 days. If Apple recovers the subscription inside those 60 days, the new billing date is the recovery date.

[Billing Grace Period](https://developer.apple.com/help/app-store-connect/manage-subscriptions/enable-billing-grace-period-for-auto-renewable-subscriptions/) is optional, and it is shorter than that retry window. You turn it on once per app in App Store Connect (Subscriptions → Billing Grace Period). It applies to every auto-renewable subscription in the app. You cannot set a different length per product. The choices are 3, 16, or 28 days:

| Subscription | If you choose 3 days | If you choose 16 days | If you choose 28 days |
| --- | --- | --- | --- |
| Weekly | 3 days | 6 days | 6 days |
| Monthly and yearly | 3 days | 16 days | 28 days |

Apple also says Billing Grace Period does not apply to monthly subscriptions with a 12-month commitment. You choose whether grace applies to all renewals (including a free offer moving to paid) or only to paid-to-paid renewals, and whether it is on in sandbox only or in sandbox and production. Edits can take up to 24 hours and apply to upcoming renewals. Someone already inside a grace period keeps the length they were given.

During the grace period the subscriber keeps access, and a recovery inside that window does not interrupt days of paid service. After the grace period, billing retry can continue, and the subscriber should not keep that grace access. Apple says a recovery after grace, but still inside billing retry, renews on the recovery date and starts a new billing cycle. StoreKit exposes this as `isInBillingRetry` and `gracePeriodExpirationDate` (nil when the subscription is not in a billing grace period). In the Capacitor app you do not need to read StoreKit yourself. RevenueCat’s entitlement stays active for the reported grace period, and `EXPIRATION` is the revoke signal when grace ends unpaid.

If you never turn Billing Grace Period on, RevenueCat’s event flow says you get `EXPIRATION` immediately and the entitlement is revoked, while Apple can still retry the charge for up to 60 days. A recovery in that window is a new billing cycle, and your server should unlock again only after `GET /subscribers` shows the entitlement active. RevenueCat’s billing-issue flow documents `RENEWAL` for a recovery *during* the grace period. It does not name a separate event for a recovery after `EXPIRATION`. Re-fetch rather than guessing the event name.

## Google Play: grace keeps access, account hold does not

Play’s [subscription lifecycle](https://developer.android.com/google/play/billing/lifecycle/subscriptions) splits a failed renewal into a grace period, then an account hold. During grace, the user should keep the subscription. `queryPurchasesAsync()` still returns the purchase, and the subscription resource is `SUBSCRIPTION_STATE_IN_GRACE_PERIOD` with `autoRenewEnabled = true`. Play extends `expiryTime` while grace lasts. If the user fixes payment during grace, the renewal date does not move. If they do not, the subscription enters account hold and they lose entitlement.

During account hold you should block access. `queryPurchasesAsync()` does not return the purchase. The subscription state is `SUBSCRIPTION_STATE_ON_HOLD`, and `expiryTime` is in the past. Play’s real-time notification is `SUBSCRIPTION_ON_HOLD`. If the user fixes payment, Play sends `SUBSCRIPTION_RECOVERED`, the purchase token stays the same, the billing date moves to the recovery date, and you restore access. If hold ends unpaid, Play sends `SUBSCRIPTION_CANCELED` and then `SUBSCRIPTION_EXPIRED`.

Both are on by default for auto-renewing base plans. You set the grace length per base plan in Play Console. The Play Developer API says an omitted `gracePeriodDuration` uses a default based on the billing period, and that acceptable values are whole days from 0 up to the lesser of 30 days and the base plan’s billing period. The current lifecycle page does not publish a single default number of days, so read the length on the base plan instead of assuming one. Account hold’s default length is calculated as 60 days minus the grace period. The API says the sum of grace and account hold must be between 30 and 60 days inclusive. Play Console help says the two durations must total 30 days or more, and that a shorter-than-default value can recover fewer subscriptions. Changing the grace length does not change a user who is already in grace.

A grace period of 0 days is not instant. Play still waits at least one day, a silent grace period, and the subscription stays `ACTIVE` during that day. You do not get a grace-period notification until that silent day ends. Google’s lifecycle page also says that before account hold, Play makes additional charge attempts for up to 48 hours and the user keeps access during those attempts. That is Play’s description of the transition into hold. It is separate from the grace length you configure, and from RevenueCat’s offline cache.

RevenueCat follows the same access rule once Play has reported the state: the entitlement stays active during a reported grace period, and `EXPIRATION` revokes it when grace ends unpaid. When account hold is enabled, that is the moment hold begins and the customer should already be locked out. A Play pause is a different feature. `SUBSCRIPTION_PAUSED` means a pause is scheduled for the end of the current period. Do not revoke on that event. The refunds article covers the pause webhook. Do not treat it as a billing issue.

### The short gap before Play reports grace

RevenueCat’s [Google Play renewal extensions](https://www.revenuecat.com/docs/customers/google-play-renewal-extensions) page says active entitlements can be empty for a short time after the previous period ends, before Play reports grace or extends `expiryTime`. Configuring a grace period in Play Console does not fill that window by itself. RevenueCat has not sent `EXPIRATION` yet. A V2 subscription can still show as active and set to renew. If you hard-gate on empty entitlements, a paying customer can lose access for minutes or hours.

RevenueCat’s optional soft-check, which we would use only for Play subscriptions: when entitlements are empty, the period end is only recently past (their example is less than six hours), and auto-renew is still on, treat the customer as renewal-pending. Wait for `SUBSCRIPTION_EXTENDED`, `RENEWAL`, or `BILLING_ISSUE` before you revoke. A real expiry will not match that shape for long, and an `EXPIRATION` event is still the revoke. The six-hour figure is RevenueCat’s example, not a second grace period you invent in Supabase.

## Stripe: the grace date is always null

Stripe is the web half of this stack. A failed renewal on a `charge_automatically` subscription moves it to `past_due`. [Smart Retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries) are on by default for new Stripe accounts, configured for up to 8 retries within 2 weeks. You can set the window to 1 week, 2 weeks, 3 weeks, 1 month, or 2 months, or replace it with up to three custom retries. Stripe does not retry when there is no payment method, the issuer returns a hard decline, the card is India-issued, the Connect account is disconnected, or the payment method does not support automatic retries (Stripe names Cash App Pay and Amazon Pay). Hard declines stay scheduled, and the charge runs only after Stripe sees a new payment method.

After the retry schedule, Stripe’s retries page offers four outcomes: cancel the subscription, mark it unpaid, leave it `past_due`, or pause an eligible subscription. Pause requires flexible billing mode. Stripe’s [cancel-subscriptions](https://docs.stripe.com/billing/subscriptions/cancel) page says subscriptions cancel automatically after up to eight unsuccessful attempts, and that you can configure the number of attempts. RevenueCat’s [grace-period page](https://www.revenuecat.com/docs/subscription-guidance/how-grace-periods-work) says that if you have not changed this setting, the default is to cancel after all retries fail. Use the Stripe Dashboard value you actually saved. The pages agree that the outcome is a setting, and they were written against different Dashboard layouts: Stripe’s current page is Billing → Revenue recovery → Retries. RevenueCat still says Settings → Billing → Subscriptions and email → Manage failed payments.

What RevenueCat does with the three outcomes it documents:

- **Cancel the subscription.** RevenueCat revokes access and sends `CANCELLATION` with reason `BILLING_ERROR`.
- **Mark the subscription unpaid.** RevenueCat revokes access and keeps sending `RENEWAL` events with a zero price while the invoice stays open. A later zero-price renewal is not a new paid period. Keep the row revoked while the entitlement is inactive.
- **Leave the subscription past due.** RevenueCat does not revoke access, and it keeps sending zero-price `RENEWAL` events. RevenueCat also says no further payments are attempted. Stripe’s current retries page says a subscription left `past_due` still generates invoices and charges according to your retry settings. Where those two sentences disagree, Stripe describes Stripe, and RevenueCat describes the entitlement and the events you will see. Write the Supabase row from `GET /subscribers`, not from either sentence alone.

RevenueCat documents one fact that is easy to miss: `grace_period_expires_date` is always null for Stripe subscriptions, including ones in a billing retry period. Stripe puts the retry window into the new transaction’s expiration date. If every retry fails, `expires_date` is updated. Looking for a non-null grace date will never tell you that a Stripe subscriber is in retry. The entitlement on the subscriber snapshot will.

Stripe’s own `invoice.payment_failed` webhook is a billing signal for your Stripe tables. It is not the signal that should clear the Capacitor entitlement. The iPhone app unlocks from RevenueCat, and RevenueCat only knows about the Stripe subscription if it is attached to the same App User ID the app passes to `Purchases.logIn`. That attach is the subject of [why a Stripe subscriber hits a paywall](https://appcontinuity.com/articles/why-a-stripe-subscriber-hits-a-paywall/) and [same premium access on web, iPhone and Android](https://appcontinuity.com/articles/same-premium-access-on-web-iphone-android-with-stripe-revenuecat/).

### A Stripe pause looks like a billing failure

RevenueCat’s Stripe guide says pausing a subscription with Stripe’s Pause subscription API (flexible billing mode, not “pause payment collection”) revokes the entitlement immediately. Pause payment collection leaves the Stripe subscription active, so the customer keeps access. A pause currently produces `BILLING_ISSUE`, `CANCELLATION` with `cancel_reason` `BILLING_ERROR`, and `EXPIRATION` with `expiration_reason` `BILLING_ERROR`. Payment failures use `BILLING_ERROR` too. RevenueCat says you cannot tell a pause from a payment failure from the webhook events alone. Check the subscription status in RevenueCat (`paused` versus `in_grace_period`, `in_billing_retry`, or `expired`) or in Stripe (`paused` versus `past_due` or `unpaid`) before the app tells someone their card was declined. RevenueCat does not send `SUBSCRIPTION_PAUSED` for Stripe. That event is the Google Play scheduled pause.

## What the Capacitor app should read

Gate the screen on the entitlement. A billing issue is a second field, not a replacement for `isActive`. In `@revenuecat/purchases-capacitor`, `PurchasesEntitlementInfo.billingIssueDetectedAt` is an ISO-8601 string, or null when there is no billing issue or the issue has been resolved. The plugin README says the entitlement may still be active. RevenueCat’s customer-info reference adds that this timestamp can lag the store by multiple hours, and that platform server notifications shorten that lag.

The grace end is not on the entitlement. It is `PurchasesSubscriptionInfo.gracePeriodExpiresDate`, on `customerInfo.subscriptionsByProductIdentifier[productId]`. The plugin README says that field is nil if the customer has never been in a grace period, and that the date is when grace expires or expired. A non-null value can therefore be in the past. Compare it to now. The REST subscriber object is stricter: RevenueCat says `grace_period_expires_date` is null when the subscription is not in a grace period, and that a renewal after the customer fixes payment sets it back to null. For Stripe it stays null either way. The plugin’s `PeriodType` values, as of the README we read, are `NORMAL`, `TRIAL`, `INTRO`, and `PREPAID`. There is no grace member. Do not switch on `periodType` to detect this.

```javascript
import { Purchases, IN_APP_MESSAGE_TYPE } from '@revenuecat/purchases-capacitor';

export function readPremiumAccess(customerInfo) {
  const premium = customerInfo.entitlements.active['premium'];
  const hasAccess = typeof premium !== 'undefined';
  const billingIssueAt = premium?.billingIssueDetectedAt ?? null;

  const productId = premium?.productIdentifier;
  const subscription = productId
    ? customerInfo.subscriptionsByProductIdentifier?.[productId]
    : undefined;
  const graceEndsAt = subscription?.gracePeriodExpiresDate ?? null;
  const graceStillOpen =
    graceEndsAt != null && Date.parse(graceEndsAt) > Date.now();

  return { hasAccess, billingIssueAt, graceEndsAt, graceStillOpen };
}

const listenerId = await Purchases.addCustomerInfoUpdateListener((info) => {
  const access = readPremiumAccess(info);
});

await Purchases.showInAppMessages({
  messageTypes: [IN_APP_MESSAGE_TYPE.BILLING_ISSUE],
});
```

Replace `'premium'` with your entitlement identifier. `showInAppMessages` is how you present the store’s billing-issue UI when you have turned automatic messages off. Set `shouldShowInAppMessagesAutomatically: false` in `Purchases.configure` only if you will call `showInAppMessages` yourself. The default is to show store messages. RevenueCat documents an automatic App Store sheet on iOS 16.4 and later: make a sandbox purchase on a device, background the app, turn off renewals under Settings → App Store → Sandbox Account → Manage, wait for the renewal to fail, and relaunch. The plugin says `showInAppMessages` needs iOS 16 or later, and that on older iOS the promise resolves immediately. Google Play’s in-app message is a snackbar with a link to fix the payment method in Play.

Use `billingIssueDetectedAt` on an *active* entitlement for the “you still have access, update your card” banner. `graceStillOpen` is extra detail for App Store and Play. It stays false for Stripe, because that date is null. If the entitlement is missing, look through `subscriptionsByProductIdentifier` for a subscription with `billingIssuesDetectedAt` set (the subscription field name is plural). The README says that field returns to nil when the billing issue is resolved. It does not say the field is cleared when the subscription expires, so a date on an inactive subscription is a hint that you should talk about a failed payment, not proof the user is still inside Play account hold. The paywall still follows the entitlement.

On the web, `@revenuecat/purchases-capacitor` does not run. Send a Stripe subscriber to the [Customer Portal](https://docs.stripe.com/customer-management/configure-portal). Payment-method updates are on by default. The [payment_method_update flow](https://docs.stripe.com/customer-management/portal-deep-links) sets `customer.invoice_settings.default_payment_method`. Stripe’s retries page says that if the failing subscription has its own `default_payment_method`, updating only the customer invoice default leaves retries on the old subscription method. Update the field that failed. A Stripe purchase still cannot be restored from the iPhone or Android app the way a store purchase can.

## What to write in Supabase

The Capacitor cache is for the screen in front of the user. The API should trust the subscriber snapshot. After `BILLING_ISSUE`, `CANCELLATION`, `RENEWAL`, or `EXPIRATION`:

1. Treat `BILLING_ISSUE` as a failed charge. Do not clear the entitlement from that event, or from `CANCELLATION` with `cancel_reason` `BILLING_ERROR`.
2. Call `GET /v1/subscribers/{app_user_id}` and upsert the Supabase row from whether the entitlement is active. Keep the row entitled through a reported grace period. Store `billing_issue_detected_at` if you want the web app to show the same banner. That column is not the revoke bit.
3. While the entitlement is active and a billing issue is open, point the user at the store payment sheet or the Stripe Customer Portal. Leave premium unlocked.
4. Revoke when the snapshot shows the entitlement inactive. That is the row you write after `EXPIRATION`, including `expiration_reason` `BILLING_ERROR`. When Play account hold is enabled, that is the start of account hold. If a later snapshot shows the entitlement active again (a recovery during Apple’s remaining billing retry, or Play’s `SUBSCRIPTION_RECOVERED`), grant access again. Do not wait for a reinstall.
5. If the events say billing failure and the subscription status says `paused`, tell the customer the subscription is paused. The webhook names will not do that for you.
6. Test the failure on each platform you ship. The Supabase row should match the RevenueCat entitlement, not the first event name that arrived.

Map the RevenueCat app user id the way you already do for other webhooks: the Supabase `user.id` you passed to `Purchases.logIn`, plus aliases. Identity rules are in [mapping Supabase Auth user IDs to RevenueCat](https://appcontinuity.com/articles/mapping-supabase-auth-to-revenuecat/).

## Offline cache is a different grace

RevenueCat’s [caching doc](https://www.revenuecat.com/docs/test-and-launch/debugging/caching) says that if an entitlement was active when the device went offline, it stays active for up to three days, and that after that it is no longer shown as active until the device reconnects. The same answer also says cached `CustomerInfo` is returned while offline until something invalidates the cache. Those two sentences describe the SDK cache, not an App Store or Play billing grace period. `logOut` clears the cache. Your API should not extend a billing grace period because a phone was in airplane mode, and it should not revoke a store grace period because the phone could not reach RevenueCat.

## How to test it

A successful sandbox purchase does not exercise this path. The general sandbox and Play internal setup is in [testing subscriptions end to end](https://appcontinuity.com/articles/testing-subscriptions-in-sandbox-and-play-internal/).

### App Store sandbox

Turn Billing Grace Period on for sandbox before you turn it on for production. Apple says the 3, 16, and 28 day choices apply to production only. Sandbox lengths follow the tester’s subscription renewal rate. At the default rate (1 month = 5 minutes):

| Duration | Renewal speed | Billing retry | Billing grace period |
| --- | --- | --- | --- |
| 1 week | 3 minutes | 10 minutes | 3 minutes |
| 1 month | 5 minutes | 10 minutes | 5 minutes |
| 2 months | 10 minutes | 10 minutes | 5 minutes |
| 3 months | 15 minutes | 10 minutes | 5 minutes |
| 6 months | 30 minutes | 10 minutes | 5 minutes |
| 1 year | 1 hour | 10 minutes | 5 minutes |

The other three speeds are on Apple’s [sandbox account settings](https://developer.apple.com/help/app-store-connect/test-in-app-purchases/manage-sandbox-apple-account-settings/) page. Sandbox subscriptions renew up to 12 times, then auto-renew turns off. RevenueCat’s way to surface the system sheet: real device, iOS 16.4 or later, sandbox purchase, background the app, disable renewals for the sandbox account, wait for the renewal to fail, relaunch. Confirm the entitlement stays active until sandbox grace ends, then drops, and that a recovery writes the Supabase row back to entitled. Apple’s “Interrupt Purchases” sandbox flag stops a purchase for an out-of-app step such as agreeing to terms. That is a purchase interruption, not a renewal grace period.

### Google Play license testers

Google’s [subscription testing](https://developer.android.com/google/play/billing/test/subscriptions) guide says license testers use “Test card, always approves” and “Test card, always declines.” The scenario tables on that same page label them “Test instrument, always approves” and “Test instrument, always declines.” Use the label the purchase sheet shows. For license testers, grace is shortened to 5 minutes and account hold to 10 minutes. A monthly test subscription renews in about 5 minutes, up to six times. You can also open Play Billing Lab, pick the subscription, and move it to grace or account hold. Play then switches the test payment method to decline, and switches it back to automatic approval when you restore the subscription. Acknowledge the test purchase before using those controls. Confirm the app keeps access during the grace state and blocks it during account hold, and that fixing the test instrument restores the same purchase.

### Stripe test clocks

Stripe’s “decline after attaching” test card is `4000000000000341`. Attaching it to a customer succeeds, and later charges fail. Put it on the customer, then advance a [test clock](https://docs.stripe.com/billing/testing) to the renewal, or start a short trial and let the first paid invoice fail. You should see `invoice.payment_failed` and a `past_due` subscription. Then confirm RevenueCat’s entitlement matches the failed-payment setting you saved: still active while Stripe leaves it past due and RevenueCat has not revoked, inactive after Stripe cancels or marks it unpaid. Replay the RevenueCat webhook and confirm one Supabase write.

## Short checklist

- Billing Grace Period is a deliberate App Store Connect setting (3, 16, or 28 days, shorter for weekly). Play grace and account hold are on by default; read the lengths on the base plan.
- `BILLING_ISSUE` and `CANCELLATION` / `BILLING_ERROR` do not clear the Supabase entitlement.
- The row changes when `GET /subscribers` shows the entitlement active or inactive. `EXPIRATION` with `BILLING_ERROR` is the unpaid end of grace.
- The app banner uses `billingIssueDetectedAt` on an active entitlement. `gracePeriodExpiresDate` is compared to now, and it is null for Stripe.
- Play account hold blocks access. A recovery unlocks from a new subscriber snapshot, without a second purchase.
- A Stripe pause is distinguished with subscription status, because the webhook events match a payment failure.
- Sandbox, Play Billing Lab or the declines test instrument, and a Stripe test clock have each been run once. The printable list is the [entitlement checklist](https://appcontinuity.com/checklist/).

## When to hire this out

If paid customers are already locked out while a store is retrying, or failed cards are still unlocking the API, a free fit check is the next step. We reply within 1–2 business days about whether the stack matches. If it does, we confirm scope in writing. If it does not, we say so. Public prices: Continuity Audit at $1,250, Integration at $6,500, and optional Continuity Care at $750/month. For the first three good-fit Integration clients, Integration is $4,900 instead of $6,500, in exchange for a short case study or quote. Prefer to check the row yourself first? Use the [free entitlement checklist](https://appcontinuity.com/checklist/).

AppContinuity is a solo developer service for fixed-scope RevenueCat integration and sandbox acceptance testing in React/Capacitor apps with Supabase Auth and Stripe web billing. The aim is that paid access gives the same answer on web, iPhone and Android.
