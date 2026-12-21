=== Session Witness – Session Replay & Revenue Insights ===
Contributors: olaseyo
Tags: session replay, heatmap, woocommerce, conversion, analytics
Requires at least: 5.8
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

See what your visitors see. Find where they get stuck, why carts are abandoned, and which problems cost you sales.

== Description ==

Create a free Session Witness account from WordPress in one step: the plugin sets up your project, starts recording, and gives you the whole Session Witness app inside your WordPress admin: recordings, heatmaps, funnels, cases, AI insights and surveys.

Session Witness records visits to your site and replays them, so you can watch exactly what happened: the button someone clicked six times, the error that broke checkout, the form they gave up on. It scores each visit for frustration and groups problems that keep coming back, so you know what to fix first.

**For shops (WooCommerce)**

* Sends shop events with order values: product viewed, added to cart, cart viewed, checkout started, coupon applied, order completed, payment failed.
* Build a revenue funnel in one click in Session Witness, then watch the visits that dropped out at each step.
* Your WordPress dashboard shows checkouts abandoned after a frustrating visit, with an estimate of the revenue at stake, and failed payments.
* Signed-in customers carry their order count and lifetime spend, so you can find valuable customers who had a bad experience.

**Everything inside WordPress**

* Session Witness has its own menu in your admin: Dashboard, Recordings, Heatmaps & funnels, Cases, AI insights, Surveys and Project settings. It is the full Session Witness app, built into the plugin, and it talks to Session Witness through its API: nothing is embedded from another site.
* For your account's safety, a few account-level controls (API tokens, inviting team members, single sign-on, rotating the project key and bulk exports) are only available on sessionwitness.xyz itself.
* Only administrators can open the app; shop managers see Quick stats. Developers can change this with the `session_witness_app_capability` filter.

**Quick stats**

* A Stats page under Session Witness in your admin menu: visits, visitors, frustrated visits, visits with errors and average time on site, for the last 24 hours, 7, 30 or 90 days.
* A chart of visits per day, with frustrated visits highlighted.
* Revenue at risk for WooCommerce shops, the latest AI summary with what to fix first, and open cases.
* Most visited pages, where visitors get frustrated, the most common errors and the most frustrating visits, each with a link to watch the replay.
* Shop managers can see the stats without access to the plugin settings.

**For lead generation and content sites**

* Form submissions from Contact Form 7, WPForms, Gravity Forms and Elementor forms.
* Site searches with the number of results, to spot searches that find nothing.
* Rage clicks, dead clicks, errors and slow pages, with the replay of each.

**Privacy**

* Passwords, card numbers, one-time codes and keys are hidden in the visitor's browser before anything is sent. WooCommerce billing and shipping details are hidden too.
* Optional: hide all text, hide any element with a CSS selector or `data-private`.
* Optional: record only after the visitor allows statistics cookies (WP Consent API), and respect Global Privacy Control.
* Your own team's visits are left out by role.

This plugin connects to the Session Witness service at https://sessionwitness.xyz (or your own server). It loads the recorder script from that server and sends recordings of visits to it. Creating an account or signing in from the plugin sends the details you enter to that service. The Session Witness screens in your admin are part of the plugin; they read and change your Session Witness data through its API, via your WordPress server. Terms: https://sessionwitness.xyz/terms/. Privacy policy: https://sessionwitness.xyz/privacy/.

== Installation ==

1. Install and activate the plugin.
2. Open Session Witness in your admin menu.
3. Create a free account (or sign in to an existing one) and confirm your email. Your project and key are set up for you and recording starts.

Prefer to do it by hand? Under Session Witness → Plugin settings you can paste a project key from Session Witness (Settings → SDK) instead.

== Frequently Asked Questions ==

= Can I use Session Witness without leaving WordPress? =

Yes. Once connected, everything in Session Witness works inside your WordPress admin, replays included. Your WordPress server talks to the Session Witness API for you; the connection token never reaches the browser.

= What does connecting send to Session Witness? =

When you create an account: your name, email, password and business name, plus your site's address and name. When you sign in: your email and password. The password is sent once over HTTPS and is never stored in WordPress. WordPress then keeps a connection token, which you can revoke from either side: Disconnect in the plugin settings, or remove the "Website" token in Session Witness → Settings.

= Does it slow my site down? =

The recorder loads after the page with `defer`, and sends compressed data in the background.

= My team's visits show up =

Tick their roles under "Don't record these roles". Administrators, editors and shop managers are left out by default.

= Nothing is recorded =

Check the project's domain in Session Witness matches your site, that recording is switched on, and, if you chose consent mode, that your cookie banner supports the WP Consent API.

== Developers ==

Filters: `session_witness_should_record` (bool), `session_witness_config` (SDK options), `session_witness_identify` (traits for a signed-in user), `session_witness_app_capability` (who can open the app; default `manage_options`).
Send your own events from JavaScript: `window.sessionWitnessTrack('event_name', { key: 'value' })`, or from PHP during a page view: `Session_Witness_Tracker::track( 'event_name', array( 'key' => 'value' ) )`.

== Source code ==

The Session Witness app inside the plugin (`assets/app/app.js` and `assets/app/app.css`) is compiled and minified. Its full, readable source, with build instructions, is at https://github.com/olaseyo/session-witness-wordpress (folder `frontend`). To rebuild it: `cd frontend && npm ci && npx vite build -c vite.wp.config.ts`.

== Changelog ==

= 1.0.0 =
* First release.
