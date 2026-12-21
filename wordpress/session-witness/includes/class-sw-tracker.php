<?php
/**
 * Adds the Session Witness recorder to the site's pages, and passes events
 * from WordPress (searches, form submissions, shop events) to it.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Tracker {

	/** Personal details on WooCommerce pages, hidden in recordings by default. */
	const COMMERCE_MASKS = array(
		'.woocommerce-billing-fields input',
		'.woocommerce-shipping-fields input',
		'.woocommerce-billing-fields textarea',
		'.woocommerce-shipping-fields textarea',
		'.woocommerce-customer-details address',
		'.woocommerce-MyAccount-content address',
		'.wc-block-components-address-form input',
		'.wc-block-components-address-card',
	);

	/**
	 * JSON for inside a <script>: <, >, & and quotes are escaped, so values
	 * such as a user's name can't close the script tag.
	 *
	 * @param mixed $value Value to encode.
	 */
	public static function js( $value ) {
		return (string) wp_json_encode( $value, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
	}

	/** Events to send on this page: [ name, properties ]. */
	private static $events = array();

	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ), 20 );
		add_action( 'wp_footer', array( __CLASS__, 'print_events' ), 99 );
		add_filter( 'wp_consent_api_registered_' . plugin_basename( SESSION_WITNESS_FILE ), '__return_true' );
	}

	/**
	 * Queues an event for this page view.
	 *
	 * @param string $name  Event name, such as order_completed.
	 * @param array  $props Strings, numbers and booleans.
	 */
	public static function track( $name, $props = array() ) {
		self::$events[] = array( $name, $props );
	}

	/** Whether this request should be recorded. */
	public static function should_record() {
		if ( ! Session_Witness_Options::is_active() || is_admin() || wp_doing_ajax() || wp_doing_cron() ) {
			return false;
		}
		if ( is_feed() || is_robots() || is_embed() || is_preview() || is_customize_preview() ) {
			return false;
		}
		if ( function_exists( 'amp_is_request' ) && amp_is_request() ) {
			return false;
		}
		// Page builder editors and previews.
		foreach ( array( 'elementor-preview', 'fl_builder', 'et_fb', 'ct_builder', 'brizy-edit-iframe', 'vc_editable', 'bricks', 'tve' ) as $param ) {
			// Only checks whether a builder's preview flag is present; nothing is read or saved.
			if ( isset( $_GET[ $param ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
				return false;
			}
		}
		$o = Session_Witness_Options::get();
		if ( is_user_logged_in() && ! empty( $o['exclude_roles'] ) ) {
			$user = wp_get_current_user();
			if ( array_intersect( (array) $user->roles, (array) $o['exclude_roles'] ) ) {
				return false;
			}
		}
		$path = wp_parse_url( isset( $_SERVER['REQUEST_URI'] ) ? esc_url_raw( wp_unslash( $_SERVER['REQUEST_URI'] ) ) : '/', PHP_URL_PATH );
		foreach ( array_filter( array_map( 'trim', explode( "\n", (string) $o['exclude_paths'] ) ) ) as $pattern ) {
			$regex = '#^' . str_replace( '\*', '.*', preg_quote( $pattern, '#' ) ) . '$#i';
			if ( preg_match( $regex, (string) $path ) ) {
				return false;
			}
		}
		/**
		 * Filters whether the current page is recorded.
		 *
		 * @param bool $record True to record.
		 */
		return (bool) apply_filters( 'session_witness_should_record', true );
	}

	public static function enqueue() {
		if ( ! self::should_record() ) {
			return;
		}
		$o        = Session_Witness_Options::get();
		$endpoint = Session_Witness_Options::endpoint();

		$masks = array_filter( array_map( 'trim', explode( "\n", (string) $o['masked_selectors'] ) ) );
		if ( class_exists( 'WooCommerce' ) ) {
			$masks = array_merge( self::COMMERCE_MASKS, $masks );
		}
		$config = array(
			'apiKey'                      => $o['api_key'],
			'apiEndpoint'                 => $endpoint,
			'sampleRate'                  => round( $o['sample_rate'] / 100, 2 ),
			'privacyMasking'              => (bool) $o['strict_masking'],
			'maskedSelectors'             => array_values( $masks ),
			'requireConsent'              => 'wp_consent_api' === $o['consent_mode'],
			'respectGlobalPrivacyControl' => (bool) $o['respect_gpc'],
		);
		/**
		 * Filters the options passed to SessionWitness.init().
		 *
		 * @param array $config SDK options.
		 */
		$config = apply_filters( 'session_witness_config', $config );

		wp_enqueue_script(
			'session-witness-sdk',
			$endpoint . '/sdk.js',
			array(),
			null, // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- the recorder is versioned by the Session Witness server; a ?ver= would pin an old copy in caches.
			array(
				'in_footer' => true,
				'strategy'  => 'defer',
			)
		);
		wp_add_inline_script( 'session-witness-sdk', self::bootstrap( $config, $o ), 'after' );
	}

	/** Starts the recorder, identifies the visitor and wires up consent and forms. */
	private static function bootstrap( $config, $o ) {
		$identify = self::identity( $o );
		$js       = '(function(){if(!window.SessionWitness||window.sessionWitnessRecorder)return;';
		$js      .= 'var sw=window.sessionWitnessRecorder=window.SessionWitness.init(' . self::js( $config ) . ');';
		$js      .= 'var q=window.sessionWitnessQueue||[];window.sessionWitnessTrack=function(n,p){try{sw.trackEvent(n,p||{})}catch(e){}};';
		$js      .= 'for(var i=0;i<q.length;i++)window.sessionWitnessTrack(q[i][0],q[i][1]);window.sessionWitnessQueue=[];';
		if ( $identify ) {
			$js .= 'try{sw.identify(' . self::js( $identify ) . ')}catch(e){}';
		}
		if ( 'wp_consent_api' === $o['consent_mode'] ) {
			// WP Consent API: statistics consent from the site's cookie banner.
			$js .= 'function c(){if(typeof window.wp_has_consent==="function"&&window.wp_has_consent("statistics"))sw.consent(true)}c();';
			$js .= 'document.addEventListener("wp_listen_for_consent_change",function(e){var d=e.detail||{};';
			$js .= 'if(d.statistics==="allow")sw.consent(true);else if(d.statistics==="deny")sw.consent(false)});';
		}
		if ( ! empty( $o['track_forms'] ) ) {
			$js .= self::form_listeners();
		}
		if ( ! empty( $o['track_commerce'] ) && class_exists( 'WooCommerce' ) ) {
			$js .= Session_Witness_Commerce::client_listeners();
		}
		$js .= '})();';
		return $js;
	}

	/** The signed-in visitor, if identifying users is on. */
	private static function identity( $o ) {
		if ( empty( $o['identify_users'] ) || ! is_user_logged_in() ) {
			return null;
		}
		$user = wp_get_current_user();
		// An opaque id: Session Witness never sees the login name.
		$info = array(
			'userId' => 'wp-' . $user->ID,
			'role'   => implode( ',', (array) $user->roles ),
		);
		if ( ! empty( $o['identify_details'] ) ) {
			$info['email'] = $user->user_email;
			$info['name']  = $user->display_name;
		}
		/**
		 * Filters what is sent to identify() for a signed-in user.
		 *
		 * @param array   $info Traits: strings, numbers and booleans.
		 * @param WP_User $user The user.
		 */
		return apply_filters( 'session_witness_identify', array_merge( $info, Session_Witness_Commerce::customer_traits( $user->ID ) ), $user );
	}

	/** Successful submissions of common form plugins, as form_submitted events. */
	private static function form_listeners() {
		return 'document.addEventListener("wpcf7mailsent",function(e){window.sessionWitnessTrack("form_submitted",{plugin:"contact-form-7",form_id:String(e.detail&&e.detail.contactFormId||"")})});'
			. 'if(window.jQuery){var $=window.jQuery;'
			. '$(document).on("wpformsAjaxSubmitSuccess",function(e){window.sessionWitnessTrack("form_submitted",{plugin:"wpforms",form_id:String(e.target&&e.target.id||"")})});'
			. '$(document).on("gform_confirmation_loaded",function(e,id){window.sessionWitnessTrack("form_submitted",{plugin:"gravity-forms",form_id:String(id||"")})});'
			. '$(document).on("submit_success",function(e){window.sessionWitnessTrack("form_submitted",{plugin:"elementor",form_id:String(e.target&&e.target.id||"")})});}';
	}

	/** Server-side events for this page, plus the site search. */
	public static function print_events() {
		if ( ! wp_script_is( 'session-witness-sdk', 'enqueued' ) ) {
			return;
		}
		if ( Session_Witness_Options::value( 'track_search' ) && is_search() ) {
			global $wp_query;
			self::track(
				'site_search',
				array(
					'query'   => mb_substr( get_search_query( false ), 0, 100 ),
					'results' => (int) $wp_query->found_posts,
				)
			);
		}
		$events = array_merge( Session_Witness_Commerce::take_queued(), self::$events );
		if ( ! $events ) {
			return;
		}
		// Runs before the deferred SDK loads, so events wait in a queue.
		$js = 'window.sessionWitnessQueue=window.sessionWitnessQueue||[];';
		foreach ( $events as $event ) {
			$js .= 'window.sessionWitnessQueue.push(' . self::js( array( (string) $event[0], (object) $event[1] ) ) . ');';
		}
		$js .= 'if(window.sessionWitnessTrack){var q=window.sessionWitnessQueue;window.sessionWitnessQueue=[];for(var i=0;i<q.length;i++)window.sessionWitnessTrack(q[i][0],q[i][1]);}';
		wp_print_inline_script_tag( $js, array( 'id' => 'session-witness-events' ) );
	}
}
