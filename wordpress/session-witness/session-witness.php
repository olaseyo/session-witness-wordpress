<?php
/**
 * Plugin Name:       Session Witness
 * Plugin URI:        https://sessionwitness.xyz
 * Description:       Session replay, heatmaps, funnels, frustration signals and revenue insights, inside WordPress. Create a free account in one step, then see where visitors get stuck, why carts are abandoned, and what to fix first.
 * Version:           1.0.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Author:            Session Witness
 * Author URI:        https://sessionwitness.xyz
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       session-witness
 *
 * WC requires at least: 6.0
 * WC tested up to:      9.5
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'SESSION_WITNESS_VERSION', '1.0.0' );
define( 'SESSION_WITNESS_FILE', __FILE__ );
define( 'SESSION_WITNESS_DIR', plugin_dir_path( __FILE__ ) );
define( 'SESSION_WITNESS_URL', plugin_dir_url( __FILE__ ) );
define( 'SESSION_WITNESS_DEFAULT_ENDPOINT', 'https://sessionwitness.xyz' );

require_once SESSION_WITNESS_DIR . 'includes/class-sw-options.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-tracker.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-commerce.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-insights.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-admin.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-stats.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-connect.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-app.php';
require_once SESSION_WITNESS_DIR . 'includes/class-sw-proxy.php';

// Works with WooCommerce's order storage (HPOS) and cart/checkout blocks.
add_action(
	'before_woocommerce_init',
	function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', SESSION_WITNESS_FILE, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', SESSION_WITNESS_FILE, true );
		}
	}
);

add_action(
	'plugins_loaded',
	function () {
		load_plugin_textdomain( 'session-witness', false, dirname( plugin_basename( SESSION_WITNESS_FILE ) ) . '/languages' );
		Session_Witness_Tracker::init();
		Session_Witness_Commerce::init();
		Session_Witness_Proxy::init();
		if ( is_admin() ) {
			Session_Witness_Admin::init();
			Session_Witness_Connect::init();
			Session_Witness_App::init();
		}
	}
);

register_activation_hook(
	__FILE__,
	function () {
		add_option( Session_Witness_Options::KEY, Session_Witness_Options::defaults() );
		set_transient( 'session_witness_activated', 1, 60 );
	}
);
