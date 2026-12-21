# Session Witness for WordPress

Source code of the [Session Witness](https://sessionwitness.xyz) WordPress plugin: session replay, frustration signals and revenue insights for WordPress and WooCommerce.

| Folder | What it is |
|---|---|
| `wordpress/session-witness/` | The plugin (PHP). |
| `frontend/` | The Session Witness app. The plugin ships it compiled as `assets/app/app.js` and `assets/app/app.css`, and runs it inside wp-admin. The same code runs at sessionwitness.xyz. |

## Build the plugin

Requires Node.js 20 or later.

```sh
cd frontend
npm ci
npx vite build -c vite.wp.config.ts   # writes ../wordpress/session-witness/assets/app/
cd ../wordpress
zip -r session-witness.zip session-witness
```

`vite.wp.config.ts` builds the app as one script for wp-admin: it calls the Session Witness API through the plugin's REST endpoint (`/wp-json/session-witness/v1/api/…`) and scopes every style under `#sw-app`, so it doesn't affect other admin screens.

## External service

The plugin connects to the Session Witness service at https://sessionwitness.xyz: it loads the recorder script from there and sends recordings to it. See the [Terms of Service](https://sessionwitness.xyz/terms/) and [Privacy Policy](https://sessionwitness.xyz/privacy/).

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).
