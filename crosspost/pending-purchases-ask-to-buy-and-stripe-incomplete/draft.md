---
title: "Pending purchases: Ask to Buy, Play delayed payment, and Stripe incomplete"
published: false
description: "A pending App Store, Google Play, or Stripe payment is not an entitlement. How PAYMENT_PENDING_ERROR, Play PENDING, and Stripe incomplete should update access in a Capacitor app."
tags:
  - RevenueCat
  - Capacitor
  - Stripe
  - Supabase
canonical_url: https://appcontinuity.com/articles/pending-purchases-ask-to-buy-and-stripe-incomplete/
---

A child taps Subscribe, a Play customer pays with a delayed method, or a Stripe Checkout page returns before the first invoice is paid. Support then sees two opposite bugs: the app unlocked before money moved, or the app treated a started purchase as a failure and the customer paid anyway. On this stack — React, Capacitor, Supabase Auth, RevenueCat, Stripe on the web — both bugs usually come from treating “the purchase sheet closed” as “the entitlement is active.” We checked the RevenueCat, Apple, Google Play, and Stripe pages linked below on 29 December 2026. Where those pages disagree, this article says so.

The short version: a pending payment is not an entitlement. RevenueCat surfaces the store’s unfinished purchase as `PAYMENT_PENDING_ERROR`. Play grants nothing while the purchase state is `PENDING`. Stripe keeps a new `charge_automatically` subscription `incomplete` until the first invoice is paid. Access follows `customerInfo.entitlements.active` and `GET /subscribers`. The webhook map this sits next to is in [refunds, transfers, and which webhook actually updates access](https://appcontinuity.com/articles/refunds-transfers-and-which-webhook-updates-access/). A failed renewal after the subscription is already active is a different path, covered in [grace periods and billing retry](https://appcontinuity.com/articles/grace-periods-and-billing-retry/).

## Quick answers

### Does a RevenueCat PAYMENT_PENDING_ERROR mean the purchase failed?

No. PAYMENT_PENDING_ERROR means additional action is required before RevenueCat grants the entitlement. RevenueCat lists a cash payment at a physical store, a parental control that requires approval, and Strong Customer Authentication as examples. The message may say the payment is deferred. Confirm that the purchase has started, tell the customer to follow the instructions from Apple or Google, and unlock only when CustomerInfo shows the entitlement active. userCancelled is false for this error. Do not treat it as PurchaseCancelledError.

### When should an Ask to Buy purchase unlock the Capacitor app?

Unlock when the entitlement is active, not when the child taps Ask. StoreKit reports a pending purchase that requires action from the customer. If that purchase later succeeds, the transaction arrives through StoreKit updates, which can happen while the app is not in the foreground. Apple says a parent or guardian who does not approve within 24 hours requires the child to make the request again. Apple's sandbox notes say a declined Ask to Buy request is not reported to the app, so a pending banner must not become a permanent lock. RevenueCat's setSimulatesAskToBuyInSandbox is the iOS test switch for this flow.

### Does a Google Play pending purchase apply to auto-renewing subscriptions?

Play requires apps to support pending transactions for one-time products. For subscriptions, Google says pending transactions are available only when purchasing a prepaid plan, on Billing Library 7.0 and higher, and the app must enable them. Grant entitlement only when the purchase state is PURCHASED. Do not acknowledge a purchase while it is PENDING. The three-day acknowledgement window starts when the state becomes PURCHASED. If a pending purchase is cancelled, Play sends ONE_TIME_PRODUCT_CANCELED or SUBSCRIPTION_PENDING_PURCHASE_CANCELED, and the customer should never have received access.

### How should @revenuecat/purchases-capacitor handle a pending purchase?

Catch the rejected purchasePackage or purchaseStoreProduct call. If code is PAYMENT_PENDING_ERROR, show a pending message and leave the paywall unlocked only if the entitlement was already active. Listen with addCustomerInfoUpdateListener and unlock when the entitlement becomes active. On Android, the RevenueCat SDK enables pending purchases for one-time products. pendingTransactionsForPrepaidPlansEnabled is off by default and applies only to Play prepaid subscriptions. Entitlements are not granted until payment is done.

### When should a Stripe Checkout success page unlock premium?

When RevenueCat shows the entitlement active for the same App User ID, not when the browser lands on the success URL. A Checkout Session can be complete while payment_status is still unpaid. For charge_automatically subscriptions, Stripe keeps the subscription incomplete until the first invoice is paid, and the customer has 23 hours. If payment does not succeed in that window, the subscription becomes incomplete_expired. New RevenueCat Stripe configs register a purchase when the invoice has been paid. The older option can register an active subscription while the latest invoice is still pending, which can grant entitlements before Stripe confirms payment.

### Which RevenueCat webhook fires while a purchase is still pending?

The webhook event reference does not list a pending-purchase event. INITIAL_PURCHASE means a new subscription was purchased. NON_RENEWING_PURCHASE means a purchase that will not auto-renew. Write the Supabase row after those events, or after any later webhook, by re-fetching GET /subscribers and checking whether the entitlement is active. A pending purchase that never completes should leave the row unpaid.

## What “pending” means on this stack

A pending purchase is a purchase the customer has started, where the store or Stripe still needs another step before the payment is finished. The extra step can be a parent’s approval, a cash payment at a shop, a bank transfer, Strong Customer Authentication, or a first Stripe invoice that is still open. Until that step finishes, the customer has not completed the purchase. Unlocking then is a grant with no completed payment behind it. Showing a hard error then is also wrong: the purchase is unfinished, and it can still complete after the app is closed.

This is a different failure from a renewal that already succeeded once and then failed. That later failure is billing retry, grace, or Play account hold. It is also different from a customer who cancelled the sheet. RevenueCat’s [error reference](https://www.revenuecat.com/docs/test-and-launch/errors) says `PURCHASE_CANCELLED` means the user cancelled and was not charged. Pending is the case where the store has not finished, and the customer may still be charged.

Gate the screen on the entitlement. Store a “payment pending” message only as UI. The API should trust the subscriber snapshot, the same way it does after a refund or a product change.

The free [RevenueCat Capacitor Stripe entitlement checklist](https://appcontinuity.com/checklist/) is the place to confirm the app unlocks from the entitlement, including after a purchase that finishes later.

## App Store: Ask to Buy, deferred payment, and SCA

Apple’s StoreKit result for a purchase that still needs the customer is [`Product.PurchaseResult.pending`](https://developer.apple.com/documentation/storekit/product/purchaseresult/pending): the purchase is pending and requires action from the customer. If that pending purchase later succeeds, StoreKit delivers the transaction in `Transaction.updates`. Apple’s Ask to Buy sandbox notes say the same thing in product terms: a parent or guardian can respond at any time, so the transaction can arrive while the app is not active.

Ask to Buy is the Family Sharing path. Apple’s [Ask to Buy support page](https://support.apple.com/en-us/HT201089) says that when a child wants an eligible in-app purchase, the organizer or a parent/guardian gets a request. Approval adds the item to the child’s Apple Account. A decline means no purchase takes place. If the parent dismisses the request or does not approve within 24 hours, the child needs to make the request again. Depending on the child’s country or region, Ask to Buy can be on by default and cannot be turned off under 18.

Apple’s [sandbox Ask to Buy](https://developer.apple.com/documentation/storekit/testing-ask-to-buy-in-the-sandbox-environment) page adds two details that matter for the UI. A declined request is not reported to the app. Requests stay on the Ask to Buy page until someone responds. If the child attempts the same product several times before a response, the page lists a separate request for each attempt, and approving or declining one of them removes the other requests for that product. Do not block the rest of the app while you wait. Do not leave a pending banner up forever either: a decline never arrives as a failed transaction, so the banner has to clear when the customer dismisses it, signs out, or later opens the app with no active entitlement.

RevenueCat maps that unfinished App Store purchase to `PAYMENT_PENDING_ERROR`. The error page lists parental approval and Strong Customer Authentication, and says the message may include language that the payment is deferred. The same error page also lists “An SCA purchase flow was initiated” among the iOS causes of `STORE_PROBLEM_ERROR`. Those two entries describe SCA differently. If either error arrives, do not unlock. Re-read `CustomerInfo`, and unlock only when the entitlement is active. RevenueCat’s resolution for `PAYMENT_PENDING_ERROR` is to confirm that the customer started the pending purchase, and to tell them to follow the instructions from Apple or Google.

The Capacitor plugin exposes the iOS test switch as `setSimulatesAskToBuyInSandbox`. The README says to set it to true only when testing the Ask to Buy / SCA purchases flow. Apple’s sandbox page also documents an account-level Enable Ask to Buy setting, and a per-purchase `simulatesAskToBuyInSandbox` option on native StoreKit. On a device, approve or decline from Settings → Developer → the sandbox account → Manage → Ask to Buy. Sandbox Ask to Buy on a device needs iOS 27.2 or iPadOS 27.2 or later, according to that Apple page.

## Google Play: PENDING is not PURCHASED

Google’s [pending transactions](https://developer.android.com/google/play/billing/integrate#pending) page says Play supports transactions that need one or more extra steps between the customer starting a purchase and the payment method being processed. The app must not grant entitlement until Google says the payment method was successfully charged. When a purchase arrives, check `getPurchaseState()`. Grant only when the state is `PURCHASED`. If the state is `PENDING`, tell the customer they still need to finish the purchase.

Two Play rules are easy to miss:

- **One-time products.** The app must enable and support pending transactions for one-time products. Cash, bank transfer, and similar delayed methods land here. If you sell a lifetime unlock or another one-time product through RevenueCat, this path applies.
- **Subscriptions.** Google’s [subscriptions](https://developer.android.com/google/play/billing/subscriptions) page says pending transactions are available only for purchasing a prepaid plan, on Billing Library 7.0 and higher, and that the app must enable them explicitly. A normal auto-renewing Play subscription is not that prepaid pending path. Do not assume every Android subscription purchase can sit in `PENDING`.

Do not acknowledge a purchase while it is `PENDING`. Google says the three-day acknowledgement window begins only when the state moves from `PENDING` to `PURCHASED`. After that move, Play sends `ONE_TIME_PRODUCT_PURCHASED` or `SUBSCRIPTION_PURCHASED` to a real-time developer notifications client. If the pending purchase is cancelled, Play sends `ONE_TIME_PRODUCT_CANCELED` or `SUBSCRIPTION_PENDING_PURCHASE_CANCELED`. In that cancel case, the customer should never have gained access. For a pending top-up, upgrade, or downgrade of a prepaid plan, Google says the customer still owns the old subscription until the new purchase becomes `PURCHASED`.

The customer may finish payment while the app is closed. Google’s integrate guide says a family member can approve a pending purchase on another device, and that the app should handle a completed pending purchase when it next runs. Querying purchases on resume is Play’s client advice for a raw BillingClient integration. On this stack, RevenueCat is the purchase client: re-read `CustomerInfo` when the app resumes, and keep Google server notifications connected so RevenueCat can update before the next launch. The [sandbox testing article](https://appcontinuity.com/articles/testing-subscriptions-in-sandbox-and-play-internal/) covers why those notifications matter.

### What the RevenueCat Android SDK already enables

You do not call Play’s `enablePendingPurchases` yourself when RevenueCat owns the BillingClient. The current [purchases-android BillingWrapper](https://github.com/RevenueCat/purchases-android/blob/main/purchases/src/main/kotlin/com/revenuecat/purchases/google/BillingWrapper.kt) builds pending-purchase params with `enableOneTimeProducts()`, and adds `enablePrepaidPlans()` only when prepaid pending is turned on. The Capacitor configure option is `pendingTransactionsForPrepaidPlansEnabled`. The README says it is for pending purchases of prepaid subscriptions on Google Play, that entitlements are not granted until payment is done, and that it is disabled by default. Leave it off unless you sell Play prepaid plans. Turning it on does not change one-time products, and it does not turn an auto-renewing plan into a prepaid plan.

Play products set up in RevenueCat after February 2023 use `<subscription_id>:<base_plan_id>`. A prepaid base plan is still that identifier form. The [Play review article](https://appcontinuity.com/articles/play-review-item-could-not-be-found/) covers why a base plan can be missing from the paywall.

## What the Capacitor app should do

`purchasePackage` resolves with `CustomerInfo` when the purchase completes. A pending store purchase rejects. The Capacitor error object includes `code`, `readableErrorCode`, and `userCancelled`. `PAYMENT_PENDING_ERROR` is `"20"`. Compare against `PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR`, and do not treat a false `userCancelled` as a cancel.

```js
import {
  Purchases,
  PURCHASES_ERROR_CODE,
} from '@revenuecat/purchases-capacitor';

export async function buyPremium(aPackage) {
  try {
    const { customerInfo } = await Purchases.purchasePackage({ aPackage });
    return entitlementActive(customerInfo);
  } catch (error) {
    if (error?.userCancelled) {
      return { hasAccess: false, pending: false };
    }
    if (
      error?.code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR ||
      error?.readableErrorCode === 'PAYMENT_PENDING_ERROR'
    ) {
      // Payment started. Do not unlock from this catch.
      return { hasAccess: false, pending: true };
    }
    throw error;
  }
}

export function entitlementActive(customerInfo) {
  const premium = customerInfo.entitlements.active['premium'];
  return {
    hasAccess: typeof premium !== 'undefined',
    pending: false,
  };
}

await Purchases.addCustomerInfoUpdateListener((customerInfo) => {
  const { hasAccess } = entitlementActive(customerInfo);
  // Refresh the screen. Approval can arrive after the purchase call already returned.
});
```

Replace `'premium'` with your entitlement identifier. Show a pending message that tells the customer to follow the store’s instructions. Keep the rest of the app usable. When the listener reports the entitlement active, unlock. On the next launch, call `getCustomerInfo` again: Ask to Buy approval and a completed Play pending payment can land while the process was dead.

If you present a RevenueCat Paywall, still decide access from the entitlement after the paywall closes, and keep the customer-info listener. A paywall result is not a second source of truth. Identity still has to be right before any of this matters. The App User ID is the Supabase `user.id`. Rules are in [mapping Supabase Auth user IDs to RevenueCat](https://appcontinuity.com/articles/mapping-supabase-auth-to-revenuecat/). A pending purchase on an anonymous id, followed by `logIn`, is the alias case in that article: resolve `original_app_user_id` and `aliases` to the same Supabase row.

On the web, `@revenuecat/purchases-capacitor` does not run. A Stripe Checkout return is the web form of this same bug, covered next. The plugin install is in [setting up @revenuecat/purchases-capacitor](https://appcontinuity.com/articles/setup-revenuecat-purchases-capacitor/).

## Stripe: incomplete is not active

Stripe is the web half of this stack. Stripe’s [subscription overview](https://docs.stripe.com/billing/subscriptions/overview) says a new subscription that requires an immediate payment starts as `incomplete`, then becomes `active` after the customer pays the first invoice. For `collection_method=charge_automatically`, the customer has 23 hours to pay. During that window the subscription stays `incomplete` and the invoice stays `open`. If payment does not succeed within 23 hours, the subscription becomes `incomplete_expired` and the invoice is void. Smart Retries do not retry that first payment while the subscription is `incomplete`. A later failed renewal is `past_due`, which is the grace-period article, not this one.

`incomplete` covers more than one PaymentIntent state. Stripe lists `requires_payment_method` after a card error, `requires_action` when the customer must authenticate, and `processing` when a pending payment is still in flight. Unlock after `invoice.paid`, or after you confirm the subscription is `active`. For 3D Secure, Stripe’s path is `invoice.payment_action_required`, then `stripe.handleNextAction` if you collect payment yourself. Checkout handles that authentication on Stripe’s page. Your success URL still is not proof the invoice is paid.

Stripe’s [Checkout fulfillment](https://docs.stripe.com/payments/checkout/fulfillment) guide says you cannot fulfill only from the landing page, because the customer may never open it. It also says a Checkout Session can complete while payment processing is still in progress. Delayed methods such as ACH Direct Debit send `checkout.session.completed` first, then `checkout.session.async_payment_succeeded` or a failure event. Check `payment_status`. Stripe’s Checkout Session object uses `paid`, `unpaid`, or `no_payment_required`. `unpaid` means the funds are not yet available. A free trial can report `paid` after the $0 trial invoice is processed; `trialing` is a paid-access state on Stripe’s subscription table, and it is not the same as `incomplete`.

Payment methods with delayed confirmation can skip `incomplete`. Stripe says a subscription paid with a method such as ACH Direct Debit can move directly to `active` after creation. If that payment fails later, the invoice stays `open` and the subscription becomes `past_due`. If you accept those methods, decide on purpose whether `active` with a PaymentIntent still `processing` unlocks the product. Do not copy the card-payment rule onto ACH without reading that delayed-confirmation note.

`send_invoice` is a different collection method. Stripe says that for subscriptions without a trial, the initial status is `active` even if the first invoice is unpaid. This stack’s usual web sale is Checkout with automatic collection. If you invoice instead, do not reuse the `incomplete` rule.

### When RevenueCat registers the Stripe purchase

RevenueCat only knows about that Stripe subscription if it is attached to the same App User ID the app passes to `Purchases.logIn`. That attach is the subject of [why a Stripe subscriber hits a paywall](https://appcontinuity.com/articles/why-a-stripe-subscriber-hits-a-paywall/) and [same premium access on web, iPhone and Android](https://appcontinuity.com/articles/same-premium-access-on-web-iphone-android-with-stripe-revenuecat/). RevenueCat’s [track external purchases](https://www.revenuecat.com/docs/web/integrations/stripe/track-external-purchases) page says that when using Stripe Checkout, you send the purchase after `customer.subscription.created` or `checkout.session.completed`. Those Stripe events can fire while the first payment is still unfinished. The same page’s Subscription purchase recognition setting decides what RevenueCat does next:

| Setting | What RevenueCat does | Access risk |
| --- | --- | --- |
| Register a purchase when the invoice has been paid | Waits until Stripe reports that the latest invoice is paid | Default when you create a new Stripe config. Entitlements wait for payment. |
| Register a purchase when an invoice is created | Registers the active subscription while its latest invoice is still pending | Can grant entitlements before Stripe confirms the payment. |

The setting applies both to Stripe server notifications and to a manual `POST /receipts`. If your Stripe config is older, open it and read which option is selected. Prefer the paid-invoice option unless you have a written reason to grant earlier. After Checkout returns, the web app and the Capacitor app should both wait until `GET /subscribers` shows the entitlement active for that App User ID. A Stripe purchase cannot be restored from the app the way an App Store purchase can. If the success page unlocks from the URL alone, the iPhone app can still be right to show a paywall, or the web app can be wrong to unlock.

## What to write in Supabase

The Capacitor cache is for the screen in front of the user. The API should trust the subscriber snapshot. There is no pending-purchase event in RevenueCat’s [event reference](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields). After a purchase finishes you may see `INITIAL_PURCHASE` or `NON_RENEWING_PURCHASE`. Handle them the way the refunds article handles every other event:

1. Do not grant from the purchase button, the Checkout success URL, or a pending error. Those signals mean the customer started something.
2. When a webhook arrives, call `GET /v1/subscribers/{app_user_id}` and upsert the Supabase row from whether the entitlement is active. Make the handler idempotent on `event.id`.
3. If the snapshot shows the entitlement inactive, leave the row unpaid. A pending purchase that is later declined or expires should never have written `entitled = true`.
4. If the snapshot shows the entitlement active, write that. Ask to Buy approval and a completed Play pending payment should unlock from this re-read, without a second purchase.
5. If Stripe still shows `incomplete` or the Checkout Session is `unpaid`, do not invent a local premium flag to paper over the wait. Tell the customer the payment is not finished.
6. Test the pending path on each platform you ship. The Supabase row should match the RevenueCat entitlement, not the first screen the customer saw.

Map the RevenueCat app user id the way you already do for other webhooks: the Supabase `user.id` you passed to `Purchases.logIn`, plus aliases.

## How to test it

A successful sandbox purchase with a test card that approves immediately does not exercise this path. The general sandbox and Play internal setup is in [testing subscriptions end to end](https://appcontinuity.com/articles/testing-subscriptions-in-sandbox-and-play-internal/). The pending-specific cases:

### App Store sandbox

Call `Purchases.setSimulatesAskToBuyInSandbox({ simulatesAskToBuyInSandbox: true })` in a debug build, or turn on Enable Ask to Buy for the sandbox account. Start a purchase and choose Ask. Confirm the purchase call rejects with `PAYMENT_PENDING_ERROR`, the entitlement stays inactive, and the Supabase row stays unpaid. Approve the request in the sandbox Ask to Buy settings, then confirm the listener or the next `getCustomerInfo` shows the entitlement active, and that the webhook handler writes the row from `GET /subscribers`. Repeat and decline. Confirm the app does not unlock, and that a leftover pending banner does not trap the customer. Turn the simulate flag off after the test. Apple’s sandbox page says sandbox Ask to Buy on a device needs iOS 27.2 or iPadOS 27.2 or later.

### Google Play license testers

If you sell a one-time product, buy it with the license-tester instruments Google documents on [test one-time products](https://developer.android.com/google/play/billing/test/one-time): Slow test card, declines after a few minutes, and Slow test card, approves after a few minutes. Confirm nothing unlocks while the purchase is pending, including after an app restart. Then confirm the decline stays locked, and the approval unlocks the app and the backend. If you sell prepaid plans, run the same two cards on the prepaid path in [test subscriptions](https://developer.android.com/google/play/billing/test/subscriptions), and only after `pendingTransactionsForPrepaidPlansEnabled` is on. An auto-renewing plan is the wrong product for that prepaid pending test.

### Stripe test cards

Start Checkout with a card that requires authentication, and with a card that is declined. Confirm the success URL alone does not write the Supabase row. Complete authentication and confirm RevenueCat shows the entitlement only after the invoice is paid, if the Stripe config registers purchases when the invoice is paid. Let an incomplete subscription sit, or use a [test clock](https://docs.stripe.com/billing/testing) if your flow depends on the 23-hour expiry, and confirm `incomplete_expired` never becomes an entitlement. Replay the RevenueCat webhook and confirm one Supabase write.

## Short checklist

- `PAYMENT_PENDING_ERROR` shows a pending message. It does not unlock, and it is not treated as a cancel.
- Ask to Buy approval unlocks from the later entitlement update. A decline does not arrive as a transaction, so the pending UI can clear.
- Play one-time pending purchases stay locked until `PURCHASED`. Prepaid pending is a separate configure flag, off by default.
- Stripe Checkout success waits for a paid invoice, or for RevenueCat’s entitlement, before the web app or the Capacitor app unlocks.
- The Stripe config registers a purchase when the invoice has been paid, unless you chose the earlier option on purpose.
- There is no pending webhook. The Supabase row changes when `GET /subscribers` shows the entitlement.
- Ask to Buy approve and decline, a Play slow-card approve and decline, and a Stripe authentication or decline have each been run once. The printable list is the [entitlement checklist](https://appcontinuity.com/checklist/).

## When to hire this out

If a pending purchase already unlocks the app, or a customer who finished Ask to Buy still sees a paywall, a free fit check is the next step. We reply within 1–2 business days about whether the stack matches. If it does, we confirm scope in writing. If it does not, we say so. Public prices: Continuity Audit at $1,250, Integration at $6,500, and optional Continuity Care at $750/month. For the first three good-fit Integration clients, Integration is $4,900 instead of $6,500, in exchange for a short case study or quote. Prefer to check the row yourself first? Use the [free entitlement checklist](https://appcontinuity.com/checklist/).

AppContinuity is a solo developer service for fixed-scope RevenueCat integration and sandbox acceptance testing in React/Capacitor apps with Supabase Auth and Stripe web billing. The aim is that paid access gives the same answer on web, iPhone and Android.
