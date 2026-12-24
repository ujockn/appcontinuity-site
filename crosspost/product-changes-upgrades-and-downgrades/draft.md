---
title: "Product changes: upgrades, downgrades, and when PRODUCT_CHANGE does not change access"
published: false
description: "A RevenueCat PRODUCT_CHANGE webhook is not the new entitlement. How App Store upgrades, Play replacement modes, and Stripe plan changes should update access in a Capacitor app."
tags:
  - RevenueCat
  - Capacitor
  - Stripe
  - Supabase
canonical_url: https://appcontinuity.com/articles/product-changes-upgrades-and-downgrades/
---

A monthly subscriber taps Yearly, or Pro, and support then sees two opposite bugs: the app still shows the old plan after an upgrade that already charged, or the app drops Pro the moment a downgrade is scheduled for next month. On this stack — React, Capacitor, Supabase Auth, RevenueCat, Stripe on the web — both bugs usually come from treating `PRODUCT_CHANGE` as “the new product is live.” We checked the RevenueCat, Apple, Google Play, and Stripe pages linked below on 22 December 2026. Where those pages disagree, this article says so.

The short version: `PRODUCT_CHANGE` is informative. Access follows the entitlement on `GET /subscribers`. An App Store upgrade and a Play replacement that is not `DEFERRED` take effect immediately. An App Store downgrade, a same-tier crossgrade of a different duration, and Play `DEFERRED` wait until the current period ends. The webhook map this sits next to is in [refunds, transfers, and which webhook actually updates access](https://appcontinuity.com/articles/refunds-transfers-and-which-webhook-updates-access/). The install and identity wiring is in [setting up @revenuecat/purchases-capacitor](https://appcontinuity.com/articles/setup-revenuecat-purchases-capacitor/).

## Quick answers

### Does a RevenueCat PRODUCT_CHANGE webhook mean the new subscription is already in effect?

No. PRODUCT_CHANGE means a subscriber changed the product of their subscription. RevenueCat says the webhook is informative, and that it does not mean the new product is already in effect. expiration_at_ms is the expiration of the product the customer is changing from. When the change takes effect, RevenueCat sends RENEWAL on the App Store, or INITIAL_PURCHASE on Google Play. On Stripe, PRODUCT_CHANGE is sent when the change takes effect. With Stripe subscription change tracking, a change Stripe charges for immediately also sends RENEWAL; a change Stripe does not charge for at that moment sends only PRODUCT_CHANGE, at $0. Re-fetch GET /subscribers after the webhook and write the Supabase row from that snapshot. Make the handler idempotent on event.id.

### When does an App Store upgrade take effect, and when does a downgrade take effect?

Apple ranks subscriptions inside a subscription group, with level 1 as the highest service. An upgrade to a higher level takes effect immediately, and Apple refunds the prorated unused amount of the original subscription. A downgrade to a lower level keeps the current subscription until the next renewal, then renews at the lower level and price. A crossgrade to an equivalent level starts immediately when both subscriptions have the same duration, and at the next renewal when the durations differ. A customer can hold one subscription per group. The customer makes the change; the developer cannot upgrade or downgrade the App Store subscription on their behalf.

### Why did a Google Play subscriber end up with two active subscriptions after buying a second plan?

Play replaces the current subscription only when the purchase is a product change that names the subscription being replaced. RevenueCat’s paywall docs say that without product-change configuration, a customer who buys a different product ends up with two active subscriptions running in parallel. A custom Capacitor paywall has to pass storeProductChangeInfo with the old product identifier. A switch between base plans of the same Play subscription uses the replacement mode set in Play Console. CHARGE_PRORATED_PRICE is valid only for an upgrade, where the price per unit of time increases.

### How do I upgrade or downgrade a Play subscription from @revenuecat/purchases-capacitor?

On Android, purchase the new package or store product with storeProductChangeInfo. Set oldProductIdentifier to the product the customer already holds, and set replacementMode to a STORE_REPLACEMENT_MODE value. RevenueCat documents that an omitted replacement mode defaults to WITHOUT_PRORATION. Google’s Play Billing default for a replacement is WITH_TIME_PRORATION, so the two defaults are different. Google recommends CHARGE_PRORATED_PRICE when upgrading to a more expensive tier, and DEFERRED when downgrading to a less expensive tier. DEFERRED needs Google server notifications. After a DEFERRED purchase, the returned CustomerInfo still describes the old plan until the current period ends. A RevenueCat Paywall can apply the replacement mode when Play product changes are configured on that paywall.

### What happens when a Stripe subscriber switches from monthly to yearly?

Stripe treats a change of billing interval as a new period. It credits unused time on the old price, charges the new price, and resets the billing date. With proration_behavior set to none, Stripe still resets the date and bills immediately, and it skips the credit for unused time. In the Customer Portal, Switch plan is off until you turn it on. If you import Stripe subscriptions into RevenueCat, re-post the subscription after the change, or enable Stripe server notifications, so RevenueCat records the new price. A Stripe subscription is changed on the web. The Capacitor app cannot change it the way it changes an App Store or Play subscription.

### Should I revoke premium when PRODUCT_CHANGE arrives if monthly and yearly both unlock the same entitlement?

Keep premium while GET /subscribers still shows the entitlement active. If every plan maps to the same entitlement, a product change leaves that entitlement in place, and the row should follow the snapshot rather than the event name. If the new product maps to a different entitlement, a period-end downgrade keeps the old entitlement until the change takes effect. Update any stored product identifier from the same snapshot. Revoke only when the snapshot shows the entitlement inactive.

## What PRODUCT_CHANGE is

RevenueCat sends `PRODUCT_CHANGE` when a subscriber changes the product of their subscription. The [event reference](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields) says this does not mean the new subscription is in effect immediately. The [managing-subscriptions](https://www.revenuecat.com/docs/subscription-guidance/managing-subscriptions) page is more specific: treat the webhook as informative, and read `expiration_at_ms` as the expiration of the product the customer is changing *from*.

When the change takes effect, the follow-up event depends on the store. RevenueCat’s [event flows](https://www.revenuecat.com/docs/integrations/webhooks/event-flows) say an immediate App Store change sends `PRODUCT_CHANGE` with `RENEWAL`, and an immediate Google Play change sends `PRODUCT_CHANGE` with `INITIAL_PURCHASE`. A period-end change sends `PRODUCT_CHANGE` now, and `RENEWAL` at the next renewal on both stores. Stripe’s follow-up depends on whether Stripe charges at the change, covered below.

On App Store, deferred Play changes, and RevenueCat Billing, `new_product_id` is the product the subscriber switched to, and `product_id` is the product they switched from. Stripe `PRODUCT_CHANGE` events do not include `new_product_id`. Configurations that identify products by Stripe price ID send `price_id` and `new_price_id`. `items` and `new_items` may list Stripe subscription items before and after the change; RevenueCat says those fields are rolling out gradually, so a missing key is not proof the change failed. The handler shape — verify the webhook, dedupe on `event.id`, `GET /subscribers`, write the entitlement — is the one in the [refunds and transfers article](https://appcontinuity.com/articles/refunds-transfers-and-which-webhook-updates-access/). Apply it here too.

If monthly and yearly both unlock `premium`, a product change does not answer “is this person paid?” It answers “which product is on the receipt, and when does that product take over?” Gate the API on the entitlement. Store the product identifier only if a screen needs to say Monthly or Yearly.

The free [RevenueCat Capacitor Stripe entitlement checklist](https://appcontinuity.com/checklist/) is the place to confirm every store product maps to the entitlement the apps actually check.

## App Store: levels decide upgrade, downgrade, and crossgrade

Apple’s [auto-renewable subscriptions](https://developer.apple.com/app-store/subscriptions/) page and [App Store Connect help](https://developer.apple.com/help/app-store-connect/manage-subscriptions/offer-auto-renewable-subscriptions/) put every subscription in a subscription group. A customer can hold one subscription per group. One group is the usual setup for monthly and yearly of the same service, or for basic and premium of that service. A second group is for a second subscription the customer is meant to hold at the same time. Two groups for one service is how someone ends up billed twice.

Levels rank the products in the group. Level 1 is the highest service. Products with the same service and different durations can share a level. Apple’s timing:

| Change | When it takes effect | What Apple does with money already paid |
| --- | --- | --- |
| Upgrade (higher level) | Immediately | Refunds the prorated unused amount of the original subscription |
| Downgrade (lower level) | At the next renewal | The current subscription continues until that renewal, then renews at the lower level and price |
| Crossgrade, same duration | Immediately, for pay-up-front subscriptions of the same duration | The new subscription begins immediately |
| Crossgrade, different duration | At the next renewal | The current subscription continues until that renewal |

If you want someone who moves from monthly Pro to yearly Pro to keep Pro until the month ends, put those two products on the same level. Apple then treats the move as a crossgrade of a different duration, which waits until the next renewal. If yearly Pro sits on a higher level than monthly Pro, Apple treats the move as an upgrade and switches immediately, with a prorated refund of the unused month. Rank the group for the access you want, then map both products to the entitlements those levels actually grant.

RevenueCat’s managing-subscriptions page says no extra iOS code is required for upgrades, downgrades, and crossgrades. The customer changes the plan in the app or in App Store subscription settings, and Apple applies the group rules. Developers cannot change an App Store subscription on the customer’s behalf. RevenueCat also documents an introductory-offer case: an upgrade during a free trial or other introductory period can leave two products in the same group active at once, because Apple keeps the introductory offer running alongside the upgraded product. Read both from the subscriber snapshot. Do not assume one product id.

Apple’s prorated refund on an upgrade does not show on RevenueCat’s Customer History page. RevenueCat says the prorated amount is still used in charts and overview data. A missing refund line in Customer History is not proof the upgrade failed.

## Google Play: a second purchase is not a replacement

Play’s [subscription](https://developer.android.com/google/play/billing/subscriptions) page says a plan change is a new purchase that replaces the current one, and that you choose a replacement mode. That mode decides when the entitlement changes and how unused time on the current period is applied. RevenueCat’s [Play product-change paywall](https://www.revenuecat.com/docs/tools/paywalls/creating-paywalls/product-changes) page says that without product-change configuration, a customer who buys a different product ends up with two active subscriptions running in parallel. That is the Play bug that looks like “upgrade did nothing, and now they are billed twice.”

Two Play paths are easy to mix up:

- **Same subscription, different base plan.** Monthly and yearly of one Play subscription. Play uses the default replacement mode set in Play Console: Charge immediately (`CHARGE_FULL_PRICE`) or Charge at the next billing date (`WITHOUT_PRORATION`). RevenueCat’s paywall product-change setting applies when the customer switches between *different* products.
- **Different subscription products.** Basic and premium as two Play subscriptions. The purchase has to name the old product and a replacement mode. A custom Capacitor paywall does that with `storeProductChangeInfo`.

Google’s replacement modes, as RevenueCat’s managing-subscriptions page describes them:

| Mode | When the new plan starts | Charge |
| --- | --- | --- |
| `WITHOUT_PRORATION` | Immediately | Full price of the new plan on the old plan’s expiration date. RevenueCat’s default if you omit a mode. |
| `WITH_TIME_PRORATION` | Immediately | Unused time on the old plan pushes out the first charge of the new plan. Google’s Play Billing default. Play rejects this mode when switching between subscription options of the same product. |
| `CHARGE_PRORATED_PRICE` | Immediately | Price difference for the remaining period. Billing cycle stays the same. Only valid for an upgrade, where price per unit of time increases. |
| `CHARGE_FULL_PRICE` | Immediately | Full price of the new plan now, plus remaining prorated time from the old plan. |
| `DEFERRED` | When the old plan expires | New price at that renewal. Google recommends this for a downgrade. Google server notifications are required for `DEFERRED` to work properly. |

Google’s [replacement recommendations](https://developer.android.com/google/play/billing/subscriptions#replacement-recommendations) are `CHARGE_PRORATED_PRICE` for an upgrade to a more expensive tier, and `DEFERRED` for a downgrade to a less expensive tier. For an upgrade during a free trial, Google recommends `WITHOUT_PRORATION` if the trial should continue, and `CHARGE_PRORATED_PRICE` if the trial should end. RevenueCat’s paywall classifier uses price per unit of time, so monthly $9.99 to yearly $59.99 is treated as a downgrade (about $5.00 a month) and uses the downgrade replacement mode, Deferred by default, even though the customer pays more up front. If that is the wrong customer experience for your yearly plan, set the paywall modes yourself, or pass the mode in the purchase call.

Play also restricts modes in a few switches. Moving onto a prepaid plan allows only `CHARGE_FULL_PRICE`. Switching base plans inside the same subscription onto an auto-renewing plan allows `CHARGE_FULL_PRICE` or `WITHOUT_PRORATION`. An invalid mode fails the purchase.

### DEFERRED still looks like the old plan

With `DEFERRED`, Play returns a successful purchase immediately, and that purchase stays associated with the old product until the current period ends. Google’s page says `queryPurchasesAsync()` keeps returning the old product until the deferred replacement happens, then returns the new product. RevenueCat’s Android notes say the `CustomerInfo` from the purchase callback still describes the old plan. Code that writes the new product id from that callback will write the old one. Treat a deferred change as scheduled. Keep the entitlement the snapshot currently grants, and let the later `RENEWAL` plus a new `GET /subscribers` tell you the new plan is live. RevenueCat’s event flows say every Play mode except `DEFERRED` is an immediate change and sends `INITIAL_PURCHASE`.

For Play products set up in RevenueCat after February 2023, webhook `product_id` uses `<subscription_id>:<base_plan_id>`. Pass the identifier RevenueCat uses for the product the customer currently holds. The [Play review article](https://appcontinuity.com/articles/play-review-item-could-not-be-found/) covers why a base plan can be missing from the paywall in the first place.

## What the Capacitor app should do on Android

On iOS, purchase the new package the same way you purchase the first one. Apple applies the subscription group. On Android, a customer who already holds a Play subscription needs a replacement purchase. The Capacitor plugin’s current option is `storeProductChangeInfo`. `googleProductChangeInfo` is the older shape; if both are present, the plugin uses `storeProductChangeInfo`.

```javascript
import {
  Purchases,
  STORE_REPLACEMENT_MODE,
} from '@revenuecat/purchases-capacitor';

export async function replacePlaySubscription({
  newPackage,
  oldProductIdentifier,
  replacementMode,
}) {
  const { customerInfo } = await Purchases.purchasePackage({
    aPackage: newPackage,
    storeProductChangeInfo: {
      oldProductIdentifier,
      replacementMode,
    },
  });

  // Gate on the entitlement the snapshot currently grants.
  // After DEFERRED, this still describes the old plan until renewal.
  const premium = customerInfo.entitlements.active['premium'];
  return {
    hasAccess: typeof premium !== 'undefined',
    productIdentifier: premium?.productIdentifier ?? null,
  };
}

// Upgrade to a higher price-per-time tier:
await replacePlaySubscription({
  newPackage: proPackage,
  oldProductIdentifier: currentPlayProductId,
  replacementMode: STORE_REPLACEMENT_MODE.CHARGE_PRORATED_PRICE,
});

// Downgrade, scheduled for the end of the current period:
await replacePlaySubscription({
  newPackage: basicPackage,
  oldProductIdentifier: currentPlayProductId,
  replacementMode: STORE_REPLACEMENT_MODE.DEFERRED,
});
```

Replace `'premium'` with your entitlement identifier. Read `currentPlayProductId` from the active entitlement’s `productIdentifier`, or from the Play subscription the customer currently holds, in the identifier form RevenueCat uses. If you omit `replacementMode`, RevenueCat documents the default as `WITHOUT_PRORATION`. Google’s native default is `WITH_TIME_PRORATION`. The Capacitor README lists both `WITHOUT_PRORATION` and `WITH_TIME_PRORATION` as a default in different tables; use the value you pass, and do not rely on an omitted mode.

If you present a RevenueCat Paywall, configure Play Store only: Replacement mode in the Paywall Editor, then publish. On supported SDK versions the paywall applies that mode when an existing Play subscriber buys a different product. The paywall docs list purchases-android 9.21.0 and up for that path; Capacitor SDK 15 sits above that. A custom paywall still needs the purchase call above. If the customer picks the package they already own, Play can report that the item is already owned, which the SDK surfaces as `ProductAlreadyPurchasedError`.

`customerInfo.managementURL` is the store’s subscription management page for App Store and Play, and the configured Stripe Customer Portal URL for a Stripe subscription. If no Stripe portal URL is configured, RevenueCat returns null. Use that URL for “manage subscription.” Use a replacement purchase, or the portal, for “change plan.”

On the web, `@revenuecat/purchases-capacitor` does not run. A Stripe subscriber changes plan in the Customer Portal or in your web app. RevenueCat’s Web SDK product-change flow is in beta, needs change paths in the dashboard, and needs a server-minted subscriber token. Use it only if that matches how you sell. A Stripe purchase still cannot be changed from the iPhone or Android app the way a store subscription can.

## Stripe: Switch plan is off until you turn it on

Stripe is the web half of this stack. The [Customer Portal](https://docs.stripe.com/customer-management/configure-portal) can let a customer switch plan, but that option is off by default. Prorate subscription updates is also off by default. Manage downgrades defaults to Update immediately, which applies the cheaper plan now. If you want a downgrade to wait until the period ends, turn on Manage downgrades and schedule it. The portal then attaches a subscription schedule. Follow Stripe’s notes on subscription schedules so a later update does not overwrite the pending change.

If your server updates the subscription itself, [`proration_behavior`](https://docs.stripe.com/api/subscriptions/update) decides the invoice:

- **`create_prorations`** is the default. Stripe creates proration invoice items. Those items are invoiced immediately only in certain cases. A same-interval price change usually waits until the next invoice.
- **`always_invoice`** creates the prorations and invoices them immediately. Pair it with `payment_behavior=pending_if_incomplete` if the plan should change only after that payment succeeds.
- **`none`** skips prorations. Stripe still resets the billing date and bills immediately when the interval changes.

Stripe’s update page says switching prices does not normally change the billing date or charge immediately, except when the billing interval changes, the subscription moves from free to paid, or a trial starts or ends. Monthly to yearly is that interval change: unused time on the monthly price is credited, the yearly price is charged, and the billing date resets. Negative prorations are credits on a later invoice. Stripe does not automatically refund them to the card.

RevenueCat only knows about that Stripe subscription if it is attached to the same App User ID the app passes to `Purchases.logIn`. That attach is the subject of [why a Stripe subscriber hits a paywall](https://appcontinuity.com/articles/why-a-stripe-subscriber-hits-a-paywall/) and [same premium access on web, iPhone and Android](https://appcontinuity.com/articles/same-premium-access-on-web-iphone-android-with-stripe-revenuecat/). After a plan change, re-post the Stripe subscription id to `POST /v1/receipts`, or enable Stripe server notifications, then re-read the subscriber. The same-access article notes that a Stripe cancellation can take up to two hours to appear unless you re-post. Treat a plan change the same way: confirm RevenueCat shows the new product before you tell the customer the apps have caught up.

### Subscription change tracking changes the Stripe webhooks

RevenueCat’s [Stripe integration](https://www.revenuecat.com/docs/web/integrations/stripe) page says configurations created on or after 11 November 2026 have subscription change tracking on. Older configurations can opt in from the dashboard when the Subscription Changes panel is available, and that enable cannot be undone. With tracking on, a mid-cycle change is its own transaction, priced at what Stripe collected. The webhook table on that page:

| Change | At the change | Later |
| --- | --- | --- |
| Plan change invoiced immediately (`always_invoice`) | `PRODUCT_CHANGE` and `RENEWAL`, at the net amount | The next renewal sends its own `RENEWAL` |
| Downgrade invoiced immediately with nothing collected | `PRODUCT_CHANGE` only, at $0 | Later renewals paid from the credit are recorded at what Stripe collected |
| Plan change billed at the next renewal (`create_prorations`) | `PRODUCT_CHANGE` at $0, no `RENEWAL` | Two `RENEWAL` events that share a `transaction_id`. Dedupe on event `id`. |
| Plan change with `proration_behavior=none` | `PRODUCT_CHANGE` at $0, no `RENEWAL` | The next renewal is sent as usual |

If the Stripe configuration identifies products by Stripe product ID, a swap between two prices of the same Stripe product does not send `PRODUCT_CHANGE`. Identify products by price ID if monthly and yearly are two prices of one Stripe product and you need that webhook. Without subscription change tracking, RevenueCat’s event flows say an immediate Stripe change still sends `PRODUCT_CHANGE`, and a `RENEWAL` may keep the original `purchased_at_ms`. Write the Supabase row from `GET /subscribers` in either mode.

A plan change during a Stripe free trial switches the trial transaction to the new plan. Seat quantity changes send no RevenueCat event. This stack’s usual catalog is one entitlement, not seats.

## Keep the change on the store that already bills them

A customer who pays Stripe on the web and then buys Yearly in the iPhone app has started a second subscription. The App Store purchase does not replace the Stripe subscription. The Play purchase does not replace it either. The reverse is also true: an App Store subscriber who checks out on the web now has two bills. Show the current plan, send them to `managementURL` or the Customer Portal, and offer a store purchase only when that store is the one that should bill them.

Identity still has to be right before any of this matters. The App User ID is the Supabase `user.id`. Rules are in [mapping Supabase Auth user IDs to RevenueCat](https://appcontinuity.com/articles/mapping-supabase-auth-to-revenuecat/). A product change on the wrong customer is an account-switch bug, covered in the [same premium access](https://appcontinuity.com/articles/same-premium-access-on-web-iphone-android-with-stripe-revenuecat/) article.

## What to write in Supabase

The Capacitor cache is for the screen in front of the user. The API should trust the subscriber snapshot. After `PRODUCT_CHANGE`, `RENEWAL`, or `INITIAL_PURCHASE`:

1. Treat `PRODUCT_CHANGE` as a scheduled or completed plan change. Do not clear the entitlement from that event.
2. Call `GET /v1/subscribers/{app_user_id}` and upsert the Supabase row from whether the entitlement is active. Store the product identifier from the snapshot if a screen needs it. That column is not the access bit.
3. If the snapshot still shows the old product, and the change is a downgrade or a different-duration crossgrade, keep the old access until a later snapshot shows the new product. Tell the customer the change is scheduled.
4. If the snapshot already shows the new product, write that. An immediate upgrade should unlock the new entitlement from this re-read, without a second purchase.
5. If Play shows two active subscriptions for the same person, the second purchase was not a replacement. Fix the purchase path, then refund or cancel the extra subscription in Play Console. Do not paper over it with a local premium flag.
6. Test the change on each platform you ship. The Supabase row should match the RevenueCat entitlement, not the first event name that arrived.

Map the RevenueCat app user id the way you already do for other webhooks: the Supabase `user.id` you passed to `Purchases.logIn`, plus aliases.

## How to test it

A first sandbox purchase does not exercise this path. The general sandbox and Play internal setup is in [testing subscriptions end to end](https://appcontinuity.com/articles/testing-subscriptions-in-sandbox-and-play-internal/). The change-specific cases:

### App Store sandbox

Buy the lower or monthly product, then change to the higher or yearly product from the app or from the sandbox subscription settings. Confirm an upgrade shows the new product on `GET /subscribers` immediately, and that a downgrade keeps the old product until the accelerated renewal. Sandbox renewals are short; the testing article has the rates. Confirm a customer still holds only one subscription in the group.

### Google Play license testers

Buy the first plan, then buy the second plan once without `storeProductChangeInfo` and once with it. The first run is the two-subscription failure. The second run should replace the first purchase. Repeat with `CHARGE_PRORATED_PRICE` for an upgrade and `DEFERRED` for a downgrade. After `DEFERRED`, confirm the app still shows the old plan, then wait for the license-tester renewal (about 5 minutes for a monthly test subscription) and confirm the new plan. Google server notifications need to be configured for that deferred switch to land in RevenueCat.

### Stripe test clocks

Create a monthly subscription, advance a [test clock](https://docs.stripe.com/billing/testing) into the period, then switch the price to yearly with the `proration_behavior` you use in production. Confirm Stripe’s invoice, then re-post the subscription and confirm RevenueCat’s product and entitlement. If Switch plan is on, run the same change from the Customer Portal. Replay the RevenueCat webhook and confirm one Supabase write.

## Short checklist

- App Store products that should replace each other live in one subscription group, with levels that match the upgrade and downgrade timing you want.
- `PRODUCT_CHANGE` does not grant or revoke the Supabase entitlement. The row changes when `GET /subscribers` shows the entitlement and product.
- A Play plan change names the old product. A custom paywall passes `storeProductChangeInfo`. A RevenueCat Paywall has Play replacement modes published.
- `DEFERRED` keeps the old plan until renewal. Google server notifications are on. The purchase callback is not treated as the new product.
- Customer Portal Switch plan is a deliberate setting. After a Stripe plan change, RevenueCat is re-posted or updated from server notifications.
- A Stripe subscriber is not offered an App Store or Play “upgrade,” and a store subscriber is not sent through Stripe Checkout for the same entitlement.
- Sandbox upgrade, Play replacement, Play deferred downgrade, and a Stripe interval change have each been run once. The printable list is the [entitlement checklist](https://appcontinuity.com/checklist/).

## When to hire this out

If upgrades already leave the old plan on screen, or Play customers are paying for two subscriptions, a free fit check is the next step. We reply within 1–2 business days about whether the stack matches. If it does, we confirm scope in writing. If it does not, we say so. Public prices: Continuity Audit at $1,250, Integration at $6,500, and optional Continuity Care at $750/month. For the first three good-fit Integration clients, Integration is $4,900 instead of $6,500, in exchange for a short case study or quote. Prefer to check the row yourself first? Use the [free entitlement checklist](https://appcontinuity.com/checklist/).

AppContinuity is a solo developer service for fixed-scope RevenueCat integration and sandbox acceptance testing in React/Capacitor apps with Supabase Auth and Stripe web billing. The aim is that paid access gives the same answer on web, iPhone and Android.
