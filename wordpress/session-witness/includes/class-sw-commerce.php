<?php
/**
 * WooCommerce: shop events with order values, so Session Witness can show
 * where buyers drop out, what frustrated them, and how much revenue is at
 * stake.
 *
 * Events: product_viewed, added_to_cart, removed_from_cart, cart_viewed,
 * checkout_started, coupon_applied, order_completed, payment_failed.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Commerce {

	const SESSION_KEY = 'session_witness_events';
	const ORDER_META  = '_session_witness_tracked';

	/** The funnel these events make, in order: for the setup help and the widget. */
	const FUNNEL = array( 'product_viewed', 'added_to_cart', 'checkout_started', 'order_completed' );

	public static function init() {
		if ( ! Session_Witness_Options::value( 'track_commerce' ) ) {
			return;
		}
		add_action( 'woocommerce_init', array( __CLASS__, 'register' ) );
	}

	public static function register() {
		add_action( 'template_redirect', array( __CLASS__, 'page_events' ) );
		add_action( 'woocommerce_add_to_cart', array( __CLASS__, 'on_add_to_cart' ), 10, 4 );
		add_action( 'woocommerce_cart_item_removed', array( __CLASS__, 'on_remove' ), 10, 2 );
		add_action( 'woocommerce_applied_coupon', array( __CLASS__, 'on_coupon' ) );
	}

	private static function active() {
		return function_exists( 'WC' ) && class_exists( 'WooCommerce' );
	}

	private static function currency() {
		return function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : '';
	}

	private static function money( $amount ) {
		return round( (float) $amount, 2 );
	}

	/** Events that depend on which page this is. */
	public static function page_events() {
		if ( ! self::active() || ! Session_Witness_Tracker::should_record() ) {
			return;
		}
		if ( is_product() ) {
			$product = wc_get_product( get_queried_object_id() );
			if ( $product ) {
				$cats = wp_get_post_terms( $product->get_id(), 'product_cat', array( 'fields' => 'names' ) );
				Session_Witness_Tracker::track(
					'product_viewed',
					array(
						'product_id' => $product->get_id(),
						'product'    => mb_substr( $product->get_name(), 0, 120 ),
						'price'      => self::money( $product->get_price() ),
						'currency'   => self::currency(),
						'category'   => is_array( $cats ) && $cats ? mb_substr( $cats[0], 0, 80 ) : '',
						'in_stock'   => $product->is_in_stock(),
					)
				);
			}
		} elseif ( is_order_received_page() ) {
			// Classic and block checkouts both land here; the order key proves it's the buyer's.
			$order_id = absint( get_query_var( 'order-received' ) );
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$key   = isset( $_GET['key'] ) ? sanitize_text_field( wp_unslash( $_GET['key'] ) ) : '';
			$order = $order_id ? wc_get_order( $order_id ) : null;
			if ( $order && $key && $order->key_is_valid( $key ) ) {
				self::on_thankyou( $order_id );
			}
		} elseif ( is_cart() && WC()->cart ) {
			Session_Witness_Tracker::track( 'cart_viewed', self::cart_props() );
		} elseif ( is_checkout() && ! is_order_received_page() && ! is_checkout_pay_page() && WC()->cart && ! WC()->cart->is_empty() ) {
			Session_Witness_Tracker::track( 'checkout_started', self::cart_props() );
		}
	}

	private static function cart_props() {
		$cart = WC()->cart;
		return array(
			'items'    => (int) $cart->get_cart_contents_count(),
			'value'    => self::money( $cart->get_total( 'edit' ) ),
			'currency' => self::currency(),
		);
	}

	/**
	 * Adding to the cart by a normal form post. AJAX adds are caught in the
	 * browser (see client_listeners), so they aren't counted twice.
	 */
	public static function on_add_to_cart( $cart_item_key, $product_id, $quantity, $variation_id ) {
		if ( wp_doing_ajax() || self::is_rest() ) {
			return;
		}
		$product = wc_get_product( $variation_id ? $variation_id : $product_id );
		self::queue(
			'added_to_cart',
			array(
				'product_id' => (int) $product_id,
				'product'    => $product ? mb_substr( $product->get_name(), 0, 120 ) : '',
				'quantity'   => (int) $quantity,
				'value'      => $product ? self::money( (float) $product->get_price() * (int) $quantity ) : 0,
				'currency'   => self::currency(),
			)
		);
	}

	public static function on_remove( $cart_item_key, $cart ) {
		if ( wp_doing_ajax() || self::is_rest() ) {
			return;
		}
		$item = isset( $cart->removed_cart_contents[ $cart_item_key ] ) ? $cart->removed_cart_contents[ $cart_item_key ] : array();
		self::queue( 'removed_from_cart', array( 'product_id' => isset( $item['product_id'] ) ? (int) $item['product_id'] : 0 ) );
	}

	public static function on_coupon( $code ) {
		self::queue( 'coupon_applied', array( 'coupon' => mb_substr( (string) $code, 0, 40 ) ) );
	}

	/** The order-received page: once per order. */
	private static function on_thankyou( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || $order->get_meta( self::ORDER_META ) ) {
			return;
		}
		$props = array(
			'order_id'       => (string) $order->get_order_number(),
			'value'          => self::money( $order->get_total() ),
			'currency'       => $order->get_currency(),
			'items'          => (int) $order->get_item_count(),
			'payment_method' => (string) $order->get_payment_method(),
			'coupon_used'    => count( $order->get_coupon_codes() ) > 0,
			'new_customer'   => ! $order->get_customer_id() || wc_get_customer_order_count( $order->get_customer_id() ) <= 1,
		);
		if ( $order->has_status( array( 'failed', 'cancelled' ) ) ) {
			Session_Witness_Tracker::track( 'payment_failed', $props );
			return; // A retry may still complete it.
		}
		Session_Witness_Tracker::track( 'order_completed', $props );
		$order->update_meta_data( self::ORDER_META, gmdate( 'c' ) );
		$order->save();
	}

	/** Holds an event for the next page view (a form post redirects first). */
	private static function queue( $name, $props ) {
		if ( ! self::active() || ! WC()->session ) {
			return;
		}
		$events   = (array) WC()->session->get( self::SESSION_KEY, array() );
		$events[] = array( $name, $props );
		WC()->session->set( self::SESSION_KEY, array_slice( $events, -20 ) );
	}

	/** Queued events for this page view, removed from the queue. */
	public static function take_queued() {
		if ( ! Session_Witness_Options::value( 'track_commerce' ) || ! self::active() || ! WC()->session ) {
			return array();
		}
		$events = (array) WC()->session->get( self::SESSION_KEY, array() );
		if ( $events ) {
			WC()->session->set( self::SESSION_KEY, array() );
		}
		return $events;
	}

	/** Browser-side events: AJAX add/remove (classic themes) and cart blocks. */
	public static function client_listeners() {
		$currency = Session_Witness_Tracker::js( self::currency() );
		return 'if(window.jQuery){var j=window.jQuery;'
			. 'j(document.body).on("added_to_cart",function(e,f,h,b){var d=b&&b.data?b:j(b);'
			. 'window.sessionWitnessTrack("added_to_cart",{product_id:Number(d.data("product_id"))||0,quantity:Number(d.data("quantity"))||1,currency:' . $currency . '})});'
			. 'j(document.body).on("removed_from_cart",function(){window.sessionWitnessTrack("removed_from_cart",{})});}'
			. 'document.body.addEventListener("wc-blocks_added_to_cart",function(){window.sessionWitnessTrack("added_to_cart",{source:"blocks",currency:' . $currency . '})});'
			. 'document.body.addEventListener("wc-blocks_removed_from_cart",function(){window.sessionWitnessTrack("removed_from_cart",{source:"blocks"})});';
	}

	/**
	 * Revenue traits for a signed-in customer, to find valuable customers
	 * who got frustrated.
	 */
	public static function customer_traits( $user_id ) {
		if ( ! Session_Witness_Options::value( 'track_commerce' ) || ! self::active() || ! function_exists( 'wc_get_customer_order_count' ) ) {
			return array();
		}
		$orders = (int) wc_get_customer_order_count( $user_id );
		return array(
			'orders_count' => $orders,
			'total_spent'  => self::money( wc_get_customer_total_spent( $user_id ) ),
			'customer'     => $orders > 0,
		);
	}

	private static function is_rest() {
		return defined( 'REST_REQUEST' ) && REST_REQUEST;
	}

	/** Average order value over the last 30 days, for "revenue at risk" estimates. */
	public static function average_order_value() {
		if ( ! self::active() || ! function_exists( 'wc_get_orders' ) ) {
			return 0.0;
		}
		$cached = get_transient( 'session_witness_aov' );
		if ( false !== $cached ) {
			return (float) $cached;
		}
		$orders = wc_get_orders(
			array(
				'status'       => array( 'wc-completed', 'wc-processing' ),
				'date_created' => '>' . ( time() - 30 * DAY_IN_SECONDS ),
				'limit'        => 500,
				'return'       => 'objects',
			)
		);
		$total = 0.0;
		foreach ( $orders as $order ) {
			$total += (float) $order->get_total();
		}
		$aov = $orders ? $total / count( $orders ) : 0.0;
		set_transient( 'session_witness_aov', $aov, 6 * HOUR_IN_SECONDS );
		return $aov;
	}
}
