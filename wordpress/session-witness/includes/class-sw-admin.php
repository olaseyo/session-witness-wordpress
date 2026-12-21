<?php
/**
 * Admin menu, settings page, WordPress dashboard widget and admin notices.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Admin {

	/** The settings page. */
	const PAGE = 'session-witness-settings';

	/** The app (and the top-level menu item for admins). */
	const APP = 'session-witness';

	/** Quick stats drawn by WordPress; the top-level item for shop managers. */
	const STATS = 'session-witness-stats';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_action( 'admin_init', array( __CLASS__, 'privacy_policy' ) );
		add_action( 'admin_notices', array( __CLASS__, 'notices' ) );
		add_action( 'wp_dashboard_setup', array( __CLASS__, 'dashboard_widget' ) );
		add_action( 'admin_post_session_witness_refresh', array( __CLASS__, 'refresh' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( SESSION_WITNESS_FILE ), array( __CLASS__, 'action_links' ) );
	}

	/** Suggested wording for the site's privacy policy (Settings > Privacy > Policy Guide). */
	public static function privacy_policy() {
		if ( ! function_exists( 'wp_add_privacy_policy_content' ) ) {
			return;
		}
		$content = '<p class="privacy-policy-tutorial">' . esc_html__( 'Session Witness records visits so you can replay them. Tell visitors about it, and ask for consent first where the law requires it.', 'session-witness' ) . '</p>'
			. '<p><strong class="privacy-policy-tutorial">' . esc_html__( 'Suggested text:', 'session-witness' ) . ' </strong>'
			. esc_html__( 'We use Session Witness to record how visitors use this website, such as the pages viewed, clicks, scrolling and errors, so we can find and fix problems. Passwords and payment details are hidden in your browser before anything is sent. Session Witness stores a random identifier in your browser\'s local storage and does not set cookies. Recordings are processed by Session Witness on our behalf and deleted automatically after a set period.', 'session-witness' )
			. ' <a href="https://sessionwitness.xyz/privacy/">' . esc_html__( 'Session Witness privacy policy', 'session-witness' ) . '</a></p>';
		wp_add_privacy_policy_content( 'Session Witness', wp_kses_post( $content ) );
	}

	/** Who sees the stats page and widget: shop managers and admins. */
	public static function can_view() {
		return current_user_can( 'manage_options' ) || current_user_can( 'manage_woocommerce' );
	}

	public static function settings_url() {
		return admin_url( 'admin.php?page=' . self::PAGE );
	}

	public static function stats_url() {
		return admin_url( 'admin.php?page=' . self::STATS );
	}

	/**
	 * The app inside WordPress, optionally at a Session Witness path.
	 *
	 * @param string $path Such as /sessions/<id>.
	 */
	public static function app_url( $path = '' ) {
		$url = admin_url( 'admin.php?page=' . self::APP );
		return '' === $path ? $url : add_query_arg( 'sw_path', rawurlencode( $path ), $url );
	}

	/**
	 * Who can use the full app: it acts as the connected Session Witness
	 * account, so admins only unless a site chooses otherwise.
	 */
	public static function app_capability() {
		return (string) apply_filters( 'session_witness_app_capability', 'manage_options' );
	}

	public static function menu() {
		$app = current_user_can( self::app_capability() );
		if ( $app ) {
			add_menu_page( __( 'Session Witness', 'session-witness' ), __( 'Session Witness', 'session-witness' ), self::app_capability(), self::APP, array( 'Session_Witness_App', 'render' ), 'dashicons-visibility', 58 );
			foreach ( Session_Witness_App::pages() as $slug => $page ) {
				// Until the site is connected, only the first page (sign up) shows.
				if ( self::APP !== $slug && ! Session_Witness_Connect::connected() ) {
					continue;
				}
				add_submenu_page( self::APP, $page[0] . ' ‹ Session Witness', $page[0], self::app_capability(), $slug, array( 'Session_Witness_App', 'render' ) );
			}
			$parent = self::APP;
		} else {
			// Shop managers: the quick stats only.
			add_menu_page( __( 'Session Witness', 'session-witness' ), __( 'Session Witness', 'session-witness' ), 'manage_woocommerce', self::STATS, array( 'Session_Witness_Stats', 'render' ), 'dashicons-visibility', 58 );
			$parent = self::STATS;
		}
		add_submenu_page( $parent, __( 'Session Witness quick stats', 'session-witness' ), __( 'Quick stats', 'session-witness' ), current_user_can( 'manage_options' ) ? 'manage_options' : 'manage_woocommerce', self::STATS, array( 'Session_Witness_Stats', 'render' ) );
		add_submenu_page( $parent, __( 'Session Witness plugin settings', 'session-witness' ), __( 'Plugin settings', 'session-witness' ), 'manage_options', self::PAGE, array( __CLASS__, 'render_page' ) );
	}

	public static function action_links( $links ) {
		array_unshift(
			$links,
			'<a href="' . esc_url( self::app_url() ) . '">' . esc_html( Session_Witness_Connect::connected() ? __( 'Open', 'session-witness' ) : __( 'Connect', 'session-witness' ) ) . '</a>',
			'<a href="' . esc_url( self::settings_url() ) . '">' . esc_html__( 'Settings', 'session-witness' ) . '</a>'
		);
		return $links;
	}

	public static function register() {
		register_setting(
			'session_witness',
			Session_Witness_Options::KEY,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( 'Session_Witness_Options', 'sanitize' ),
				'default'           => Session_Witness_Options::defaults(),
			)
		);
	}

	public static function notices() {
		$screen = get_current_screen();
		if ( ! current_user_can( 'manage_options' ) || ( $screen && false !== strpos( (string) $screen->id, 'session-witness' ) ) ) {
			return;
		}
		if ( '' === (string) Session_Witness_Options::value( 'api_key' ) ) {
			printf(
				'<div class="notice notice-info"><p><strong>%s</strong> %s <a href="%s">%s</a></p></div>',
				esc_html__( 'Session Witness is installed.', 'session-witness' ),
				esc_html__( 'Create a free account or sign in to start recording visits.', 'session-witness' ),
				esc_url( self::app_url() ),
				esc_html__( 'Set it up', 'session-witness' )
			);
		}
	}

	public static function refresh() {
		if ( ! self::can_view() ) {
			wp_die( esc_html__( 'You can’t do that.', 'session-witness' ) );
		}
		check_admin_referer( 'session_witness_refresh' );
		Session_Witness_Insights::flush();
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url() );
		exit;
	}

	// ---- settings page ----

	public static function render_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$o        = Session_Witness_Options::get();
		$name     = Session_Witness_Options::KEY;
		$woo      = class_exists( 'WooCommerce' );
		$consent  = function_exists( 'wp_has_consent' );
		$active   = Session_Witness_Options::is_active();
		$endpoint = Session_Witness_Options::endpoint();
		$projects = Session_Witness_Insights::configured() ? Session_Witness_Insights::projects() : array();
		?>
		<div class="wrap sw-settings">
			<style>
				.sw-settings .sw-hero{background:#1a0f1f;color:#fff;border-radius:16px;padding:24px 28px;margin:16px 0 20px;max-width:960px;position:relative;overflow:hidden}
				.sw-settings .sw-hero h1{color:#fff;font-weight:300;font-size:28px;margin:0 0 6px;padding:0}
				.sw-settings .sw-hero p{color:#cbbfd3;font-size:14px;margin:0}
				.sw-settings .sw-band{position:absolute;left:0;right:0;bottom:0;height:6px;background:linear-gradient(90deg,#ff8fa3 0 20%,#ffb38a 20% 40%,#ffd36e 40% 60%,#7fd8be 60% 80%,#b9a3e3 80%)}
				.sw-settings .sw-status{display:inline-flex;align-items:center;gap:8px;margin-top:14px;padding:6px 12px;border-radius:999px;font-weight:600;font-size:13px}
				.sw-settings .sw-on{background:#e8f8f2;color:#17734f}.sw-settings .sw-off{background:#fff6dd;color:#7a5a12}
				.sw-settings .sw-card{background:#fff;border:1px solid #e6e0ea;border-radius:14px;padding:4px 22px 10px;margin-bottom:18px;max-width:960px}
				.sw-settings .sw-card h2{font-size:16px;margin:18px 0 2px}
				.sw-settings .sw-card .form-table th{width:230px}
				.sw-settings code.sw-ev{background:#f1ecfa;padding:2px 6px;border-radius:6px}
				.sw-settings .sw-steps li{margin-bottom:6px}
			</style>

			<div class="sw-hero">
				<h1><?php esc_html_e( 'Session Witness', 'session-witness' ); ?></h1>
				<p><?php esc_html_e( 'See what visitors see: replays of real visits, where they get stuck, and which problems cost you sales.', 'session-witness' ); ?></p>
				<?php if ( $active ) : ?>
					<span class="sw-status sw-on">● <?php esc_html_e( 'Recording visitors', 'session-witness' ); ?></span>
				<?php else : ?>
					<span class="sw-status sw-off">● <?php echo '' === $o['api_key'] ? esc_html__( 'Connect your account to start', 'session-witness' ) : esc_html__( 'Recording is switched off', 'session-witness' ); ?></span>
				<?php endif; ?>
				<div class="sw-band"></div>
			</div>

			<?php settings_errors( Session_Witness_Options::KEY ); ?>

			<?php $conn = Session_Witness_Connect::details(); ?>
			<div class="sw-card">
				<h2><?php esc_html_e( 'Session Witness account', 'session-witness' ); ?></h2>
				<?php if ( Session_Witness_Connect::connected() && $conn ) : ?>
					<p>
						<?php
						printf(
							/* translators: 1: email, 2: organisation, 3: project name, 4: domain */
							esc_html__( 'Connected as %1$s (%2$s). This site records into the project %3$s (%4$s).', 'session-witness' ),
							'<strong>' . esc_html( $conn['email'] ) . '</strong>',
							esc_html( $conn['organization'] ),
							'<strong>' . esc_html( $conn['project'] ) . '</strong>',
							esc_html( $conn['domain'] )
						);
						?>
					</p>
					<p style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
						<a class="button button-primary" href="<?php echo esc_url( self::app_url() ); ?>"><?php esc_html_e( 'Open Session Witness', 'session-witness' ); ?></a>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" onsubmit="return confirm(<?php echo esc_attr( Session_Witness_Tracker::js( __( 'Disconnect this site? Recording stops, and WordPress can no longer open Session Witness. Recordings already made stay in your account.', 'session-witness' ) ) ); ?>);" style="margin:0">
							<?php wp_nonce_field( 'session_witness_disconnect' ); ?>
							<input type="hidden" name="action" value="session_witness_disconnect" />
							<button class="button"><?php esc_html_e( 'Disconnect', 'session-witness' ); ?></button>
						</form>
					</p>
				<?php else : ?>
					<p><?php esc_html_e( 'Create a free account or sign in, and your project key is set up for you.', 'session-witness' ); ?></p>
					<p><a class="button button-primary" href="<?php echo esc_url( self::app_url() ); ?>"><?php esc_html_e( 'Create an account or sign in', 'session-witness' ); ?></a></p>
				<?php endif; ?>
			</div>

			<form method="post" action="options.php">
				<?php settings_fields( 'session_witness' ); ?>

				<div class="sw-card">
					<h2><?php esc_html_e( 'Recording', 'session-witness' ); ?></h2>
					<p class="description">
						<?php
						printf(
							/* translators: %s: link to the Session Witness dashboard */
							esc_html__( 'Set up for you when you connect above. To use a key by hand instead: in %s, create a project with this site’s domain, then copy its project key from Settings → SDK.', 'session-witness' ),
							'<a href="' . esc_url( $endpoint . '/settings' ) . '" target="_blank" rel="noopener">Session Witness</a>'
						);
						?>
					</p>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><label for="sw-key"><?php esc_html_e( 'Project key', 'session-witness' ); ?></label></th>
							<td><input id="sw-key" class="regular-text code" name="<?php echo esc_attr( $name ); ?>[api_key]" value="<?php echo esc_attr( $o['api_key'] ); ?>" placeholder="sw_…" autocomplete="off" /></td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Recording', 'session-witness' ); ?></th>
							<td><label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[enabled]" value="1" <?php checked( $o['enabled'] ); ?> /> <?php esc_html_e( 'Record visits to this site', 'session-witness' ); ?></label></td>
						</tr>
						<tr>
							<th scope="row"><label for="sw-endpoint"><?php esc_html_e( 'Server address', 'session-witness' ); ?></label></th>
							<td><input id="sw-endpoint" class="regular-text code" name="<?php echo esc_attr( $name ); ?>[endpoint]" value="<?php echo esc_attr( $o['endpoint'] ); ?>" />
							<p class="description"><?php esc_html_e( 'Change only if you run your own Session Witness server.', 'session-witness' ); ?></p></td>
						</tr>
					</table>
				</div>

				<div class="sw-card">
					<h2><?php esc_html_e( 'Who is recorded', 'session-witness' ); ?></h2>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><?php esc_html_e( 'Don’t record these roles', 'session-witness' ); ?></th>
							<td>
								<?php foreach ( wp_roles()->get_names() as $role => $label ) : ?>
									<label style="display:inline-block;min-width:170px;margin:0 8px 6px 0"><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[exclude_roles][]" value="<?php echo esc_attr( $role ); ?>" <?php checked( in_array( $role, (array) $o['exclude_roles'], true ) ); ?> /> <?php echo esc_html( translate_user_role( $label ) ); ?></label>
								<?php endforeach; ?>
								<p class="description"><?php esc_html_e( 'Keeps your own team’s visits out of the data.', 'session-witness' ); ?></p>
							</td>
						</tr>
						<tr>
							<th scope="row"><label for="sw-paths"><?php esc_html_e( 'Don’t record these pages', 'session-witness' ); ?></label></th>
							<td><textarea id="sw-paths" class="large-text code" rows="3" name="<?php echo esc_attr( $name ); ?>[exclude_paths]"><?php echo esc_textarea( $o['exclude_paths'] ); ?></textarea>
							<p class="description"><?php esc_html_e( 'One path per line. * matches anything, e.g. /members/*', 'session-witness' ); ?></p></td>
						</tr>
						<tr>
							<th scope="row"><label for="sw-rate"><?php esc_html_e( 'Share of visits recorded', 'session-witness' ); ?></label></th>
							<td><input id="sw-rate" type="number" min="1" max="100" class="small-text" name="<?php echo esc_attr( $name ); ?>[sample_rate]" value="<?php echo esc_attr( $o['sample_rate'] ); ?>" /> %
							<p class="description"><?php esc_html_e( 'Lower it on very busy sites to stay within your plan.', 'session-witness' ); ?></p></td>
						</tr>
					</table>
				</div>

				<div class="sw-card">
					<h2><?php esc_html_e( 'Privacy', 'session-witness' ); ?></h2>
					<p class="description"><?php esc_html_e( 'Passwords, card numbers, one-time codes and keys are always hidden before anything leaves the visitor’s browser.', 'session-witness' ); ?>
					<?php if ( $woo ) : ?> <?php esc_html_e( 'Billing and shipping details on WooCommerce pages are hidden too.', 'session-witness' ); ?><?php endif; ?></p>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><?php esc_html_e( 'Consent', 'session-witness' ); ?></th>
							<td>
								<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[consent_mode]" value="always" <?php checked( $o['consent_mode'], 'always' ); ?> /> <?php esc_html_e( 'Record every visit', 'session-witness' ); ?></label><br>
								<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[consent_mode]" value="wp_consent_api" <?php checked( $o['consent_mode'], 'wp_consent_api' ); ?> /> <?php esc_html_e( 'Only after the visitor allows statistics cookies (WP Consent API)', 'session-witness' ); ?></label>
								<?php if ( ! $consent && 'wp_consent_api' === $o['consent_mode'] ) : ?>
									<p class="description" style="color:#b32d2e"><?php esc_html_e( 'The WP Consent API plugin isn’t active, so nobody can give consent and nothing will be recorded. Install it with a compatible cookie banner, or choose “Record every visit”.', 'session-witness' ); ?></p>
								<?php else : ?>
									<p class="description"><?php esc_html_e( 'Works with cookie banners that support the WP Consent API, such as Complianz, CookieYes and Cookiebot.', 'session-witness' ); ?></p>
								<?php endif; ?>
							</td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Global Privacy Control', 'session-witness' ); ?></th>
							<td><label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[respect_gpc]" value="1" <?php checked( $o['respect_gpc'] ); ?> /> <?php esc_html_e( 'Don’t record visitors whose browser sends a “do not sell or share” signal', 'session-witness' ); ?></label></td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Hide all text', 'session-witness' ); ?></th>
							<td><label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[strict_masking]" value="1" <?php checked( $o['strict_masking'] ); ?> /> <?php esc_html_e( 'Replace every word on the page with asterisks in recordings (for health, legal or finance sites)', 'session-witness' ); ?></label></td>
						</tr>
						<tr>
							<th scope="row"><label for="sw-masks"><?php esc_html_e( 'Also hide', 'session-witness' ); ?></label></th>
							<td><textarea id="sw-masks" class="large-text code" rows="2" name="<?php echo esc_attr( $name ); ?>[masked_selectors]" placeholder=".patient-notes"><?php echo esc_textarea( $o['masked_selectors'] ); ?></textarea>
							<p class="description"><?php esc_html_e( 'CSS selectors, one per line. You can also add data-private to any element.', 'session-witness' ); ?></p></td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Signed-in users', 'session-witness' ); ?></th>
							<td>
								<label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[identify_users]" value="1" <?php checked( $o['identify_users'] ); ?> /> <?php esc_html_e( 'Link their visits together (by an anonymous user number and role)', 'session-witness' ); ?></label><br>
								<label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[identify_details]" value="1" <?php checked( $o['identify_details'] ); ?> /> <?php esc_html_e( 'Also send their email and name, so you can find a customer’s visits', 'session-witness' ); ?></label>
							</td>
						</tr>
					</table>
				</div>

				<div class="sw-card">
					<h2><?php esc_html_e( 'Revenue and conversions', 'session-witness' ); ?></h2>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><?php esc_html_e( 'Shop events', 'session-witness' ); ?></th>
							<td>
								<label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[track_commerce]" value="1" <?php checked( $o['track_commerce'] ); ?> <?php disabled( ! $woo ); ?> /> <?php esc_html_e( 'Send WooCommerce events with order values', 'session-witness' ); ?></label>
								<?php if ( ! $woo ) : ?><p class="description"><?php esc_html_e( 'WooCommerce isn’t active on this site.', 'session-witness' ); ?></p><?php endif; ?>
							</td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Leads', 'session-witness' ); ?></th>
							<td><label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[track_forms]" value="1" <?php checked( $o['track_forms'] ); ?> /> <?php esc_html_e( 'Send form submissions (Contact Form 7, WPForms, Gravity Forms, Elementor)', 'session-witness' ); ?></label></td>
						</tr>
						<tr>
							<th scope="row"><?php esc_html_e( 'Site search', 'session-witness' ); ?></th>
							<td><label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[track_search]" value="1" <?php checked( $o['track_search'] ); ?> /> <?php esc_html_e( 'Send what visitors search for and how many results they get', 'session-witness' ); ?></label></td>
						</tr>
					</table>
					<?php if ( $woo ) : ?>
						<p><strong><?php esc_html_e( 'Turn these into a revenue funnel', 'session-witness' ); ?></strong></p>
						<ol class="sw-steps">
							<li><?php esc_html_e( 'In Session Witness, open Analytics → Conversion Funnels → New funnel.', 'session-witness' ); ?></li>
							<li><?php esc_html_e( 'Click “Use the WooCommerce funnel”. It adds these steps:', 'session-witness' ); ?>
								<code class="sw-ev">product_viewed</code> → <code class="sw-ev">added_to_cart</code> → <code class="sw-ev">checkout_started</code> → <code class="sw-ev">order_completed</code></li>
							<li><?php esc_html_e( 'Open the step where most people drop out and watch their sessions: the replays show what stopped them.', 'session-witness' ); ?></li>
						</ol>
						<p class="description"><?php esc_html_e( 'Other events: cart_viewed, removed_from_cart, coupon_applied, payment_failed, form_submitted, site_search. Search sessions by any of them with the “Custom event” filter.', 'session-witness' ); ?></p>
					<?php endif; ?>
				</div>

				<?php if ( $conn ) : ?>
					<input type="hidden" name="<?php echo esc_attr( $name ); ?>[insights_project]" value="<?php echo esc_attr( $o['insights_project'] ); ?>" />
				<?php else : ?>
				<div class="sw-card">
					<h2><?php esc_html_e( 'Insights in WordPress', 'session-witness' ); ?></h2>
					<p class="description">
						<?php
						printf(
							/* translators: %s: link to the token settings */
							esc_html__( 'Shows a summary on your WordPress dashboard: visits, frustrated visitors, errors and, for shops, checkouts abandoned after a frustrating visit. Create a personal API token in %s and paste it here. It is only used by this server and never sent to visitors.', 'session-witness' ),
							'<a href="' . esc_url( $endpoint . '/settings' ) . '" target="_blank" rel="noopener">' . esc_html__( 'Session Witness → Settings → AI assistants', 'session-witness' ) . '</a>'
						);
						?>
					</p>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row"><label for="sw-token"><?php esc_html_e( 'Personal API token', 'session-witness' ); ?></label></th>
							<td><input id="sw-token" type="password" class="regular-text code" name="<?php echo esc_attr( $name ); ?>[insights_token]" value="" autocomplete="new-password" placeholder="<?php echo Session_Witness_Insights::configured() ? esc_attr__( 'Saved. Paste a new one to replace it.', 'session-witness' ) : 'swp_…'; ?>" />
							<?php if ( Session_Witness_Insights::configured() ) : ?><br><label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[insights_token_clear]" value="1" /> <?php esc_html_e( 'Remove the saved token', 'session-witness' ); ?></label><?php endif; ?></td>
						</tr>
						<?php if ( Session_Witness_Insights::configured() ) : ?>
						<tr>
							<th scope="row"><label for="sw-project"><?php esc_html_e( 'Project to show', 'session-witness' ); ?></label></th>
							<td>
								<?php if ( is_wp_error( $projects ) ) : ?>
									<p style="color:#b32d2e"><?php echo esc_html( $projects->get_error_message() ); ?></p>
									<input type="hidden" name="<?php echo esc_attr( $name ); ?>[insights_project]" value="<?php echo esc_attr( $o['insights_project'] ); ?>" />
								<?php else : ?>
									<select id="sw-project" name="<?php echo esc_attr( $name ); ?>[insights_project]">
										<option value=""><?php esc_html_e( 'The one with this site’s domain', 'session-witness' ); ?></option>
										<?php foreach ( $projects as $p ) : ?>
											<option value="<?php echo esc_attr( $p['id'] ); ?>" <?php selected( $o['insights_project'], $p['id'] ); ?>><?php echo esc_html( $p['name'] . ' (' . $p['domain'] . ')' ); ?></option>
										<?php endforeach; ?>
									</select>
								<?php endif; ?>
							</td>
						</tr>
						<?php endif; ?>
					</table>
				</div>
				<?php endif; ?>

				<?php submit_button(); ?>
			</form>
		</div>
		<?php
	}

	// ---- dashboard widget ----

	public static function dashboard_widget() {
		if ( ! self::can_view() || ! Session_Witness_Options::is_active() ) {
			return;
		}
		wp_add_dashboard_widget( 'session_witness_insights', __( 'Session Witness: last 7 days', 'session-witness' ), array( __CLASS__, 'render_widget' ) );
	}

	public static function render_widget() {
		$endpoint = Session_Witness_Options::endpoint();
		if ( ! Session_Witness_Insights::configured() ) {
			echo '<p>' . esc_html__( 'Connect your Session Witness account to see visits, frustration and revenue at risk here.', 'session-witness' ) . '</p>';
			echo '<p><a class="button" href="' . esc_url( self::app_url() ) . '">' . esc_html__( 'Connect', 'session-witness' ) . '</a> ';
			echo '<a class="button button-primary" href="' . esc_url( $endpoint ) . '" target="_blank" rel="noopener">' . esc_html__( 'Open Session Witness', 'session-witness' ) . '</a></p>';
			return;
		}
		$s = Session_Witness_Insights::summary();
		if ( is_wp_error( $s ) ) {
			echo '<p>' . esc_html( $s->get_error_message() ) . '</p>';
			return;
		}
		$o    = $s['overview'];
		$tile = function ( $value, $label, $bg ) {
			printf(
				'<div style="flex:1;min-width:90px;background:%s;border-radius:10px;padding:10px 12px"><div style="font-size:22px;font-weight:700;color:#1a0f1f">%s</div><div style="font-size:12px;color:#6e5d78">%s</div></div>',
				esc_attr( $bg ),
				esc_html( number_format_i18n( (float) $value ) ),
				esc_html( $label )
			);
		};
		echo '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">';
		$tile( isset( $o['sessions'] ) ? $o['sessions'] : 0, __( 'visits', 'session-witness' ), '#fff1e8' );
		$tile( isset( $o['visitors'] ) ? $o['visitors'] : 0, __( 'visitors', 'session-witness' ), '#e8f8f2' );
		$tile( isset( $o['frustrated_sessions'] ) ? $o['frustrated_sessions'] : 0, __( 'frustrated', 'session-witness' ), '#f1ecfa' );
		$tile( isset( $o['sessions_with_errors'] ) ? $o['sessions_with_errors'] : 0, __( 'with errors', 'session-witness' ), '#ffeef1' );
		echo '</div>';

		if ( ! empty( $s['abandoned'] ) ) {
			$a = $s['abandoned'];
			echo '<div style="border:1px solid #f3c7cf;background:#fff7f8;border-radius:10px;padding:12px 14px;margin-bottom:12px">';
			echo '<strong>' . esc_html__( 'Revenue at risk', 'session-witness' ) . '</strong><br>';
			if ( $a['count'] > 0 ) {
				printf(
					/* translators: 1: number of checkouts, 2: "+" when there are more */
					esc_html__( '%1$s%2$s checkouts were abandoned after a frustrating visit.', 'session-witness' ),
					'<strong>' . esc_html( number_format_i18n( $a['count'] ) ) . '</strong>',
					$a['more'] ? '+' : ''
				);
				if ( $a['aov'] > 0 && function_exists( 'wc_price' ) ) {
					echo ' ' . sprintf(
						/* translators: %s: amount */
						esc_html__( 'At your average order value that’s about %s.', 'session-witness' ),
						'<strong>' . wp_kses_post( wc_price( $a['at_risk'] ) ) . '</strong>'
					);
				}
				echo ' <a href="' . esc_url( $a['link'] ) . '" target="_blank" rel="noopener">' . esc_html__( 'Watch what went wrong →', 'session-witness' ) . '</a>';
			} else {
				esc_html_e( 'No checkouts were abandoned after a frustrating visit. Nice.', 'session-witness' );
			}
			if ( ! empty( $s['failed_payments']['count'] ) ) {
				echo '<br>' . sprintf(
					/* translators: %s: number of sessions */
					esc_html__( '%s visits had a failed payment.', 'session-witness' ),
					'<strong>' . esc_html( number_format_i18n( $s['failed_payments']['count'] ) ) . ( $s['failed_payments']['more'] ? '+' : '' ) . '</strong>'
				) . ' <a href="' . esc_url( $s['failed_payments']['link'] ) . '" target="_blank" rel="noopener">' . esc_html__( 'Watch them →', 'session-witness' ) . '</a>';
			}
			echo '</div>';
		}

		self::list_block( __( 'Where visitors get frustrated', 'session-witness' ), isset( $o['top_signals'] ) ? $o['top_signals'] : array(), true );
		self::list_block( __( 'Most common errors', 'session-witness' ), isset( $o['top_errors'] ) ? $o['top_errors'] : array(), false );

		$refresh = wp_nonce_url( admin_url( 'admin-post.php?action=session_witness_refresh' ), 'session_witness_refresh' );
		echo '<p style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">';
		echo '<span><a class="button button-primary" href="' . esc_url( self::stats_url() ) . '">' . esc_html__( 'See all stats', 'session-witness' ) . '</a> <a class="button" href="' . esc_url( self::app_url() ) . '">' . esc_html__( 'Open Session Witness', 'session-witness' ) . '</a></span>';
		echo '<span style="color:#888;font-size:12px">' . esc_html(
			sprintf(
				/* translators: %s: time ago */
				__( 'Updated %s ago', 'session-witness' ),
				human_time_diff( (int) $s['fetched_at'] )
			)
		) . ' · <a href="' . esc_url( $refresh ) . '">' . esc_html__( 'Refresh', 'session-witness' ) . '</a></span></p>';
	}

	private static function list_block( $title, $rows, $signals ) {
		if ( empty( $rows ) ) {
			return;
		}
		echo '<p style="margin:10px 0 4px"><strong>' . esc_html( $title ) . '</strong></p><ul style="margin:0">';
		foreach ( array_slice( $rows, 0, 3 ) as $row ) {
			$label = isset( $row['label'] ) ? (string) $row['label'] : '';
			if ( $signals ) {
				$label = ucfirst( str_replace( '_', ' ', $label ) );
			}
			$where = ! empty( $row['url'] ) ? wp_parse_url( $row['url'], PHP_URL_PATH ) : '';
			printf(
				'<li style="display:flex;gap:8px;justify-content:space-between"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">%s%s</span><span style="color:#6e5d78">%s</span></li>',
				esc_html( mb_substr( $label, 0, 80 ) ),
				$where ? ' <span style="color:#888">' . esc_html( $where ) . '</span>' : '',
				esc_html(
					sprintf(
						/* translators: %s: number of visits */
						_n( '%s visit', '%s visits', (int) $row['sessions'], 'session-witness' ),
						number_format_i18n( (int) $row['sessions'] )
					)
				)
			);
		}
		echo '</ul>';
	}
}
